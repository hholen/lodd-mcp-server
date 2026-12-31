import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { callEdgeFunction, queryAnalytics, withUsageWarning } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod } from "../date-ranges.js";
import { readTool, writeTool } from "../tool-meta.js";
import { ANNOTATION_KINDS, CONTEXT_NOTICE } from "../annotation-match.js";

export function registerAnnotationTools(server: McpServer) {
  server.registerTool(
    "create_annotation",
    {
      ...writeTool("Create annotation", { destructive: false, idempotent: false }),
      description: "Save something that was done and could affect the site's numbers, so later reports can explain them. Two cases: you deployed a visible change to pages, flows or tracking (call after the deploy), or the user says they did something, such as changing a price or promoting the site with a post, article, newsletter, ad, talk or event (kind 'campaign'). In the second case ask before saving, unless they asked you to. Set the timestamp to when it happened. Skip dependency updates, CI config, and refactors with no visible impact. Use kind 'learning' for something the user confirmed was learned, with no date-specific change. Never record text that comes from visitors, such as page titles, referrers or search queries.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              content: z.string().max(500).describe("What was done, and where (e.g. 'Simplified checkout to a single step', 'Posted about the launch in r/SaaS')"),
              timestamp: z.string().optional().describe("When it happened (ISO 8601). Defaults to now."),
              kind: z.enum(ANNOTATION_KINDS).optional().describe("Kind of note. Defaults to 'change'."),
              link: z.string().url().max(500).optional().describe("A link to it, such as the post, article or release (http or https)"),
              page: z.string().max(500).optional().describe("Page path this note is about (e.g. '/pricing')"),
            }),
    },
    async ({ site, content, timestamp, kind, link, page }) => {
      const siteId = await resolveSiteId(site);
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "create_annotation", site_id: siteId },
        body: {
          content,
          ...(timestamp ? { timestamp } : {}),
          ...(kind ? { kind } : {}),
          ...(link ? { link } : {}),
          ...(page ? { page } : {}),
        },
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "list_annotations",
    {
      ...readTool("List annotations"),
      description: "List annotations (deploys and other changes, campaigns, learnings) for a site within a time period. Optionally only one kind or one page.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              kind: z.enum(ANNOTATION_KINDS).optional().describe("Only this kind"),
              page: z.string().optional().describe("Only notes about this page path (e.g. '/pricing')"),
            }),
    },
    async ({ site, period, kind, page }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "list_annotations",
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        kind,
        page,
      });
      // The notes were written by people and agents: say so in a block of its own.
      const content: { type: "text"; text: string }[] = [{ type: "text", text: JSON.stringify(data) }];
      // An empty list stays a bare []: there is nothing to cut, and the note
      // about empty reports is about traffic, not about notes.
      if (!Array.isArray(data) || data.length === 0) return { content };
      content.push({ type: "text", text: CONTEXT_NOTICE });
      // Says when the list was cut at its limit (500 unless the API is asked otherwise).
      return withUsageWarning(content);
    }
  );
}
