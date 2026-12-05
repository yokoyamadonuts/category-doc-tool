/**
 * Argument Tools
 *
 * catdoc_argue_check runs catdoc-argue, the proved checker of an argument's structure,
 * on the argument it is given and returns its report unchanged.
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
  "one proposed support). This is a check of structure only: it does not judge whether an inference is valid or",
  "a premise true.",
  "",
  "argument = {",
  '  "claims": [{"id", "text", "role": "premise|conclusion|intermediate|supposition",',
  '              "side": "proponent|opponent", "speaker": "name of who said it (optional, not used by the check)",',
  '              "origin": {"kind": "document", "location": "§2 ¶3"} | {"kind": "proposed", "reason": "..."}}],',
  '  "supports": [{"id", "premises": [claim ids, in order], "conclusion": claim id,',
  '                "discharges": [supposition ids this support discharges, optional], "origin"}],',
  '  "objections": [{"id", "premises": [claim ids], "target": {"kind": "claim|support", "id"},',
  '                  "conceded": false (optional), "origin"}]  (optional),',
  '  "replies": [{"id", "premises": [claim ids], "objection": objection id,',
  '               "aim": {"kind": "premise", "claim": a premise of the objection} | {"kind": "link"} | {"kind": "conclusion"},',
  '               "origin"}]  (optional),',
  '  "limit": 1..100, how many alternative routes to return (optional, default 20),',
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
