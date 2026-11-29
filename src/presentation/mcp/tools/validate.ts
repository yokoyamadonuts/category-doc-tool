/**
 * Validation Tools
 * Implements: REQ-MCP-005
 *
 * Every tool runs catdoc-verify on the whole project and returns its report,
 * or the one entry of it that was asked for, unchanged.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ToolContext, ToolResult } from "../types.js";
import { createToolResult, createErrorResult } from "../types.js";
import { loadConfig } from "./helpers.js";
import { findEntry, validateProject, type EntryKind } from "../../../application/cli/validate.js";

/** Verify the project and return the whole report. */
async function validate(context: ToolContext): Promise<ToolResult> {
  try {
    return createToolResult(await validateProject(await loadConfig(context)));
  } catch (error) {
    return createErrorResult((error as Error).message);
  }
}

/** Verify the project and return the entry of the given kind and id. */
async function validateEntry(
  context: ToolContext,
  kind: EntryKind,
  id: string,
  notFound: string
): Promise<ToolResult> {
  try {
    const report = await validateProject(await loadConfig(context));
    const entry = findEntry(report, kind, id);
    return entry ? createToolResult(entry) : createErrorResult(notFound);
  } catch (error) {
    return createErrorResult((error as Error).message);
  }
}

export function registerValidateTools(server: McpServer, context: ToolContext): void {
  // catdoc_validate - Full validation
  server.tool(
    "catdoc_validate",
    "Validate all category structures, functors, and natural transformations",
    {
      categoryId: z.string().optional().describe("Validate only a specific category"),
    },
    async (params) =>
      params.categoryId
        ? validateEntry(context, "category", params.categoryId, `Category '${params.categoryId}' not found`)
        : validate(context)
  );

  // catdoc_validate_category - Category axioms validation
  server.tool(
    "catdoc_validate_category",
    "Validate category axioms: identity morphisms, reference integrity, composition closure",
    {
      categoryId: z.string().describe("The ID of the category to validate"),
    },
    async (params) =>
      validateEntry(context, "category", params.categoryId, `Category '${params.categoryId}' not found`)
  );

  // catdoc_validate_functor - Functor axioms validation
  server.tool(
    "catdoc_validate_functor",
    "Validate functor axioms: category existence, object mapping, identity preservation",
    {
      functorId: z.string().describe("The ID of the functor to validate"),
    },
    async (params) =>
      validateEntry(context, "functor", params.functorId, `Functor '${params.functorId}' not found`)
  );

  // catdoc_validate_natural_transformation - Natural transformation validation
  server.tool(
    "catdoc_validate_natural_transformation",
    "Validate natural transformation: functor existence, component completeness, type correctness",
    {
      id: z.string().describe("The ID of the natural transformation to validate"),
    },
    async (params) =>
      validateEntry(
        context,
        "naturalTransformation",
        params.id,
        `Natural transformation '${params.id}' not found`
      )
  );
}
