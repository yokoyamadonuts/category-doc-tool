// @ts-check
/**
 * Mutation testing of the boundary to catdoc-verify (`bun run test:mutation`).
 *
 * There is no Stryker runner for bun test, so the command runner runs the tests
 * that cover the mutated files; a mutant is killed when the command exits non-zero.
 * The tests run the catdoc-verify built in this checkout (`bun run build:verifier`),
 * outside the sandbox (.stryker-tmp/), or $CATDOC_VERIFY_PATH if it is set.
 */
import { fileURLToPath } from "url";

const verifier =
  process.env.CATDOC_VERIFY_PATH ||
  fileURLToPath(new URL("vendor/catdoc-verified/build/bin/catdoc-verify", import.meta.url));

/** Quotes for sh: the checkout's path may contain spaces. */
const shellQuote = (value) => `'${value.replaceAll("'", `'\\''`)}'`;

// version.test.ts is left out: it compares with the submodule's git commit,
// which the sandbox does not have, and mutates nothing it could kill.
const tests = [
  "tests/infrastructure/verifier/catdocVerify.test.ts",
  "tests/infrastructure/verifier/catdocVerify.property.test.ts",
  "tests/infrastructure/verifier/input.property.test.ts",
  "tests/infrastructure/verifier/locate.test.ts",
  "tests/infrastructure/verifier/locate.property.test.ts",
  "tests/infrastructure/parsers/YamlParser.test.ts",
  "tests/application/cli/validate.test.ts",
  "tests/application/cli/formatReport.property.test.ts",
  "tests/application/api/server.test.ts",
  "tests/integration/api.test.ts",
  "tests/integration/cli.test.ts",
  "tests/presentation/mcp/integration.test.ts",
];

/** @type {import("@stryker-mutator/api/core").PartialStrykerOptions} */
export default {
  mutate: [
    "src/infrastructure/verifier/**/*.ts",
    "src/application/cli/validate.ts",
    // Line ranges (each starts at a "Mutation-test target" comment in the source file;
    // update them here when that code moves):
    // server.ts: the POST /api/validate route only.
    "src/application/api/server.ts:320-327",
    "src/presentation/mcp/tools/validate.ts",
    // YamlParser.ts: the morphism, composition and category schemas, then parseContent.
    "src/infrastructure/parsers/YamlParser.ts:131-157",
    "src/infrastructure/parsers/YamlParser.ts:198-221",
  ],
  testRunner: "command",
  commandRunner: {
    command: `CATDOC_VERIFY_PATH=${shellQuote(verifier)} bun test ${tests.join(" ")}`,
  },
  coverageAnalysis: "off",
  concurrency: 4,
  // Not used by the tests: Lean's build tree and the packaged executables. build/bin stays:
  // locate.test.ts checks that the default lookup finds it inside the package.
  ignorePatterns: ["/vendor/catdoc-verified/.lake", "/native", "/.superpowers"],
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/mutation.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // Measured 96.05% (2026-11-30); the 10 survivors are equivalent mutants (see the task report).
  thresholds: { high: 95, low: 90, break: 94 },
};
