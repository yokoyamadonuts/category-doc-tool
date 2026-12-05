/**
 * Generators for graphs (categories) used by the path and trace properties.
 *
 * A graph is a Category built with the real entity constructors. Object ids are
 * distinct and may hold Japanese, ∘ and →. Morphism ids are distinct. Roughly one
 * endpoint in ten is an id that is not an object, so dangling morphisms occur;
 * cycles, self-loops, parallel morphisms and unreachable objects occur too.
 */
import fc from "fast-check";
import { type Category, createCategory } from "../../src/domain/entities/Category";
import { createCategoryObject } from "../../src/domain/entities/Object";
import { createMorphism } from "../../src/domain/entities/Morphism";
import { text } from "./arbitraries";

/** An id the entity constructors accept: text that is not blank. */
export const identifier: fc.Arbitrary<string> = text.filter((value) => value.trim() !== "");

export const MAX_OBJECTS = 7;
export const MAX_MORPHISMS = 16;

/** An id that is none of `ids`. */
function foreignTo(ids: readonly string[]): fc.Arbitrary<string> {
  return identifier.filter((value) => !ids.includes(value));
}

/** Mostly one of `ids`, now and then (about 1 in 10) an id that is not one of them. */
function endpoint(ids: readonly string[]): fc.Arbitrary<string> {
  return fc.oneof(
    { weight: 9, arbitrary: fc.constantFrom(...ids) },
    { weight: 1, arbitrary: foreignTo(ids) }
  );
}

/** A category with 1 to 7 objects and 0 to 16 morphisms (see the file comment). */
export function graph(
  options: { maxObjects?: number; maxMorphisms?: number } = {}
): fc.Arbitrary<Category> {
  const maxObjects = options.maxObjects ?? MAX_OBJECTS;
  const maxMorphisms = options.maxMorphisms ?? MAX_MORPHISMS;
  return fc
    .uniqueArray(identifier, { minLength: 1, maxLength: maxObjects })
    .chain((objectIds) =>
      fc
        .array(fc.record({ source: endpoint(objectIds), target: endpoint(objectIds), label: identifier }), {
          maxLength: maxMorphisms,
          size: "max", // up to the limit, not mostly short lists
        })
        .map((specs) =>
          createCategory(
            "pbt",
            "pbt",
            objectIds.map((id) => createCategoryObject(id, id, "pbt")),
            // "#<index>" at the end keeps the ids distinct whatever the labels are.
            specs.map(({ source, target, label }, index) => {
              const id = `${label}#${index}`;
              return createMorphism(id, id, source, target);
            })
          )
        )
    );
}

export type GraphWithPair = { category: Category; source: string; target: string };

/** A pair of ids for `category`: mostly objects, sometimes the same one twice, sometimes unknown ids. */
export function pairIn(category: Category): fc.Arbitrary<{ source: string; target: string }> {
  const ids = category.objects.map((object) => object.id);
  return endpoint(ids).chain((source) =>
    fc
      .oneof(
        { weight: 7, arbitrary: endpoint(ids) },
        { weight: 1, arbitrary: fc.constant(source) }
      )
      .map((target) => ({ source, target }))
  );
}

/** A graph together with a source and a target for it. */
export function graphWithPair(
  options: { maxObjects?: number; maxMorphisms?: number } = {}
): fc.Arbitrary<GraphWithPair> {
  return graph(options).chain((category) => pairIn(category).map((pair) => ({ category, ...pair })));
}
