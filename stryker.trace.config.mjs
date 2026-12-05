// @ts-check
/**
 * Mutation testing of path search and tracing (`bun run test:mutation:trace`).
 *
 * Kept apart from stryker.config.mjs: the command runner runs every listed test file
 * for every mutant, and these tests do not need catdoc-verify's slow paths.
 * Some listed files also test validate, so the verifier is still passed in.
 */
import { fileURLToPath } from "url";

const verifier =
  process.env.CATDOC_VERIFY_PATH ||
  fileURLToPath(new URL("vendor/catdoc-verified/build/bin/catdoc-verify", import.meta.url));

/** Quotes for sh: the checkout's path may contain spaces. */
const shellQuote = (value) => `'${value.replaceAll("'", `'\\''`)}'`;

const tests = [
  "tests/domain/services/TraversalService.test.ts",
  "tests/domain/services/TraversalService.property.test.ts",
  "tests/domain/services/findDomainPath.property.test.ts",
  "tests/application/cli/trace.property.test.ts",
  "tests/application/cli/trace.test.ts",
  "tests/application/api/server.test.ts",
  "tests/integration/api.test.ts",
  "tests/integration/cli.test.ts",
  "tests/presentation/mcp/integration.test.ts",
  "tests/presentation/mcp/trace.test.ts",
];

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  mutate: [
    "src/domain/services/TraversalService.ts",
    "src/application/cli/trace.ts",
    "src/presentation/mcp/tools/trace.ts",
  ],
  testRunner: "command",
  commandRunner: {
    command: `CATDOC_VERIFY_PATH=${shellQuote(verifier)} bun test ${tests.join(" ")}`,
  },
  coverageAnalysis: "off",
  concurrency: 4,
  ignorePatterns: ["/vendor/catdoc-verified/.lake", "/native", "/.superpowers"],
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation-trace/mutation.html" },
  jsonReporter: { fileName: "reports/mutation-trace/mutation.json" },
  // The 21 survivors are all equivalent mutants; break sits a little below the measured score.
  //   cli/trace.ts: L133 sort x3 (input already sorted), L157 dead `_categoryMap`,
  //     L214/L222/L225 nat-trans branch unreachable (K1/R2).
  //   TraversalService.ts: L44 x2 (source===target guard in findPath: BFS returns [] anyway), L57/L84/L127/L148 junk
  //     adjacency default or entry, L61/L130 self-loop filter (target already visited), L79 x2/L86 redundant
  //     visited checks, L288 x3 (paths already inserted in non-decreasing order).
  // The sort equivalents rely on the engine's stable sort keeping already-sorted arrays in order.
  thresholds: { high: 95, low: 90, break: 90 },
};
