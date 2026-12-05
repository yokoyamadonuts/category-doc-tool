/**
 * catdoc-argue locator tests
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { locateArgue } from "../../../src/infrastructure/argue/locate";
import { ArgueError } from "../../../src/infrastructure/argue/types";

function touch(path: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "#!/bin/sh\n", { mode: 0o755 });
}

describe("locateArgue", () => {
  let root: string;
  let nativePath: string;
  let vendorPath: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "catdoc-argue-locate-"));
    nativePath = join(root, "native", "catdoc-argue-darwin-arm64");
    vendorPath = join(root, "vendor", "catdoc-argue", "build", "bin", "catdoc-argue");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("CATDOC_ARGUE_PATH があればそれ", () => {
    touch(nativePath);
    touch(vendorPath);

    const path = locateArgue({ CATDOC_ARGUE_PATH: "/opt/bin/catdoc-argue" }, "darwin", "arm64", root);

    expect(path).toBe("/opt/bin/catdoc-argue");
  });

  it("なければ native/catdoc-argue-<platform>-<arch>", () => {
    touch(nativePath);
    touch(vendorPath);

    expect(locateArgue({}, "darwin", "arm64", root)).toBe(nativePath);
  });

  it("native に別の環境の実行ファイルしかなければ使わない", () => {
    touch(join(root, "native", "catdoc-argue-linux-x64"));
    touch(vendorPath);

    expect(locateArgue({}, "darwin", "arm64", root)).toBe(vendorPath);
  });

  it("それもなければ vendor のビルド", () => {
    touch(vendorPath);

    expect(locateArgue({}, "darwin", "arm64", root)).toBe(vendorPath);
  });

  it("どれもなければ ArgueError", () => {
    let caught: unknown;
    try {
      locateArgue({}, "win32", "x64", root);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ArgueError);
    expect((caught as Error).message).toBe(
      "catdoc-argue is not available for win32-x64. Set CATDOC_ARGUE_PATH to a catdoc-argue executable."
    );
  });

  it("既定ではこのパッケージの中から探す", () => {
    const path = locateArgue({});

    expect(path).toMatch(/(native\/catdoc-argue-[a-z0-9]+-[a-z0-9]+|vendor\/catdoc-argue\/build\/bin\/catdoc-argue)$/);
  });
});
