/**
 * Runs a proved native executable (catdoc-verify, catdoc-argue) as a child process.
 *
 * The input goes to stdin and the JSON result is read from stdout, both at the same
 * time so that a large input cannot fill the pipes and deadlock. The result is
 * returned exactly as the executable wrote it.
 */

export type NativeOptions = {
  /** Executable name used in messages, e.g. "catdoc-verify". */
  name: string;
  /** Path of the executable to run. */
  path: string;
  timeoutMs: number;
  /** Error class thrown for every failure. */
  errorClass: new (message: string) => Error;
};

type Finished = {
  exitCode: number | null;
  signalCode: string | null;
  stdout: string;
  stderr: string;
};

type NativeProcess = Bun.Subprocess<"pipe", "pipe", "pipe">;

export async function runNativeJson(input: Uint8Array, options: NativeOptions): Promise<object> {
  const finished = await communicate(input, options);
  return readOutput(finished, options);
}

/** "catdoc-verify" → "CATDOC_VERIFY_PATH". */
function pathVariable(name: string): string {
  return `${name.replace(/-/g, "_").toUpperCase()}_PATH`;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function spawnNative({ name, path, errorClass }: NativeOptions): NativeProcess {
  try {
    return Bun.spawn([path], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  } catch (error) {
    throw new errorClass(
      `failed to start ${name} at ${path}: ${describe(error)}` +
        " (the bundled executables run on macOS arm64 and Linux x64 with glibc 2.36 or later;" +
        ` elsewhere, such as musl Linux, set ${pathVariable(name)} to a ${name} built for the system)`
    );
  }
}

async function writeInput(proc: NativeProcess, input: Uint8Array): Promise<void> {
  try {
    proc.stdin.write(input);
    await proc.stdin.end();
  } catch {
    // A child that dies before reading all of stdin breaks the pipe.
    // Its exit code and stdout decide the outcome, so the write error is not reported.
  }
}

async function stopNative(proc: NativeProcess): Promise<void> {
  // SIGKILL, not SIGTERM: a child that traps or ignores SIGTERM would keep `exited` pending forever.
  proc.kill("SIGKILL");
  // Wait until the child is reaped so that no process is left behind.
  await proc.exited;
}

async function communicate(input: Uint8Array, options: NativeOptions): Promise<Finished> {
  const { name, path, timeoutMs, errorClass } = options;
  const proc = spawnNative(options);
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
      await stopNative(proc);
      throw new errorClass(`${name} timed out after ${timeoutMs} ms`);
    }
    const [, stdout, stderr] = outcome;
    return { exitCode: proc.exitCode, signalCode: proc.signalCode, stdout, stderr };
  } catch (error) {
    if (error instanceof errorClass) throw error;
    await stopNative(proc);
    throw new errorClass(`failed to talk to ${name} at ${path}: ${describe(error)}`);
  } finally {
    clearTimeout(timer);
  }
}

function readOutput({ exitCode, signalCode, stdout, stderr }: Finished, options: NativeOptions): object {
  const { name, errorClass } = options;
  if (exitCode !== 0) {
    const how = exitCode === null ? `was killed by ${signalCode}` : `exited with code ${exitCode}`;
    const detail = stderr.trim();
    throw new errorClass(`${name} ${how}${detail ? `: ${detail}` : ""}`);
  }
  if (stdout.length === 0) {
    throw new errorClass(`${name} produced no output`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (error) {
    throw new errorClass(`${name} printed output that is not JSON: ${describe(error)}`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new errorClass(`${name} printed JSON that is neither a report nor an error`);
  }
  if ("error" in parsed) {
    throw new errorClass(`${name} could not read the input: ${String(parsed.error)}`);
  }
  return parsed;
}
