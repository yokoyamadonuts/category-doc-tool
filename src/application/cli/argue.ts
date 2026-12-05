/**
 * CLI argue command: checks the structure of an argument written as JSON, and the modal derivations attached to its supports.
 *
 * The check is done by the proved checker catdoc-argue. Its findings and messages
 * are printed as they are: nothing is added, reworded, reordered or dropped.
 */

import { readFile } from "fs/promises";

import { listSchemes, runArgue } from "../../infrastructure/argue/runArgue";
import {
  ArgueError,
  type ArgueFindings,
  type ArgueReport,
  type ArgueRoute,
  type ArgueTree,
  type DerivationResult,
  type Scheme,
  type SchemeArrow,
  type SchemeMatchResult,
} from "../../infrastructure/argue/types";

/** The argument schemes built into catdoc-argue. Throws ArgueError when they cannot be listed. */
export async function argueSchemes(): Promise<Scheme[]> {
  return listSchemes();
}

/**
 * Reads the argument from a JSON file and checks it.
 * Throws ArgueError when the file cannot be read or the check cannot be carried out.
 */
export async function argueFile(path: string): Promise<ArgueReport> {
  let argument: unknown;
  try {
    argument = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new ArgueError(`could not read ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
  return runArgue(argument);
}

const NONE = "(なし)";

function list(items: string[]): string {
  return items.length === 0 ? NONE : items.join(", ");
}

/** A tree as `support(child, child)`; a leaf is its claim. */
function formatTree(tree: ArgueTree): string {
  return "claim" in tree ? tree.claim : `${tree.support}(${tree.from.map(formatTree).join(", ")})`;
}

function commonLines(findings: ArgueFindings): string[] {
  return [
    `  根拠のない主張: ${list(findings.ungrounded)}`,
    `  論点先取: ${list(findings.circular)}`,
    `  応答のない反論: ${list(findings.unansweredObjections)}`,
    `  結論だけを攻める応答: ${list(findings.conclusionOnlyReplies)}`,
  ];
}

type DocumentFindings = NonNullable<ArgueReport["document"]>;

function routeLine(route: ArgueRoute): string {
  if (route.reached) return `    ${route.conclusion}: 届く`;
  const reason =
    route.blockedBy.length === 0
      ? "道をふさいでいる主張はない。仮定の解消か循環を確かめる"
      : `道をふさいでいる主張: ${route.blockedBy.join(", ")}`;
  return `    ${route.conclusion}: 届かない(${reason})`;
}

/** The conclusions' routes, one line each. */
function routeLines(routes: ArgueRoute[]): string[] {
  return routes.length === 0 ? [`  経路: ${NONE}`] : ["  経路:", ...routes.map(routeLine)];
}

/**
 * Chokepoints. For a conclusion with a single route (catdoc-argue's `singleRoute`), one item says so
 * with the number of its chokepoints, instead of listing them.
 */
function chokepointItems(document: DocumentFindings): string[] {
  const single = document.routes.filter((r) => r.singleRoute).map((r) => r.conclusion);
  const count = (c: string) => document.chokepoints.filter((x) => x.conclusion === c).length;
  return [
    ...single.map((c) => `${c}: 経路は1本(中間の主張 ${count(c)} 個をすべて通る)`),
    ...document.chokepoints.filter((x) => !single.includes(x.conclusion)).map((x) => `${x.claim}(結論 ${x.conclusion})`),
  ];
}

function documentLines(document: DocumentFindings): string[] {
  return [
    "資料に書かれたものだけ",
    ...routeLines(document.routes),
    ...commonLines(document),
    `  要らない前提: ${list(document.unnecessaryPremises.map((u) => `${u.premise}(結論 ${u.conclusion})`))}`,
    `  どこにも使われない主張: ${list(document.unusedClaims)}`,
    `  すべての経路が通る主張: ${list(chokepointItems(document))}`,
    `  届く結論: ${list(document.reached)}`,
  ];
}

function proposalLines(withProposals: NonNullable<ArgueReport["withProposals"]>): string[] {
  const routes = withProposals.alternatives.map((a) => `    ${a.conclusion}: ${formatTree(a.tree)}`);
  const atLimit = withProposals.alternativesAtLimit ? "(上限に達したので、ほかにもあるかもしれない)" : "";
  return [
    "AI の提案を含めると",
    ...commonLines(withProposals),
    `  届く結論: ${list(withProposals.reached)}`,
    routes.length === 0 ? `  提案を使う別の経路: ${NONE}` : `  提案を使う別の経路${atLimit}:`,
    ...routes,
  ];
}

function matchLines(match: SchemeMatchResult, names: Map<string, string>): string[] {
  const name = names.get(match.scheme);
  const status = match.valid ? "" : `、誤り ${match.errors.length}`;
  return [
    `  ${match.id}: ${name === undefined ? match.scheme : `${name}(${match.scheme})`}${status}`,
    `    欠けている役割: ${list(match.missingRoles)}`,
    `    欠けている射: ${list(match.missingArrows)}`,
    `    提案を使う射: ${list(match.proposedArrows)}`,
    ...match.errors.map((e) => `    誤り: ${e}`),
  ];
}

function schemeMatchLines(matches: SchemeMatchResult[], schemes: Scheme[]): string[] {
  const names = new Map(schemes.map((s) => [s.id, s.name]));
  return ["論証の型との照らし合わせ", ...matches.flatMap((m) => matchLines(m, names))];
}

function derivationLines(result: DerivationResult): string[] {
  if (result.status === "checked") return [`  ${result.support}: 検査済み`];
  return [
    `  ${result.support}: 通らなかった`,
    ...(result.missingPremises.length === 0 ? [] : [`    書かれていない前提の候補: ${list(result.missingPremises)}`]),
    ...result.errors.map((e) => `    誤り: ${e}`),
  ];
}

/**
 * The section on the supports' derivations: each checked or failed support,
 * then only the number of supports without a derivation.
 */
function derivationSectionLines(derivations: DerivationResult[]): string[] {
  const unchecked = derivations.filter((d) => d.status === "unchecked").length;
  return [
    "導出の検査",
    ...derivations.filter((d) => d.status !== "unchecked").flatMap(derivationLines),
    ...(unchecked === 0 ? [] : [`  導出のない支え: ${unchecked}`]),
  ];
}

/**
 * The report as text for people. With errors, only the errors (one per line);
 * otherwise the findings for the document alone (first the route of each conclusion), then with the AI's proposals,
 * then (when the argument has scheme matches) the matches against argument schemes,
 * then (when some support has a derivation) the check of the derivations.
 * `schemes` gives the names of the schemes; without it, a scheme is shown by its ID.
 * A derivation that did not pass is reported as such; nothing here says that an inference is invalid.
 */
export function formatArgueReport(report: ArgueReport, schemes: Scheme[] = []): string {
  if (report.errors.length > 0 || report.document === null || report.withProposals === null) {
    return [`入力の誤り(${report.errors.length})`, ...report.errors.map((e) => `  ${e}`)].join("\n");
  }
  const matches = report.schemeMatches ?? [];
  const derivations = report.derivations ?? [];
  const hasDerivation = derivations.some((d) => d.status !== "unchecked");
  return [
    ...documentLines(report.document),
    "",
    ...proposalLines(report.withProposals),
    ...(matches.length === 0 ? [] : ["", ...schemeMatchLines(matches, schemes)]),
    ...(hasDerivation ? ["", ...derivationSectionLines(derivations)] : []),
  ].join("\n");
}

function formatArrow(arrow: SchemeArrow): string {
  const discharges = arrow.discharges.length === 0 ? "" : ` / ${arrow.discharges.join(", ")}`;
  return `${arrow.id}: ${arrow.premises.join(", ")} → ${arrow.conclusion}${discharges}(${arrow.label})`;
}

/** The argument schemes as text for people: name, description, roles and arrows of each. */
export function formatSchemes(schemes: Scheme[]): string {
  return schemes
    .map((s) =>
      [
        `${s.name}(${s.id})`,
        `  ${s.description}`,
        "  役割:",
        ...s.roles.map((r) => `    ${r.id}${r.role === null ? "" : `[${r.role}]`}: ${r.label}`),
        "  射:",
        ...s.arrows.map((a) => `    ${formatArrow(a)}`),
      ].join("\n")
    )
    .join("\n\n");
}
