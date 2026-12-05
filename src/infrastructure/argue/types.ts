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

/** The result of checking an argument. `document` and `withProposals` are null when `errors` is not empty. */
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
