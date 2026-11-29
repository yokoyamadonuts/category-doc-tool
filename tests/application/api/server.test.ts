/**
 * Hono API Server Tests
 * Verifies: REQ-VIS-001, REQ-VIS-003
 */
import { afterEach, describe, expect, it } from "bun:test";
import { join } from "path";
import { createApp, type DataStore } from "../../../src/application/api/server";
import { YamlParser, type CategoryConfig } from "../../../src/infrastructure/parsers/YamlParser";

const crashVerifier = join(import.meta.dir, "..", "..", "fixtures", "fake-verify", "crash.sh");

/** Builds the API's data store from a parsed config, as the dashboard does. */
function storeFrom(config: CategoryConfig): DataStore {
  return { config, ...new YamlParser().toEntities(config) };
}

describe("Hono API Server", () => {
  // Test data
  const testConfig: CategoryConfig = {
    categories: [
      {
        id: "cat-1",
        name: "Test Category",
        objects: [
          { id: "obj-1", title: "Object 1", domain: "test-domain" },
          { id: "obj-2", title: "Object 2", domain: "test-domain" },
        ],
        morphisms: [
          { id: "m-1", name: "f", source: "obj-1", target: "obj-2", identity: false },
          { id: "id-1", name: "id_obj-1", source: "obj-1", target: "obj-1", identity: true },
        ],
        compositions: [],
      },
    ],
    functors: [
      {
        id: "F",
        name: "Functor F",
        sourceCategory: "cat-1",
        targetCategory: "cat-1",
        objectMapping: { "obj-1": "obj-2" },
        morphismMapping: { "m-1": "m-1" },
      },
    ],
    naturalTransformations: [
      {
        id: "eta",
        name: "η",
        sourceFunctor: "F",
        targetFunctor: "F",
        components: { "obj-1": "m-1" },
      },
    ],
  };

  const testData = storeFrom(testConfig);

  const app = createApp(testData);

  // TEST-API-001: Health check
  describe("GET /api/health", () => {
    it("should return health status", async () => {
      const res = await app.request("/api/health");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.status).toBe("ok");
    });
  });

  // TEST-API-002: Objects endpoints
  describe("Objects API", () => {
    it("GET /api/objects should return all objects", async () => {
      const res = await app.request("/api/objects");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.objects).toHaveLength(2);
    });

    it("GET /api/objects/:id should return single object", async () => {
      const res = await app.request("/api/objects/obj-1");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.object.id).toBe("obj-1");
      expect(data.object.title).toBe("Object 1");
    });

    it("GET /api/objects/:id should return 404 for unknown id", async () => {
      const res = await app.request("/api/objects/unknown");
      expect(res.status).toBe(404);
    });

    it("GET /api/objects?domain=x should filter by domain", async () => {
      const res = await app.request("/api/objects?domain=test-domain");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.objects.length).toBeGreaterThan(0);
      expect(data.objects.every((o: { domain: string }) => o.domain === "test-domain")).toBe(true);
    });
  });

  // TEST-API-003: Morphisms endpoints
  describe("Morphisms API", () => {
    it("GET /api/morphisms should return all morphisms", async () => {
      const res = await app.request("/api/morphisms");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.morphisms).toHaveLength(2);
    });

    it("GET /api/morphisms/:id should return single morphism", async () => {
      const res = await app.request("/api/morphisms/m-1");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.morphism.id).toBe("m-1");
      expect(data.morphism.name).toBe("f");
    });

    it("GET /api/morphisms?source=x should filter by source", async () => {
      const res = await app.request("/api/morphisms?source=obj-1");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.morphisms.every((m: { source: string }) => m.source === "obj-1")).toBe(true);
    });
  });

  // TEST-API-004: Categories endpoints
  describe("Categories API", () => {
    it("GET /api/categories should return all categories", async () => {
      const res = await app.request("/api/categories");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.categories).toHaveLength(1);
    });

    it("GET /api/categories/:id should return single category", async () => {
      const res = await app.request("/api/categories/cat-1");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.category.id).toBe("cat-1");
      expect(data.category.name).toBe("Test Category");
      expect(data.category.objects).toHaveLength(2);
    });

    it("GET /api/categories/:id should return 404 for unknown id", async () => {
      const res = await app.request("/api/categories/unknown");
      expect(res.status).toBe(404);
    });
  });

  // TEST-API-005: Functors endpoints
  describe("Functors API", () => {
    it("GET /api/functors should return all functors", async () => {
      const res = await app.request("/api/functors");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.functors).toHaveLength(1);
    });

    it("GET /api/functors/:id should return single functor", async () => {
      const res = await app.request("/api/functors/F");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.functor.id).toBe("F");
      expect(data.functor.name).toBe("Functor F");
    });
  });

  // TEST-API-006: Graph endpoint
  describe("Graph API", () => {
    it("GET /api/graph should return nodes and edges", async () => {
      const res = await app.request("/api/graph");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.nodes).toBeDefined();
      expect(data.edges).toBeDefined();
      expect(Array.isArray(data.nodes)).toBe(true);
      expect(Array.isArray(data.edges)).toBe(true);
    });

    it("GET /api/graph?category=x should filter by category", async () => {
      const res = await app.request("/api/graph?category=cat-1");
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.nodes.length).toBeGreaterThan(0);
    });
  });

  // TEST-API-007: Validate endpoint
  describe("Validate API", () => {
    const savedPath = process.env.CATDOC_VERIFY_PATH;

    afterEach(() => {
      if (savedPath === undefined) {
        delete process.env.CATDOC_VERIFY_PATH;
      } else {
        process.env.CATDOC_VERIFY_PATH = savedPath;
      }
    });

    const postValidate = () =>
      app.request("/api/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

    it("POST /api/validate は VerificationReport を 200 で返す", async () => {
      const res = await postValidate();
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(Object.keys(data).sort()).toEqual([
        "categories",
        "functors",
        "naturalTransformations",
        "valid",
      ]);
      expect(data.valid).toBe(false);
      // obj-2 has no identity; the verifier's message is passed through unchanged.
      expect(data.categories).toEqual([
        {
          errors: ["Object 'obj-2' lacks an identity morphism (id: obj-2 → obj-2)"],
          id: "cat-1",
          name: "Test Category",
          valid: false,
          warnings: [],
        },
      ]);
      expect(data.functors.map((f: { id: string }) => f.id)).toEqual(["F"]);
      expect(data.naturalTransformations.map((n: { id: string }) => n.id)).toEqual(["eta"]);
    });

    it("検証が失敗したら 500 で {error}", async () => {
      process.env.CATDOC_VERIFY_PATH = crashVerifier;

      const res = await postValidate();
      expect(res.status).toBe(500);

      const data = await res.json();
      expect(Object.keys(data)).toEqual(["error"]);
      expect(data.error).toContain("catdoc-verify exited with code");
    });
  });

  // TEST-API-008: Trace endpoint
  describe("Trace API", () => {
    it("POST /api/trace should find path", async () => {
      const res = await app.request("/api/trace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "obj-1",
          target: "obj-2",
          categoryId: "cat-1",
        }),
      });
      expect(res.status).toBe(200);

      const data = await res.json();
      expect(data.found).toBeDefined();
      expect(data.paths).toBeDefined();
    });
  });

  // TEST-API-009: CORS headers
  describe("CORS", () => {
    it("should include CORS headers", async () => {
      const res = await app.request("/api/health", {
        method: "OPTIONS",
      });

      // Hono handles CORS via middleware, check actual response
      expect(res.status).toBe(204);
    });
  });

  // TEST-API-010: Error handling
  describe("Error handling", () => {
    it("should return 404 for unknown routes", async () => {
      const res = await app.request("/api/unknown-route");
      expect(res.status).toBe(404);
    });

    it("should return JSON error response", async () => {
      const res = await app.request("/api/objects/nonexistent");
      expect(res.status).toBe(404);

      const data = await res.json();
      expect(data.error).toBeDefined();
    });
  });
});
