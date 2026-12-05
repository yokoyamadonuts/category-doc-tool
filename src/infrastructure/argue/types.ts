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
 * The result of checking the modal derivation attached to one support.
 * `checked`: the derivation passed, so in every Kripke model of the chosen system (K, T, S4, S5;
 * constant domains) the support's conclusion holds wherever its premises hold.
 * `failed`: the derivation did not pass the check (`errors` says at which step and why).
 * `unchecked`: the support has no derivation.
 * `missingPremises` are formulas the derivation uses as premises that are not premises of the support.
 */
export type DerivationResult = {
  support: string;
  status: "checked" | "failed" | "unchecked";
  errors: string[];
  missingPremises: string[];
};

/**
 * The route summary of one conclusion of the document. `reached`: the document alone reaches it.
 * `singleRoute`: it is reached and every intermediate claim on a route to it is a chokepoint.
 * `blockedBy`: when it is not reached, the claims relevant to it that are neither premises nor suppositions
 * and that no support of the document concludes (empty when reached).
 */
export type ArgueRoute = { conclusion: string; reached: boolean; singleRoute: boolean; blockedBy: string[] };

/**
 * The result of checking an argument. `document`, `withProposals`, `schemeMatches` and `derivations`
 * are null when `errors` is not empty.
 */
export type ArgueReport = {
  errors: string[];
  document:
    | (ArgueFindings & {
        unnecessaryPremises: { conclusion: string; premise: string }[];
        chokepoints: { conclusion: string; claim: string }[];
        routes: ArgueRoute[];
        unusedClaims: string[];
      })
    | null;
  withProposals:
    | (ArgueFindings & {
        alternatives: { conclusion: string; tree: ArgueTree }[];
        alternativesAtLimit: boolean;
      })
    | null;
  schemeMatches: SchemeMatchResult[] | null;
  derivations: DerivationResult[] | null;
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
