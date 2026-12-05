/**
 * Runs catdoc-argue, the proved checker of an argument's structure, as a child process.
 *
 * The argument is passed as is (JSON.stringify); catdoc-argue decides what it can read.
 */

import { runNativeJson } from "../native/runNative";
import { locateArgue } from "./locate";
import { ArgueError, type ArgueReport } from "./types";

const DEFAULT_TIMEOUT_MS = 10000;

export type RunArgueOptions = {
  /** Executable to run. Defaults to locateArgue(). */
  path?: string;
  /** Defaults to $CATDOC_ARGUE_TIMEOUT_MS, then 10000. */
  timeoutMs?: number;
};

export async function runArgue(argument: unknown, options: RunArgueOptions = {}): Promise<ArgueReport> {
  const path = options.path ?? locateArgue();
  const timeoutMs = options.timeoutMs ?? timeoutFromEnv(process.env);
  const input = new TextEncoder().encode(JSON.stringify(argument) ?? "");

  const report = await runNativeJson(input, {
    name: "catdoc-argue",
    path,
    timeoutMs,
    errorClass: ArgueError,
  });
  return report as ArgueReport;
}

function timeoutFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.CATDOC_ARGUE_TIMEOUT_MS;
  const value = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}
