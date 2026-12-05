/**
 * Puts the catdoc-verify and catdoc-argue executables built by CI into native/,
 * ready for `npm pack`, or checks that native/ is ready.
 *
 * Usage:
 *   bun scripts/pack-native.ts <dir> [--allow-partial]
 *   bun scripts/pack-native.ts --check
 *
 * Copy mode: <dir> holds <name>-darwin-arm64 and <name>-linux-x64 for both names
 * (catdoc-verify, catdoc-argue). native/ is emptied first, so that nothing stale is
 * left in it. All four executables must be there; a missing one is an error, unless
 * --allow-partial is given (for a local trial with the executables of one platform
 * only). The CI `package` job never passes --allow-partial.
 *
 * Each executable gets mode 755 (artifacts lose the executable bit). The ones that
 * can run on this host (same platform and arch) are run with --commit, and the
 * commit must equal that of its submodule (vendor/catdoc-verified for catdoc-verify,
 * vendor/catdoc-argue for catdoc-argue); a copied file
 * whose commit does not match is deleted again. The others are skipped with a
 * message; the CI job of their own platform checks them.
 *
 * Check mode (`prepublishOnly`): copies nothing. Fails unless native/ holds all four
 * executables with mode 755, and the ones that run on this host report the
 * commit of their submodule.
 *
 * Exits non-zero on a missing file, a wrong mode or a mismatch.
 */

import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "fs";
import { join, resolve } from "path";

const PLATFORMS = ["darwin-arm64", "linux-x64"];
/** Each executable and the submodule whose commit it must report. */
const EXECUTABLES = [
  { name: "catdoc-verify", submodule: "catdoc-verified" },
  { name: "catdoc-argue", submodule: "catdoc-argue" },
];
const root = resolve(import.meta.dir, "..");
const target = join(root, "native");
const here = `${process.platform}-${process.arch}`;

function fail(message: string): never {
  console.error(`pack-native: ${message}`);
  process.exit(1);
}

function submoduleCommit(submodule: string): string {
  const run = Bun.spawnSync(["git", "-C", join(root, "vendor", submodule), "rev-parse", "HEAD"]);
  if (run.exitCode !== 0) {
    fail(`cannot read the commit of vendor/${submodule} (is the submodule checked out?)`);
  }
  return run.stdout.toString().trim();
}

/** null when the executable reports `expected`, otherwise what is wrong. */
function commitMismatch(path: string, expected: string): string | null {
  const run = Bun.spawnSync([path, "--commit"]);
  const commit = run.stdout.toString().trim();
  if (run.exitCode === 0 && commit === expected) return null;
  return `reports "${commit}", the submodule is at ${expected}`;
}

function copyAll(source: string, allowPartial: boolean): void {
  if (!existsSync(source) || !statSync(source).isDirectory()) fail(`${source} is not a directory`);
  const expected = new Map(EXECUTABLES.map((e) => [e.name, submoduleCommit(e.submodule)]));
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  let copied = 0;
  let failed = false;
  for (const [executable, platform] of EXECUTABLES.flatMap((e) => PLATFORMS.map((p) => [e.name, p] as const))) {
    const commit = expected.get(executable)!;
    const name = `${executable}-${platform}`;
    const from = join(source, name);
    if (!existsSync(from)) {
      if (allowPartial) {
        console.log(`skip ${name}: not in ${source}`);
        continue;
      }
      console.error(`pack-native: ${name} is missing in ${source}`);
      failed = true;
      continue;
    }

    const to = join(target, name);
    copyFileSync(from, to);
    chmodSync(to, 0o755);

    if (platform !== here) {
      copied += 1;
      console.log(`copied ${name} (not runnable on ${here}: --commit is not checked here)`);
      continue;
    }
    const mismatch = commitMismatch(to, commit);
    if (mismatch) {
      rmSync(to, { force: true });
      console.error(`pack-native: ${name} ${mismatch}; removed it from native/`);
      failed = true;
      continue;
    }
    copied += 1;
    console.log(`copied ${name} (--commit matches ${commit})`);
  }

  if (failed) process.exit(1);
  if (copied === 0) fail("nothing was copied");
}

function checkAll(): void {
  let failed = false;
  for (const { name: executable, submodule } of EXECUTABLES) {
    if (checkExecutable(executable, submoduleCommit(submodule))) failed = true;
  }
  if (failed) {
    fail(
      "native/ is not ready to publish. Publish the .tgz of the CI `package` job, " +
        "or run `bun scripts/pack-native.ts <dir>` with all four executables first."
    );
  }
}

/** Checks native/<executable>-<platform> for every platform. Returns true when one is not ready. */
function checkExecutable(executable: string, expected: string): boolean {
  let failed = false;
  for (const platform of PLATFORMS) {
    const name = `${executable}-${platform}`;
    const path = join(target, name);
    if (!existsSync(path) || !statSync(path).isFile()) {
      console.error(`pack-native: native/${name} is missing`);
      failed = true;
      continue;
    }
    const mode = statSync(path).mode & 0o777;
    if (mode !== 0o755) {
      console.error(`pack-native: native/${name} has mode ${mode.toString(8)}, expected 755`);
      failed = true;
      continue;
    }
    if (platform !== here) {
      console.log(`ok native/${name} (not runnable on ${here}: --commit is not checked here)`);
      continue;
    }
    const mismatch = commitMismatch(path, expected);
    if (mismatch) {
      console.error(`pack-native: native/${name} ${mismatch}`);
      failed = true;
      continue;
    }
    console.log(`ok native/${name} (--commit matches ${expected})`);
  }
  return failed;
}

const args = process.argv.slice(2);
const usage = "usage: bun scripts/pack-native.ts <dir> [--allow-partial] | bun scripts/pack-native.ts --check";
const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--check" && arg !== "--allow-partial");
if (unknown.length > 0) fail(usage);
const dirs = args.filter((arg) => !arg.startsWith("--"));

if (args.includes("--check")) {
  if (args.length !== 1) fail(usage);
  checkAll();
} else {
  if (dirs.length !== 1) fail(usage);
  copyAll(resolve(dirs[0]), args.includes("--allow-partial"));
}
