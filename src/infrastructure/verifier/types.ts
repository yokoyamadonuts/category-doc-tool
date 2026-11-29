/**
 * Types for the catdoc-verify executable (vendor/catdoc-verified).
 *
 * The report is catdoc-verify's output as is: its judgments and messages
 * are not changed on this side.
 */

/** One category, functor, or natural transformation in the report. `warnings` is always empty. */
export type VerificationEntry = {
  errors: string[];
  id: string;
  name: string;
  valid: boolean;
  warnings: string[];
};

/** The result of verifying a whole project. */
export type VerificationReport = {
  categories: VerificationEntry[];
  functors: VerificationEntry[];
  naturalTransformations: VerificationEntry[];
  valid: boolean;
};

/**
 * Verification could not be carried out: no executable, it crashed, timed out,
 * printed nothing, or could not read the input.
 */
export class VerifierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VerifierError";
  }
}
