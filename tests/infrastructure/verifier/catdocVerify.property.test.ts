/**
 * Property: for any project, valid or broken, the real catdoc-verify answers in
 * the shape of its contract (vendor/catdoc-verified/README.md 「出力の形」).
 * The oracle is that shape and its consistency rules only; the judgments are catdoc-verify's.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import type { CategoryConfig } from "../../../src/infrastructure/parsers/YamlParser";
import { runVerifier } from "../../../src/infrastructure/verifier/catdocVerify";
import type { VerificationEntry, VerificationReport } from "../../../src/infrastructure/verifier/types";
import { assertProperty, project } from "../../support/arbitraries";

const REPORT_KEYS = ["categories", "functors", "naturalTransformations", "valid"];
const ENTRY_KEYS = ["errors", "id", "name", "valid", "warnings"];

function expectEntries(entries: VerificationEntry[], items: { id: string; name: string }[]): void {
  expect(Array.isArray(entries)).toBe(true);
  // Same number and order as the input, duplicates included.
  expect(entries.map(({ id, name }) => ({ id, name }))).toEqual(items.map(({ id, name }) => ({ id, name })));
  for (const entry of entries) {
    // Keys in lexicographic order, nothing else.
    expect(Object.keys(entry)).toEqual(ENTRY_KEYS);
    expect(Array.isArray(entry.errors)).toBe(true);
    for (const error of entry.errors) expect(typeof error).toBe("string");
    expect(entry.warnings).toEqual([]);
    expect(entry.valid).toBe(entry.errors.length === 0);
  }
}

function expectContractShape(report: VerificationReport, config: CategoryConfig): void {
  expect(Object.keys(report)).toEqual(REPORT_KEYS);
  expectEntries(report.categories, config.categories);
  expectEntries(report.functors, config.functors);
  expectEntries(report.naturalTransformations, config.naturalTransformations);
  const entries = [...report.categories, ...report.functors, ...report.naturalTransformations];
  expect(report.valid).toBe(entries.every((entry) => entry.valid));
}

describe("runVerifier (本物の catdoc-verify、性質)", () => {
  it(
    "どの設定でも、結果は約束の形で、項目は入力と同じ数と順に並び、valid は errors と食い違わない",
    async () => {
      await assertProperty(
        fc.asyncProperty(project, async (config) => {
          expectContractShape(await runVerifier(config), config);
        }),
        50
      );
    },
    20000
  );
});
