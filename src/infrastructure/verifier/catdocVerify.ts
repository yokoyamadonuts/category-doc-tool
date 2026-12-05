/**
 * Runs the proved verifier catdoc-verify as a child process.
 *
 * The input JSON goes to stdin and the report is read from stdout
 * (src/infrastructure/native/runNative.ts). The report is returned exactly
 * as catdoc-verify wrote it.
 */

import type { CategoryConfig } from "../parsers/YamlParser";
import { runNativeJson } from "../native/runNative";
import { toVerifierInput } from "./input";
import { locateVerifier } from "./locate";
import { VerifierError, type VerificationReport } from "./types";

const DEFAULT_TIMEOUT_MS = 10000;

export type RunVerifierOptions = {
  /** Executable to run. Defaults to locateVerifier(). */
  path?: string;
  /** Defaults to $CATDOC_VERIFY_TIMEOUT_MS, then 10000. */
  timeoutMs?: number;
};

export async function runVerifier(
  config: CategoryConfig,
  options: RunVerifierOptions = {}
): Promise<VerificationReport> {
  const path = options.path ?? locateVerifier();
  const timeoutMs = options.timeoutMs ?? timeoutFromEnv(process.env);
  const input = new TextEncoder().encode(JSON.stringify(toVerifierInput(config)));

  const report = await runNativeJson(input, {
    name: "catdoc-verify",
    path,
    timeoutMs,
    errorClass: VerifierError,
  });
  return report as VerificationReport;
}

function timeoutFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.CATDOC_VERIFY_TIMEOUT_MS;
  const value = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}
