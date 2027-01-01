import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { includeInternalField } from "../filters.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod } from "../date-ranges.js";
import { readTool } from "../tool-meta.js";

export function registerConversionTools(server: McpServer) {
  server.registerTool(
    "get_conversion_pages",
    {
      ...readTool("Pages before a conversion"),
      description: "Find which pages lead to a specific conversion event. Shows pages viewed before the event in the same session, with conversion rate and average time to convert. Useful for identifying high-converting content. Pages are paths without host, query string or trailing slash (e.g. '/blog/post'; '/' for the home page).",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              event_name: z.string().describe("The conversion event name (e.g. 'signup_click', 'purchase')"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(20).describe("Max results (1-1000)"),
              ...includeInternalField,
            }),
    },
    async ({ site, event_name, period, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "conversion_pages",
        event_name,
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text", text: JSON.stringify(data) }]);
    }
  );

  server.registerTool(
    "get_source_conversions",
    {
      ...readTool("Conversions by source"),
      description: "Compare traffic sources for a specific event: how many visits converted, and how much money the event brought in. Shows referrers, UTM campaigns and trackable links with their conversion rate and average time to convert. credited_events and revenue_by_currency cover every event of that name in the period, each credited to the first known visit of its customer (the event's actor), also when that was before the period, or else to its own visit. So a payment or renewal sent by a server counts for the source that first brought the customer. 'Not traced' holds the events that no visit is known for.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              event_name: z.string().describe("The conversion event name (e.g. 'signup_click', 'purchase')"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(20).describe("Max results (1-1000)"),
              ...includeInternalField,
            }),
    },
    async ({ site, event_name, period, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "source_conversions",
        event_name,
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text", text: JSON.stringify(data) }]);
    }
  );
}
