/**
 * runArgue: catdoc-argue as a child process.
 */
import { describe, expect, it } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { listSchemes, runArgue } from "../../../src/infrastructure/argue/runArgue";
import { ArgueError, type Scheme } from "../../../src/infrastructure/argue/types";

const casesDir = join(import.meta.dir, "..", "..", "..", "vendor", "catdoc-argue", "cases");

function readCase(name: string, file: string): unknown {
  return JSON.parse(readFileSync(join(casesDir, name, file), "utf8"));
}

/** Deterministic pseudo-random numbers (a linear congruential generator). */
function generator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** 60 claims (12 premises, 8 suppositions, 36 intermediates, 4 conclusions), 80 supports. */
function largeArgument(seed: number): unknown {
  const random = generator(seed);
  const fromDocument = { kind: "document", location: "§1" };
  const roles: [string, string, number][] = [
    ["p", "premise", 12],
    ["a", "supposition", 8],
    ["m", "intermediate", 36],
    ["c", "conclusion", 4],
  ];
  const claims = roles.flatMap(([prefix, role, n]) =>
    Array.from({ length: n }, (_, i) => ({
      id: `${prefix}${i}`,
      text: `${role} ${i}`,
      role,
      side: "proponent",
      origin: fromDocument,
    }))
  );
  const ids = claims.map((c) => c.id);
  const supports = Array.from({ length: 80 }, (_, k) => {
    const target = 20 + (k % 40);
    const pool = ids.slice(0, target);
    const count = 1 + Math.floor(random() * 3);
    const premises: string[] = [];
    while (premises.length < count) {
      const pick = pool[Math.floor(random() * pool.length)]!;
      if (!premises.includes(pick)) premises.push(pick);
    }
    const discharges = random() < 0.5 ? premises.filter((p) => p.startsWith("a")).slice(0, 1) : [];
    const origin = random() < 0.8 ? fromDocument : { kind: "proposed", reason: "AI の提案" };
    return {
      id: `s${k}`,
      premises,
      conclusion: ids[target]!,
      discharges,
      origin,
    };
  });
  return { claims, supports };
}

describe("runArgue", () => {
  it("seeded-gaps の報告が expected.json と同じ", async () => {
    const report = await runArgue(readCase("seeded-gaps", "input.json"));

    expect(report).toEqual(readCase("seeded-gaps", "expected.json") as typeof report);
  });

  it("reductio-implicit-assumption の報告が expected.json と同じ", async () => {
    const report = await runArgue(readCase("reductio-implicit-assumption", "input.json"));

    expect(report).toEqual(readCase("reductio-implicit-assumption", "expected.json") as typeof report);
  });

  it("modal-plantinga-s4 の報告が expected.json と同じ", async () => {
    const report = await runArgue(readCase("modal-plantinga-s4", "input.json"));

    expect(report).toEqual(readCase("modal-plantinga-s4", "expected.json") as typeof report);
  });

  it("route-blocked の報告が expected.json と同じ", async () => {
    const report = await runArgue(readCase("route-blocked", "input.json"));

    expect(report).toEqual(readCase("route-blocked", "expected.json") as typeof report);
  });

  it("listSchemes が組み込みの7つの型を返す", async () => {
    const schemes = await listSchemes();

    expect(schemes.map((s) => s.id)).toEqual([
      "reductio",
      "cases",
      "counterexample",
      "causal",
      "abduction",
      "analogy",
      "comparison",
    ]);
    expect(schemes).toEqual((readCase("schemes-catalog", "expected.json") as { schemes: Scheme[] }).schemes);
  });

  it("読めない入力は ArgueError", async () => {
    let caught: unknown;
    try {
      await runArgue("x");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ArgueError);
    expect((caught as Error).message).toStartWith("catdoc-argue could not read the input:");
  });

  it("主張 60、支え 80、仮定 8 の論証が 2000 ミリ秒以内に返る", async () => {
    for (const seed of [1, 2, 3]) {
      const started = performance.now();
      const report = await runArgue(largeArgument(seed));
      const elapsed = performance.now() - started;

      expect(report.errors).toEqual([]);
      expect(elapsed).toBeLessThan(2000);
    }
  });
});
