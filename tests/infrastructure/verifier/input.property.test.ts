/**
 * Property: category.yaml → YamlParser.parseContent → toVerifierInput gives
 * catdoc-verify's input shape (vendor/catdoc-verified/README.md) for any document.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import { stringify } from "yaml";
import { YamlParser } from "../../../src/infrastructure/parsers/YamlParser";
import { toVerifierInput } from "../../../src/infrastructure/verifier/input";
import { assertProperty, yamlDocument, type YamlDocument } from "../../support/arbitraries";

/** The input that catdoc-verify should receive for a document, written out field by field. */
function expectedInput(document: YamlDocument): unknown {
  return {
    categories: (document.categories ?? []).map((category) => ({
      id: category.id,
      name: category.name,
      objects: (category.objects ?? []).map((object) => ({ id: object.id })),
      morphisms: (category.morphisms ?? []).map((morphism) => ({
        id: morphism.id,
        name: morphism.name,
        source: morphism.source,
        target: morphism.target,
        identity: morphism.identity ?? false,
      })),
      compositions: (category.compositions ?? []).map(({ first, then, result }) => ({ first, then, result })),
    })),
    functors: (document.functors ?? []).map((functor) => ({
      id: functor.id,
      name: functor.name,
      sourceCategory: functor.sourceCategory,
      targetCategory: functor.targetCategory,
      objectMapping: functor.objectMapping ?? {},
      morphismMapping: functor.morphismMapping ?? {},
    })),
    naturalTransformations: (document.naturalTransformations ?? []).map((transformation) => ({
      id: transformation.id,
      name: transformation.name,
      sourceFunctor: transformation.sourceFunctor,
      targetFunctor: transformation.targetFunctor,
      components: transformation.components ?? {},
    })),
  };
}

describe("toVerifierInput (性質)", () => {
  it(
    "YAML に書いて読み直した設定から、約束の形の入力ができる",
    async () => {
      const parser = new YamlParser();
      await assertProperty(
        fc.property(yamlDocument, (document) => {
          // blockQuote: false, because yaml 2.8.1's stringify writes " \n" as a block scalar that
          // reads back as "\n"; quoted scalars round-trip. The code under test only parses YAML.
          const config = parser.parseContent(stringify(document, { blockQuote: false }));
          const sent = JSON.parse(JSON.stringify(toVerifierInput(config)));

          // toStrictEqual: no extra keys (title, domain, metadata, content) and identity is a boolean.
          // Mappings compare as key → value sets: integer-like keys ("1") are reordered by JS objects.
          expect(sent).toStrictEqual(expectedInput(document));
        }),
        200
      );
    },
    10000
  );
});
