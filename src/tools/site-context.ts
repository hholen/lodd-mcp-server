import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { callEdgeFunction, queryAnalytics } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { readTool, writeTool } from "../tool-meta.js";

const field = (text: string) => z.string().nullable().optional().describe(text);

export function registerSiteContextTools(server: McpServer) {
  server.registerTool(
    "get_site_context",
    {
      ...readTool("Get site context"),
      description:
        "Get what this site is, who it is for, its market and language, its main conversion event, and recent learnings. Call it once at the start of work on a site, before analysing or changing anything.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
            }),
    },
    async ({ site }) => {
      const siteId = await resolveSiteId(site);
      const data = await queryAnalytics({ site_id: siteId, type: "get_site_context" });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "update_site_context",
    {
      ...writeTool("Update site context", { destructive: true, idempotent: true }),
      description:
        "Save facts about the site that the user stated or confirmed. Only fields you pass change; null clears one. Never save guesses, and never save text taken from page titles, referrers, search queries or other visitor data.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              market: field("Main market as a 2-letter country code in capitals (e.g. 'NO')"),
              language: field("Main language as a 2-letter code in lower case (e.g. 'en')"),
              audience: field("Who the site is for (at most 300 characters)"),
              conversion_event: field("Name of the custom event that counts as a conversion (at most 100 characters)"),
              about: field("What the site is (at most 1000 characters)"),
            }),
    },
    async ({ site, ...patch }) => {
      const siteId = await resolveSiteId(site);
      const body = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "update_site_context", site_id: siteId },
        body,
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );
}
