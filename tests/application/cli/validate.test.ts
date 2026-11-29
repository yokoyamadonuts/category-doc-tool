/**
 * CLI Validate Command Tests
 * Verifies: REQ-CAT-002, REQ-CAT-003, REQ-CAT-004
 *
 * Validation is done by catdoc-verify; these tests run the real executable.
 */
import { describe, expect, it } from "bun:test";
import { findEntry, validateProject } from "../../../src/application/cli/validate";
import { YamlParser } from "../../../src/infrastructure/parsers/YamlParser";
import type { VerificationReport } from "../../../src/infrastructure/verifier/types";

const parse = (yaml: string) => new YamlParser().parseContent(yaml);

const validYaml = `categories:
  - id: C
    name: Category C
    objects:
      - { id: A, title: A, domain: test }
      - { id: B, title: B, domain: test }
    morphisms:
      - { id: id-A, name: id_A, source: A, target: A, identity: true }
      - { id: id-B, name: id_B, source: B, target: B, identity: true }
      - { id: f, name: f, source: A, target: B }
functors:
  - id: F
    name: Functor F
    sourceCategory: C
    targetCategory: C
    objectMapping: { A: A, B: B }
    morphismMapping: { id-A: id-A, id-B: id-B, f: f }
naturalTransformations:
  - id: eta
    name: η
    sourceFunctor: F
    targetFunctor: F
    components: { A: id-A, B: id-B }
`;

describe("validateProject", () => {
  it("正しい設定はすべて valid", async () => {
    const report = await validateProject(parse(validYaml));

    expect(report).toEqual({
      categories: [{ errors: [], id: "C", name: "Category C", valid: true, warnings: [] }],
      functors: [{ errors: [], id: "F", name: "Functor F", valid: true, warnings: [] }],
      naturalTransformations: [{ errors: [], id: "eta", name: "η", valid: true, warnings: [] }],
      valid: true,
    });
  });

  it("恒等射の欠けは文言どおり", async () => {
    // Old-style YAML: id-B is only marked in metadata, so the verifier treats it as an ordinary
    // endomorphism: B has no identity, and id-B∘id-B needs a composite.
    const report = await validateProject(
      parse(`categories:
  - id: C
    name: Category C
    objects:
      - { id: A, title: A, domain: test }
      - { id: B, title: B, domain: test }
    morphisms:
      - { id: id-A, name: id_A, source: A, target: A, identity: true }
      - { id: id-B, name: id_B, source: B, target: B, metadata: { isIdentity: true } }
`)
    );

    expect(report.valid).toBe(false);
    expect(report.categories).toEqual([
      {
        errors: [
          "Object 'B' lacks an identity morphism (id: B → B)",
          "Missing composition: id-B∘id-B (B → B)",
        ],
        id: "C",
        name: "Category C",
        valid: false,
        warnings: [],
      },
    ]);
  });

  it("空のカテゴリは valid で、警告もない", async () => {
    const report = await validateProject(
      parse(`categories:
  - id: empty
    name: Empty Category
`)
    );

    expect(report.categories).toEqual([
      { errors: [], id: "empty", name: "Empty Category", valid: true, warnings: [] },
    ]);
    expect(report.valid).toBe(true);
  });
});

describe("findEntry", () => {
  const entry = (id: string, name: string) => ({ errors: [], id, name, valid: true, warnings: [] });
  const report: VerificationReport = {
    categories: [entry("c", "C1"), entry("x", "X"), entry("c", "C2")],
    functors: [entry("F", "F1"), entry("F", "F2")],
    naturalTransformations: [entry("eta", "η1"), entry("eta", "η2")],
    valid: true,
  };

  it("findEntry は最初に一致した項目を返す", () => {
    expect(findEntry(report, "category", "c")?.name).toBe("C1");
    expect(findEntry(report, "functor", "F")?.name).toBe("F1");
    expect(findEntry(report, "naturalTransformation", "eta")?.name).toBe("η1");
  });

  it("種類ごとに探す場所が分かれ、ないときは undefined", () => {
    expect(findEntry(report, "category", "x")?.name).toBe("X");
    expect(findEntry(report, "functor", "x")).toBeUndefined();
    expect(findEntry(report, "naturalTransformation", "c")).toBeUndefined();
    expect(findEntry(report, "category", "missing")).toBeUndefined();
  });
});
