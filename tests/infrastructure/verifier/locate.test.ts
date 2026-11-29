/**
 * catdoc-verify locator tests
 */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { locateVerifier } from "../../../src/infrastructure/verifier/locate";
import { VerifierError } from "../../../src/infrastructure/verifier/types";

function touch(path: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "#!/bin/sh\n", { mode: 0o755 });
}

describe("locateVerifier", () => {
  let root: string;
  let nativePath: string;
  let vendorPath: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "catdoc-locate-"));
    nativePath = join(root, "native", "catdoc-verify-darwin-arm64");
    vendorPath = join(root, "vendor", "catdoc-verified", "build", "bin", "catdoc-verify");
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("CATDOC_VERIFY_PATH があればそれ", () => {
    touch(nativePath);
    touch(vendorPath);

    const path = locateVerifier({ CATDOC_VERIFY_PATH: "/opt/bin/catdoc-verify" }, "darwin", "arm64", root);

    expect(path).toBe("/opt/bin/catdoc-verify");
  });

  it("なければ native/catdoc-verify-<platform>-<arch>", () => {
    touch(nativePath);
    touch(vendorPath);

    expect(locateVerifier({}, "darwin", "arm64", root)).toBe(nativePath);
  });

  it("native に別の環境の実行ファイルしかなければ使わない", () => {
    touch(join(root, "native", "catdoc-verify-linux-x64"));
    touch(vendorPath);

    expect(locateVerifier({}, "darwin", "arm64", root)).toBe(vendorPath);
  });

  it("それもなければ vendor のビルド", () => {
    touch(vendorPath);

    expect(locateVerifier({}, "darwin", "arm64", root)).toBe(vendorPath);
  });

  it("どれもなければ Global Constraints の文言の VerifierError", () => {
    let caught: unknown;
    try {
      locateVerifier({}, "win32", "x64", root);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(VerifierError);
    expect((caught as Error).message).toBe(
      "catdoc-verify is not available for win32-x64. Set CATDOC_VERIFY_PATH to a catdoc-verify executable."
    );
  });

  it("既定ではこのパッケージの中から探す", () => {
    const path = locateVerifier({});

    expect(path).toMatch(/(native\/catdoc-verify-[a-z0-9]+-[a-z0-9]+|vendor\/catdoc-verified\/build\/bin\/catdoc-verify)$/);
  });
});
