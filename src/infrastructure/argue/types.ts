/**
 * Types for the catdoc-argue executable (vendor/catdoc-argue).
 *
 * The report is catdoc-argue's output as is: its findings and messages
 * are not changed on this side.
 */

/** Findings computed in both views (the document alone, and the document with the AI's proposals). */
export type ArgueFindings = {
  ungrounded: string[];
  circular: string[];
  unansweredObjections: string[];
  conclusionOnlyReplies: string[];
  reached: string[];
};

/** A tree of supports: a leaf is a claim, a node is a support whose children follow its premises. */
export type ArgueTree = { claim: string } | { support: string; from: ArgueTree[] };

/** The role of a claim in an argument. */
export type ClaimRole = "premise" | "conclusion" | "intermediate" | "supposition";

/** A role of an argument scheme. `role` is the role the matched claim must have, if any. */
export type SchemeRole = { id: string; label: string; role: ClaimRole | null };

/** An arrow of an argument scheme: its input roles → its output role, discharging `discharges`. */
export type SchemeArrow = {
  id: string;
  label: string;
  premises: string[];
  conclusion: string;
  discharges: string[];
};

/** An argument scheme (reductio, comparison, ...): a small multicategory of roles and arrows. */
export type Scheme = { id: string; name: string; description: string; roles: SchemeRole[]; arrows: SchemeArrow[] };

/**
 * The result of one match of a scheme against the argument. `valid` is true when `errors` is empty;
 * missing roles and arrows are findings, not errors.
 */
export type SchemeMatchResult = {
  id: string;
  scheme: string;
  valid: boolean;
  errors: string[];
  missingRoles: string[];
  missingArrows: string[];
  proposedArrows: string[];
};

/**
 * The result of checking an argument. `document`, `withProposals` and `schemeMatches` are null
 * when `errors` is not empty.
 */
export type ArgueReport = {
  errors: string[];
  document:
    | (ArgueFindings & {
        unnecessaryPremises: { conclusion: string; premise: string }[];
        chokepoints: { conclusion: string; claim: string }[];
      })
    | null;
  withProposals:
    | (ArgueFindings & {
        alternatives: { conclusion: string; tree: ArgueTree }[];
        alternativesAtLimit: boolean;
      })
    | null;
  schemeMatches: SchemeMatchResult[] | null;
};

/**
 * The check could not be carried out: no executable, it crashed, timed out,
 * printed nothing, or could not read the input.
 */
export class ArgueError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArgueError";
  }
}
