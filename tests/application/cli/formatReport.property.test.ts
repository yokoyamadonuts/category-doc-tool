/**
 * Property: formatReport prints every item and every message of any report as
 * it is, once each, and ends with the summary that follows report.valid.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import { formatReport } from "../../../src/application/cli/validate";
import type { VerificationReport } from "../../../src/infrastructure/verifier/types";
import { anyReport, assertProperty, tokenReport } from "../../support/arbitraries";

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function entriesOf(report: VerificationReport) {
  return [...report.categories, ...report.functors, ...report.naturalTransformations];
}

function expectSummary(output: string, report: VerificationReport): void {
  const entries = entriesOf(report);
  const lastLine = output.split("\n").at(-1);
  if (report.valid) {
    expect(lastLine).toBe(`✓ All ${entries.length} items are valid`);
  } else {
    const errors = entries.reduce((sum, entry) => sum + entry.errors.length, 0);
    const invalid = entries.filter((entry) => !entry.valid).length;
    expect(lastLine).toBe(`✗ ${errors} ${errors === 1 ? "error" : "errors"} in ${invalid} of ${entries.length} items`);
  }
}

describe("formatReport (性質)", () => {
  it("どの報告でも例外を出さず、最後の行は report.valid に応じた形", async () => {
    await assertProperty(
      fc.property(anyReport, (report) => {
        expectSummary(formatReport(report), report);
      }),
      300
    );
  }, 10000);

  it("ID と誤りの文言はどれもそのまま1回ずつ、報告の順に出て、ID の行の印は項目の valid に従う", async () => {
    await assertProperty(
      fc.property(tokenReport, (report) => {
        const output = formatReport(report);
        const tokens = entriesOf(report).flatMap((entry) => [entry.id, ...entry.errors]);

        for (const token of tokens) expect(count(output, token)).toBe(1);
        const positions = tokens.map((token) => output.indexOf(token));
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        for (const entry of entriesOf(report)) {
          expect(output).toContain(`  ${entry.valid ? "✓" : "✗"} ${entry.id}`);
        }
        expectSummary(output, report);
      }),
      300
    );
  }, 10000);
});
