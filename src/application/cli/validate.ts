/**
 * CLI Validate Command
 * Implements: REQ-CAT-002, REQ-CAT-003, REQ-CAT-004
 *
 * Validation is done by the proved verifier catdoc-verify. Its judgments and
 * messages are returned as they are: nothing is added, reworded, reordered or dropped.
 */

import type { CategoryConfig } from "../../infrastructure/parsers/YamlParser";
import { runVerifier } from "../../infrastructure/verifier/catdocVerify";
import type {
  VerificationEntry,
  VerificationReport,
} from "../../infrastructure/verifier/types";

/**
 * Verify every category, functor and natural transformation in the config.
 * Throws VerifierError when verification cannot be carried out.
 */
export async function validateProject(config: CategoryConfig): Promise<VerificationReport> {
  return runVerifier(config);
}

/** Which list of the report to look in. */
export type EntryKind = "category" | "functor" | "naturalTransformation";

/** The first entry of the given kind with the given id, if any. */
export function findEntry(
  report: VerificationReport,
  kind: EntryKind,
  id: string
): VerificationEntry | undefined {
  const entries = {
    category: report.categories,
    functor: report.functors,
    naturalTransformation: report.naturalTransformations,
  }[kind];
  return entries.find((entry) => entry.id === id);
}

/**
 * The report as text for people: one line per item, the errors of an invalid
 * item under it, then a summary. Items and messages are printed as they are.
 * ✓ and ✗ follow the verifier's `valid` of each entry and of the report;
 * only the counts in the summary are taken from the error lists.
 */
export function formatReport(report: VerificationReport): string {
  const sections: [string, VerificationEntry[]][] = [
    ["Categories", report.categories],
    ["Functors", report.functors],
    ["Natural transformations", report.naturalTransformations],
  ];
  const lines: string[] = [];
  let total = 0;
  let invalidItems = 0;
  let errorCount = 0;

  for (const [label, entries] of sections) {
    lines.push(`${label} (${entries.length})`);
    for (const entry of entries) {
      total += 1;
      if (!entry.valid) invalidItems += 1;
      errorCount += entry.errors.length;
      lines.push(`  ${entry.valid ? "✓" : "✗"} ${entry.id}`);
      for (const error of entry.errors) lines.push(`      ${error}`);
    }
  }

  lines.push("");
  lines.push(
    report.valid
      ? `✓ All ${total} items are valid`
      : `✗ ${errorCount} ${errorCount === 1 ? "error" : "errors"} in ${invalidItems} of ${total} items`
  );
  return lines.join("\n");
}
