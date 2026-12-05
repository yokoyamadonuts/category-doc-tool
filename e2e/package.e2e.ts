/**
 * E2E: the npm package as it is published.
 *
 * The tarball from `npm pack` ($CATDOC_E2E_TARBALL, or one packed here from
 * the working tree) is installed with `bun add` into a temporary directory,
 * and the installed `catdoc` and `catdoc-mcp` are run as child processes.
 * Nothing in the repository's src/ is called. CATDOC_VERIFY_PATH and CATDOC_ARGUE_PATH
 * are removed from the environment, so catdoc-verify and catdoc-argue come from the
 * package's native/.
 *
 * Not part of `bun test` / `bun run ci` (the file name has no ".test");
 * run it with `bun run test:e2e`.
 */
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join, resolve, sep } from "path";

const REPO_ROOT = resolve(import.meta.dir, "..");
const VERSION = (JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as { version: string }).version;

const SETUP_TIMEOUT = 300_000;
const TEST_TIMEOUT = 60_000;

/** The environment of every child process: this one's, without the catdoc overrides. */
const childEnv: Record<string, string> = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined &&
      entry[0] !== "CATDOC_VERIFY_PATH" &&
      entry[0] !== "CATDOC_ARGUE_PATH" &&
      entry[0] !== "CATDOC_PROJECT_PATH"
  )
);

type RunResult = { exitCode: number; stdout: string; stderr: string };

async function run(cmd: string[], cwd: string): Promise<RunResult> {
  const proc = Bun.spawn({ cmd, cwd, env: childEnv, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { exitCode, stdout, stderr };
}

/** Runs a setup command and fails with its output when it does not succeed. */
async function runOk(cmd: string[], cwd: string): Promise<string> {
  const result = await run(cmd, cwd);
  if (result.exitCode !== 0) {
    throw new Error(
      `${cmd.join(" ")} exited with ${result.exitCode}\n--- stdout\n${result.stdout}\n--- stderr\n${result.stderr}`
    );
  }
  return result.stdout;
}

// One valid category and one whose object has no identity morphism.
const BROKEN_PROJECT_YAML = `categories:
  - id: good
    name: Good
    objects:
      - { id: a, title: A, domain: test }
    morphisms:
      - { id: id-a, name: id, source: a, target: a, identity: true }
  - id: bad
    name: Bad
    objects:
      - { id: b, title: B, domain: test }
functors: []
naturalTransformations: []
`;
const MISSING_IDENTITY = "Object 'b' lacks an identity morphism (id: b → b)";

const exampleEntry = { errors: [], id: "example-category", name: "Example Category", valid: true, warnings: [] };
const initializedReport = { categories: [exampleEntry], functors: [], naturalTransformations: [], valid: true };

const goodEntry = { errors: [], id: "good", name: "Good", valid: true, warnings: [] };
const badEntry = { errors: [MISSING_IDENTITY], id: "bad", name: "Bad", valid: false, warnings: [] };
const brokenReport = { categories: [goodEntry, badEntry], functors: [], naturalTransformations: [], valid: false };

let workDir = "";
let installDir = "";
let packageDir = "";
let catdoc = "";
let catdocMcp = "";
let initializedProject = "";
let brokenProject = "";

beforeAll(async () => {
  // realpath: on macOS the temporary directory is reached through the /var symlink.
  workDir = realpathSync(mkdtempSync(join(tmpdir(), "catdoc-e2e-")));

  let tarball = process.env.CATDOC_E2E_TARBALL;
  if (tarball) {
    tarball = resolve(tarball);
  } else {
    const packDir = join(workDir, "pack");
    mkdirSync(packDir);
    const packed = JSON.parse(await runOk(["npm", "pack", "--json", "--pack-destination", packDir], REPO_ROOT)) as {
      filename: string;
    }[];
    tarball = join(packDir, packed[0].filename);
  }

  installDir = join(workDir, "install");
  mkdirSync(installDir);
  writeFileSync(join(installDir, "package.json"), JSON.stringify({ name: "catdoc-e2e", private: true }));
  await runOk(["bun", "add", tarball], installDir);

  packageDir = join(installDir, "node_modules", "@mayyya", "catdoc-mcp");
  catdoc = join(installDir, "node_modules", ".bin", "catdoc");
  catdocMcp = join(installDir, "node_modules", ".bin", "catdoc-mcp");

  for (const [name, submodule] of [
    ["catdoc-verify", "catdoc-verified"],
    ["catdoc-argue", "catdoc-argue"],
  ]) {
    const nativeName = `${name}-${process.platform}-${process.arch}`;
    if (!existsSync(join(packageDir, "native", nativeName))) {
      throw new Error(
        `The installed package has no native/${nativeName}. Put it in the repository first: ` +
          `copy vendor/${submodule}/build/bin/${name} to <dir>/${nativeName} ` +
          `and run \`bun scripts/pack-native.ts <dir> --allow-partial\` (see README, "テストの種類").`
      );
    }
  }

  initializedProject = join(workDir, "initialized");
  mkdirSync(initializedProject);
  await runOk([catdoc, "init"], initializedProject);

  brokenProject = join(workDir, "broken");
  mkdirSync(join(brokenProject, ".catdoc"), { recursive: true });
  writeFileSync(join(brokenProject, ".catdoc", "category.yaml"), BROKEN_PROJECT_YAML);
}, SETUP_TIMEOUT);

afterAll(() => {
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

describe("the installed package", () => {
  it(
    "catdoc and catdoc-mcp are the installed package's, and its catdoc-verify is native/",
    () => {
      const packageSrc = join(packageDir, "src") + sep;
      expect(realpathSync(catdoc)).toBe(join(packageSrc, "index.ts"));
      expect(realpathSync(catdocMcp)).toBe(join(packageSrc, "mcp.ts"));
      expect(realpathSync(catdoc).startsWith(REPO_ROOT + sep)).toBe(false);

      // Without CATDOC_VERIFY_PATH and without vendor/ (not packaged), the only
      // catdoc-verify the package can find is this one.
      const verifier = join(packageDir, "native", `catdoc-verify-${process.platform}-${process.arch}`);
      expect(statSync(verifier).mode & 0o111).not.toBe(0);
      const argue = join(packageDir, "native", `catdoc-argue-${process.platform}-${process.arch}`);
      expect(statSync(argue).mode & 0o111).not.toBe(0);
      expect(existsSync(join(packageDir, "vendor"))).toBe(false);
    },
    TEST_TIMEOUT
  );
});

describe("catdoc (CLI)", () => {
  it(
    "--version は package.json の版",
    async () => {
      const result = await run([catdoc, "--version"], workDir);

      expect(result).toEqual({ exitCode: 0, stdout: `${VERSION}\n`, stderr: "" });
    },
    TEST_TIMEOUT
  );

  it(
    "init したプロジェクトの validate は終了コード 0 で ✓ All の行",
    async () => {
      const result = await run([catdoc, "validate"], initializedProject);

      expect(result.exitCode).toBe(0);
      expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("✓ All 1 items are valid");
      expect(result.stderr).toBe("");
    },
    TEST_TIMEOUT
  );

  it(
    "validate --json は VerificationReport",
    async () => {
      const result = await run([catdoc, "validate", "--json"], initializedProject);

      expect(result.exitCode).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual(initializedReport);
    },
    TEST_TIMEOUT
  );

  it(
    "恒等射が欠けると終了コード 1 で catdoc-verify の文言そのまま",
    async () => {
      const result = await run([catdoc, "validate"], brokenProject);

      expect(result.exitCode).toBe(1);
      expect(result.stdout.split("\n")).toContain(`      ${MISSING_IDENTITY}`);
      expect(result.stdout.trimEnd().split("\n").at(-1)).toBe("✗ 1 error in 1 of 2 items");
    },
    TEST_TIMEOUT
  );

  it(
    "恒等射が欠けると --json も終了コード 1 でその VerificationReport",
    async () => {
      const result = await run([catdoc, "validate", "--json"], brokenProject);

      expect(result.exitCode).toBe(1);
      expect(JSON.parse(result.stdout)).toEqual(brokenReport);
    },
    TEST_TIMEOUT
  );
});

describe("catdoc-mcp (MCP over stdio)", () => {
  type CallResult = { isError?: boolean; data: unknown };

  /** Starts the installed catdoc-mcp for the project and gives a client connected to it. */
  async function withClient<T>(projectPath: string, fn: (client: Client) => Promise<T>): Promise<T> {
    const transport = new StdioClientTransport({
      command: catdocMcp,
      // cwd is not the project: the server must take it from CATDOC_PROJECT_PATH.
      cwd: workDir,
      env: { ...childEnv, CATDOC_PROJECT_PATH: projectPath },
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    const client = new Client({ name: "catdoc-e2e", version: "0.0.0" });
    try {
      await client.connect(transport);
      return await fn(client);
    } catch (error) {
      throw new Error(`${(error as Error).message}\n--- catdoc-mcp stderr\n${stderr}`, { cause: error });
    } finally {
      await client.close();
    }
  }

  async function callTool(client: Client, name: string, args: Record<string, unknown>): Promise<CallResult> {
    const result = await client.callTool({ name, arguments: args });
    const content = result.content as { type: string; text: string }[];
    return { isError: result.isError as boolean | undefined, data: JSON.parse(content[0].text) };
  }

  it(
    "validate と argue の道具が並ぶ",
    async () => {
      const names = await withClient(initializedProject, async (client) =>
        (await client.listTools()).tools.map((tool) => tool.name)
      );

      expect(names).toEqual(
        expect.arrayContaining([
          "catdoc_validate",
          "catdoc_validate_category",
          "catdoc_validate_functor",
          "catdoc_validate_natural_transformation",
          "catdoc_argue_check",
        ])
      );
    },
    TEST_TIMEOUT
  );

  it(
    "init したプロジェクトで catdoc_validate は VerificationReport、catdoc_validate_category は VerificationEntry",
    async () => {
      await withClient(initializedProject, async (client) => {
        expect(await callTool(client, "catdoc_validate", {})).toEqual({
          isError: undefined,
          data: initializedReport,
        });
        expect(await callTool(client, "catdoc_validate", { categoryId: "example-category" })).toEqual({
          isError: undefined,
          data: exampleEntry,
        });
        expect(await callTool(client, "catdoc_validate_category", { categoryId: "example-category" })).toEqual({
          isError: undefined,
          data: exampleEntry,
        });
      });
    },
    TEST_TIMEOUT
  );

  it(
    "恒等射が欠けると catdoc-verify の文言そのまま",
    async () => {
      await withClient(brokenProject, async (client) => {
        expect(await callTool(client, "catdoc_validate", {})).toEqual({
          isError: undefined,
          data: brokenReport,
        });
        expect(await callTool(client, "catdoc_validate_category", { categoryId: "bad" })).toEqual({
          isError: undefined,
          data: badEntry,
        });
        expect(await callTool(client, "catdoc_validate_category", { categoryId: "good" })).toEqual({
          isError: undefined,
          data: goodEntry,
        });
      });
    },
    TEST_TIMEOUT
  );

  it(
    "見つからない ID は isError",
    async () => {
      await withClient(brokenProject, async (client) => {
        const notFound = { isError: true, data: { error: "Category 'nope' not found" } };
        expect(await callTool(client, "catdoc_validate", { categoryId: "nope" })).toEqual(notFound);
        expect(await callTool(client, "catdoc_validate_category", { categoryId: "nope" })).toEqual(notFound);
      });
    },
    TEST_TIMEOUT
  );

  it(
    "catdoc_argue_check は seeded-gaps の論証に catdoc-argue の報告をそのまま返す",
    async () => {
      const cases = join(REPO_ROOT, "vendor", "catdoc-argue", "cases", "seeded-gaps");
      const argument = JSON.parse(readFileSync(join(cases, "input.json"), "utf8")) as Record<string, unknown>;
      const expected = JSON.parse(readFileSync(join(cases, "expected.json"), "utf8")) as unknown;

      await withClient(initializedProject, async (client) => {
        expect(await callTool(client, "catdoc_argue_check", { argument })).toEqual({
          isError: undefined,
          data: expected,
        });
      });
    },
    TEST_TIMEOUT
  );
});
