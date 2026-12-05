/**
 * MCP tool catdoc_argue_check: runs catdoc-argue on the argument it is given.
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createMcpServer } from "../../../../src/presentation/mcp/server";

const casesDir = join(import.meta.dir, "..", "..", "..", "..", "vendor", "catdoc-argue", "cases");

function readCase(name: string, file: string): unknown {
  return JSON.parse(readFileSync(join(casesDir, name, file), "utf8"));
}

type RawResult = { isError?: boolean; text: string };

describe("catdoc_argue_check", () => {
  let projectPath: string;
  let client: Client;
  let close: () => Promise<void>;

  beforeEach(async () => {
    projectPath = mkdtempSync(join(tmpdir(), "catdoc-argue-mcp-"));
    const server = createMcpServer({ projectPath });
    client = new Client({ name: "catdoc-test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    close = async () => {
      await client.close();
      await server.close();
    };
  });

  afterEach(async () => {
    await close();
    rmSync(projectPath, { recursive: true, force: true });
  });

  async function call(argument: unknown): Promise<RawResult> {
    const result = await client.callTool({ name: "catdoc_argue_check", arguments: { argument } });
    const content = result.content as { type: string; text: string }[];
    return { isError: result.isError as boolean | undefined, text: content[0]!.text };
  }

  it("seeded-gaps の報告が expected.json と同じ内容", async () => {
    const result = await call(readCase("seeded-gaps", "input.json"));

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.text)).toEqual(readCase("seeded-gaps", "expected.json"));
  });

  it("型との対応を含む論証の報告が expected.json と同じ内容", async () => {
    const result = await call(readCase("adr-comparison", "input.json"));

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.text)).toEqual(readCase("adr-comparison", "expected.json"));
  });

  it("説明文に schemeMatches の書き方と catdoc_argue_schemes がある", async () => {
    const { tools } = await client.listTools();
    const description = tools.find((t) => t.name === "catdoc_argue_check")?.description ?? "";

    expect(description).toContain("schemeMatches");
    expect(description).toContain("catdoc_argue_schemes");
  });

  it("説明文に system と derivation の書き方と検査済みの意味がある", async () => {
    const { tools } = await client.listTools();
    const description = tools.find((t) => t.name === "catdoc_argue_check")?.description ?? "";

    expect(description).toContain('"system"');
    expect(description).toContain("derivation");
    expect(description).toContain("diaE");
    expect(description).toContain("every Kripke model");
  });

  it("導出の付いた論証の報告が expected.json と同じ内容", async () => {
    const result = await call(readCase("modal-plantinga-s5", "input.json"));

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.text)).toEqual(readCase("modal-plantinga-s5", "expected.json"));
  });

  it("catdoc_argue_schemes が7つの型を返す", async () => {
    const result = await client.callTool({ name: "catdoc_argue_schemes", arguments: {} });
    const content = result.content as { type: string; text: string }[];

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(content[0]!.text)).toEqual(readCase("schemes-catalog", "expected.json"));
  });

  it("入力の誤りは報告の errors として返る", async () => {
    const result = await call(readCase("document-uses-proposal", "input.json"));

    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.text)).toEqual(readCase("document-uses-proposal", "expected.json"));
  });

  it("argument が配列や文字列なら誤りの結果になり、サーバーは次の呼び出しにも答える", async () => {
    for (const bad of [[1, 2], "x"]) {
      const result = await call(bad);
      expect(result.isError).toBe(true);
    }

    const next = await call(readCase("seeded-gaps", "input.json"));
    expect(next.isError).toBeUndefined();
    expect(JSON.parse(next.text)).toEqual(readCase("seeded-gaps", "expected.json"));
  });

  it("catdoc-argue が読めない論証は、理由つきの誤りの結果", async () => {
    const result = await call({ claims: [] });

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.text)).toEqual({
      error: "catdoc-argue could not read the input: supports: missing field",
    });
  });

  describe("CATDOC_ARGUE_PATH が存在しないパス", () => {
    const saved = process.env.CATDOC_ARGUE_PATH;

    beforeEach(() => {
      process.env.CATDOC_ARGUE_PATH = join(tmpdir(), "no-such-dir", "catdoc-argue");
    });

    afterEach(() => {
      if (saved === undefined) delete process.env.CATDOC_ARGUE_PATH;
      else process.env.CATDOC_ARGUE_PATH = saved;
    });

    it("誤りの結果の文言が failed to start catdoc-argue at を含む", async () => {
      const result = await call(readCase("seeded-gaps", "input.json"));

      expect(result.isError).toBe(true);
      expect((JSON.parse(result.text) as { error: string }).error).toContain("failed to start catdoc-argue at");
    });
  });
});
