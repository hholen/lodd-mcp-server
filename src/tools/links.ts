import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { callEdgeFunction, internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { includeInternalField } from "../filters.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod } from "../date-ranges.js";
import { slim } from "../slim.js";
import { readTool, writeTool } from "../tool-meta.js";
import { buildTrackingUrl } from "../tracking-url.js";

export function registerLinkTools(server: McpServer) {
  server.registerTool(
    "create_trackable_link",
    {
      ...writeTool("Create trackable link", { destructive: false, idempotent: false }),
      description: "Create a trackable link for campaign attribution. Share the returned tracking_url (the destination with ?ld=<code> in its query string, before any #fragment). Clicks are attributed to the source in analytics.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              destination_url: z.string().describe("The URL the link should redirect to"),
              source_type: z.enum([
                "reddit", "twitter", "hacker_news", "linkedin", "facebook",
                "instagram", "tiktok", "discord", "slack", "email",
                "newsletter", "forum", "blog", "other", "custom",
              ]).describe("Traffic source platform"),
              label: z.string().optional().describe("Human-readable label for this link"),
            }),
    },
    async ({ site, destination_url, source_type, label }) => {
      const siteId = await resolveSiteId(site);

      // Generate a random short code
      const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
      let shortCode = "";
      for (let i = 0; i < 8; i++) {
        shortCode += chars[Math.floor(Math.random() * chars.length)];
      }

      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "create_link", site_id: siteId },
        body: {
          short_code: shortCode,
          destination_url,
          source_type,
          source_label: label || source_type,
        },
      }) as any;

      if (!data?.destination_url) {
        throw new Error(
          `create_link returned an unexpected response (missing destination_url): ${JSON.stringify(data)}`
        );
      }

      const result = {
        code: data.short_code,
        tracking_url: buildTrackingUrl(data.destination_url, data.short_code),
        destination_url: data.destination_url,
      };

      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "list_trackable_links",
    {
      ...readTool("List trackable links"),
      description: "List all trackable links for a site with their click statistics",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              status: z.enum(["active", "archived", "all"]).default("active").describe("Filter by status"),
            }),
    },
    async ({ site, status }) => {
      const siteId = await resolveSiteId(site);

      const data = await queryAnalytics({
        type: "list_links",
        site_id: siteId,
        status,
      }) as any[];

      const links = (data || []).map((l: any) => ({
        ...l,
        code: l.short_code,
      }));

      const linksMap = { click_count: "clicks" };
      return withUsageWarning([{ type: "text", text: JSON.stringify(slim(links, linksMap)) }]);
    }
  );

  server.registerTool(
    "get_link_clicks",
    {
      ...readTool("Link clicks"),
      description: "Get click data for a specific trackable link, including referrers and countries. Returns up to 1000 most recent clicks.",
      inputSchema: z.object({
              link: z.string().describe("Short code of the trackable link"),
              period: z.string().default("30d").describe("Time period"),
              ...includeInternalField,
            }),
    },
    async ({ link, period, include_internal }) => {
      const range = parsePeriod(period);

      const result = await queryAnalytics({
        type: "get_link_clicks",
        short_code: link,
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        ...internalParam(include_internal),
      });

      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );
}
