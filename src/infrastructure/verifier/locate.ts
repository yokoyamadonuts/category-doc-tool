/**
 * Finds the catdoc-verify executable.
 *
 * Order: $CATDOC_VERIFY_PATH, the packaged native/catdoc-verify-<platform>-<arch>,
 * then the development build in vendor/catdoc-verified.
 */

import { existsSync } from "fs";
import { join, resolve } from "path";

import { VerifierError } from "./types";

/** Package root: three levels up from src/infrastructure/verifier/. */
const PACKAGE_ROOT = resolve(import.meta.dir, "..", "..", "..");

export function locateVerifier(
  env: NodeJS.ProcessEnv = process.env,
  platform: string = process.platform,
  arch: string = process.arch,
  root: string = PACKAGE_ROOT
): string {
  const fromEnv = env.CATDOC_VERIFY_PATH;
  if (fromEnv) {
    return fromEnv;
  }

  const native = join(root, "native", `catdoc-verify-${platform}-${arch}`);
  if (existsSync(native)) {
    return native;
  }

  const vendor = join(root, "vendor", "catdoc-verified", "build", "bin", "catdoc-verify");
  if (existsSync(vendor)) {
    return vendor;
  }

  throw new VerifierError(
    `catdoc-verify is not available for ${platform}-${arch}. Set CATDOC_VERIFY_PATH to a catdoc-verify executable.`
  );
}
