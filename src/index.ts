#!/usr/bin/env bun
/**
 * CatDoc CLI Entry Point
 * Implements: REQ-SYS-002
 *
 * Main entry point for the CatDoc command-line interface.
 */

import { Command } from "commander";
import { readFileSync } from "fs";

// Import CLI commands
import { initProject } from "./application/cli/init";
import { importDocuments } from "./application/cli/import";
import { formatReport, validateProject } from "./application/cli/validate";
import { argueFile, argueSchemes, formatArgueReport, formatSchemes } from "./application/cli/argue";
import { searchObjects } from "./application/cli/search";
import { tracePath, traceDomainPath } from "./application/cli/trace";
import { listObjects, listMorphisms, listCategories } from "./application/cli/list";
import { showObject, showCategory, showFunctor } from "./application/cli/show";
import { createDashboardServer } from "./application/cli/dashboard";

// Import parsers
import { YamlParser } from "./infrastructure/parsers/YamlParser";

const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8")
) as { version: string };

const program = new Command();

// Program metadata
program
  .name("catdoc")
  .description("Category theory documentation tool for organizing and navigating documents")
  .version(packageJson.version);

// Global options
program
  .option("-v, --verbose", "Enable verbose output")
  .option("-c, --config <path>", "Path to configuration file", ".catdoc/config.yaml");

// Init command
program
  .command("init")
  .description("Initialize a new CatDoc project")
  .option("-f, --force", "Overwrite existing .catdoc directory")
  .option("-n, --name <name>", "Project name")
  .action(async (options) => {
    const result = await initProject({
      projectPath: process.cwd(),
      projectName: options.name,
      force: options.force,
    });

    if (result.success) {
      result.messages?.forEach((msg) => console.log(msg));
    } else {
      console.error("Error:", result.error);
      process.exit(1);
    }
  });

// Import command
program
  .command("import <files...>")
  .description("Import Markdown documents as objects")
  .option("-d, --domain <domain>", "Default domain for imported documents", "general")
  .option("-f, --force", "Overwrite existing objects")
  .action(async (files: string[], options) => {
    const result = await importDocuments(files, {
      defaultDomain: options.domain,
      force: options.force,
    });

    console.log(`Imported: ${result.successful}/${files.length} documents`);
    if (result.failed > 0) {
      console.log(`Failed: ${result.failed}`);
      result.errors.forEach((err) => {
        console.error(`  - ${err.filePath}: ${err.error}`);
      });
      process.exit(1);
    }
  });

// Validate command
program
  .command("validate")
  .description("Validate category structure and axioms")
  .option("--json", "Print the verifier's report as JSON")
  // A usage error (unknown option such as the removed --categories) is "could not
  // validate", exit 2, not 1 ("errors found"). --help keeps exit code 0.
  .exitOverride((error) => process.exit(error.exitCode === 0 ? 0 : 2))
  .action(async (options) => {
    try {
      // Load configuration
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");

      const report = await validateProject(config);
      console.log(options.json ? JSON.stringify(report) : formatReport(report));

      // 0: all valid, 1: some item is invalid
      process.exit(report.valid ? 0 : 1);
    } catch (error) {
      // 2: could not validate (unreadable config, verifier failure)
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(2);
    }
  });

// Argue command
program
  .command("argue [file]")
  .description(
    "Check the logical structure of a document's argument (claims, supports, objections, replies, scheme matches) written as JSON"
  )
  .option("--json", "Print catdoc-argue's report as JSON")
  .option("--schemes", "List the argument schemes (reductio, comparison, ...) instead of checking a file")
  // A usage error is "could not check", exit 2, not 1 ("errors in the input"). --help keeps exit code 0.
  .exitOverride((error) => process.exit(error.exitCode === 0 ? 0 : 2))
  .action(async (file: string | undefined, options) => {
    try {
      if (options.schemes) {
        const schemes = await argueSchemes();
        console.log(options.json ? JSON.stringify({ schemes }) : formatSchemes(schemes));
        process.exit(0);
      }
      if (file === undefined) {
        console.error("Error: give a file to check, or --schemes");
        process.exit(2);
      }
      const report = await argueFile(file);
      const hasMatches = (report.schemeMatches ?? []).length > 0;
      const schemes = options.json || !hasMatches ? [] : await argueSchemes();
      console.log(options.json ? JSON.stringify(report) : formatArgueReport(report, schemes));

      // 0: checked (gaps found or not), 1: the input has errors
      process.exit(report.errors.length === 0 ? 0 : 1);
    } catch (error) {
      // 2: could not check (unreadable file, catdoc-argue failure)
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(2);
    }
  });

// Search command
program
  .command("search <query>")
  .description("Search objects by keyword")
  .option("-d, --domain <domain>", "Filter by domain")
  .option("--functor <name>", "Search by functor mapping")
  .option("--natural <name>", "Search by natural transformation component")
  .option("-l, --limit <n>", "Limit number of results", "20")
  .action(async (query: string, options) => {
    try {
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");
      const entities = parser.toEntities(config);

      // Get all objects from all categories
      const allObjects = entities.categories.flatMap((c) => c.objects);

      const result = searchObjects(allObjects, {
        query,
        domain: options.domain,
        limit: parseInt(options.limit, 10),
      });

      console.log(`Found ${result.totalMatches} results (showing ${result.matches.length}):\n`);
      result.matches.forEach((obj) => {
        console.log(`  ${obj.id}: ${obj.title} [${obj.domain}]`);
      });
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Trace command
program
  .command("trace <source> <target>")
  .description("Find transformation paths between objects or to a category")
  .option("-a, --all", "Find all paths, not just the shortest")
  .option("--category", "Target is a category (trace across domains)")
  .action(async (source: string, target: string, options) => {
    try {
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");
      const entities = parser.toEntities(config);

      if (options.category) {
        const result = traceDomainPath(
          source,
          target,
          entities.categories,
          entities.functors,
          entities.naturalTransformations
        );

        if (result.found) {
          console.log(`Found ${result.paths.length} path(s) from ${source} to category ${target}:\n`);
          result.paths.forEach((path, i) => {
            console.log(`  Path ${i + 1}:`);
            path.steps.forEach((step) => {
              console.log(`    -> ${step.type}: ${step.name}`);
            });
            console.log(`    Result: ${path.resultObject}`);
          });
        } else {
          console.log(`No path found from ${source} to category ${target}`);
        }
      } else {
        // Find which category contains the source object
        const category = entities.categories.find((c) =>
          c.objects.some((obj) => obj.id === source)
        );

        if (!category) {
          console.error(`Object ${source} not found in any category`);
          process.exit(1);
        }

        const result = tracePath(source, target, category, { findAll: options.all });

        if (result.found) {
          console.log(`Found ${result.paths.length} path(s) from ${source} to ${target}:\n`);
          if (result.shortestPath) {
            console.log(`  Shortest path (${result.shortestPathLength} step(s)):`);
            result.shortestPath.forEach((m) => {
              console.log(`    ${m.source} --[${m.name}]--> ${m.target}`);
            });
          }
        } else {
          console.log(`No path found from ${source} to ${target}`);
        }
      }
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// List command
program
  .command("list [type]")
  .description("List objects, morphisms, or categories")
  .option("-d, --domain <domain>", "Filter by domain")
  .option("-f, --format <format>", "Output format (table/json)", "table")
  .option("-l, --limit <n>", "Limit number of results")
  .action(async (type: string = "objects", options) => {
    try {
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");
      const entities = parser.toEntities(config);

      const listOptions = {
        domain: options.domain,
        format: options.format as "table" | "json",
        limit: options.limit ? parseInt(options.limit, 10) : undefined,
      };

      switch (type) {
        case "objects": {
          const allObjects = entities.categories.flatMap((c) => c.objects);
          const result = listObjects(allObjects, listOptions);
          if (options.format === "json") {
            console.log(JSON.stringify(result.items, null, 2));
          } else {
            console.log(`Objects (${result.totalCount}):\n`);
            result.items.forEach((obj) => {
              console.log(`  ${obj.id.padEnd(20)} ${obj.title.padEnd(30)} [${obj.domain}]`);
            });
          }
          break;
        }
        case "morphisms": {
          const allMorphisms = entities.categories.flatMap((c) => c.morphisms);
          const result = listMorphisms(allMorphisms, listOptions);
          if (options.format === "json") {
            console.log(JSON.stringify(result.items, null, 2));
          } else {
            console.log(`Morphisms (${result.totalCount}):\n`);
            result.items.forEach((m) => {
              console.log(`  ${m.id.padEnd(15)} ${m.source} --[${m.name}]--> ${m.target}`);
            });
          }
          break;
        }
        case "categories": {
          const result = listCategories(entities.categories, listOptions);
          if (options.format === "json") {
            console.log(JSON.stringify(result.items, null, 2));
          } else {
            console.log(`Categories (${result.totalCount}):\n`);
            result.items.forEach((c) => {
              console.log(`  ${c.id.padEnd(20)} ${c.name.padEnd(30)} (${c.objectCount} objects, ${c.morphismCount} morphisms)`);
            });
          }
          break;
        }
        default:
          console.error(`Unknown type: ${type}. Use 'objects', 'morphisms', or 'categories'.`);
          process.exit(1);
      }
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Show command
program
  .command("show <type> <id>")
  .description("Show details of an object, category, or functor")
  .action(async (type: string, id: string) => {
    try {
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");
      const entities = parser.toEntities(config);

      switch (type) {
        case "object": {
          const allObjects = entities.categories.flatMap((c) => c.objects);
          const allMorphisms = entities.categories.flatMap((c) => c.morphisms);
          const obj = allObjects.find((o) => o.id === id);
          const result = showObject(obj ?? null, allMorphisms);

          if (!result.found) {
            console.error(`Object '${id}' not found`);
            process.exit(1);
          }

          console.log(`\nObject: ${result.object!.title}`);
          console.log(`  ID: ${result.object!.id}`);
          console.log(`  Domain: ${result.object!.domain}`);
          if (result.object!.metadata) {
            console.log(`  Metadata: ${JSON.stringify(result.object!.metadata)}`);
          }
          console.log(`\n  Outgoing morphisms: ${result.outgoingMorphisms!.length}`);
          result.outgoingMorphisms!.forEach((m) => {
            console.log(`    -> ${m.name} --> ${m.target}`);
          });
          console.log(`\n  Incoming morphisms: ${result.incomingMorphisms!.length}`);
          result.incomingMorphisms!.forEach((m) => {
            console.log(`    <- ${m.name} <-- ${m.source}`);
          });
          break;
        }
        case "category": {
          const cat = entities.categories.find((c) => c.id === id);
          const result = showCategory(cat ?? null);

          if (!result.found) {
            console.error(`Category '${id}' not found`);
            process.exit(1);
          }

          console.log(`\nCategory: ${result.category!.name}`);
          console.log(`  ID: ${result.category!.id}`);
          console.log(`  Objects: ${result.objectCount}`);
          console.log(`  Morphisms: ${result.morphismCount}`);
          console.log(`\n  Objects:`);
          result.objects!.forEach((obj) => {
            console.log(`    - ${obj.id}: ${obj.title}`);
          });
          console.log(`\n  Morphisms:`);
          result.morphisms!.forEach((m) => {
            console.log(`    - ${m.id}: ${m.source} --[${m.name}]--> ${m.target}`);
          });
          break;
        }
        case "functor": {
          const func = entities.functors.find((f) => f.id === id);
          const result = showFunctor(func ?? null);

          if (!result.found) {
            console.error(`Functor '${id}' not found`);
            process.exit(1);
          }

          console.log(`\nFunctor: ${result.functor!.name}`);
          console.log(`  ID: ${result.functor!.id}`);
          console.log(`  Source: ${result.functor!.sourceCategory}`);
          console.log(`  Target: ${result.functor!.targetCategory}`);
          console.log(`\n  Object mappings:`);
          result.objectMappings!.forEach((m) => {
            console.log(`    ${m.source} -> ${m.target}`);
          });
          console.log(`\n  Morphism mappings:`);
          result.morphismMappings!.forEach((m) => {
            console.log(`    ${m.source} -> ${m.target}`);
          });
          break;
        }
        default:
          console.error(`Unknown type: ${type}. Use 'object', 'category', or 'functor'.`);
          process.exit(1);
      }
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Dashboard command
program
  .command("dashboard")
  .description("Start the web dashboard")
  .option("-p, --port <port>", "Port number", "3000")
  .option("-o, --open", "Open browser automatically")
  .action(async (options) => {
    try {
      const parser = new YamlParser();
      const config = await parser.parse(".catdoc/category.yaml");
      const entities = parser.toEntities(config);

      const server = createDashboardServer(
        {
          config,
          categories: entities.categories,
          functors: entities.functors,
          naturalTransformations: entities.naturalTransformations,
        },
        { port: parseInt(options.port, 10) }
      );

      const url = await server.start();

      console.log(`\n  CatDoc Dashboard started!`);
      console.log(`  URL: ${url}`);
      console.log(`\n  API Endpoints:`);
      console.log(`    GET  ${url}/api/health`);
      console.log(`    GET  ${url}/api/objects`);
      console.log(`    GET  ${url}/api/morphisms`);
      console.log(`    GET  ${url}/api/categories`);
      console.log(`    GET  ${url}/api/functors`);
      console.log(`    GET  ${url}/api/graph`);
      console.log(`    POST ${url}/api/validate`);
      console.log(`    POST ${url}/api/trace`);
      console.log(`\n  Press Ctrl+C to stop`);

      // Handle graceful shutdown
      process.on("SIGINT", async () => {
        console.log("\n  Shutting down...");
        await server.stop();
        process.exit(0);
      });

      // Keep the process running
      await new Promise(() => {});
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// MCP command
program
  .command("mcp")
  .description("Start CatDoc as an MCP server")
  .option("-d, --dashboard", "Start dashboard server alongside MCP")
  .option("-p, --port <port>", "Dashboard port number", "3000")
  .action(async (options) => {
    try {
      const { startMcpServer } = await import("./presentation/mcp/server.js");

      await startMcpServer({
        projectPath: process.cwd(),
        dashboard: options.dashboard,
        dashboardPort: parseInt(options.port, 10),
      });
    } catch (error) {
      console.error("Error:", error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

// Parse and execute
program.parse();
