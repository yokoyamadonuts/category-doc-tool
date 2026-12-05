/**
 * Finds the catdoc-argue executable.
 *
 * Order: $CATDOC_ARGUE_PATH, the packaged native/catdoc-argue-<platform>-<arch>,
 * then the development build in vendor/catdoc-argue.
 */

import { existsSync } from "fs";
import { join, resolve } from "path";

import { ArgueError } from "./types";

/** Package root: three levels up from src/infrastructure/argue/. */
const PACKAGE_ROOT = resolve(import.meta.dir, "..", "..", "..");

export function locateArgue(
  env: NodeJS.ProcessEnv = process.env,
  platform: string = process.platform,
  arch: string = process.arch,
  root: string = PACKAGE_ROOT
): string {
  const fromEnv = env.CATDOC_ARGUE_PATH;
  if (fromEnv) {
    return fromEnv;
  }

  const native = join(root, "native", `catdoc-argue-${platform}-${arch}`);
  if (existsSync(native)) {
    return native;
  }

  const vendor = join(root, "vendor", "catdoc-argue", "build", "bin", "catdoc-argue");
  if (existsSync(vendor)) {
    return vendor;
  }

  throw new ArgueError(
    `catdoc-argue is not available for ${platform}-${arch}. Set CATDOC_ARGUE_PATH to a catdoc-argue executable.`
  );
}
