/**
 * catdoc-argue version check: the executable we run is the one that was proved.
 */
import { describe, expect, it } from "bun:test";
import { join } from "path";
import { locateArgue } from "../../../src/infrastructure/argue/locate";

const repoRoot = join(import.meta.dir, "..", "..", "..");

describe("catdoc-argue version", () => {
  it("catdoc-argue --commit が submodule の commit と同じ", () => {
    const argue = Bun.spawnSync([locateArgue(), "--commit"], {
      stdin: "ignore",
    });
    const submodule = Bun.spawnSync(["git", "-C", join(repoRoot, "vendor", "catdoc-argue"), "rev-parse", "HEAD"]);

    expect(argue.exitCode).toBe(0);
    expect(submodule.exitCode).toBe(0);
    expect(argue.stdout.toString()).toBe(submodule.stdout.toString().trim());
  });
});
