/**
 * CLI Integration Tests
 * Verifies: All CLI workflow requirements
 *
 * Tests the complete CLI workflow: init -> import -> validate -> search -> trace
 */
import { describe, expect, it, beforeEach, afterEach } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, existsSync, writeFileSync, copyFileSync, readFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { initProject } from "../../src/application/cli/init";
import { importDocument, importDocuments } from "../../src/application/cli/import";
import { validateProject } from "../../src/application/cli/validate";
import { searchObjects } from "../../src/application/cli/search";
import { tracePath } from "../../src/application/cli/trace";
import { listObjects, listMorphisms, listCategories } from "../../src/application/cli/list";
import { showObject, showCategory, showFunctor } from "../../src/application/cli/show";
import { formatReport } from "../../src/application/cli/validate";
import { toVerifierInput } from "../../src/infrastructure/verifier/input";
import { locateVerifier } from "../../src/infrastructure/verifier/locate";
import { YamlParser } from "../../src/infrastructure/parsers/YamlParser";
import { createCategory } from "../../src/domain/entities/Category";
import { createCategoryObject } from "../../src/domain/entities/Object";
import { createMorphism } from "../../src/domain/entities/Morphism";

describe("CLI Integration Tests", () => {
  // A directory of its own, not under tests/: concurrent runs (Stryker's workers share one sandbox) must not collide.
  const testDir = mkdtempSync(join(tmpdir(), "catdoc-cli-it-"));

  beforeEach(() => {
    // Create fresh test directory
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true });
    }
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    // Clean up test directory
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true });
    }
  });

  // ============================================================================
  // Workflow Test: Init -> Import -> Validate
  // ============================================================================

  describe("Full CLI Workflow", () => {
    it("should complete init -> import -> validate workflow", async () => {
      // Step 1: Initialize project
      const initResult = await initProject({
        projectPath: testDir,
        projectName: "Integration Test Project",
      });

      expect(initResult.success).toBe(true);
      expect(existsSync(join(testDir, ".catdoc"))).toBe(true);
      expect(existsSync(join(testDir, ".catdoc", "category.yaml"))).toBe(true);
      expect(existsSync(join(testDir, ".catdoc", "config.yaml"))).toBe(true);

      // Step 2: Create and import a document
      const docPath = join(testDir, "test-doc.md");
      writeFileSync(
        docPath,
        `---
id: test-doc
title: Test Document
domain: integration-test
author: Test Suite
---

# Test Document

This is a test document for integration testing.

## Overview

Testing the import workflow.
`
      );

      const importResult = await importDocument(docPath, {
        defaultDomain: "integration-test",
      });

      expect(importResult.success).toBe(true);
      expect(importResult.object).toBeDefined();
      expect(importResult.object!.id).toBe("test-doc");
      expect(importResult.object!.title).toBe("Test Document");
      expect(importResult.object!.domain).toBe("integration-test");

      // Step 3: Validate the template category.yaml as generated
      const parser = new YamlParser();
      const config = await parser.parse(join(testDir, ".catdoc", "category.yaml"));

      const report = await validateProject(config);

      expect(report.categories.length).toBeGreaterThan(0);
      expect(report.valid).toBe(true);
    });

    it("should import multiple documents in batch", async () => {
      // Initialize project
      await initProject({ projectPath: testDir, projectName: "Batch Test" });

      // Create multiple documents
      const docs = [
        { name: "doc1.md", id: "doc-1", title: "First Document" },
        { name: "doc2.md", id: "doc-2", title: "Second Document" },
        { name: "doc3.md", id: "doc-3", title: "Third Document" },
      ];

      const filePaths: string[] = [];
      for (const doc of docs) {
        const path = join(testDir, doc.name);
        writeFileSync(
          path,
          `---
id: ${doc.id}
title: ${doc.title}
domain: batch-test
---

# ${doc.title}

Content for ${doc.title}.
`
        );
        filePaths.push(path);
      }

      // Import all documents
      const batchResult = await importDocuments(filePaths, {
        defaultDomain: "batch-test",
      });

      expect(batchResult.successful).toBe(3);
      expect(batchResult.failed).toBe(0);
      expect(batchResult.objects).toHaveLength(3);
      expect(batchResult.objects.map((o) => o.id).sort()).toEqual(["doc-1", "doc-2", "doc-3"]);
    });
  });

  // ============================================================================
  // Search and Trace Tests
  // ============================================================================

  describe("Search and Trace Integration", () => {
    const testObjects = [
      createCategoryObject("obj-1", "Introduction to Category Theory", "math"),
      createCategoryObject("obj-2", "Functors and Natural Transformations", "math"),
      createCategoryObject("obj-3", "Practical Applications", "applied"),
      createCategoryObject("obj-4", "Category Theory in Programming", "programming"),
    ];

    const testMorphisms = [
      createMorphism("m-1", "prerequisite", "obj-1", "obj-2"),
      createMorphism("m-2", "applies-to", "obj-2", "obj-3"),
      createMorphism("m-3", "implements", "obj-2", "obj-4"),
    ];

    const testCategory = createCategory("cat-1", "Test Category", testObjects, testMorphisms);

    it("should search objects by keyword", () => {
      const result = searchObjects(testObjects, {
        query: "category",
        limit: 10,
      });

      expect(result.totalMatches).toBeGreaterThan(0);
      expect(result.matches.some((m) => m.title.toLowerCase().includes("category"))).toBe(true);
    });

    it("should search objects by domain", () => {
      const result = searchObjects(testObjects, {
        query: "",
        domain: "math",
        limit: 10,
      });

      expect(result.matches.every((m) => m.domain === "math")).toBe(true);
    });

    it("should trace path between objects", () => {
      const result = tracePath("obj-1", "obj-3", testCategory);

      expect(result.found).toBe(true);
      expect(result.paths.length).toBeGreaterThan(0);
      expect(result.shortestPath).toBeDefined();
      expect(result.shortestPath!.length).toBe(2); // obj-1 -> obj-2 -> obj-3
    });

    it("should return empty for non-existent path", () => {
      const result = tracePath("obj-3", "obj-1", testCategory);

      expect(result.found).toBe(false);
      expect(result.paths).toHaveLength(0);
    });
  });

  // ============================================================================
  // List and Show Tests
  // ============================================================================

  describe("List and Show Integration", () => {
    const testObjects = [
      createCategoryObject("list-obj-1", "Alpha Object", "domain-a"),
      createCategoryObject("list-obj-2", "Beta Object", "domain-a"),
      createCategoryObject("list-obj-3", "Gamma Object", "domain-b"),
    ];

    const testMorphisms = [
      createMorphism("list-m-1", "f", "list-obj-1", "list-obj-2"),
      createMorphism("list-m-2", "g", "list-obj-2", "list-obj-3"),
    ];

    const testCategories = [
      createCategory("cat-a", "Category A", testObjects.slice(0, 2), [testMorphisms[0]]),
      createCategory("cat-b", "Category B", [testObjects[2]], []),
    ];

    it("should list objects with filtering", () => {
      const allResult = listObjects(testObjects);
      expect(allResult.items).toHaveLength(3);
      expect(allResult.totalCount).toBe(3);

      const filteredResult = listObjects(testObjects, { domain: "domain-a" });
      expect(filteredResult.items).toHaveLength(2);
      expect(filteredResult.items.every((o) => o.domain === "domain-a")).toBe(true);
    });

    it("should list morphisms", () => {
      const result = listMorphisms(testMorphisms);
      expect(result.items).toHaveLength(2);
      expect(result.items[0].source).toBe("list-obj-1");
    });

    it("should list categories", () => {
      const result = listCategories(testCategories);
      expect(result.items).toHaveLength(2);
      expect(result.items.find((c) => c.id === "cat-a")?.objectCount).toBe(2);
      expect(result.items.find((c) => c.id === "cat-b")?.objectCount).toBe(1);
    });

    it("should show object details", () => {
      const obj = testObjects[0];
      const result = showObject(obj, testMorphisms);

      expect(result.found).toBe(true);
      expect(result.object).toBeDefined();
      expect(result.object!.id).toBe("list-obj-1");
      expect(result.outgoingMorphisms).toHaveLength(1);
      expect(result.outgoingMorphisms![0].name).toBe("f");
    });

    it("should show category details", () => {
      const result = showCategory(testCategories[0]);

      expect(result.found).toBe(true);
      expect(result.category).toBeDefined();
      expect(result.objectCount).toBe(2);
      expect(result.morphismCount).toBe(1);
    });

    it("should handle not found cases", () => {
      const objResult = showObject(null, []);
      expect(objResult.found).toBe(false);

      const catResult = showCategory(null);
      expect(catResult.found).toBe(false);

      const funcResult = showFunctor(null);
      expect(funcResult.found).toBe(false);
    });
  });

  // ============================================================================
  // Validation Integration Tests
  // ============================================================================

  describe("Validation Integration", () => {
    const parse = (yaml: string) => new YamlParser().parseContent(yaml);

    it("should validate a complete category structure", async () => {
      const report = await validateProject(
        parse(`categories:
  - id: v-cat
    name: Valid Category
    objects:
      - { id: v-obj-1, title: Object 1, domain: test }
      - { id: v-obj-2, title: Object 2, domain: test }
      - { id: v-obj-3, title: Object 3, domain: test }
    morphisms:
      - { id: v-m-1, name: f, source: v-obj-1, target: v-obj-2 }
      - { id: v-m-2, name: g, source: v-obj-2, target: v-obj-3 }
      - { id: v-m-gf, name: g∘f, source: v-obj-1, target: v-obj-3 }
      - { id: v-m-3, name: id_1, source: v-obj-1, target: v-obj-1, identity: true }
      - { id: v-m-4, name: id_2, source: v-obj-2, target: v-obj-2, identity: true }
      - { id: v-m-5, name: id_3, source: v-obj-3, target: v-obj-3, identity: true }
    compositions:
      - { first: v-m-1, then: v-m-2, result: v-m-gf }
`)
      );

      expect(report).toEqual({
        categories: [{ errors: [], id: "v-cat", name: "Valid Category", valid: true, warnings: [] }],
        functors: [],
        naturalTransformations: [],
        valid: true,
      });
    });

    it("should detect invalid morphism references", async () => {
      const report = await validateProject(
        parse(`categories:
  - id: bad-cat
    name: Invalid Category
    objects:
      - { id: bad-obj-1, title: Object 1, domain: test }
    morphisms:
      - { id: id-bad-obj-1, name: id, source: bad-obj-1, target: bad-obj-1, identity: true }
      - { id: bad-m-1, name: f, source: bad-obj-1, target: non-existent-object }
`)
      );

      expect(report.valid).toBe(false);
      expect(report.categories[0].valid).toBe(false);
      expect(report.categories[0].errors).toContain(
        "Morphism 'bad-m-1' has undefined target object 'non-existent-object'"
      );
    });

    it("should validate functors between categories", async () => {
      const report = await validateProject(
        parse(`categories:
  - id: func-cat-a
    name: Category A
    objects:
      - { id: a1, title: A1, domain: test }
      - { id: a2, title: A2, domain: test }
    morphisms:
      - { id: id-a1, name: id, source: a1, target: a1, identity: true }
      - { id: id-a2, name: id, source: a2, target: a2, identity: true }
      - { id: ma, name: f, source: a1, target: a2 }
  - id: func-cat-b
    name: Category B
    objects:
      - { id: b1, title: B1, domain: test }
      - { id: b2, title: B2, domain: test }
    morphisms:
      - { id: id-b1, name: id, source: b1, target: b1, identity: true }
      - { id: id-b2, name: id, source: b2, target: b2, identity: true }
      - { id: mb, name: g, source: b1, target: b2 }
functors:
  - id: F
    name: Test Functor
    sourceCategory: func-cat-a
    targetCategory: func-cat-b
    objectMapping: { a1: b1, a2: b2 }
    morphismMapping: { ma: mb }
`)
      );

      // The identities are not mapped, which the verifier reports in its own words.
      expect(report.functors).toEqual([
        {
          errors: [
            "Morphism 'id-a1' is not mapped by functor 'F'",
            "Morphism 'id-a2' is not mapped by functor 'F'",
          ],
          id: "F",
          name: "Test Functor",
          valid: false,
          warnings: [],
        },
      ]);
    });
  });

  // ============================================================================
  // Example Projects
  // ============================================================================

  describe("Example Projects", () => {
    const examplesDir = join(import.meta.dir, "..", "..", "examples");

    for (const name of ["dev-project", "math-docs"]) {
      it(`examples の ${name} はすべて valid`, async () => {
        const config = await new YamlParser().parse(join(examplesDir, name, "category.yaml"));

        const report = await validateProject(config);

        const failing = [
          ...report.categories,
          ...report.functors,
          ...report.naturalTransformations,
        ].filter((entry) => !entry.valid);
        expect(failing).toEqual([]);
        expect(report.valid).toBe(true);
      });
    }
  });

  // ============================================================================
  // Error Handling Tests
  // ============================================================================

  describe("Error Handling", () => {
    it("should handle re-initialization with force flag", async () => {
      // First init
      const firstResult = await initProject({
        projectPath: testDir,
        projectName: "First Init",
      });
      expect(firstResult.success).toBe(true);

      // Second init without force should fail
      const secondResult = await initProject({
        projectPath: testDir,
        projectName: "Second Init",
      });
      expect(secondResult.success).toBe(false);
      expect(secondResult.error).toContain("already exists");

      // Third init with force should succeed
      const thirdResult = await initProject({
        projectPath: testDir,
        projectName: "Third Init",
        force: true,
      });
      expect(thirdResult.success).toBe(true);
    });

    it("should handle import of non-existent file", async () => {
      const result = await importDocument(join(testDir, "non-existent.md"));

      expect(result.success).toBe(false);
      expect(result.error).toContain("File not found");
    });

    it("should handle import of non-markdown file", async () => {
      const txtPath = join(testDir, "test.txt");
      writeFileSync(txtPath, "This is a text file");

      const result = await importDocument(txtPath);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Not a markdown file");
    });

    it("should handle mixed success/failure in batch import", async () => {
      const validPath = join(testDir, "valid.md");
      writeFileSync(
        validPath,
        `---
id: valid-doc
title: Valid Document
---

# Valid
`
      );

      const result = await importDocuments([validPath, join(testDir, "missing.md")]);

      expect(result.successful).toBe(1);
      expect(result.failed).toBe(1);
      expect(result.objects).toHaveLength(1);
      expect(result.errors).toHaveLength(1);
    });
  });

  // ============================================================================
  // YAML Parser Integration Tests
  // ============================================================================

  describe("YAML Parser Integration", () => {
    it("should parse and validate custom category.yaml", async () => {
      await initProject({ projectPath: testDir, projectName: "Parser Test" });

      // Write custom category.yaml
      const customYaml = `categories:
  - id: custom-cat
    name: Custom Category
    objects:
      - id: custom-obj-1
        title: Custom Object 1
        domain: custom
      - id: custom-obj-2
        title: Custom Object 2
        domain: custom
    morphisms:
      - id: custom-m-1
        name: custom-f
        source: custom-obj-1
        target: custom-obj-2

functors: []
naturalTransformations: []
`;

      writeFileSync(join(testDir, ".catdoc", "category.yaml"), customYaml);

      const parser = new YamlParser();
      const config = await parser.parse(join(testDir, ".catdoc", "category.yaml"));
      const entities = parser.toEntities(config);

      expect(entities.categories).toHaveLength(1);
      expect(entities.categories[0].id).toBe("custom-cat");
      expect(entities.categories[0].objects).toHaveLength(2);
      expect(entities.categories[0].morphisms).toHaveLength(1);

      // Without identity morphisms the category is not valid; the verifier names each object.
      const report = await validateProject(config);

      expect(report.categories).toEqual([
        {
          errors: [
            "Object 'custom-obj-1' lacks an identity morphism (id: custom-obj-1 → custom-obj-1)",
            "Object 'custom-obj-2' lacks an identity morphism (id: custom-obj-2 → custom-obj-2)",
          ],
          id: "custom-cat",
          name: "Custom Category",
          valid: false,
          warnings: [],
        },
      ]);
    });
  });
});

// ============================================================================
// validate command as a subprocess: display, --json, exit codes
// ============================================================================

describe("catdoc validate (subprocess)", () => {
  const repoRoot = join(import.meta.dir, "..", "..");
  const entry = join(repoRoot, "src", "index.ts");
  const fakeDir = join(repoRoot, "tests", "fixtures", "fake-verify");
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
  });

  function project(yaml: string): string {
    const dir = mkdtempSync(join(tmpdir(), "catdoc-cli-"));
    dirs.push(dir);
    mkdirSync(join(dir, ".catdoc"));
    writeFileSync(join(dir, ".catdoc", "category.yaml"), yaml);
    return dir;
  }

  function exampleProject(name: string): string {
    const dir = project("");
    copyFileSync(join(repoRoot, "examples", name, "category.yaml"), join(dir, ".catdoc", "category.yaml"));
    return dir;
  }

  async function run(cwd: string, args: string[], env: Record<string, string> = {}) {
    const proc = Bun.spawn(["bun", entry, ...args], {
      cwd,
      env: { ...process.env, ...env },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { stdout, stderr, code };
  }

  const noIdentityYaml = `categories:
  - id: 圏-a
    name: 圏A
    objects:
      - id: 対象-1
        title: 対象1
        domain: d
      - id: 対象-2
        title: 対象2
        domain: d
    morphisms:
      - id: 射-1
        name: f
        source: 対象-1
        target: 対象-2
`;

  it("正しいプロジェクトは終了コード 0 で ✓ All", async () => {
    const result = await run(exampleProject("dev-project"), ["validate"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toMatch(/^Categories \(\d+\)$/m);
    expect(result.stdout).toMatch(/^Functors \(\d+\)$/m);
    expect(result.stdout).toMatch(/^Natural transformations \(\d+\)$/m);
    expect(result.stdout).toMatch(/^✓ All \d+ items are valid$/m);
  });

  it("誤りのあるプロジェクトは終了コード 1 で文言を表示", async () => {
    const result = await run(project(noIdentityYaml), ["validate"]);

    expect(result.code).toBe(1);
    expect(result.stdout).toContain("Categories (1)");
    expect(result.stdout).toContain("  ✗ 圏-a");
    expect(result.stdout).toContain(
      "      Object '対象-1' lacks an identity morphism (id: 対象-1 → 対象-1)"
    );
    expect(result.stdout).toContain("✗ 2 errors in 1 of 1 items");
  });

  it("--json は catdoc-verify の出力そのまま", async () => {
    const dir = exampleProject("math-docs");
    const config = await new YamlParser().parse(join(dir, ".catdoc", "category.yaml"));
    // The same executable the CLI picks (native/ before the vendor build).
    const direct = Bun.spawn([locateVerifier()], { stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    direct.stdin.write(JSON.stringify(toVerifierInput(config)));
    direct.stdin.end();
    const expected = (await new Response(direct.stdout).text()).replace(/\n$/, "");

    const result = await run(dir, ["validate", "--json"]);

    expect(result.code).toBe(0);
    expect(result.stdout.replace(/\n$/, "")).toBe(expected);
  });

  it("日本語の ID と ∘ → が表示にも --json にもそのまま出る", async () => {
    const dir = project(`categories:
  - id: 圏-b
    name: 圏B
    objects:
      - id: 対象-1
        title: 対象1
        domain: d
      - id: 対象-2
        title: 対象2
        domain: d
      - id: 対象-3
        title: 対象3
        domain: d
    morphisms:
      - id: id-1
        name: id
        source: 対象-1
        target: 対象-1
        identity: true
      - id: id-2
        name: id
        source: 対象-2
        target: 対象-2
        identity: true
      - id: id-3
        name: id
        source: 対象-3
        target: 対象-3
        identity: true
      - id: 射-f
        name: f
        source: 対象-1
        target: 対象-2
      - id: 射-g
        name: g
        source: 対象-2
        target: 対象-3
`);
    const human = await run(dir, ["validate"]);
    const json = await run(dir, ["validate", "--json"]);

    expect(human.code).toBe(1);
    expect(human.stdout).toContain("射-g∘射-f");
    expect(human.stdout).toContain("(対象-1 → 対象-3)");
    expect(json.code).toBe(1);
    expect(json.stdout).toContain("射-g∘射-f");
    expect(json.stdout).toContain("(対象-1 → 対象-3)");
  });

  it("identity を書かない YAML は読み込めて、終了コード 1 で恒等射がないと表示する", async () => {
    const result = await run(project(noIdentityYaml), ["validate"]);

    expect(result.code).toBe(1);
    expect(result.stdout).toContain("lacks an identity morphism");
  });

  it("identity: \"yes\" は終了コード 2", async () => {
    const yaml = noIdentityYaml.replace("target: 対象-2\n", 'target: 対象-2\n        identity: "yes"\n');
    const result = await run(project(yaml), ["validate"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Error");
  });

  it("読めない YAML は終了コード 2", async () => {
    const dir = project("");
    copyFileSync(join(repoRoot, "tests", "fixtures", "malformed.yaml"), join(dir, ".catdoc", "category.yaml"));
    const result = await run(dir, ["validate"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Error");
  });

  it("category.yaml がないときは終了コード 2", async () => {
    const dir = mkdtempSync(join(tmpdir(), "catdoc-cli-"));
    dirs.push(dir);
    const result = await run(dir, ["validate"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Error");
  });

  it("CATDOC_VERIFY_PATH が crash.sh なら終了コード 2", async () => {
    const result = await run(exampleProject("dev-project"), ["validate"], {
      CATDOC_VERIFY_PATH: join(fakeDir, "crash.sh"),
    });

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("Error");
    expect(result.stdout).toBe("");
  });

  it("--version は package.json の版", async () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
    const result = await run(repoRoot, ["--version"]);

    expect(result.stdout.trim()).toBe(pkg.version);
  });

  it("使われていなかった --categories は受け付けず、使い方の誤りとして終了コード 2", async () => {
    const result = await run(exampleProject("dev-project"), ["validate", "--categories"]);

    expect(result.code).toBe(2);
    expect(result.stderr).toContain("--categories");
    expect(result.stdout).toBe("");
  });

  it("validate --help は終了コード 0", async () => {
    const result = await run(exampleProject("dev-project"), ["validate", "--help"]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain("--json");
  });
});

describe("formatReport", () => {
  const entry = (id: string, errors: string[] = []) => ({
    errors,
    id,
    name: id,
    valid: errors.length === 0,
    warnings: [],
  });

  it("誤りのない項目は1行、誤りのある項目はその下に誤りを字下げして並べる", () => {
    const text = formatReport({
      categories: [entry("a"), entry("b", ["e1", "e2"])],
      functors: [entry("f")],
      naturalTransformations: [],
      valid: false,
    });

    expect(text).toBe(
      [
        "Categories (2)",
        "  ✓ a",
        "  ✗ b",
        "      e1",
        "      e2",
        "Functors (1)",
        "  ✓ f",
        "Natural transformations (0)",
        "",
        "✗ 2 errors in 1 of 3 items",
      ].join("\n")
    );
  });

  it("誤りが1つなら error、すべて valid なら ✓ All", () => {
    const one = formatReport({
      categories: [entry("b", ["e1"])],
      functors: [],
      naturalTransformations: [],
      valid: false,
    });
    const ok = formatReport({
      categories: [entry("a")],
      functors: [entry("f")],
      naturalTransformations: [],
      valid: true,
    });

    expect(one.split("\n").at(-1)).toBe("✗ 1 error in 1 of 1 items");
    expect(ok.split("\n").at(-1)).toBe("✓ All 2 items are valid");
  });

  it("✓ と ✗ は誤りの数ではなく catdoc-verify の valid で決める", () => {
    const text = formatReport({
      categories: [{ ...entry("a"), valid: false }],
      functors: [],
      naturalTransformations: [],
      valid: false,
    });

    expect(text).toBe(
      ["Categories (1)", "  ✗ a", "Functors (0)", "Natural transformations (0)", "", "✗ 0 errors in 1 of 1 items"].join(
        "\n"
      )
    );
  });
});
