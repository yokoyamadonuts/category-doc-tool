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
