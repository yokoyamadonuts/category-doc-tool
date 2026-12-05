/**
 * Properties of tracePath and traceDomainPath on generated projects.
 * Verifies: REQ-SEARCH-001
 *
 * Projects are plain CategoryConfig data turned into entities by YamlParser.toEntities,
 * the conversion the CLI and the MCP server use; the source category is the first one
 * that holds the source, as they pick it. The oracles live in tests/support/pathOracles.ts
 * and never call trace.ts or TraversalService. One property checks that tracePath hands
 * over to findPath and findAllPaths (T2), and one that traceDomainPath maps what
 * findDomainPath returns (R3).
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import type { Category } from "../../../src/domain/entities/Category";
import type { Morphism } from "../../../src/domain/entities/Morphism";
import { tracePath, traceDomainPath } from "../../../src/application/cli/trace";
import { findAllPaths, findDomainPath, findPath } from "../../../src/domain/services/TraversalService";
import { type CategoryConfig, YamlParser } from "../../../src/infrastructure/parsers/YamlParser";
import { assertProperty, seed } from "../../support/arbitraries";
import {
  type DomainPathCase,
  type TracePathCase,
  domainPathCase,
  tracePathCase,
} from "../../support/graphArbitraries";
import {
  expectedFunctorResults,
  homeOf,
  idsOf,
  isSimplePath,
  key,
  objectIdsOf,
  shortestDistance,
  simplePaths,
} from "../../support/pathOracles";

// =============================================================================
// tracePath
// =============================================================================

/** The call the CLI makes: the first category holding the source, or undefined (the CLI reports an error). */
function runTracePath({ config, source, target, options }: TracePathCase) {
  const { categories } = new YamlParser().toEntities(config);
  const category: Category | undefined = categories.find((c) => c.objects.some((o) => o.id === source));
  return { category, categories, result: category && tracePath(source, target, category, options) };
}

type TraceFeatures = {
  known: boolean;
  same: boolean;
  /** source !== target, both in the source's category, and a path exists. */
  reachable: boolean;
  /** source !== target, both in the source's category, and no path exists. */
  unreachable: boolean;
  /** The target is an object of another category only. */
  otherCategory: boolean;
  unknownTarget: boolean;
  findAll: boolean;
  found: boolean;
};

function traceFeaturesOf(example: TracePathCase): TraceFeatures {
  const { category, categories, result } = runTracePath(example);
  const { source, target, options } = example;
  const inHome = category !== undefined && objectIdsOf(category).has(target);
  const inProject = categories.some((c) => objectIdsOf(c).has(target));
  const distance = category && shortestDistance(category, source, target);
  return {
    known: category !== undefined,
    same: category !== undefined && source === target,
    reachable: inHome && source !== target && distance !== undefined,
    unreachable: inHome && source !== target && distance === undefined,
    otherCategory: category !== undefined && !inHome && inProject,
    unknownTarget: category !== undefined && !inProject,
    findAll: options.findAll === true,
    found: result?.found === true,
  };
}

describe("tracePathCase generator", () => {
  it("makes known sources, equal ends, reachable and unreachable pairs, other categories, unknown targets and both modes", () => {
    const sample = fc.sample(tracePathCase(), { seed, numRuns: 400 });
    const features = sample.map(traceFeaturesOf);
    const share = (pick: (f: TraceFeatures) => boolean) => features.filter(pick).length / features.length;
    for (const [name, value, low, high] of [
      ["known source", share((f) => f.known), 0.8, 0.97],
      ["source == target", share((f) => f.same), 0.1, 0.55],
      ["reachable in the same category", share((f) => f.reachable), 0.08, 0.7],
      ["unreachable in the same category", share((f) => f.unreachable), 0.08, 0.5],
      ["target in another category", share((f) => f.otherCategory), 0.03, 0.4],
      ["unknown target", share((f) => f.unknownTarget), 0.03, 0.5],
      ["findAll", share((f) => f.findAll), 0.4, 0.8],
      ["found", share((f) => f.found), 0.4, 0.9],
    ] as const) {
      expect([name, value >= low && value <= high]).toEqual([name, true]);
    }
  });

  it("makes projects of 1 to 3 categories that go through toEntities", () => {
    for (const { config } of fc.sample(tracePathCase(), { seed, numRuns: 200 })) {
      expect(config.categories.length).toBeGreaterThanOrEqual(1);
      expect(config.categories.length).toBeLessThanOrEqual(3);
      new YamlParser().toEntities(config);
    }
  });
});

/** The first morphism from `object` to itself in the data, as T1 says. */
const firstSelfLoop = (category: Category, object: string): Morphism | undefined =>
  category.morphisms.find((m) => m.source === object && m.target === object);

describe("tracePath properties", () => {
  it("a path from a source to itself is its first self-loop, or the empty path (T1, K3, K4)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath({ ...example, target: example.source });
        if (!category || !result) return;
        const loop = firstSelfLoop(category, example.source);
        expect(result.found).toBe(true);
        expect(result.source).toBe(example.source);
        expect(result.target).toBe(example.source);
        if (loop) {
          expect(result.paths.length).toBe(1);
          expect(result.paths[0].length).toBe(1);
          expect(result.paths[0][0]).toBe(loop);
          expect(result.shortestPath?.length).toBe(1);
          expect(result.shortestPath?.[0]).toBe(loop);
          expect(result.shortestPathLength).toBe(1);
        } else {
          expect(result.paths).toEqual([[]]);
          expect(result.shortestPath).toEqual([]);
          expect(result.shortestPathLength).toBe(0);
        }
      }),
      200
    );
  });

  it("a target that is not the source is found exactly when the oracle's search finds a path (T2)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath(example);
        if (!category || !result || example.source === example.target) return;
        const { source, target, options } = example;
        const limit = options.maxDepth ?? 10;
        const expected = options.findAll
          ? simplePaths(category, source, target, limit)
          : shortestDistance(category, source, target) === undefined
            ? []
            : [[]];
        expect(result.source).toBe(source);
        expect(result.target).toBe(target);
        expect(result.found).toBe(expected.length > 0);
        expect(result.found).toBe(result.paths.length > 0);
        if (!result.found) {
          // The shortest path and its length are absent, not just undefined.
          expect(Object.keys(result).sort()).toEqual(["found", "paths", "source", "target"]);
        }
      }),
      300
    );
  });

  it("every path is made of the category's own edges, chains from source to target and is simple (T2)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath(example);
        if (!category || !result || example.source === example.target) return;
        for (const path of result.paths) {
          expect(isSimplePath(path, category, example.source, example.target)).toBe(true);
        }
      }),
      300
    );
  });

  it("findAll lists the simple paths up to maxDepth, shortest first; otherwise one shortest path (T2, T3)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath(example);
        if (!category || !result || example.source === example.target) return;
        const { source, target, options } = example;
        if (options.findAll) {
          const expected = simplePaths(category, source, target, options.maxDepth ?? 10);
          expect(result.paths.map((p) => key(idsOf(p))).sort()).toEqual(expected.map(key).sort());
          const lengths = result.paths.map((p) => p.length);
          expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
        } else {
          const distance = shortestDistance(category, source, target);
          expect(result.paths.length).toBe(distance === undefined ? 0 : 1);
          // The search for one path has no depth limit; maxDepth is not consulted.
          if (distance !== undefined) expect(result.paths[0].length).toBe(distance);
        }
      }),
      300
    );
  });

  it("the shortest path is the first of the paths, of the fewest edges, and its length is reported (T3)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath(example);
        if (!category || !result || example.source === example.target || !result.found) return;
        const fewest = Math.min(...result.paths.map((p) => p.length));
        expect(result.shortestPath).toBe(result.paths[0]);
        expect(result.shortestPathLength).toBe(fewest);
        expect(result.shortestPath?.length).toBe(fewest);
        // found implies the shortest path is within maxDepth, so it equals the oracle's distance.
        const distance = shortestDistance(category, example.source, example.target);
        expect(distance).toBe(fewest);
      }),
      300
    );
  });

  it("with findAll, a shortest distance above maxDepth is not found (T2, A4)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), fc.integer({ min: -1, max: 6 }), (example, maxDepth) => {
        const findAll = { ...example, options: { findAll: true, maxDepth } };
        const { category, result } = runTracePath(findAll);
        if (!category || !result || example.source === example.target) return;
        const distance = shortestDistance(category, example.source, example.target);
        expect(result.found).toBe(distance !== undefined && distance <= maxDepth);
        if (result.found) expect(result.shortestPathLength).toBe(distance);
      }),
      300
    );
  });

  it("hands over to findPath and findAllPaths, with maxDepth 10 when none is given (T2)", async () => {
    await assertProperty(
      fc.property(tracePathCase(), (example) => {
        const { category, result } = runTracePath(example);
        if (!category || !result || example.source === example.target) return;
        const { source, target, options } = example;
        if (options.findAll) {
          expect(result.paths).toEqual(findAllPaths(source, target, category, options.maxDepth ?? 10));
        } else {
          const single = findPath(source, target, category);
          expect(result.paths).toEqual(single.length > 0 ? [single] : []);
        }
      }),
      200
    );
  });
});

// =============================================================================
// traceDomainPath
// =============================================================================

function runTraceDomainPath({ config, sourceObject, targetCategory }: DomainPathCase) {
  const { categories, functors, naturalTransformations } = new YamlParser().toEntities(config);
  return {
    functors,
    result: traceDomainPath(sourceObject, targetCategory, categories, functors, naturalTransformations),
    categories,
    naturalTransformations,
  };
}

type DomainFeatures = { unknownSource: boolean; sameCategory: boolean; reached: boolean; notReached: boolean; longPath: boolean };

function domainFeaturesOf(example: DomainPathCase): DomainFeatures {
  const home = homeOf(example.config, example.sourceObject);
  const { result } = runTraceDomainPath(example);
  return {
    unknownSource: home === undefined,
    sameCategory: home !== undefined && home === example.targetCategory,
    reached: home !== undefined && home !== example.targetCategory && result.found,
    notReached: home !== undefined && home !== example.targetCategory && !result.found,
    longPath: result.paths.some((p) => p.steps.length >= 2),
  };
}

describe("traceDomainPath cases", () => {
  it("has unknown sources, same-category targets, reached and unreached targets and multi-step paths", () => {
    const features = fc.sample(domainPathCase(), { seed, numRuns: 1000 }).map(domainFeaturesOf);
    const share = (pick: (f: DomainFeatures) => boolean) => features.filter(pick).length / features.length;
    for (const [name, value, low, high] of [
      ["unknown source", share((f) => f.unknownSource), 0.03, 0.4],
      ["source in the target category", share((f) => f.sameCategory), 0.1, 0.6],
      ["reached through functors", share((f) => f.reached), 0.1, 0.7],
      ["not reached", share((f) => f.notReached), 0.1, 0.7],
      ["two or more steps", share((f) => f.longPath), 0.04, 0.6],
    ] as const) {
      expect([name, value >= low && value <= high]).toEqual([name, true]);
    }
  });
});

describe("traceDomainPath properties", () => {
  it("an unknown source is not found; a source already in the target category is the empty path (R1, R2)", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { result } = runTraceDomainPath(example);
        const home = homeOf(example.config, example.sourceObject);
        expect(result.source).toBe(example.sourceObject);
        expect(result.targetCategory).toBe(example.targetCategory);
        if (home === undefined) {
          expect(result).toEqual({ source: example.sourceObject, targetCategory: example.targetCategory, found: false, paths: [] });
        } else if (home === example.targetCategory) {
          expect(result.found).toBe(true);
          expect(result.paths).toEqual([
            { steps: [], resultObject: example.sourceObject, targetCategory: example.targetCategory },
          ]);
        }
      }),
      300
    );
  });

  it("every step is a functor of the data that walks the source's category to the target category (R3)", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { result } = runTraceDomainPath(example);
        const home = homeOf(example.config, example.sourceObject);
        if (home === undefined || home === example.targetCategory) return;
        expect(result.found).toBe(result.paths.length > 0);
        for (const path of result.paths) {
          expect(path.targetCategory).toBe(example.targetCategory);
          expect(path.steps.length).toBeGreaterThan(0);
          let category = home;
          let object = example.sourceObject;
          for (const step of path.steps) {
            // Only id, name and type: fromObject and toObject are never filled (K7); and no natural
            // transformation appears outside the same-category case (K1).
            expect(Object.keys(step).sort()).toEqual(["id", "name", "type"]);
            expect(step.type).toBe("functor");
            const data = example.config.functors.find((f) => f.id === step.id);
            expect(data).toBeDefined();
            expect(step.name).toBe(data!.name);
            expect(data!.sourceCategory).toBe(category);
            expect(Object.hasOwn(data!.objectMapping, object)).toBe(true);
            object = data!.objectMapping[object];
            category = data!.targetCategory;
          }
          expect(category).toBe(example.targetCategory);
          expect(path.resultObject).toBe(object);
        }
      }),
      300
    );
  });

  it("every object the oracle reaches in the target category is the result of some path, and nothing else is (R3)", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { result } = runTraceDomainPath(example);
        const home = homeOf(example.config, example.sourceObject);
        if (home === undefined || home === example.targetCategory) return;
        const expected = expectedFunctorResults(example.config, example.sourceObject, example.targetCategory);
        expect(result.found).toBe(expected.size > 0);
        for (const object of expected.keys()) {
          expect(result.paths.some((p) => p.resultObject === object)).toBe(true);
        }
        // One path per reached object, at its fewest steps.
        expect(new Map(result.paths.map((p) => [p.resultObject, p.steps.length]))).toEqual(expected);
        expect(result.paths.length).toBe(expected.size);
      }),
      300
    );
  });

  it("the paths are findDomainPath's results with each step reduced to type, id and name (R3)", async () => {
    await assertProperty(
      fc.property(domainPathCase(), (example) => {
        const { result, functors, categories, naturalTransformations } = runTraceDomainPath(example);
        const delegated = findDomainPath(example.sourceObject, example.targetCategory, categories, functors, naturalTransformations);
        const home = homeOf(example.config, example.sourceObject);
        if (home === undefined || home === example.targetCategory) return;
        expect(result.paths).toEqual(
          delegated.map((path) => ({
            steps: path.steps.map((step) => {
              const functor = functors.find((f) => f === step);
              expect(functor).toBeDefined();
              return { type: "functor", id: functor!.id, name: functor!.name };
            }),
            resultObject: path.resultObject,
            targetCategory: example.targetCategory,
          }))
        );
      }),
      200
    );
  });
});

// =============================================================================
// Pinned behaviour: small concrete cases
// =============================================================================

const config = (extra: Partial<CategoryConfig> = {}): CategoryConfig => ({
  categories: [
    {
      id: "A",
      name: "A",
      objects: ["x", "y"].map((id) => ({ id, title: id, domain: "d" })),
      morphisms: [{ id: "f", name: "f", source: "x", target: "y", identity: false }],
      compositions: [],
    },
  ],
  functors: [],
  naturalTransformations: [],
  ...extra,
});

describe("tracePath pinned behaviour", () => {
  it("returns a self-loop that is not an identity as the identity path (K3)", () => {
    const project = config();
    project.categories[0].morphisms.push({ id: "loop", name: "loop", source: "x", target: "x", identity: false });
    const { categories } = new YamlParser().toEntities(project);
    const result = tracePath("x", "x", categories[0]);
    expect(result.paths.map(idsOf)).toEqual([["loop"]]);
    expect(result.shortestPathLength).toBe(1);
  });

  it("finds a path from an object that is not in the category when source equals target (K4)", () => {
    const { categories } = new YamlParser().toEntities(config());
    expect(tracePath("ghost", "ghost", categories[0])).toEqual({
      source: "ghost",
      target: "ghost",
      found: true,
      paths: [[]],
      shortestPath: [],
      shortestPathLength: 0,
    });
  });
});
