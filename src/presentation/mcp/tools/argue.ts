/**
 * Argument Tools
 *
 * catdoc_argue_check runs catdoc-argue, the proved checker of an argument's structure and of the
 * modal derivations attached to its supports, on the argument it is given and returns its report unchanged.
 * catdoc_argue_schemes returns the argument schemes built into catdoc-argue, unchanged.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ToolContext, ToolResult } from "../types.js";
import { createToolResult, createErrorResult } from "../types.js";
import { listSchemes, runArgue } from "../../../infrastructure/argue/runArgue.js";

const DESCRIPTION = [
  "Check the logical structure of the argument in a document (a paper, a design document or ADR, meeting minutes,",
  "a discussion log, ...) with catdoc-argue, a checker proved correct in Lean. Write the document's argument as",
  "`argument` (JSON) and get back, separately for what the document itself says (`document`) and for the document",
  "with your proposals (`withProposals`): ungrounded claims (claims of the side the document argues for that are",
  "neither premises nor suppositions and that no support concludes), circular claims (begging the question:",
  "following supports leads back to the claim), unanswered objections, replies that attack only an objection's",
  "conclusion, unnecessary premises, chokepoints (claims every route of the document to a conclusion goes",
  "through), reached conclusions, and alternative routes (support trees that reach a conclusion and use at least",
  "one proposed support). It also checks the modal predicate-logic derivations you attach to supports",
  "(`derivations`, see below). It never judges whether a premise is true.",
  "A claim is relevant to a conclusion when following supports (premise → conclusion) from it leads to the",
  "conclusion. `document.unnecessaryPremises` lists, per conclusion, only premises relevant to it that can be",
  "dropped while the conclusion is still reached. `document.unusedClaims` lists proponent premises and",
  "intermediate claims relevant to no conclusion and to no claim the objections or replies use (as premise,",
  "target or aim). `document.routes` has one entry per conclusion of the document: `reached`; `singleRoute`",
  "(reached, and every intermediate claim on a route to it, including one reached only under an open",
  "supposition, is a chokepoint); `blockedBy` (when not reached: the relevant claims that are neither premises",
  "nor suppositions and that no support concludes; empty when reached, and empty also when the cause is an",
  "undischarged supposition or a cycle).",
  "",
  "argument = {",
  '  "claims": [{"id", "text", "role": "premise|conclusion|intermediate|supposition",',
  '              "side": "proponent|opponent", "speaker": "name of who said it (optional, not used by the check)",',
  '              "origin": {"kind": "document", "location": "§2 ¶3"} | {"kind": "proposed", "reason": "..."},',
  '              "formula": "S-expression of the claim (optional; needed by derivations)"}],',
  '  "supports": [{"id", "premises": [claim ids, in order], "conclusion": claim id,',
  '                "discharges": [supposition ids this support discharges, optional], "origin",',
  '                "derivation": derivation tree (optional, see below)}],',
  '  "objections": [{"id", "premises": [claim ids], "target": {"kind": "claim|support", "id"},',
  '                  "conceded": false (optional), "origin"}]  (optional),',
  '  "replies": [{"id", "premises": [claim ids], "objection": objection id,',
  '               "aim": {"kind": "premise", "claim": a premise of the objection} | {"kind": "link"} | {"kind": "conclusion"},',
  '               "origin"}]  (optional),',
  '  "limit": 1..100, how many alternative routes to return (optional, default 20),',
  '  "system": "K" | "T" | "S4" | "S5", the modal system of the derivations (optional, default "S5"),',
  '  "schemeMatches": [{"id", "scheme": scheme id, "roles": {role id: claim id, ...},',
  '                     "arrows": {arrow id: support tree, ...}}]  (optional)',
  "}",
  "",
  "Scheme matches: to say that a part of the document has the form of an argument scheme (a reductio, a choice",
  "by comparison as in an ADR, a causal claim, ...), first call catdoc_argue_schemes to see the schemes, their",
  "roles and their arrows. Then map each role you find to a claim (`roles`) and each arrow you find to a tree of",
  "supports (`arrows`): a leaf is {\"claim\": id}, a node is {\"from\": [trees, one per premise, in order], \"support\": id}.",
  "The tree of an arrow ends at the claim of its output role, its leaves are the claims of its input roles (and",
  "premises or suppositions of the document), and a supposition it does not take as an input must be discharged",
  "inside it. A tree that is just a leaf maps an arrow whose input and output roles go to the same claim.",
  "Map only what the document has: a role or an arrow you leave out is reported back as missing",
  "(`missingRoles`, `missingArrows`), not as an error. To map an arrow, map its input and output roles. Each",
  "result in `schemeMatches` has `valid` (no errors), `errors`, `missingRoles`, `missingArrows` and",
  "`proposedArrows` (arrows whose tree uses a proposed support). This says where the scheme is matched and",
  "where it is missing; it does not judge whether the document's claims are true.",
  "",
  "Derivations: to check that a support's premises entail its conclusion, give each premise and the conclusion",
  "claim a `formula` and attach a `derivation` to the support. Formulas are S-expressions: (P a b) or P (an atom;",
  "arguments are names), bot, (not A), (and A B), (or A B), (imp A B), (forall x A), (exists x A), (box A), (dia A).",
  "These words are reserved; a name bound by forall/exists is a variable, any other name a constant. Formulas",
  "match up to renaming bound variables. A derivation is a labelled natural-deduction tree. Each step is",
  '{"rule", "world": w, "formula": A} (A holds at world w) or {"rule", "rel": [w, v]} (v is accessible from w),',
  'with "from": [premise steps, in the order below] and, as the rule needs, "label" (of a hyp), "discharges"',
  '[labels of hyps closed here], "fresh" (eigenvariable or new world), "term" (instance name). "@" is the actual',
  "world: the claims' formulas hold at @. Rules (premises → conclusion; [h: ...] is discharged):",
  "  hyp: leaf, needs label. premise: leaf @ : A, A must be the formula of one of the support's premises.",
  "  botE: w:bot → any. andI: w:A, w:B → w:(and A B). andE1/andE2: w:(and A B) → w:A / w:B.",
  "  orI1/orI2: w:A / w:B → w:(or A B). orE: w:(or A B), [h1: w:A] J, [h2: w:B] J → J.",
  "  impI: [h: w:A] w:B → w:(imp A B). impE: w:(imp A B), w:A → w:B. raa: [h: w:(not A)] v:bot → w:A.",
  "  forallI (fresh a): w:A[a/x] → w:(forall x A). forallE (term t): w:(forall x A) → w:A[t/x].",
  "  existsI (term t): w:A[t/x] → w:(exists x A). existsE (fresh a): w:(exists x A), [h: w:A[a/x]] J → J.",
  "  boxI (fresh v): [h: R w v] v:A → w:(box A). boxE: w:(box A), R w v → v:A.",
  "  diaI: v:A, R w v → w:(dia A). diaE (fresh v): w:(dia A), [h1: R w v, h2: v:A] J → J.",
  "  refl: → R w w (T, S4, S5). trans: R w v, R v u → R w u (S4, S5). sym: R w v → R v w (S5 only).",
  "A fresh name must not occur in the quantified formula, the conclusion, open hyps or premise leaves; a fresh",
  "world must differ from @, w, the conclusion's world and the worlds of open hyps. `derivations` has one result",
  "per support: \"checked\" means the derivation passed, so in every Kripke model of the system (constant domain)",
  "the conclusion holds wherever the premises hold (proved in Lean); \"failed\" means this derivation did not pass",
  "the check (`errors` names the step, e.g. \"Step 0.1.1 (sym): rule 'sym' is not available in S4\"), and",
  "`missingPremises` lists premise leaves that are not premises of the support (unstated premises to add);",
  "\"unchecked\" means no derivation. A formula that cannot be read fails only that support.",
  "",
  "Rules: everything written in the document has origin.kind \"document\" and a non-empty location (such as the",
  "section and paragraph, or the time of a remark); anything you add (an unstated premise, a support the",
  "document does not give) has origin.kind \"proposed\" and a reason. Something from the document must not refer",
  "to a proposed claim or support. A support has at least one premise. side is \"proponent\" for the position the",
  "document argues for and \"opponent\" for the position against it; objection premises are opponent claims.",
  "Suppositions are what the document assumes without asserting (the assumption of a reductio, a case of a",
  "dilemma, the setup of a thought experiment or scenario); the support that discharges one (e.g. the step",
  "concluding not-A) lists it in discharges. A reply that attacks a premise names one of the objection's premises.",
  "At most 16 suppositions. If the input breaks these rules, `errors` lists the problems and the other fields are",
  "null.",
].join("\n");

async function check(argument: unknown): Promise<ToolResult> {
  try {
    return createToolResult(await runArgue(argument));
  } catch (error) {
    return createErrorResult((error as Error).message);
  }
}

const SCHEMES_DESCRIPTION = [
  "List the argument schemes built into catdoc-argue (reductio, cases, counterexample, causal, abduction,",
  "analogy, comparison). Each scheme has roles (with the role the matched claim must have, such as",
  "\"supposition\", or null) and arrows (input roles → output role, and the roles it discharges). Use the IDs",
  "in `schemeMatches` of catdoc_argue_check.",
].join("\n");

async function schemes(): Promise<ToolResult> {
  try {
    return createToolResult({ schemes: await listSchemes() });
  } catch (error) {
    return createErrorResult((error as Error).message);
  }
}

export function registerArgueTools(server: McpServer, _context: ToolContext): void {
  server.tool(
    "catdoc_argue_check",
    DESCRIPTION,
    {
      argument: z
        .record(z.string(), z.unknown())
        .describe("The argument of the document: claims, supports, objections, replies (see the tool description)"),
    },
    async (params) => check(params.argument)
  );

  server.tool("catdoc_argue_schemes", SCHEMES_DESCRIPTION, {}, async () => schemes());
}
