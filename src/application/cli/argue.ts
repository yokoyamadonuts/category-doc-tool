/**
 * CLI argue command: checks the structure of an argument written as JSON.
 *
 * The check is done by the proved checker catdoc-argue. Its findings and messages
 * are printed as they are: nothing is added, reworded, reordered or dropped.
 */

import { readFile } from "fs/promises";

import { runArgue } from "../../infrastructure/argue/runArgue";
import { ArgueError, type ArgueFindings, type ArgueReport, type ArgueTree } from "../../infrastructure/argue/types";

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

function documentLines(document: NonNullable<ArgueReport["document"]>): string[] {
  return [
    "資料に書かれたものだけ",
    ...commonLines(document),
    `  要らない前提: ${list(document.unnecessaryPremises.map((u) => `${u.premise}(結論 ${u.conclusion})`))}`,
    `  すべての経路が通る主張: ${list(document.chokepoints.map((c) => `${c.claim}(結論 ${c.conclusion})`))}`,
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

/**
 * The report as text for people. With errors, only the errors (one per line);
 * otherwise the findings for the document alone, then with the AI's proposals.
 * This is a check of structure only: it says nothing about whether an inference is valid.
 */
export function formatArgueReport(report: ArgueReport): string {
  if (report.errors.length > 0 || report.document === null || report.withProposals === null) {
    return [`入力の誤り(${report.errors.length})`, ...report.errors.map((e) => `  ${e}`)].join("\n");
  }
  return [...documentLines(report.document), "", ...proposalLines(report.withProposals)].join("\n");
}
