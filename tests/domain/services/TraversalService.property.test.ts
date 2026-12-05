/**
 * Properties of findPath and findAllPaths on generated graphs.
 * Verifies: REQ-SEARCH-001
 *
 * The oracles below (a breadth-first search for distances, a depth-first
 * listing of simple paths) are written here and never call TraversalService.
 * Edges are the morphisms with source !== target and both ends among the objects.
 */
import { describe, expect, it } from "bun:test";
import fc from "fast-check";
import type { Category } from "../../../src/domain/entities/Category";
import { createCategoryObject } from "../../../src/domain/entities/Object";
import { createCategory } from "../../../src/domain/entities/Category";
import { createMorphism, type Morphism } from "../../../src/domain/entities/Morphism";
import { findAllPaths, findPath } from "../../../src/domain/services/TraversalService";
import { assertProperty, seed } from "../../support/arbitraries";
import { type GraphWithPair, graph, graphWithPair } from "../../support/graphArbitraries";

// =============================================================================
// Oracles
// =============================================================================

const objectIdsOf = (category: Category): Set<string> => new Set(category.objects.map((object) => object.id));

function edgesOf(category: Category): Morphism[] {
  const ids = objectIdsOf(category);
  return category.morphisms.filter((m) => m.source !== m.target && ids.has(m.source) && ids.has(m.target));
}

function outgoingOf(category: Category): Map<string, Morphism[]> {
  const outgoing = new Map<string, Morphism[]>();
  for (const id of objectIdsOf(category)) outgoing.set(id, []);
  for (const edge of edgesOf(category)) outgoing.get(edge.source)?.push(edge);
  return outgoing;
}

/** Fewest edges from source to every object it reaches (source itself: 0). */
function distancesFrom(category: Category, source: string): Map<string, number> {
  const outgoing = outgoingOf(category);
  const distance = new Map<string, number>();
  if (!outgoing.has(source)) return distance;
  distance.set(source, 0);
  const queue = [source];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const edge of outgoing.get(current) ?? []) {
      if (!distance.has(edge.target)) {
        distance.set(edge.target, distance.get(current)! + 1);
        queue.push(edge.target);
      }
    }
  }
  return distance;
}

/** Shortest distance, or undefined when there is no path (or P1/P2 applies). */
function shortestDistance(category: Category, source: string, target: string): number | undefined {
  if (source === target || !objectIdsOf(category).has(target)) return undefined;
  return distancesFrom(category, source).get(target);
}

/** Every simple path from source to target of at most maxDepth edges, as lists of morphism ids. */
function simplePaths(category: Category, source: string, target: string, maxDepth: number): string[][] {
  const ids = objectIdsOf(category);
  if (source === target || !ids.has(source) || !ids.has(target)) return [];
  const outgoing = outgoingOf(category);
  const found: string[][] = [];
  const walk = (current: string, path: string[], seen: Set<string>) => {
    if (current === target) {
      found.push([...path]);
      return;
    }
    if (path.length >= maxDepth) return;
    for (const edge of outgoing.get(current) ?? []) {
      if (seen.has(edge.target)) continue;
      seen.add(edge.target);
      path.push(edge.id);
      walk(edge.target, path, seen);
      path.pop();
      seen.delete(edge.target);
    }
  };
  walk(source, [], new Set([source]));
  return found;
}

const key = (ids: readonly string[]): string => JSON.stringify(ids);
const idsOf = (path: readonly Morphism[]): string[] => path.map((m) => m.id);

// =============================================================================
// Checks shared by both functions
// =============================================================================

/** The path is made of edges of the category, chains from source to target, and visits no object twice. */
function isSimplePath(path: readonly Morphism[], category: Category, source: string, target: string): boolean {
  if (path.length === 0) return false;
  const edges = new Set<Morphism>(edgesOf(category));
  if (!path.every((m) => category.morphisms.includes(m) && edges.has(m))) return false;
  if (path[0].source !== source || path[path.length - 1].target !== target) return false;
  for (let i = 1; i < path.length; i++) {
    if (path[i - 1].target !== path[i].source) return false;
  }
  const visited = [source, ...path.map((m) => m.target)];
  return new Set(visited).size === visited.length;
}

// =============================================================================
// Generator distribution
// =============================================================================

type Features = { cycle: boolean; selfLoop: boolean; unreachable: boolean; parallel: boolean };

function featuresOf(category: Category): Features {
  const edges = edgesOf(category);
  const ids = [...objectIdsOf(category)];
  const edgeKeys = edges.map((edge) => key([edge.source, edge.target]));
  let cycle = false;
  let unreachable = false;
  for (const from of ids) {
    const distance = distancesFrom(category, from);
    // A cycle through `from`: some edge leads back to it from something it reaches.
    if (edges.some((edge) => edge.target === from && distance.has(edge.source))) cycle = true;
    if (ids.some((to) => to !== from && !distance.has(to))) unreachable = true;
  }
  return {
    cycle,
    selfLoop: category.morphisms.some((m) => m.source === m.target),
    unreachable,
    parallel: new Set(edgeKeys).size < edgeKeys.length,
  };
}

/** Ordered pairs of distinct objects: [reachable, all]. */
function reachablePairs(category: Category): [number, number] {
  const ids = [...objectIdsOf(category)];
  let reachable = 0;
  let all = 0;
  for (const from of ids) {
    const distance = distancesFrom(category, from);
    for (const to of ids) {
      if (to === from) continue;
      all++;
      if (distance.has(to)) reachable++;
    }
  }
  return [reachable, all];
}

describe("graph generator", () => {
  it("produces cycles, self-loops, unreachable objects and parallel morphisms often enough", () => {
    const sample = fc.sample(graph(), { seed, numRuns: 200 });
    const features = sample.map(featuresOf);
    const fraction = (pick: (f: Features) => boolean) => features.filter(pick).length / features.length;
    for (const share of [
      fraction((f) => f.cycle),
      fraction((f) => f.selfLoop),
      fraction((f) => f.unreachable),
      fraction((f) => f.parallel),
    ]) {
      expect(share).toBeGreaterThanOrEqual(0.2);
      expect(share).toBeLessThanOrEqual(0.95);
    }
    const [reachable, all] = sample.map(reachablePairs).reduce(([r, a], [r2, a2]) => [r + r2, a + a2], [0, 0]);
    expect(reachable / all).toBeGreaterThanOrEqual(0.2);
    expect(reachable / all).toBeLessThanOrEqual(0.8);
  });

  it("makes categories with distinct ids within the stated sizes", () => {
    for (const category of fc.sample(graph(), { seed, numRuns: 200 })) {
      expect(category.objects.length).toBeGreaterThanOrEqual(1);
      expect(category.objects.length).toBeLessThanOrEqual(7);
      expect(category.morphisms.length).toBeLessThanOrEqual(16);
      expect(new Set(category.objects.map((o) => o.id)).size).toBe(category.objects.length);
      expect(new Set(category.morphisms.map((m) => m.id)).size).toBe(category.morphisms.length);
    }
  });
});

// =============================================================================
// findPath
// =============================================================================

describe("findPath properties", () => {
  it("returns a shortest simple path, and nothing exactly when there is none", async () => {
    await assertProperty(
      fc.property(graphWithPair(), ({ category, source, target }: GraphWithPair) => {
        const path = findPath(source, target, category);
        const distance = shortestDistance(category, source, target);
        // Empty exactly for P1 (same object), P2 (unknown end) or no path.
        expect(path.length === 0).toBe(distance === undefined);
        if (path.length > 0) {
          expect(isSimplePath(path, category, source, target)).toBe(true);
          expect(path.length).toBe(distance!);
        }
      }),
      300
    );
  });
});

// =============================================================================
// findAllPaths
// =============================================================================

const depthChoice = fc.option(fc.integer({ min: 0, max: 8 }), { nil: undefined });

describe("findAllPaths properties", () => {
  it("returns every simple path of at most maxDepth edges, once each, shortest first", async () => {
    await assertProperty(
      fc.property(graphWithPair(), depthChoice, ({ category, source, target }: GraphWithPair, depth) => {
        const paths = depth === undefined ? findAllPaths(source, target, category) : findAllPaths(source, target, category, depth);
        const limit = depth ?? 10;
        for (const path of paths) {
          expect(isSimplePath(path, category, source, target)).toBe(true);
          expect(path.length).toBeLessThanOrEqual(limit);
        }
        const keys = paths.map((path) => key(idsOf(path)));
        expect(new Set(keys).size).toBe(keys.length);
        for (let i = 1; i < paths.length; i++) {
          expect(paths[i - 1].length).toBeLessThanOrEqual(paths[i].length);
        }
        const expected = simplePaths(category, source, target, limit).map(key);
        expect(new Set(keys)).toEqual(new Set(expected));
      }),
      300
    );
  });

  it("starts with a path as long as findPath's when one is within maxDepth", async () => {
    await assertProperty(
      fc.property(graphWithPair(), depthChoice, ({ category, source, target }: GraphWithPair, depth) => {
        const limit = depth ?? 10;
        const distance = shortestDistance(category, source, target);
        const paths = depth === undefined ? findAllPaths(source, target, category) : findAllPaths(source, target, category, depth);
        if (distance !== undefined && distance <= limit) {
          expect(paths.length).toBeGreaterThan(0);
          expect(paths[0].length).toBe(findPath(source, target, category).length);
        }
      }),
      200
    );
  });
});

describe("default maxDepth", () => {
  // A chain o0 → o1 → ... → o12 (12 edges): longer than the default depth of 10.
  const names = Array.from({ length: 13 }, (_, i) => `o${i}`);
  const chain = createCategory(
    "chain",
    "chain",
    names.map((id) => createCategoryObject(id, id, "pbt")),
    names.slice(1).map((target, i) => createMorphism(`m${i}`, `m${i}`, names[i], target))
  );

  it("findAllPaths stops at 10 edges, while findPath has no depth limit", () => {
    expect(findAllPaths("o0", "o10", chain).map((p) => p.length)).toEqual([10]);
    expect(findAllPaths("o0", "o11", chain)).toEqual([]);
    expect(findAllPaths("o0", "o12", chain)).toEqual([]);
    expect(findPath("o0", "o11", chain).length).toBe(11);
    expect(findPath("o0", "o12", chain).length).toBe(12);
    expect(findAllPaths("o0", "o12", chain, 12).map((p) => p.length)).toEqual([12]);
  });
});
