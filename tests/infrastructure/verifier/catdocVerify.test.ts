/**
 * catdoc-verify invocation tests
 *
 * The real executable is checked against vendor/catdoc-verified/cases;
 * fake executables in tests/fixtures/fake-verify cover the failure paths.
 */
import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import type { CategoryConfig, CategoryConfigItem } from "../../../src/infrastructure/parsers/YamlParser";
import { runVerifier } from "../../../src/infrastructure/verifier/catdocVerify";
import { toVerifierInput } from "../../../src/infrastructure/verifier/input";
import { VerifierError } from "../../../src/infrastructure/verifier/types";

const repoRoot = join(import.meta.dir, "..", "..", "..");
const casesDir = join(repoRoot, "vendor", "catdoc-verified", "cases");
const fakeDir = join(repoRoot, "tests", "fixtures", "fake-verify");

/** Reads a case's input.json as the CategoryConfig that YamlParser would produce. */
function caseConfig(name: string): CategoryConfig {
  const raw = JSON.parse(readFileSync(join(casesDir, name, "input.json"), "utf8"));
  return {
    categories: (raw.categories ?? []).map((c: any) => ({
      id: c.id,
      name: c.name,
      objects: c.objects.map((o: any) => ({ id: o.id, title: o.title ?? o.id, domain: "test" })),
      morphisms: c.morphisms.map((m: any) => ({
        id: m.id,
        name: m.name,
        source: m.source,
        target: m.target,
        identity: m.identity ?? false,
      })),
      compositions: c.compositions ?? [],
    })),
    functors: raw.functors ?? [],
    naturalTransformations: raw.naturalTransformations ?? [],
  };
}

function caseExpected(name: string): unknown {
  return JSON.parse(readFileSync(join(casesDir, name, "expected.json"), "utf8"));
}

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the promise to reject");
}

const small = caseConfig("ok-small");

describe("toVerifierInput", () => {
  it("catdoc-verify の入力の形にする(対象は id だけ、余分な欄は渡さない)", () => {
    const config: CategoryConfig = {
      categories: [
        {
          id: "c",
          name: "C",
          objects: [{ id: "a", title: "A", domain: "d", metadata: { k: 1 }, content: "text" }],
          morphisms: [
            { id: "id-a", name: "id", source: "a", target: "a", identity: true, metadata: { k: 2 } },
          ],
          compositions: [{ first: "id-a", then: "id-a", result: "id-a" }],
        },
      ],
      functors: [
        {
          id: "F",
          name: "F",
          sourceCategory: "c",
          targetCategory: "c",
          objectMapping: { a: "a" },
          morphismMapping: { "id-a": "id-a" },
        },
      ],
      naturalTransformations: [
        { id: "eta", name: "η", sourceFunctor: "F", targetFunctor: "F", components: { a: "id-a" } },
      ],
    };

    expect(toVerifierInput(config)).toEqual({
      categories: [
        {
          id: "c",
          name: "C",
          objects: [{ id: "a" }],
          morphisms: [{ id: "id-a", name: "id", source: "a", target: "a", identity: true }],
          compositions: [{ first: "id-a", then: "id-a", result: "id-a" }],
        },
      ],
      functors: [
        {
          id: "F",
          name: "F",
          sourceCategory: "c",
          targetCategory: "c",
          objectMapping: { a: "a" },
          morphismMapping: { "id-a": "id-a" },
        },
      ],
      naturalTransformations: [
        { id: "eta", name: "η", sourceFunctor: "F", targetFunctor: "F", components: { a: "id-a" } },
      ],
    });
  });
});

describe("runVerifier (本物の catdoc-verify)", () => {
  it("正しいカテゴリは valid", async () => {
    const report = await runVerifier(small);

    expect(report.valid).toBe(true);
    expect(report).toEqual(caseExpected("ok-small") as any);
  });

  it("恒等射の欠けを文言どおりに返す", async () => {
    const config = caseConfig("missing-identity");
    const a = config.categories[0].morphisms.find((m) => m.id === "id-a")!;
    // Drop the identity on 'a' and add one on 'b', so that 'a' is the object that lacks it.
    const category: CategoryConfigItem = {
      ...config.categories[0],
      morphisms: [
        { ...a, id: "id-b", name: "id-b", source: "b", target: "b" },
        ...config.categories[0].morphisms.filter((m) => m.id !== "id-a"),
      ],
    };

    const report = await runVerifier({ ...config, categories: [category] });

    expect(report.valid).toBe(false);
    expect(report.categories[0].errors).toEqual(["Object 'a' lacks an identity morphism (id: a → a)"]);
  });

  it("恒等射の欠けは cases の期待と1文字も違わない", async () => {
    const report = await runVerifier(caseConfig("missing-identity"));

    expect(report).toEqual(caseExpected("missing-identity") as any);
  });

  it("合成の欠けを文言どおりに返す", async () => {
    const report = await runVerifier(caseConfig("missing-composition"));

    expect(report.categories[0].errors).toEqual(["Missing composition: g∘f (a → c)"]);
    expect(report).toEqual(caseExpected("missing-composition") as any);
  });

  it("日本語の ID が化けない", async () => {
    const report = await runVerifier(caseConfig("ja-ids"));

    expect(report.categories[0].id).toBe("開発");
    expect(report.categories[0].errors).toEqual(["Missing composition: 設計-実装∘要件-設計 (要件 → 実装)"]);
    expect(report).toEqual(caseExpected("ja-ids") as any);
  });

  it("関手と自然変換も約束の形で渡り、結果がそのまま返る", async () => {
    for (const name of ["functor-ok", "nattrans-ok", "functor-unmapped-object", "nattrans-not-natural"]) {
      expect(await runVerifier(caseConfig(name))).toEqual(caseExpected(name) as any);
    }
  });

  it(
    "5 MB の入力でも詰まらない",
    async () => {
      const pad = "x".repeat(300);
      const count = 1500;
      const categories: CategoryConfigItem[] = Array.from({ length: count }, (_, i) => {
        const objects = [0, 1, 2].map((j) => ({ id: `o${j}-${pad}`, title: `O${j}`, domain: "big" }));
        return {
          id: `c${i}`,
          name: `category-${i}-${pad}`,
          objects,
          morphisms: objects.map((o) => ({
            id: `id-${o.id}`,
            name: `id-${pad}`,
            source: o.id,
            target: o.id,
            identity: true,
          })),
          compositions: [],
        };
      });
      const config: CategoryConfig = { categories, functors: [], naturalTransformations: [] };
      expect(JSON.stringify(toVerifierInput(config)).length).toBeGreaterThanOrEqual(5 * 1024 * 1024);

      const report = await runVerifier(config, { timeoutMs: 20000 });

      expect(report.valid).toBe(true);
      expect(report.categories).toHaveLength(count);
      expect(report.categories[count - 1].name).toBe(`category-${count - 1}-${pad}`);
    },
    30000
  );
});

/**
 * Runs the given hanging fake with a 500 ms timeout and checks that runVerifier
 * gives up promptly and leaves no process behind.
 */
async function expectTimeoutKills(fake: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "catdoc-hang-"));
  const pidFile = join(dir, "pid");
  // exec keeps the pid, so the recorded pid is the one runVerifier spawned and must kill.
  const wrapper = join(dir, "hang-with-pid.sh");
  writeFileSync(
    wrapper,
    `#!/bin/sh\n[ "$1" = warm ] && exit 0\necho "$$" > "${pidFile}"\nexec "${join(fakeDir, fake)}"\n`,
    { mode: 0o755 }
  );
  // macOS takes about 300 ms to check a new executable on its first run. Run it once
  // beforehand, so that under load it still writes its pid before the 500 ms are up.
  Bun.spawnSync([wrapper, "warm"]);
  try {
    const started = Date.now();
    const error = await rejection(runVerifier(small, { path: wrapper, timeoutMs: 500 }));
    const elapsed = Date.now() - started;

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.message).toBe("catdoc-verify timed out after 500 ms");
    expect(elapsed).toBeLessThan(3000);
    const pid = Number(readFileSync(pidFile, "utf8").trim());
    expect(pid).toBeGreaterThan(0);
    expect(() => process.kill(pid, 0)).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("runVerifier (偽の実行ファイル)", () => {
  it("返らなければタイムアウトで VerifierError、子プロセスを残さない", () => expectTimeoutKills("hang.sh"), 5000);

  it(
    "SIGTERM を無視する子でもタイムアウトですぐ返り、子プロセスを残さない",
    () => expectTimeoutKills("hang-ignore-term.sh"),
    5000
  );

  it(
    "タイムアウトは CATDOC_VERIFY_TIMEOUT_MS から取る",
    async () => {
      const previous = process.env.CATDOC_VERIFY_TIMEOUT_MS;
      process.env.CATDOC_VERIFY_TIMEOUT_MS = "300";
      try {
        const error = await rejection(runVerifier(small, { path: join(fakeDir, "hang.sh") }));

        expect(error).toBeInstanceOf(VerifierError);
        expect(error.message).toBe("catdoc-verify timed out after 300 ms");
      } finally {
        if (previous === undefined) delete process.env.CATDOC_VERIFY_TIMEOUT_MS;
        else process.env.CATDOC_VERIFY_TIMEOUT_MS = previous;
      }
    },
    5000
  );

  it("CATDOC_VERIFY_TIMEOUT_MS が正の数でなければ既定の時間で待つ(0 や負の数ですぐ止めない)", async () => {
    const previous = process.env.CATDOC_VERIFY_TIMEOUT_MS;
    try {
      for (const value of ["0", "-5", "abc", "", "  "]) {
        process.env.CATDOC_VERIFY_TIMEOUT_MS = value;

        // The real verifier answers in milliseconds; a timeout of 0 ms or less would fire first.
        expect(await runVerifier(small)).toEqual(caseExpected("ok-small") as any);
      }
    } finally {
      if (previous === undefined) delete process.env.CATDOC_VERIFY_TIMEOUT_MS;
      else process.env.CATDOC_VERIFY_TIMEOUT_MS = previous;
    }
  });

  it("終了コードが 0 でなければ VerifierError", async () => {
    const error = await rejection(runVerifier(small, { path: join(fakeDir, "crash.sh") }));

    expect(error).toBeInstanceOf(VerifierError);
    // stderr is trimmed: no newline at the end of the message.
    expect(error.message).toBe("catdoc-verify exited with code 3: fake catdoc-verify crashed");
  });

  it("シグナルで止まったらそのシグナルの名前、stderr が空なら理由は足さない", async () => {
    const error = await rejection(runVerifier(small, { path: join(fakeDir, "killed.sh") }));

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.message).toBe("catdoc-verify was killed by SIGKILL");
  });

  it("標準出力が JSON でなければ JSON.parse の理由つきの VerifierError", async () => {
    let reason = "";
    try {
      JSON.parse("catdoc-verify 0.0.0\n");
    } catch (error) {
      reason = (error as Error).message;
    }

    const error = await rejection(runVerifier(small, { path: join(fakeDir, "not-json.sh") }));

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.message).toBe(`catdoc-verify printed output that is not JSON: ${reason}`);
  });

  it("JSON でもオブジェクトでなければ(配列、null、数、文字列)VerifierError", async () => {
    const dir = mkdtempSync(join(tmpdir(), "catdoc-json-"));
    try {
      for (const [name, stdout] of [
        ["array", "[]"],
        ["null", "null"],
        ["number", "42"],
        ["string", '"report"'],
      ]) {
        const fake = join(dir, `${name}.sh`);
        writeFileSync(fake, `#!/bin/sh\ncat > /dev/null\nprintf '%s' '${stdout}'\n`, { mode: 0o755 });

        const error = await rejection(runVerifier(small, { path: fake }));

        expect(error).toBeInstanceOf(VerifierError);
        expect(error.message).toBe("catdoc-verify printed JSON that is neither a report nor an error");
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('{"error":...} なら理由つきの VerifierError', async () => {
    const error = await rejection(runVerifier(small, { path: join(fakeDir, "error.sh") }));

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.message).toContain("categories[0].morphisms[0].identity: expected boolean");
  });

  it("標準出力が空なら VerifierError", async () => {
    const error = await rejection(runVerifier(small, { path: join(fakeDir, "empty.sh") }));

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.message).toContain("no output");
  });

  it("実行ファイルがなければ VerifierError", async () => {
    const error = await rejection(runVerifier(small, { path: join(fakeDir, "does-not-exist") }));

    expect(error).toBeInstanceOf(VerifierError);
    expect(error.name).toBe("VerifierError");
    expect(error.message).toContain("does-not-exist");
    // On musl Linux an existing glibc executable also fails to start with ENOENT.
    expect(error.message).toContain("glibc");
    expect(error.message).toContain("CATDOC_VERIFY_PATH");
  });

  it("実行できないファイルなら VerifierError", async () => {
    const notExecutable = join(repoRoot, "tests", "fixtures", "simple-category.yaml");

    const error = await rejection(runVerifier(small, { path: notExecutable }));

    expect(error).toBeInstanceOf(VerifierError);
  });
});

describe("runVerifier の後始末", () => {
  it(
    "返ったあとにタイマーを残さない(呼んだプロセスがタイムアウトを待たずに終わる)",
    async () => {
      const dir = mkdtempSync(join(tmpdir(), "catdoc-timer-"));
      const script = join(dir, "run.ts");
      const module = join(repoRoot, "src", "infrastructure", "verifier", "catdocVerify.ts");
      // A pending 20 s timer would keep this process alive for 20 s after the report.
      writeFileSync(
        script,
        `import { runVerifier } from ${JSON.stringify(module)};\n` +
          `await runVerifier(${JSON.stringify(small)}, { timeoutMs: 20000 });\n`
      );
      try {
        const proc = Bun.spawn(["bun", script], { env: process.env, stdout: "pipe", stderr: "pipe" });
        const outcome = await Promise.race([proc.exited, Bun.sleep(5000).then(() => "still running")]);
        if (outcome === "still running") proc.kill("SIGKILL");
        await proc.exited;

        expect(outcome).toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    10000
  );
});
