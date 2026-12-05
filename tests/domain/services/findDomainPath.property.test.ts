/**
 * Properties of findDomainPath on generated categories, functors and natural transformations.
 * Verifies: REQ-SEARCH-001
 *
 * The oracle is a plain breadth-first search over (category, object) states, written
 * here from the rules of the function (D2, D3) without calling TraversalService.
 * Inputs are plain CategoryConfig data turned into entities by YamlParser.toEntities,
 * the conversion the CLI and the MCP server use.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import type { Functor } from "../../../src/domain/entities/Functor";
import type { NaturalTransformation } from "../../../src/domain/entities/NaturalTransformation";
import { findDomainPath, type TransformationPath } from "../../../src/domain/services/TraversalService";
import { type CategoryConfig, YamlParser } from "../../../src/infrastructure/parsers/YamlParser";
import { assertProperty, seed } from "../../support/arbitraries";
import { type DomainPathCase, domainPathCase } from "../../support/graphArbitraries";

// =============================================================================
// Helpers and the oracle
// =============================================================================

const isFunctor = (step: Functor | NaturalTransformation): step is Functor => "sourceCategory" in step;

function run({ config, sourceObject, targetCategory }: DomainPathCase) {
  const { categories, functors, naturalTransformations } = new YamlParser().toEntities(config);
  return {
    categories,
    functors,
    naturalTransformations,
    paths: findDomainPath(sourceObject, targetCategory, categories, functors, naturalTransformations),
  };
}

/** The first category that holds the object, as D1 says. */
const homeOf = (config: CategoryConfig, object: string): string | undefined =>
  config.categories.find((category) => category.objects.some((o) => o.id === object))?.id;

/**
 * Fewest functor steps to each object of the target category, by the rules D2 and D3:
 * a state is (category, object); a functor moves along objectMapping whatever the
 * image is; a state of the target category reached after at least one step is not
 * left; no state at depth 10 is left. The start state counts at depth 0.
 * Returns object -> steps.
 */
function expectedFunctorResults(
  config: CategoryConfig,
  source: string,
  targetCategory: string
): Map<string, number> {
  const start = homeOf(config, source);
  const results = new Map<string, number>();
  if (start === undefined) return results;
  const key = (category: string, object: string) => JSON.stringify([category, object]);
  const depth = new Map<string, number>([[key(start, source), 0]]);
  if (start === targetCategory) results.set(source, 0);
  let frontier = [{ category: start, object: source }];
  for (let steps = 0; steps < 10 && frontier.length > 0; steps++) {
    const next: typeof frontier = [];
    for (const { category, object } of frontier) {
      if (category === targetCategory && steps > 0) continue;
      for (const functor of config.functors) {
        if (functor.sourceCategory !== category) continue;
        if (!Object.hasOwn(functor.objectMapping, object)) continue;
        const image = functor.objectMapping[object];
        const state = key(functor.targetCategory, image);
        if (depth.has(state)) continue;
        depth.set(state, steps + 1);
        next.push({ category: functor.targetCategory, object: image });
        if (functor.targetCategory === targetCategory) results.set(image, steps + 1);
      }
    }
    frontier = next;
  }
  return results;
}

/** Applies the objectMapping of each functor in turn; undefined when one has no image. */
function applyMappings(steps: Functor[], start: string): string | undefined {
  let object: string | undefined = start;
  for (const step of steps) {
    object = object === undefined ? undefined : step.objectMapping.get(object);
  }
  return object;
}

const functorOnly = (path: TransformationPath): boolean => path.steps.every(isFunctor);

// =============================================================================
// Generator
// =============================================================================

type Features = {
  functorCycle: boolean;
  selfFunctor: boolean;
  missingCategory: boolean;
  missingObject: boolean;
  sameCategory: boolean;
  natTransSingleton: boolean;
  noResult: boolean;
  reaches: boolean;
};

function featuresOf(example: DomainPathCase): Features {
  const { config, sourceObject, targetCategory } = example;
  const categoryIds = new Set(config.categories.map((c) => c.id));
  const objectIds = new Set(config.categories.flatMap((c) => c.objects.map((o) => o.id)));
  const known = config.functors.filter(
    (f) => categoryIds.has(f.sourceCategory) && categoryIds.has(f.targetCategory)
  );
  // A directed cycle among the categories (a functor from a category to itself counts).
  const cyclic = [...categoryIds].some((start) => {
    const seen = new Set<string>();
    const stack = known.filter((f) => f.sourceCategory === start).map((f) => f.targetCategory);
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === start) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const f of known) if (f.sourceCategory === current) stack.push(f.targetCategory);
    }
    return false;
  });
  const home = homeOf(config, sourceObject);
  const { paths } = run(example);
  return {
    functorCycle: cyclic,
    selfFunctor: config.functors.some((f) => f.sourceCategory === f.targetCategory),
    missingCategory: config.functors.some(
      (f) => !categoryIds.has(f.sourceCategory) || !categoryIds.has(f.targetCategory)
    ),
    missingObject: config.functors.some((f) => Object.values(f.objectMapping).some((o) => !objectIds.has(o))),
    sameCategory: home !== undefined && home === targetCategory,
    natTransSingleton: paths.some((p) => !functorOnly(p)),
    noResult: paths.length === 0,
    reaches: paths.some((p) => p.steps.length > 0 && functorOnly(p)),
  };
}

describe("domainPathCase generator", () => {
  it("produces cycles, missing ends, same-category searches, singletons and empty results often enough", () => {
    const sample = fc.sample(domainPathCase(), { seed, numRuns: 300 });
    const features = sample.map(featuresOf);
    const share = (pick: (f: Features) => boolean) => features.filter(pick).length / features.length;
    for (const value of [
      share((f) => f.functorCycle),
      share((f) => f.selfFunctor),
      share((f) => f.missingCategory),
      share((f) => f.missingObject),
      share((f) => f.sameCategory),
      share((f) => f.natTransSingleton),
      share((f) => f.noResult),
      share((f) => f.reaches),
    ]) {
      expect(value).toBeGreaterThanOrEqual(0.1);
      expect(value).toBeLessThanOrEqual(0.9);
    }
  });

  it("makes 2 to 4 categories with distinct object ids, up to 12 in all, and valid entities", () => {
    for (const { config } of fc.sample(domainPathCase(), { seed, numRuns: 300 })) {
      expect(config.categories.length).toBeGreaterThanOrEqual(2);
      expect(config.categories.length).toBeLessThanOrEqual(4);
      const objects = config.categories.flatMap((c) => c.objects.map((o) => o.id));
      expect(objects.length).toBeLessThanOrEqual(12);
      expect(new Set(objects).size).toBe(objects.length);
      expect(new Set(config.categories.map((c) => c.id)).size).toBe(config.categories.length);
      expect(config.functors.length).toBeLessThanOrEqual(6);
      expect(config.naturalTransformations.length).toBeLessThanOrEqual(3);
      new YamlParser().toEntities(config);
    }
  });
});

// =============================================================================
// Properties
// =============================================================================

describe("findDomainPath properties", () => {
  it("every functor-only result walks the objectMapping from the source into the target category", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { paths } = run(example);
        const start = homeOf(example.config, example.sourceObject);
        for (const path of paths.filter(functorOnly)) {
          const steps = path.steps as Functor[];
          expect(steps.length).toBeLessThanOrEqual(10);
          let category = start;
          let object = example.sourceObject;
          steps.forEach((step, index) => {
            expect(step.sourceCategory).toBe(category);
            object = step.objectMapping.get(object)!;
            expect(object).toBeDefined();
            category = step.targetCategory;
            // Only the last step may enter the target category.
            expect(category === example.targetCategory).toBe(index === steps.length - 1);
          });
          if (steps.length > 0) expect(category).toBe(example.targetCategory);
          expect(path.resultObject).toBe(applyMappings(steps, example.sourceObject) ?? example.sourceObject);
        }
      }),
      300
    );
  });

  it("the functor-only results are the objects the search reaches, once each, at their fewest steps", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { paths } = run(example);
        const found = paths.filter(functorOnly);
        const expected = expectedFunctorResults(example.config, example.sourceObject, example.targetCategory);
        expect(new Set(found.map((p) => p.resultObject)).size).toBe(found.length);
        expect(new Map(found.map((p) => [p.resultObject, p.steps.length]))).toEqual(expected);
      }),
      300
    );
  });

  it("results come in order of the number of steps", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const lengths = run(example).paths.map((p) => p.steps.length);
        expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
      }),
      300
    );
  });

  it("a natural transformation step appears only alone, once per transformation with the source in its components", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { paths, naturalTransformations } = run(example);
        const withNat = paths.filter((p) => !functorOnly(p));
        const home = homeOf(example.config, example.sourceObject);
        const owners = home === example.targetCategory ? naturalTransformations : [];
        const expected = owners.filter((n) => n.components.has(example.sourceObject));
        expect(withNat.length).toBe(expected.length);
        for (const path of withNat) {
          expect(path.steps.length).toBe(1);
          expect(path.resultObject).toBe(example.sourceObject);
        }
        expect(new Set(withNat.map((p) => p.steps[0])).size).toBe(withNat.length);
        for (const n of expected) expect(withNat.some((p) => p.steps[0] === n)).toBe(true);
      }),
      300
    );
  });

  it("a source already in the target category gives the empty path once; an unknown source gives nothing", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { paths } = run(example);
        const home = homeOf(example.config, example.sourceObject);
        if (home === undefined) {
          expect(paths).toEqual([]);
          return;
        }
        const empty = paths.filter((p) => p.steps.length === 0);
        if (home === example.targetCategory) {
          expect(empty).toEqual([{ steps: [], resultObject: example.sourceObject }]);
        } else {
          expect(empty).toEqual([]);
        }
      }),
      300
    );
  });
});

// =============================================================================
// Pinned behaviour: small concrete cases
// =============================================================================

const category = (id: string, objects: string[]) => ({
  id,
  name: id,
  objects: objects.map((o) => ({ id: o, title: o, domain: "d" })),
  morphisms: [],
  compositions: [],
});
const functor = (id: string, from: string, to: string, objectMapping: Record<string, string>) => ({
  id,
  name: id,
  sourceCategory: from,
  targetCategory: to,
  objectMapping,
  morphismMapping: {},
});

describe("findDomainPath pinned behaviour", () => {
  it("starts from the first category that holds the source object (D1)", () => {
    const config: CategoryConfig = {
      categories: [category("A", ["x"]), category("B", ["x", "y"]), category("C", ["z"])],
      functors: [functor("FB", "B", "C", { x: "z" })],
      naturalTransformations: [],
    };
    expect(run({ config, sourceObject: "x", targetCategory: "C" }).paths).toEqual([]);
    config.functors.push(functor("FA", "A", "C", { x: "z" }));
    const { paths, functors } = run({ config, sourceObject: "x", targetCategory: "C" });
    expect(paths).toEqual([{ steps: [functors[1]], resultObject: "z" }]);
  });

  it("returns an image that is not an object of the target category (K5)", () => {
    const config: CategoryConfig = {
      categories: [category("A", ["x"]), category("B", ["b"])],
      functors: [functor("F", "A", "B", { x: "ghost" })],
      naturalTransformations: [],
    };
    const { paths, functors } = run({ config, sourceObject: "x", targetCategory: "B" });
    expect(paths).toEqual([{ steps: [functors[0]], resultObject: "ghost" }]);
  });

  it("keeps one shortest path per object and does not leave the target category and come back (K6)", () => {
    const config: CategoryConfig = {
      categories: [category("A", ["x"]), category("B", ["b", "b2"]), category("C", ["c"])],
      functors: [
        functor("F1", "A", "B", { x: "b" }),
        functor("F1'", "A", "B", { x: "b" }),
        functor("F2", "B", "C", { b: "c" }),
        functor("F3", "C", "B", { c: "b2" }),
      ],
      naturalTransformations: [],
    };
    const { paths, functors } = run({ config, sourceObject: "x", targetCategory: "B" });
    expect(paths).toEqual([{ steps: [functors[0]], resultObject: "b" }]);
  });
});
