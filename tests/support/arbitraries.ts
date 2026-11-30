/**
 * Generators and seed handling for the property-based tests (*.property.test.ts).
 *
 * Every property runs through assertProperty, which takes the seed from
 * $FC_SEED (an integer) or DEFAULT_SEED, so a run can be repeated exactly.
 */
import fc from "fast-check";
import type {
  CategoryConfig,
  CategoryConfigItem,
  CompositionConfig,
  FunctorConfig,
  MorphismConfig,
  NaturalTransformationConfig,
} from "../../src/infrastructure/parsers/YamlParser";
import type { VerificationEntry, VerificationReport } from "../../src/infrastructure/verifier/types";

// =============================================================================
// Seed
// =============================================================================

/** The seed used when $FC_SEED is not given (CI runs with this one). */
export const DEFAULT_SEED = 20261130;

function readSeed(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_SEED;
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new Error(`FC_SEED must be an integer, got ${JSON.stringify(raw)}`);
  }
  return value;
}

export const seed = readSeed(process.env.FC_SEED);

/**
 * Runs a property with the shared seed. Prints nothing when it holds; when it
 * fails, the error has fast-check's report (seed, path, counterexample) and
 * the command that repeats the run.
 */
export async function assertProperty<Ts>(
  property: fc.IProperty<Ts> | fc.IAsyncProperty<Ts>,
  numRuns: number
): Promise<void> {
  try {
    await fc.assert(property as fc.IRawProperty<Ts>, { seed, numRuns });
  } catch (error) {
    const report = error instanceof Error ? error.message : String(error);
    throw new Error(`${report}\n\nReproduce with: FC_SEED=${seed} bun run test:pbt`, { cause: error });
  }
}

// =============================================================================
// Strings
// =============================================================================

/** Pieces that are awkward for YAML or meaningful in the verifier's messages. */
const PIECES = [
  "要件",
  "設計",
  "実装",
  "開発",
  "圏",
  "∘",
  "→",
  "η",
  "id",
  "f",
  "A",
  "x y",
  " ",
  "-",
  ":",
  ": ",
  "#",
  "'",
  '"',
  "\\",
  "\n",
  "\t",
  "true",
  "null",
  "~",
  "1",
  "0x1F",
  "{a}",
  "[b]",
  "&anchor",
  "*alias",
  "- item",
];

/**
 * A non-empty string as it may appear in category.yaml: Japanese, ∘, → and η,
 * YAML syntax, integer-like strings ("1") and arbitrary Unicode.
 * "__proto__" is left out: zod's z.record drops that key (see the task report).
 */
export const text: fc.Arbitrary<string> = fc
  .oneof(
    fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 4 }).map((pieces) => pieces.join("")),
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 8 })
  )
  .filter((value) => value !== "__proto__");

/** A record with distinct keys, built as a plain object. */
function mapping(keys: fc.Arbitrary<string>, values: fc.Arbitrary<string>): fc.Arbitrary<Record<string, string>> {
  return fc
    .uniqueArray(fc.tuple(keys, values), { maxLength: 4, selector: ([key]) => key })
    .map((entries) => Object.fromEntries(entries));
}

/** An array, an explicit null, or (through fc.record's optional keys) nothing. */
function listOrNull<T>(item: fc.Arbitrary<T>, maxLength: number): fc.Arbitrary<T[] | null> {
  return fc.oneof({ weight: 1, arbitrary: fc.constant(null) }, { weight: 4, arbitrary: fc.array(item, { maxLength }) });
}

// =============================================================================
// (a) category.yaml documents, as a person writes them
// =============================================================================

export type YamlObject = {
  id: string;
  title: string;
  domain: string;
  metadata?: Record<string, string | number | boolean>;
  content?: string;
};

export type YamlMorphism = {
  id: string;
  name: string;
  source: string;
  target: string;
  identity?: boolean | null;
  metadata?: Record<string, string | number | boolean>;
};

export type YamlCategory = {
  id: string;
  name: string;
  objects?: YamlObject[] | null;
  morphisms?: YamlMorphism[] | null;
  compositions?: CompositionConfig[] | null;
};

export type YamlFunctor = {
  id: string;
  name: string;
  sourceCategory: string;
  targetCategory: string;
  objectMapping?: Record<string, string>;
  morphismMapping?: Record<string, string>;
};

export type YamlNaturalTransformation = {
  id: string;
  name: string;
  sourceFunctor: string;
  targetFunctor: string;
  components?: Record<string, string>;
};

export type YamlDocument = {
  categories?: YamlCategory[] | null;
  functors?: YamlFunctor[] | null;
  naturalTransformations?: YamlNaturalTransformation[] | null;
};

const metadata = fc.dictionary(text, fc.oneof(text, fc.integer(), fc.boolean()), {
  maxKeys: 2,
  noNullPrototype: true,
});

const yamlObject: fc.Arbitrary<YamlObject> = fc.record(
  { id: text, title: text, domain: text, metadata, content: text },
  { requiredKeys: ["id", "title", "domain"] }
);

const yamlMorphism: fc.Arbitrary<YamlMorphism> = fc.record(
  {
    id: text,
    name: text,
    source: text,
    target: text,
    identity: fc.oneof(fc.boolean(), fc.constant(null)),
    metadata,
  },
  { requiredKeys: ["id", "name", "source", "target"] }
);

const yamlComposition: fc.Arbitrary<CompositionConfig> = fc.record({ first: text, then: text, result: text });

const yamlCategory: fc.Arbitrary<YamlCategory> = fc.record(
  {
    id: text,
    name: text,
    objects: listOrNull(yamlObject, 4),
    morphisms: listOrNull(yamlMorphism, 4),
    compositions: listOrNull(yamlComposition, 3),
  },
  { requiredKeys: ["id", "name"] }
);

const yamlFunctor: fc.Arbitrary<YamlFunctor> = fc.record(
  {
    id: text,
    name: text,
    sourceCategory: text,
    targetCategory: text,
    objectMapping: mapping(text, text),
    morphismMapping: mapping(text, text),
  },
  { requiredKeys: ["id", "name", "sourceCategory", "targetCategory"] }
);

const yamlNaturalTransformation: fc.Arbitrary<YamlNaturalTransformation> = fc.record(
  { id: text, name: text, sourceFunctor: text, targetFunctor: text, components: mapping(text, text) },
  { requiredKeys: ["id", "name", "sourceFunctor", "targetFunctor"] }
);

/** A category.yaml document; optional keys are left out or written as null. */
export const yamlDocument: fc.Arbitrary<YamlDocument> = fc.record(
  {
    categories: listOrNull(yamlCategory, 3),
    functors: listOrNull(yamlFunctor, 2),
    naturalTransformations: listOrNull(yamlNaturalTransformation, 2),
  },
  { requiredKeys: [] }
);

// =============================================================================
// (b) projects for catdoc-verify: plausible, valid and broken
// =============================================================================

const CATEGORY_IDS = ["C", "D", "開発"];
const OBJECT_IDS = ["A", "B", "要件", "設計"];
const FUNCTOR_IDS = ["F", "G", "関手"];
const MISSING = "無い";

const identityId = (object: string) => `id-${object}`;

/** Mostly from `known`, sometimes any id from `pool` or one that exists nowhere. */
function reference(known: string[], pool: string[]): fc.Arbitrary<string> {
  const anywhere = fc.constantFrom(...pool, MISSING);
  if (known.length === 0) return anywhere;
  return fc.oneof({ weight: 6, arbitrary: fc.constantFrom(...known) }, { weight: 1, arbitrary: anywhere });
}

function objectConfig(id: string) {
  return { id, title: id, domain: "pbt" };
}

/**
 * A category that is often broken: some objects (now and then one more, which may
 * repeat one), identities for some or all of them (rarely not endo or not marked),
 * a few other morphisms between its objects or missing ones, and compositions
 * of existing or missing morphisms.
 */
const roughCategory: fc.Arbitrary<CategoryConfigItem> = fc
  .record({
    id: fc.constantFrom(...CATEGORY_IDS),
    name: text,
    objects: fc.uniqueArray(fc.constantFrom(...OBJECT_IDS), { maxLength: 3 }),
  })
  .chain(({ id, name, objects }) => {
    const endpoint = reference(objects, OBJECT_IDS);
    const identities: fc.Arbitrary<MorphismConfig[]> = fc
      .oneof({ weight: 3, arbitrary: fc.constant(objects) }, { weight: 1, arbitrary: fc.subarray(objects) })
      .chain((withIdentity) =>
        fc.tuple(
          ...withIdentity.map((object) =>
            fc.record({
              id: fc.constant(identityId(object)),
              name: fc.constant(identityId(object)),
              source: fc.oneof({ weight: 9, arbitrary: fc.constant(object) }, { weight: 1, arbitrary: endpoint }),
              target: fc.constant(object),
              identity: fc.oneof(
                { weight: 9, arbitrary: fc.constant(true) },
                { weight: 1, arbitrary: fc.constant(false) }
              ),
            })
          )
        )
      );
    const others: fc.Arbitrary<MorphismConfig[]> = fc
      .array(fc.record({ source: endpoint, target: endpoint, identity: fc.boolean() }), { maxLength: 3 })
      .chain((list) =>
        fc.tuple(
          ...list.map((morphism, index) =>
            fc
              .oneof(
                { weight: 9, arbitrary: fc.constant(`m${index}`) },
                { weight: 1, arbitrary: fc.constantFrom("m0", identityId(OBJECT_IDS[0])) }
              )
              .map((morphismId) => ({
                ...morphism,
                id: morphismId,
                name: `${morphismId}: ${morphism.source} → ${morphism.target}`,
              }))
          )
        )
      );
    return fc
      .record({ extraObject: fc.option(endpoint, { freq: 6 }), identities, others })
      .chain(({ extraObject, identities: ims, others: oms }) => {
        const morphisms = [...ims, ...oms];
        const morphismIds = morphisms.map((morphism) => morphism.id);
        const morphismRef = reference(morphismIds, [...morphismIds, "m9"]);
        const compositions = fc.array(fc.record({ first: morphismRef, then: morphismRef, result: morphismRef }), {
          maxLength: 3,
        });
        return compositions.map((comps) => ({
          id,
          name,
          objects: [...objects, ...(extraObject === null ? [] : [extraObject])].map(objectConfig),
          morphisms,
          compositions: comps,
        }));
      });
  });

/** A discrete category: distinct objects, each with its identity, and nothing else (meant to be correct). */
const discreteCategory: fc.Arbitrary<CategoryConfigItem> = fc
  .record({
    id: fc.constantFrom(...CATEGORY_IDS),
    name: text,
    objects: fc.uniqueArray(fc.constantFrom(...OBJECT_IDS), { maxLength: 3 }),
  })
  .map(({ id, name, objects }) => ({
    id,
    name,
    objects: objects.map(objectConfig),
    morphisms: objects.map((object) => ({
      id: identityId(object),
      name: `id: ${object} → ${object}`,
      source: object,
      target: object,
      identity: true,
    })),
    compositions: [],
  }));

const projectCategory = fc.oneof(discreteCategory, roughCategory);

/** The identity functor on a category: valid whenever the category is. */
function identityFunctor(category: CategoryConfigItem): fc.Arbitrary<FunctorConfig> {
  return fc.record({
    id: fc.constantFrom(...FUNCTOR_IDS),
    name: text,
    sourceCategory: fc.constant(category.id),
    targetCategory: fc.constant(category.id),
    objectMapping: fc.constant(Object.fromEntries(category.objects.map((object) => [object.id, object.id]))),
    morphismMapping: fc.constant(
      Object.fromEntries(category.morphisms.map((morphism) => [morphism.id, morphism.id]))
    ),
  });
}

/** A functor between existing or missing categories with arbitrary mappings. */
function randomFunctor(categories: CategoryConfigItem[]): fc.Arbitrary<FunctorConfig> {
  const categoryIds = categories.map((category) => category.id);
  const objectIds = [...new Set(categories.flatMap((category) => category.objects.map((object) => object.id)))];
  const morphismIds = [
    ...new Set(categories.flatMap((category) => category.morphisms.map((morphism) => morphism.id))),
  ];
  const objectRef = reference(objectIds, OBJECT_IDS);
  const morphismRef = reference(morphismIds, ["m0", identityId(OBJECT_IDS[0])]);
  return fc.record({
    id: fc.constantFrom(...FUNCTOR_IDS),
    name: text,
    sourceCategory: reference(categoryIds, CATEGORY_IDS),
    targetCategory: reference(categoryIds, CATEGORY_IDS),
    objectMapping: mapping(objectRef, objectRef),
    morphismMapping: mapping(morphismRef, morphismRef),
  });
}

/** The identity natural transformation on a functor F: F ⇒ F with η_o = id_F(o). */
function identityTransformation(functor: FunctorConfig): fc.Arbitrary<NaturalTransformationConfig> {
  return fc.record({
    id: fc.constantFrom("η", "eta"),
    name: text,
    sourceFunctor: fc.constant(functor.id),
    targetFunctor: fc.constant(functor.id),
    components: fc.constant(
      Object.fromEntries(Object.entries(functor.objectMapping).map(([object, image]) => [object, identityId(image)]))
    ),
  });
}

/** A natural transformation between existing or missing functors with arbitrary components. */
function randomTransformation(
  categories: CategoryConfigItem[],
  functors: FunctorConfig[]
): fc.Arbitrary<NaturalTransformationConfig> {
  const functorIds = functors.map((functor) => functor.id);
  const objectIds = [...new Set(categories.flatMap((category) => category.objects.map((object) => object.id)))];
  const morphismIds = [
    ...new Set(categories.flatMap((category) => category.morphisms.map((morphism) => morphism.id))),
  ];
  return fc.record({
    id: fc.constantFrom("η", "eta"),
    name: text,
    sourceFunctor: reference(functorIds, FUNCTOR_IDS),
    targetFunctor: reference(functorIds, FUNCTOR_IDS),
    components: mapping(reference(objectIds, OBJECT_IDS), reference(morphismIds, ["m0"])),
  });
}

/** A list with distinct ids, or (less often) one where ids may repeat. */
function listWithIds<T extends { id: string }>(item: fc.Arbitrary<T>, maxLength: number): fc.Arbitrary<T[]> {
  return fc.oneof(
    { weight: 2, arbitrary: fc.uniqueArray(item, { maxLength, selector: (value) => value.id }) },
    { weight: 1, arbitrary: fc.array(item, { maxLength }) }
  );
}

/** Functors on the categories: identity functors, and arbitrary ones unless `lawful`. */
function functorsOn(categories: CategoryConfigItem[], lawful: boolean): fc.Arbitrary<FunctorConfig[]> {
  if (categories.length === 0) return lawful ? fc.constant([]) : listWithIds(randomFunctor(categories), 3);
  const identity = fc.constantFrom(...categories).chain(identityFunctor);
  if (lawful) return fc.uniqueArray(identity, { maxLength: 3, selector: (functor) => functor.id });
  const functor = fc.oneof(
    { weight: 2, arbitrary: identity },
    { weight: 1, arbitrary: randomFunctor(categories) }
  );
  return listWithIds(functor, 3);
}

/** Natural transformations between the functors, likewise. */
function transformationsOn(
  categories: CategoryConfigItem[],
  functors: FunctorConfig[],
  lawful: boolean
): fc.Arbitrary<NaturalTransformationConfig[]> {
  if (functors.length === 0) {
    return lawful ? fc.constant([]) : listWithIds(randomTransformation(categories, functors), 2);
  }
  const identity = fc.constantFrom(...functors).chain(identityTransformation);
  if (lawful) return fc.uniqueArray(identity, { maxLength: 2, selector: (transformation) => transformation.id });
  const transformation = fc.oneof(
    { weight: 2, arbitrary: identity },
    { weight: 1, arbitrary: randomTransformation(categories, functors) }
  );
  return listWithIds(transformation, 2);
}

function projectOf(categories: fc.Arbitrary<CategoryConfigItem[]>, lawful: boolean): fc.Arbitrary<CategoryConfig> {
  return categories.chain((cats) =>
    functorsOn(cats, lawful).chain((functors) =>
      transformationsOn(cats, functors, lawful).map((naturalTransformations) => ({
        categories: cats,
        functors,
        naturalTransformations,
      }))
    )
  );
}

/**
 * A project as YamlParser.parseContent returns it. Ids come from small pools,
 * so duplicates and dangling references occur. One project in four is lawful
 * (discrete categories with identity functors and transformations, distinct ids),
 * so that correct projects are generated too.
 */
export const project: fc.Arbitrary<CategoryConfig> = fc.oneof(
  {
    weight: 1,
    arbitrary: projectOf(fc.uniqueArray(discreteCategory, { maxLength: 3, selector: (category) => category.id }), true),
  },
  { weight: 3, arbitrary: projectOf(listWithIds(projectCategory, 3), false) }
);

// =============================================================================
// (c) reports, not necessarily consistent
// =============================================================================

/** A string for a report: anything, including empty strings and newlines. */
const reportText = fc.oneof(
  fc.array(fc.constantFrom(...PIECES, "✓", "✗", "Categories", "errors", ""), { maxLength: 4 }).map((pieces) =>
    pieces.join("")
  ),
  fc.string({ unit: "grapheme", maxLength: 12 })
);

function entry(textArb: fc.Arbitrary<string>): fc.Arbitrary<VerificationEntry> {
  return fc.record({
    errors: fc.array(textArb, { maxLength: 3 }),
    id: textArb,
    name: textArb,
    valid: fc.boolean(),
    warnings: fc.array(textArb, { maxLength: 1 }),
  });
}

function reportOf(entryArb: fc.Arbitrary<VerificationEntry>): fc.Arbitrary<VerificationReport> {
  return fc.record({
    categories: fc.array(entryArb, { maxLength: 4 }),
    functors: fc.array(entryArb, { maxLength: 3 }),
    naturalTransformations: fc.array(entryArb, { maxLength: 3 }),
    valid: fc.boolean(),
  });
}

/** Any report: ids and messages may repeat, `valid` need not agree with `errors`. */
export const anyReport: fc.Arbitrary<VerificationReport> = reportOf(entry(reportText));

/** Opening and closing marks of a token; reportText strings never contain them. */
export const TOKEN_OPEN = "⟦";
export const TOKEN_CLOSE = "⟧";

/**
 * A report whose ids and messages are all distinct tokens ⟦<n>:<text>⟧, so that
 * none can occur inside another or inside the fixed text of formatReport.
 */
export const tokenReport: fc.Arbitrary<VerificationReport> = reportOf(
  entry(reportText.filter((value) => !value.includes(TOKEN_OPEN) && !value.includes(TOKEN_CLOSE)))
).map((report) => {
  let next = 0;
  const token = (value: string) => `${TOKEN_OPEN}${next++}:${value}${TOKEN_CLOSE}`;
  const tokenize = (entries: VerificationEntry[]) =>
    entries.map((item) => ({ ...item, id: token(item.id), errors: item.errors.map(token) }));
  return {
    categories: tokenize(report.categories),
    functors: tokenize(report.functors),
    naturalTransformations: tokenize(report.naturalTransformations),
    valid: report.valid,
  };
});

// =============================================================================
// (d) where catdoc-verify might be
// =============================================================================

export const PLATFORMS = ["darwin", "linux", "win32", "freebsd"];
export const ARCHES = ["arm64", "x64", "ia32"];

export type VerifierLayout = {
  env: Record<string, string>;
  platform: string;
  arch: string;
  /** native/catdoc-verify-<platform>-<arch> files to create under the root. */
  natives: [string, string][];
  vendor: boolean;
};

const envName = fc.stringMatching(/^[A-Z][A-Z0-9_]{0,10}$/);

export const verifierLayout: fc.Arbitrary<VerifierLayout> = fc.record({
  env: fc
    .tuple(
      fc.dictionary(envName, fc.string({ maxLength: 8 }), { maxKeys: 3, noNullPrototype: true }),
      fc.option(fc.oneof(fc.constant(""), fc.constantFrom("/opt/bin/catdoc-verify", "verify"), fc.string()), {
        freq: 2,
      })
    )
    .map(([others, path]) => {
      const env: Record<string, string> = { ...others };
      delete env.CATDOC_VERIFY_PATH;
      if (path !== null) env.CATDOC_VERIFY_PATH = path;
      return env;
    }),
  platform: fc.constantFrom(...PLATFORMS),
  arch: fc.constantFrom(...ARCHES),
  natives: fc.uniqueArray(fc.tuple(fc.constantFrom(...PLATFORMS), fc.constantFrom(...ARCHES)), {
    maxLength: 4,
    selector: ([platform, arch]) => `${platform}-${arch}`,
  }),
  vendor: fc.boolean(),
});
