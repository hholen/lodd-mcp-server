import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

// Display title and behaviour hints for a tool, spread into registerTool's
// config. The title is set both at the top level (MCP 2025-06-18) and in
// annotations.title (read by older clients). test/tool-meta.test.mjs fails
// for any tool registered without one of these.

export interface ToolMeta {
  title: string;
  annotations: ToolAnnotations;
}

// Reads only. Lodd is a closed domain, so `openWorld` is false unless the
// tool asks an outside service for the answer (Search Console asks Google).
export function readTool(title: string, options: { openWorld?: boolean } = {}): ToolMeta {
  return {
    title,
    annotations: {
      title,
      readOnlyHint: true,
      // Meaningless for a tool that only reads, per the MCP spec, but stated
      // anyway: directory reviews check that every tool sets all four hints.
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: options.openWorld ?? false,
    },
  };
}

export interface WriteHints {
  // Deletes or revokes something.
  destructive: boolean;
  // Calling again with the same arguments has no further effect.
  idempotent: boolean;
  // Reaches outside Lodd, for example by emailing someone.
  openWorld?: boolean;
}

export function writeTool(title: string, hints: WriteHints): ToolMeta {
  return {
    title,
    annotations: {
      title,
      readOnlyHint: false,
      destructiveHint: hints.destructive,
      idempotentHint: hints.idempotent,
      openWorldHint: hints.openWorld ?? false,
    },
  };
}
