/**
 * Builds catdoc-verify's input from the parsed category.yaml.
 * The shape follows vendor/catdoc-verified/README.md; fields the verifier
 * does not read (titles, domains, metadata, content) are not sent.
 */

import type { CategoryConfig } from "../parsers/YamlParser";

export function toVerifierInput(config: CategoryConfig): unknown {
  return {
    categories: config.categories.map((category) => ({
      id: category.id,
      name: category.name,
      objects: category.objects.map((object) => ({ id: object.id })),
      morphisms: category.morphisms.map((morphism) => ({
        id: morphism.id,
        name: morphism.name,
        source: morphism.source,
        target: morphism.target,
        identity: morphism.identity,
      })),
      compositions: category.compositions.map((composition) => ({
        first: composition.first,
        then: composition.then,
        result: composition.result,
      })),
    })),
    functors: config.functors.map((functor) => ({
      id: functor.id,
      name: functor.name,
      sourceCategory: functor.sourceCategory,
      targetCategory: functor.targetCategory,
      objectMapping: functor.objectMapping,
      morphismMapping: functor.morphismMapping,
    })),
    naturalTransformations: config.naturalTransformations.map((transformation) => ({
      id: transformation.id,
      name: transformation.name,
      sourceFunctor: transformation.sourceFunctor,
      targetFunctor: transformation.targetFunctor,
      components: transformation.components,
    })),
  };
}
