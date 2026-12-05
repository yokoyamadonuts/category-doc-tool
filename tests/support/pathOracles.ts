/**
 * Independent oracles shared by the property tests of paths and traces.
 *
 * Nothing here calls TraversalService or trace.ts: a breadth-first search for
 * distances, a depth-first listing of simple paths, and a breadth-first search
 * over (category, object) states written from the rules P3, A2, D2 and D3.
 * Edges are the morphisms with source !== target and both ends among the objects.
 */
import type { Category } from "../../src/domain/entities/Category";
import type { Morphism } from "../../src/domain/entities/Morphism";
import type { CategoryConfig } from "../../src/infrastructure/parsers/YamlParser";

// =============================================================================
// Paths inside one category
// =============================================================================

export const objectIdsOf = (category: Category): Set<string> => new Set(category.objects.map((object) => object.id));

export function edgesOf(category: Category): Morphism[] {
  const ids = objectIdsOf(category);
  return category.morphisms.filter((m) => m.source !== m.target && ids.has(m.source) && ids.has(m.target));
}

export function outgoingOf(category: Category): Map<string, Morphism[]> {
  const outgoing = new Map<string, Morphism[]>();
  for (const id of objectIdsOf(category)) outgoing.set(id, []);
  for (const edge of edgesOf(category)) outgoing.get(edge.source)?.push(edge);
  return outgoing;
}

/** Fewest edges from source to every object it reaches (source itself: 0). */
export function distancesFrom(category: Category, source: string): Map<string, number> {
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
export function shortestDistance(category: Category, source: string, target: string): number | undefined {
  if (source === target || !objectIdsOf(category).has(target)) return undefined;
  return distancesFrom(category, source).get(target);
}

/** Every simple path from source to target of at most maxDepth edges, as lists of morphism ids. */
export function simplePaths(category: Category, source: string, target: string, maxDepth: number): string[][] {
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

export const key = (ids: readonly string[]): string => JSON.stringify(ids);
export const idsOf = (path: readonly Morphism[]): string[] => path.map((m) => m.id);

/** The path is made of edges of the category, chains from source to target, and visits no object twice. */
export function isSimplePath(path: readonly Morphism[], category: Category, source: string, target: string): boolean {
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
// Paths across categories
// =============================================================================

/** The first category that holds the object, as D1 says. */
export const homeOf = (config: CategoryConfig, object: string): string | undefined =>
  config.categories.find((category) => category.objects.some((o) => o.id === object))?.id;

/**
 * Fewest functor steps to each object of the target category, by the rules D2 and D3:
 * a state is (category, object); a functor moves along objectMapping whatever the
 * image is; a state of the target category reached after at least one step is not
 * left; no state at depth 10 is left. The start state counts at depth 0.
 * Returns object -> steps.
 */
export function expectedFunctorResults(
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
