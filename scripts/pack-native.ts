/**
 * Copies the catdoc-verify executables built by CI into native/, ready for `npm pack`.
 *
 * Usage: bun scripts/pack-native.ts <dir> [--allow-partial]
 *
 * <dir> holds catdoc-verify-darwin-arm64 and catdoc-verify-linux-x64.
 * Both must be there; a missing one is an error, unless --allow-partial is given
 * (for a local trial with the executable of one platform only). The CI `package`
 * job never passes --allow-partial.
 *
 * Each executable gets mode 755 (artifacts lose the executable bit). The ones that
 * can run on this host (same platform and arch) are run with --commit, and the
 * commit must equal that of the submodule vendor/catdoc-verified. The others are
 * skipped with a message; the CI job of their own platform checks them.
 * Exits non-zero on a missing file or a mismatch.
 */

import { chmodSync, copyFileSync, existsSync, mkdirSync } from "fs";
import { join, resolve } from "path";

const PLATFORMS = ["darwin-arm64", "linux-x64"];
const root = resolve(import.meta.dir, "..");

function fail(message: string): never {
  console.error(`pack-native: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const allowPartial = args.includes("--allow-partial");
const dirs = args.filter((arg) => !arg.startsWith("--"));
if (dirs.length !== 1) {
  fail("usage: bun scripts/pack-native.ts <dir> [--allow-partial]");
}
const source = resolve(dirs[0]);

const expected = Bun.spawnSync(["git", "-C", join(root, "vendor", "catdoc-verified"), "rev-parse", "HEAD"]);
if (expected.exitCode !== 0) {
  fail("cannot read the commit of vendor/catdoc-verified (is the submodule checked out?)");
}
const submoduleCommit = expected.stdout.toString().trim();

const target = join(root, "native");
mkdirSync(target, { recursive: true });

const here = `${process.platform}-${process.arch}`;
let copied = 0;
let failed = false;

for (const platform of PLATFORMS) {
  const name = `catdoc-verify-${platform}`;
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
  copied += 1;

  if (platform !== here) {
    console.log(`copied ${name} (not runnable on ${here}: --commit is not checked here)`);
    continue;
  }
  const run = Bun.spawnSync([to, "--commit"]);
  const commit = run.stdout.toString().trim();
  if (run.exitCode !== 0 || commit !== submoduleCommit) {
    console.error(`pack-native: ${name} reports "${commit}", the submodule is at ${submoduleCommit}`);
    failed = true;
    continue;
  }
  console.log(`copied ${name} (--commit matches ${submoduleCommit})`);
}

if (failed) process.exit(1);
if (copied === 0) fail("nothing was copied");
