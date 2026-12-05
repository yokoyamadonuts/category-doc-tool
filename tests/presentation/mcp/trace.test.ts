/**
 * MCP catdoc_trace Tests
 * Verifies: REQ-MCP-006
 *
 * Calls the real catdoc_trace handler through an in-memory MCP client.
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../../src/presentation/mcp/server";

type CallResult = { isError?: boolean; data: unknown };

async function callTrace(projectPath: string, args: Record<string, unknown>): Promise<CallResult> {
  const server = createMcpServer({ projectPath });
  const client = new Client({ name: "catdoc-test", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const result = await client.callTool({ name: "catdoc_trace", arguments: args });
    const content = result.content as { type: string; text: string }[];
    const text = content[0].text;
    return { isError: result.isError as boolean | undefined, data: JSON.parse(text) };
  } finally {
    await client.close();
    await server.close();
  }
}

const projectYaml = `categories:
  - id: cat1
    name: Cat 1
    objects:
      - { id: a, title: A, domain: test }
      - { id: b, title: B, domain: test }
      - { id: c, title: C, domain: test }
      - { id: z, title: Z, domain: test }
    morphisms:
      - { id: ab, name: ab, source: a, target: b }
      - { id: bc, name: bc, source: b, target: c }
      - { id: ac, name: ac, source: a, target: c }
      - { id: loop-z, name: loop-z, source: z, target: z }
  - id: cat2
    name: Cat 2
    objects:
      - { id: x, title: X, domain: test }
      - { id: y, title: Y, domain: test }
    morphisms:
      - { id: xy, name: xy, source: x, target: y }
functors:
  - id: F
    name: Functor F
    sourceCategory: cat1
    targetCategory: cat2
    objectMapping: { a: x }
    morphismMapping: {}
naturalTransformations: []
`;

describe("catdoc_trace", () => {
  const projectDir = mkdtempSync(join(tmpdir(), "catdoc-mcp-trace-"));

  beforeAll(() => {
    mkdirSync(join(projectDir, ".catdoc"), { recursive: true });
    writeFileSync(join(projectDir, ".catdoc", "category.yaml"), projectYaml);
  });

  afterAll(() => {
    rmSync(projectDir, { recursive: true, force: true });
  });

  const ids = (paths: { id: string }[][]) => paths.map((path) => path.map((m) => m.id));

  it("is listed with its description and parameters", async () => {
    const server = createMcpServer({ projectPath: projectDir });
    const client = new Client({ name: "catdoc-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const { tools } = await client.listTools();
      const tool = tools.find((t) => t.name === "catdoc_trace");

      expect(tool?.description).toBe("Find transformation paths between objects");
      const properties = tool?.inputSchema.properties as Record<string, { type: string; description: string }>;
      expect(properties).toEqual({
        sourceId: { type: "string", description: "Source object ID" },
        targetId: { type: "string", description: "Target object ID" },
        findAll: { type: "boolean", description: "Find all paths, not just shortest" },
        crossCategory: { type: "boolean", description: "Allow tracing across categories via functors" },
      });
      expect(tool?.inputSchema.required).toEqual(["sourceId", "targetId"]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("returns the shortest path only, by default", async () => {
    const { isError, data } = await callTrace(projectDir, { sourceId: "a", targetId: "c" });
    const result = data as {
      source: string;
      target: string;
      found: boolean;
      paths: { id: string }[][];
      shortestPath: { id: string }[];
      shortestPathLength: number;
    };

    expect(isError).toBeUndefined();
    expect(result.source).toBe("a");
    expect(result.target).toBe("c");
    expect(result.found).toBe(true);
    expect(ids(result.paths)).toEqual([["ac"]]);
    expect(result.shortestPath.map((m) => m.id)).toEqual(["ac"]);
    expect(result.shortestPathLength).toBe(1);
  });

  it("returns every path with findAll, shortest first", async () => {
    const { data } = await callTrace(projectDir, { sourceId: "a", targetId: "c", findAll: true });
    const result = data as { paths: { id: string }[][]; shortestPathLength: number };

    expect(ids(result.paths)).toEqual([["ac"], ["ab", "bc"]]);
    expect(result.shortestPathLength).toBe(1);
  });

  it("treats findAll false like the default", async () => {
    const { data } = await callTrace(projectDir, { sourceId: "a", targetId: "c", findAll: false });

    expect(ids((data as { paths: { id: string }[][] }).paths)).toEqual([["ac"]]);
  });

  it("reports not found, with no shortest path, when the target cannot be reached", async () => {
    const { isError, data } = await callTrace(projectDir, { sourceId: "c", targetId: "a" });

    expect(isError).toBeUndefined();
    expect(data).toEqual({ source: "c", target: "a", found: false, paths: [] });
  });

  it("returns the self-loop of the object when source and target are the same", async () => {
    const { data } = await callTrace(projectDir, { sourceId: "z", targetId: "z" });
    const result = data as { found: boolean; paths: { id: string }[][]; shortestPathLength: number };

    expect(result.found).toBe(true);
    expect(ids(result.paths)).toEqual([["loop-z"]]);
    expect(result.shortestPathLength).toBe(1);
  });

  it("answers with an error when no category has the source object", async () => {
    const { isError, data } = await callTrace(projectDir, { sourceId: "nope", targetId: "a" });

    expect(isError).toBe(true);
    expect(data).toEqual({ error: "Object 'nope' not found in any category" });
  });

  it("searches in the first category that holds the source object", async () => {
    // x is in cat2 only, so the search runs there; cat1 is not the category to use.
    const reached = await callTrace(projectDir, { sourceId: "x", targetId: "y" });
    expect((reached.data as { paths: { id: string }[][] }).paths.map((p) => p.map((m) => m.id))).toEqual([["xy"]]);

    const unreached = await callTrace(projectDir, { sourceId: "x", targetId: "a" });
    expect(unreached.data).toEqual({ source: "x", target: "a", found: false, paths: [] });
  });

  it("traces across categories through functors with crossCategory", async () => {
    const { isError, data } = await callTrace(projectDir, {
      sourceId: "a",
      targetId: "cat2",
      crossCategory: true,
    });

    expect(isError).toBeUndefined();
    expect(data).toEqual({
      source: "a",
      targetCategory: "cat2",
      found: true,
      paths: [
        {
          steps: [{ type: "functor", id: "F", name: "Functor F" }],
          resultObject: "x",
          targetCategory: "cat2",
        },
      ],
    });
  });

  it("does not trace across categories without crossCategory, and ignores findAll with it", async () => {
    const without = await callTrace(projectDir, { sourceId: "a", targetId: "x" });
    expect(without.data).toEqual({ source: "a", target: "x", found: false, paths: [] });

    const crossWithFindAll = await callTrace(projectDir, {
      sourceId: "a",
      targetId: "cat2",
      crossCategory: true,
      findAll: true,
    });
    expect((crossWithFindAll.data as { paths: unknown[] }).paths).toHaveLength(1);
  });

  it("with crossCategory false, traces inside the category", async () => {
    const { data } = await callTrace(projectDir, { sourceId: "a", targetId: "b", crossCategory: false });

    expect((data as { found: boolean }).found).toBe(true);
  });

  it("with crossCategory, reports not found for an unknown source or an unreachable category", async () => {
    const unknown = await callTrace(projectDir, { sourceId: "nope", targetId: "cat2", crossCategory: true });
    expect(unknown.isError).toBeUndefined();
    expect(unknown.data).toEqual({ source: "nope", targetCategory: "cat2", found: false, paths: [] });

    const unreachable = await callTrace(projectDir, { sourceId: "x", targetId: "cat1", crossCategory: true });
    expect(unreachable.data).toEqual({ source: "x", targetCategory: "cat1", found: false, paths: [] });
  });

  it("with crossCategory, a source already in the target category is the empty path", async () => {
    const { data } = await callTrace(projectDir, { sourceId: "a", targetId: "cat1", crossCategory: true });

    expect(data).toEqual({
      source: "a",
      targetCategory: "cat1",
      found: true,
      paths: [{ steps: [], resultObject: "a", targetCategory: "cat1" }],
    });
  });

  it("answers with the load error when the project cannot be read", async () => {
    const empty = mkdtempSync(join(tmpdir(), "catdoc-mcp-trace-empty-"));
    try {
      const { isError, data } = await callTrace(empty, { sourceId: "a", targetId: "b" });

      expect(isError).toBe(true);
      expect((data as { error: string }).error).toMatch(
        /^Failed to load CatDoc project: .*Is this a CatDoc project\? Run catdoc_init first\.$/
      );
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
