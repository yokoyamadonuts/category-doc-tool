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
import type { CategoryConfig, FunctorConfig, NaturalTransformationConfig } from "../../src/infrastructure/parsers/YamlParser";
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
  // Ends of dangling morphisms: ids that some morphism reaches but that are no object.
  const dangling = [...new Set(category.morphisms.map((m) => m.target))].filter((id) => !ids.includes(id));
  return endpoint(ids).chain((source) =>
    fc
      .oneof(
        { weight: 7, arbitrary: endpoint(ids) },
        { weight: 1, arbitrary: fc.constant(source) },
        // A target that a morphism reaches but that is not an object: no path to it is reported.
        { weight: dangling.length > 0 ? 2 : 0, arbitrary: dangling.length > 0 ? fc.constantFrom(...dangling) : fc.constant(source) }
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

// =============================================================================
// Several categories joined by functors and natural transformations
// =============================================================================

export const MAX_TOTAL_OBJECTS = 12;
export const MAX_FUNCTORS = 6;
export const MAX_NAT_TRANSFORMATIONS = 3;

/** Plain data for TraversalService's cross-category search; convert it with YamlParser.toEntities. */
export type DomainPathCase = {
  config: CategoryConfig;
  sourceObject: string;
  targetCategory: string;
};

/** Pairs each key with the value at the same position. */
function zipRecord(keys: readonly string[], values: readonly string[]): Record<string, string> {
  return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
}

/**
 * 2 to 4 categories with distinct ids and up to 12 objects in all (object ids are
 * distinct across categories, so the first category holding an object is unambiguous).
 * Category ids hold no ":", because findDomainPath keys its states as "<category>:<object>".
 * 0 to 6 functors between known categories (self-loops and cycles included, about 1 end
 * in 10 an unknown category id) whose objectMapping sends some objects of the source
 * category mostly into the target category, sometimes to an object of another category
 * or to an id that is no object. 0 to 3 natural transformations, whose components
 * start at any object (or an unknown id). The source object is mostly an object, the
 * target category mostly a known one, and about a third of the time the source's own.
 * Categories have no morphisms: these searches only read objects and mappings.
 */
export function domainPathCase(): fc.Arbitrary<DomainPathCase> {
  const categoryIds = fc.uniqueArray(
    identifier.filter((value) => !value.includes(":")),
    { minLength: 2, maxLength: 4 }
  );
  return categoryIds
    .chain((ids) =>
      fc
        .uniqueArray(identifier, { minLength: ids.length, maxLength: MAX_TOTAL_OBJECTS })
        .chain((objectIds) =>
          fc
            // The first ids.length objects go one to each category, the rest anywhere.
            .array(fc.integer({ min: 0, max: ids.length - 1 }), {
              minLength: objectIds.length - ids.length,
              maxLength: objectIds.length - ids.length,
            })
            .map((rest) => {
              const owner = [...ids.keys(), ...rest];
              const objectsOf = ids.map((_, index) => objectIds.filter((_o, at) => owner[at] === index));
              return { ids, objectIds, objectsOf };
            })
        )
    )
    .chain(({ ids, objectIds, objectsOf }) => {
      const categoryOf = (index: number) => objectsOf[index];
      const functor = (index: number, sourceCategory: string, targetCategory: string): fc.Arbitrary<FunctorConfig> =>
        fc.constant(null).chain(() => {
          const sourceObjects = ids.includes(sourceCategory) ? categoryOf(ids.indexOf(sourceCategory)) : objectIds;
          const targetObjects = ids.includes(targetCategory) ? categoryOf(ids.indexOf(targetCategory)) : objectIds;
          const image = fc.oneof(
            { weight: 7, arbitrary: fc.constantFrom(...targetObjects) },
            { weight: 2, arbitrary: fc.constantFrom(...objectIds) },
            { weight: 1, arbitrary: foreignTo(objectIds) }
          );
          // Often every object of the source category is a key, so that an image in the target
          // category usually has a functor of its own to go on with (longer paths).
          const keySets = fc.oneof(
            { weight: 1, arbitrary: fc.subarray(sourceObjects, { minLength: Math.ceil(sourceObjects.length / 2) }) },
            { weight: 1, arbitrary: fc.constant([...sourceObjects]) }
          );
          return keySets.chain((keys) =>
            fc.array(image, { minLength: keys.length, maxLength: keys.length }).map((values) => ({
              id: `F${index}`,
              name: `F${index}`,
              sourceCategory,
              targetCategory,
              objectMapping: zipRecord(keys, values),
              morphismMapping: {},
            }))
          );
        });
      const naturalTransformation = (index: number, source: string): fc.Arbitrary<NaturalTransformationConfig> =>
        fc
          .tuple(
            fc.uniqueArray(endpoint(objectIds), { maxLength: 4 }),
            fc.boolean() // about half of them start at the source object
          )
          .map(([keys, withSource]) => (withSource && !keys.includes(source) ? [...keys, source] : keys))
          .chain((keys) =>
            fc.array(identifier, { minLength: keys.length, maxLength: keys.length }).map((values) => ({
              id: `N${index}`,
              name: `N${index}`,
              sourceFunctor: "F0",
              targetFunctor: "F1",
              components: zipRecord(keys, values),
            }))
          );
      // Mostly 3 to 6 functors, so that there are chains.
      const functorCount = fc.oneof(
        { weight: 1, arbitrary: fc.integer({ min: 0, max: MAX_FUNCTORS }) },
        { weight: 2, arbitrary: fc.integer({ min: 3, max: MAX_FUNCTORS }) }
      );
      return endpoint(objectIds).chain((sourceObject) => {
        const home = ids[objectsOf.findIndex((objects) => objects.includes(sourceObject))];
        // A functor starts in the source object's category about half the time.
        const startCategory = home === undefined ? endpoint(ids) : fc.oneof(endpoint(ids), fc.constant(home));
        return fc
          .tuple(
            functorCount
              .chain((count) => fc.array(fc.tuple(startCategory, endpoint(ids), fc.boolean()), { minLength: count, maxLength: count }))
              // Often a functor starts where the one before it ended, which makes chains.
              .map((ends) => ends.map(([from, to, chained], index) => [chained && index > 0 ? ends[index - 1][1] : from, to] as const))
              .chain((ends) => fc.tuple(...ends.map(([from, to], index) => functor(index, from, to)))),
            fc
              .integer({ min: 0, max: MAX_NAT_TRANSFORMATIONS })
              .chain((count) => fc.tuple(...Array.from({ length: count }, (_, index) => naturalTransformation(index, sourceObject)))),
          )
          .chain(([functors, naturalTransformations]) => {
            const targetCategory = fc.oneof(
              { weight: 3, arbitrary: fc.constant(home ?? ids[0]) },
              { weight: 5, arbitrary: fc.constantFrom(...ids) },
              // Where a functor ends, so that some functor path reaches it.
              { weight: functors.length > 0 ? 4 : 0, arbitrary: fc.constantFrom(...functors.map((f) => f.targetCategory), ids[0]) },
              // The end of the last functor, which a chain of functors may reach.
              { weight: functors.length > 0 ? 4 : 0, arbitrary: fc.constant(functors[functors.length - 1]?.targetCategory ?? ids[0]) },
              { weight: 1, arbitrary: foreignTo(ids) }
            );
            return targetCategory.map((target) => ({
              config: {
                categories: ids.map((id, index) => ({
                  id,
                  name: id,
                  objects: objectsOf[index].map((objectId) => ({ id: objectId, title: objectId, domain: "pbt" })),
                  morphisms: [],
                  compositions: [],
                })),
                functors: [...functors],
                naturalTransformations: [...naturalTransformations],
              },
              sourceObject,
              targetCategory: target,
            }));
          });
      });
    });
}

// =============================================================================
// A project of several categories with morphisms, and a trace request
// =============================================================================

/** A project (plain config data) with the source, target and options a trace call is given. */
export type TracePathCase = {
  config: CategoryConfig;
  source: string;
  target: string;
  /** Either {} (the defaults), or findAll and/or maxDepth. */
  options: { findAll?: boolean; maxDepth?: number };
};

/**
 * 1 to 3 categories ("C0", "C1", ...), each a `graph` of up to 5 objects and 12 morphisms
 * (cycles, self-loops, unreachable objects, parallel and dangling morphisms), with no
 * functors. Object ids are random, so two categories seldom share one.
 * The source is mostly an object of the project, sometimes an unknown id. The target is
 * about 1/8 the source itself (more by chance), 1/2 an object of the source's own category (the one the CLI
 * picks: the first that holds the source), the rest an object of the project or an unknown
 * id. Options are the defaults, findAll false, a maxDepth without findAll, findAll true,
 * or findAll with a maxDepth of -1 to 6 or 10.
 */
export function tracePathCase(): fc.Arbitrary<TracePathCase> {
  return fc
    .array(graph({ maxObjects: 5, maxMorphisms: 12 }), { minLength: 1, maxLength: 3 })
    .chain((graphs) => {
      const config: CategoryConfig = {
        categories: graphs.map((category, index) => ({
          id: `C${index}`,
          name: `C${index}`,
          objects: category.objects.map((object) => ({ id: object.id, title: object.title, domain: "pbt" })),
          morphisms: category.morphisms.map((m) => ({
            id: m.id,
            name: m.name,
            source: m.source,
            target: m.target,
            identity: false,
          })),
          compositions: [],
        })),
        functors: [],
        naturalTransformations: [],
      };
      const all = config.categories.flatMap((c) => c.objects.map((o) => o.id));
      return endpoint(all).chain((source) => {
        const home = config.categories.find((c) => c.objects.some((o) => o.id === source));
        const homeIds = home ? home.objects.map((o) => o.id) : all;
        return fc
          .record({
            target: fc.oneof(
              { weight: 1, arbitrary: fc.constant(source) },
              { weight: 4, arbitrary: endpoint(homeIds) },
              { weight: 3, arbitrary: endpoint(all) }
            ),
            options: fc.oneof(
              { weight: 2, arbitrary: fc.constant({}) },
              { weight: 2, arbitrary: fc.constant({ findAll: false }) },
              { weight: 1, arbitrary: fc.record({ maxDepth: fc.integer({ min: -1, max: 6 }) }) },
              { weight: 2, arbitrary: fc.constant({ findAll: true }) },
              { weight: 3, arbitrary: fc.record({ findAll: fc.constant(true), maxDepth: fc.integer({ min: -1, max: 6 }) }) },
              { weight: 1, arbitrary: fc.record({ findAll: fc.constant(true), maxDepth: fc.constant(10) }) }
            ),
          })
          .map(({ target, options }) => ({ config, source, target, options }));
      });
    });
}
