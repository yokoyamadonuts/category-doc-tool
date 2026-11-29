/**
 * Property: for any environment, platform, arch and files under the root,
 * locateVerifier follows its order: $CATDOC_VERIFY_PATH, native/, the vendor build, an error.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { locateVerifier } from "../../../src/infrastructure/verifier/locate";
import { VerifierError } from "../../../src/infrastructure/verifier/types";
import { assertProperty, verifierLayout, type VerifierLayout } from "../../support/arbitraries";

function touch(path: string): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "#!/bin/sh\n", { mode: 0o755 });
}

function nativePath(root: string, platform: string, arch: string): string {
  return join(root, "native", `catdoc-verify-${platform}-${arch}`);
}

function vendorPath(root: string): string {
  return join(root, "vendor", "catdoc-verified", "build", "bin", "catdoc-verify");
}

/** What locateVerifier should return, or null when it should throw. */
function expectedPath(layout: VerifierLayout, root: string): string | null {
  const fromEnv = layout.env.CATDOC_VERIFY_PATH;
  if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
  if (layout.natives.some(([platform, arch]) => platform === layout.platform && arch === layout.arch)) {
    return nativePath(root, layout.platform, layout.arch);
  }
  if (layout.vendor) return vendorPath(root);
  return null;
}

function locate(layout: VerifierLayout, root: string): string | Error {
  try {
    return locateVerifier(layout.env, layout.platform, layout.arch, root);
  } catch (error) {
    return error as Error;
  }
}

describe("locateVerifier (性質)", () => {
  it(
    "CATDOC_VERIFY_PATH、native/、vendor のビルド、誤りの順に決まる",
    async () => {
      await assertProperty(
        fc.property(verifierLayout, (layout) => {
          const root = mkdtempSync(join(tmpdir(), "catdoc-locate-pbt-"));
          try {
            for (const [platform, arch] of layout.natives) touch(nativePath(root, platform, arch));
            if (layout.vendor) touch(vendorPath(root));

            const expected = expectedPath(layout, root);
            const actual = locate(layout, root);

            if (expected === null) {
              expect(actual).toBeInstanceOf(VerifierError);
              expect((actual as Error).message).toBe(
                `catdoc-verify is not available for ${layout.platform}-${layout.arch}. Set CATDOC_VERIFY_PATH to a catdoc-verify executable.`
              );
            } else {
              expect(actual).toBe(expected);
            }
          } finally {
            rmSync(root, { recursive: true, force: true });
          }
        }),
        200
      );
    },
    10000
  );
});
