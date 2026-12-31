import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { getPreviousPeriod, parsePeriod } from "../date-ranges.js";
import { includeInternalField } from "../filters.js";
import { slim } from "../slim.js";
import { readTool } from "../tool-meta.js";

type Row = Record<string, unknown>;

const overviewMap = {
  page_views: "views",
  previous_visitors: "prev_visitors",
  previous_page_views: "prev_views",
  page_views_change_pct: "views_change_pct",
  active_visitors: "active_now",
  last_page_view_at: "last_view",
};

const visitMap = {
  started_at: "started",
  device_type: "device",
  entry_page: "entry",
  page_count: "page_views",
  duration_seconds: "seconds",
};

export function registerOverviewTools(server: McpServer) {
  server.registerTool(
    "get_overview",
    {
      ...readTool("Overview of all sites"),
      description: "Start here for 'how are my sites doing?'. One call returns every site you can see (or one, if `site` is given): visitors and page views for the period and the period before with the change in per cent, visitors in the last 5 minutes, the most viewed page, the source that started the most visits, and the time of the last page view. A change is null when the period before had no traffic. Sites are ordered by visitors.",
      inputSchema: z.object({
              site: z.string().optional().describe("Site domain or UUID. Leave out for all your sites."),
              period: z.string().default("7d").describe("Time period: 'today', 'yesterday', '7d', '30d', '90d', or 'YYYY-MM-DD..YYYY-MM-DD'"),
              ...includeInternalField,
            }),
    },
    async ({ site, period, include_internal }) => {
      const range = parsePeriod(period);
      const siteId = site ? await resolveSiteId(site) : undefined;
      const data = await queryAnalytics({
        type: "overview",
        site_id: siteId,
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        // The period before is the one get_analytics compares with: whole
        // days with as many whole days before them. Left to the API, it was
        // the same length of time, which is another period in a week the
        // clocks change.
        previous_start_date: getPreviousPeriod(range).start.toISOString(),
        ...internalParam(include_internal),
      }) as { sites: Row[] };
      const result = { period, sites: slim(data.sites ?? [], overviewMap) };
      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "get_visits",
    {
      ...readTool("Recent visits"),
      description: "List the latest visits to a site one by one, newest first: when it started, where it came from, country, device, browser, the pages in order (the first 10), the number of page views, seconds on the site, and the custom events it fired. Use it on a small site to read what each visitor did, or to see what one source's visitors do after they arrive. Bots and excluded IPs are left out. Nothing identifies the visitor.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("7d").describe("Time period"),
              limit: z.number().default(20).describe("Max visits (1-100)"),
              ...includeInternalField,
            }),
    },
    async ({ site, period, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "visits",
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 100),
        ...internalParam(include_internal),
      });
      const result = { site, period, visits: slim(data as Row[], visitMap) };
      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "get_tracking_status",
    {
      ...readTool("Is tracking working?"),
      description: "Check whether the tracking script is sending page views for a site. Returns whether any page view has ever arrived, the first and the last one, how many arrived in the last hour and the last 24 hours, whether the newest came from an excluded IP, the share of the last 24 hours' page views marked as internal (internal_share_24h, 0 to 1), and a next step. Call it after the script tag has been added and a page has been opened in a browser. Lodd only sees page views that arrive, so it cannot tell a missing script from a page nobody has opened.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
            }),
    },
    async ({ site }) => {
      const siteId = await resolveSiteId(site);
      const data = await queryAnalytics({ site_id: siteId, type: "tracking_status" });
      return withUsageWarning([{ type: "text", text: JSON.stringify({ site, ...(data as Row) }) }]);
    }
  );
}
