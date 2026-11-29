/**
 * catdoc-verify version check: the executable we run is the one that was proved.
 */
import { describe, expect, it } from "bun:test";
import { join } from "path";
import { locateVerifier } from "../../../src/infrastructure/verifier/locate";

const repoRoot = join(import.meta.dir, "..", "..", "..");

describe("catdoc-verify version", () => {
  it("catdoc-verify --commit が submodule の commit と同じ", () => {
    const verifier = Bun.spawnSync([locateVerifier(), "--commit"], { stdin: "ignore" });
    const submodule = Bun.spawnSync(["git", "-C", join(repoRoot, "vendor", "catdoc-verified"), "rev-parse", "HEAD"]);

    expect(verifier.exitCode).toBe(0);
    expect(submodule.exitCode).toBe(0);
    expect(verifier.stdout.toString()).toBe(submodule.stdout.toString().trim());
  });
});
