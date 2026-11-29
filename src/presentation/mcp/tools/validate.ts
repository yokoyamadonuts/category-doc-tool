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
  // catdoc_validate - the whole report
  server.tool(
    "catdoc_validate",
    "Run catdoc-verify on the project and return its VerificationReport: an entry with errors for every category, " +
      "functor and natural transformation, and whether all are valid. With categoryId, return only that " +
      "category's VerificationEntry",
    {
      categoryId: z.string().optional().describe("Validate only a specific category"),
    },
    async (params) =>
      params.categoryId
        ? validateEntry(context, "category", params.categoryId, `Category '${params.categoryId}' not found`)
        : validate(context)
  );

  // catdoc_validate_category - one category's entry
  server.tool(
    "catdoc_validate_category",
    "Run catdoc-verify and return the VerificationEntry of one category. Checked: identity morphisms, morphism " +
      "endpoints, the composition table, associativity and the unit law",
    {
      categoryId: z.string().describe("The ID of the category to validate"),
    },
    async (params) =>
      validateEntry(context, "category", params.categoryId, `Category '${params.categoryId}' not found`)
  );

  // catdoc_validate_functor - one functor's entry
  server.tool(
    "catdoc_validate_functor",
    "Run catdoc-verify and return the VerificationEntry of one functor. Checked: the source and target categories " +
      "exist, every object and morphism is mapped, direction is preserved, identities and composition are preserved",
    {
      functorId: z.string().describe("The ID of the functor to validate"),
    },
    async (params) =>
      validateEntry(context, "functor", params.functorId, `Functor '${params.functorId}' not found`)
  );

  // catdoc_validate_natural_transformation - one natural transformation's entry
  server.tool(
    "catdoc_validate_natural_transformation",
    "Run catdoc-verify and return the VerificationEntry of one natural transformation. Checked: the functors exist " +
      "and share categories, every object has a component with the right source and target, and naturality",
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
