/**
 * Runs the proved verifier catdoc-verify as a child process.
 *
 * The input JSON goes to stdin and the report is read from stdout, both at
 * the same time so that a large input cannot fill the pipes and deadlock.
 * The report is returned exactly as catdoc-verify wrote it.
 */

import type { CategoryConfig } from "../parsers/YamlParser";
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

type Finished = {
  exitCode: number | null;
  signalCode: string | null;
  stdout: string;
  stderr: string;
};

type VerifierProcess = Bun.Subprocess<"pipe", "pipe", "pipe">;

export async function runVerifier(
  config: CategoryConfig,
  options: RunVerifierOptions = {}
): Promise<VerificationReport> {
  const path = options.path ?? locateVerifier();
  const timeoutMs = options.timeoutMs ?? timeoutFromEnv(process.env);
  const input = new TextEncoder().encode(JSON.stringify(toVerifierInput(config)));

  const finished = await communicate(path, input, timeoutMs);
  return readReport(finished);
}

function timeoutFromEnv(env: NodeJS.ProcessEnv): number {
  const raw = env.CATDOC_VERIFY_TIMEOUT_MS;
  const value = raw === undefined || raw.trim() === "" ? Number.NaN : Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_TIMEOUT_MS;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function spawnVerifier(path: string): VerifierProcess {
  try {
    return Bun.spawn([path], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  } catch (error) {
    throw new VerifierError(
      `failed to start catdoc-verify at ${path}: ${describe(error)}` +
        " (the bundled executables run on macOS arm64 and Linux x64 with glibc 2.36 or later;" +
        " elsewhere, such as musl Linux, set CATDOC_VERIFY_PATH to a catdoc-verify built for the system)"
    );
  }
}

async function writeInput(proc: VerifierProcess, input: Uint8Array): Promise<void> {
  try {
    proc.stdin.write(input);
    await proc.stdin.end();
  } catch {
    // A verifier that dies before reading all of stdin breaks the pipe.
    // Its exit code and stdout decide the outcome, so the write error is not reported.
  }
}

async function stopVerifier(proc: VerifierProcess): Promise<void> {
  // SIGKILL, not SIGTERM: a child that traps or ignores SIGTERM would keep `exited` pending forever.
  proc.kill("SIGKILL");
  // Wait until the child is reaped so that no process is left behind.
  await proc.exited;
}

async function communicate(path: string, input: Uint8Array, timeoutMs: number): Promise<Finished> {
  const proc = spawnVerifier(path);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  const finished = Promise.all([
    writeInput(proc, input),
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  // After a timeout nobody awaits `finished`; keep a late rejection from going unhandled.
  finished.catch(() => {});

  try {
    const outcome = await Promise.race([finished, timedOut]);
    if (outcome === "timeout") {
      await stopVerifier(proc);
      throw new VerifierError(`catdoc-verify timed out after ${timeoutMs} ms`);
    }
    const [, stdout, stderr] = outcome;
    return { exitCode: proc.exitCode, signalCode: proc.signalCode, stdout, stderr };
  } catch (error) {
    if (error instanceof VerifierError) throw error;
    await stopVerifier(proc);
    throw new VerifierError(`failed to talk to catdoc-verify at ${path}: ${describe(error)}`);
  } finally {
    clearTimeout(timer);
  }
}

function readReport({ exitCode, signalCode, stdout, stderr }: Finished): VerificationReport {
  if (exitCode !== 0) {
    const how = exitCode === null ? `was killed by ${signalCode}` : `exited with code ${exitCode}`;
    const detail = stderr.trim();
    throw new VerifierError(`catdoc-verify ${how}${detail ? `: ${detail}` : ""}`);
  }
  if (stdout.length === 0) {
    throw new VerifierError("catdoc-verify produced no output");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (error) {
    throw new VerifierError(`catdoc-verify printed output that is not JSON: ${describe(error)}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new VerifierError("catdoc-verify printed JSON that is neither a report nor an error");
  }
  if ("error" in parsed) {
    throw new VerifierError(`catdoc-verify could not read the input: ${String(parsed.error)}`);
  }
  return parsed as VerificationReport;
}
