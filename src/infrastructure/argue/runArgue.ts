/**
 * Runs catdoc-argue, the proved checker of an argument's structure, as a child process.
 *
 * The argument is passed as is (JSON.stringify); catdoc-argue decides what it can read.
 */

import { runNativeJson } from "../native/runNative";
import { locateArgue } from "./locate";
import { ArgueError, type ArgueReport, type Scheme } from "./types";

const DEFAULT_TIMEOUT_MS = 10000;

export type RunArgueOptions = {
  /** Executable to run. Defaults to locateArgue(). */
  path?: string;
  /** Defaults to $CATDOC_ARGUE_TIMEOUT_MS, then 10000. */
  timeoutMs?: number;
};

export async function runArgue(argument: unknown, options: RunArgueOptions = {}): Promise<ArgueReport> {
  return (await run(argument, options)) as ArgueReport;
}

/** The argument schemes built into catdoc-argue, in its order (`{"request":"schemes"}`). */
export async function listSchemes(options: RunArgueOptions = {}): Promise<Scheme[]> {
  const result = (await run({ request: "schemes" }, options)) as { schemes: Scheme[] };
  return result.schemes;
}

async function run(request: unknown, options: RunArgueOptions): Promise<unknown> {
  const path = options.path ?? locateArgue();
  const timeoutMs = options.timeoutMs ?? timeoutFromEnv(process.env);
  const input = new TextEncoder().encode(JSON.stringify(request) ?? "");

  return runNativeJson(input, {
    name: "catdoc-argue",
    path,
    timeoutMs,
    errorClass: ArgueError,
  });
}

function timeoutFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.CATDOC_ARGUE_TIMEOUT_MS;
  const value = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}
