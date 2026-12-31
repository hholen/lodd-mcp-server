import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, reportZone, withUsageWarning } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod, getPreviousPeriod } from "../date-ranges.js";
import { filterFields, includeInternalField, pickFilters } from "../filters.js";
import { slim } from "../slim.js";
import type { AnalyticsData } from "../types.js";
import { readTool } from "../tool-meta.js";
import { addContext, NOTES_LIMIT, queryWithContext } from "../site-context-attach.js";

export function registerAnalyticsTools(server: McpServer) {
  server.registerTool(
    "get_analytics",
    {
      ...readTool("Site analytics"),
      description: "Get aggregate analytics for a site (visitors, page views, bounce rate, etc.) with automatic comparison to the previous period. A change is null when the previous period had nothing to compare with. Returns average_duration in seconds. A visitor is unique per day: visitors on different days count separately. Optional filters segment the result by country, browser, os, device type, UTM source, or referrer.",
      inputSchema: z.object({
              site: z.string().describe("Site domain (e.g. 'example.com') or UUID"),
              period: z.string().default("30d").describe("Time period: 'today', 'yesterday', '7d', '30d', '90d', or 'YYYY-MM-DD..YYYY-MM-DD'"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const prevRange = getPreviousPeriod(range);
      const filterQuery = pickFilters(filters);

      // Both periods ask for context, so each carries the conversion count.
      // The internal note counts the period asked for, not the one before.
      const [currentCtx, previousCtx, annotations] = await Promise.all([
        queryWithContext({
          site_id: siteId, type: "analytics",
          start_date: range.start.toISOString(), end_date: range.end.toISOString(),
          ...filterQuery,
          ...internalParam(include_internal),
        }),
        queryWithContext({
          site_id: siteId, type: "analytics",
          start_date: prevRange.start.toISOString(), end_date: prevRange.end.toISOString(),
          ...filterQuery,
          ...internalParam(include_internal),
        }, { internalNote: false }),
        queryAnalytics({
          site_id: siteId, type: "list_annotations",
          start_date: range.start.toISOString(), end_date: range.end.toISOString(),
          limit: NOTES_LIMIT,
        }, { attached: true }).catch(() => []), // notes are extra: the report still comes back without them
      ]);

      // Growth from nothing has no percentage: 10 new visitors and 10,000
      // both used to read as 100%.
      const pctChange = (curr: number, prev: number): number | null =>
        prev === 0 ? (curr > 0 ? null : 0) : Math.round(((curr - prev) / prev) * 1000) / 10;

      const current = currentCtx.data as AnalyticsData;
      const previous = previousCtx.data as AnalyticsData;
      const analyticsMap = { total_page_views: "page_views", unique_visitors: "visitors", unique_countries: "countries", average_duration: "avg_duration" };
      const result: Record<string, unknown> = {
        site, period,
        filters: Object.keys(filterQuery).length > 0 ? filterQuery : undefined,
        current: slim(current as any, analyticsMap),
        previous: slim(previous as any, analyticsMap),
        changes: {
          visitors_pct: pctChange(current.unique_visitors, previous.unique_visitors),
          page_views_pct: pctChange(current.total_page_views, previous.total_page_views),
          bounce_rate_pct: pctChange(current.bounce_rate, previous.bounce_rate),
          duration_pct: pctChange(current.average_duration, previous.average_duration),
        },
      };
      if (currentCtx.conversion) {
        const curr = currentCtx.conversion.count;
        // The count for the period before comes with that period's answer.
        // When it is not there it is not known: zero would say there were
        // none, and the change would read as growth from nothing. Why it
        // is not there cannot be told here (the conversion event changed
        // between the two answers, an older API, an answer without it).
        const prev = previousCtx.conversion?.event === currentCtx.conversion.event ? previousCtx.conversion.count : null;
        result.conversions = prev === null
          ? { event: currentCtx.conversion.event, current: curr, previous: null, change_pct: null, note: "No comparable count for the previous period is available." }
          : { event: currentCtx.conversion.event, current: curr, previous: prev, change_pct: pctChange(curr, prev) };
      }
      const notes = Array.isArray(annotations) ? annotations : [];
      if (notes.length > 0) result.annotations = notes;
      addContext(result, currentCtx, notes);

      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "get_snapshot",
    {
      ...readTool("Today vs yesterday"),
      description: "Quick look at today so far against all of yesterday (so an ordinary day shows a drop until it is over): visitors, top referrer (the source of the most visits today), top country, and duration trends. A change is null when yesterday had nothing to compare with.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              ...includeInternalField,
            }),
    },
    async ({ site, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const [ctx, annotations] = await Promise.all([
        // The snapshot works out today and yesterday itself: the machine's, as a period's days are.
        queryWithContext({ site_id: siteId, type: "snapshot", timezone: reportZone(), ...internalParam(include_internal) }),
        queryAnalytics({
          site_id: siteId, type: "list_annotations",
          start_date: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          end_date: new Date().toISOString(),
        }, { attached: true }) as Promise<any[]>,
      ]);
      const snapshotMap = { average_duration_today: "avg_duration_today", average_duration_yesterday: "avg_duration_yesterday", visitor_change_percent: "visitor_change_pct", duration_change_percent: "duration_change_pct" };
      const result: Record<string, unknown> = { site, ...slim(ctx.data as any, snapshotMap) as object };
      const last = Array.isArray(annotations) && annotations.length > 0 ? [annotations[annotations.length - 1]] : [];
      if (last.length > 0) result.last_annotation = last[0];
      addContext(result, ctx, last);
      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "get_timeseries",
    {
      ...readTool("Traffic over time"),
      description: "Get visitor and page view counts bucketed over time (hourly or daily). Returns buckets, an array of {date, views, visitors}, and annotations when the period has notes. A visitor is counted once in each bucket they visit in, so the buckets add up to more than the visitor total for the whole period (page views do add up): that is expected, not a discrepancy. Optional filters segment by country, browser, os, device type, UTM source, or referrer.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              interval: z.enum(["hour", "day"]).optional().describe("Bucket interval. Auto-selected based on period if omitted. 'hour' covers at most 40 days."),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, interval, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const [ctx, annotations] = await Promise.all([
        queryWithContext({
          site_id: siteId, type: "timeseries",
          start_date: range.start.toISOString(), end_date: range.end.toISOString(),
          interval: interval || range.interval,
          ...filterQuery,
          ...internalParam(include_internal),
        }),
        queryAnalytics({
          site_id: siteId, type: "list_annotations",
          start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        }, { attached: true }),
      ]);
      const timeseriesMap = { date_label: "date", page_views: "views", unique_visitors: "visitors" };
      // The buckets' dates and hours are read in this timezone.
      const result: Record<string, unknown> = { timezone: range.timeZone, buckets: slim(ctx.data as any[], timeseriesMap) };
      const notes = Array.isArray(annotations) ? annotations : [];
      if (notes.length > 0) result.annotations = notes;
      addContext(result, ctx, notes);
      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );

  server.registerTool(
    "get_funnel",
    {
      ...readTool("Conversion funnel"),
      description: "Compute a conversion funnel across an ordered sequence of pageview URLs and custom events. Returns per-step session counts and conversion rate relative to step 0. Steps must all occur within the same session, in order. Optional filters constrain which sessions enter the funnel.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              steps: z.array(
                z.object({
                  type: z.enum(["pageview", "event"]).describe("'pageview' matches URL substring, 'event' matches event_name exactly"),
                  match: z.string().describe("For pageview: URL substring (e.g. '/pricing'). For event: event name (e.g. 'signup_submit')"),
                })
              ).min(1).describe("Ordered steps — at least 1, typically 2-5"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, steps, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);

      const data = await queryAnalytics({
        site_id: siteId, type: "funnel",
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        steps: JSON.stringify(steps),
        ...filterQuery,
        ...internalParam(include_internal),
      });

      const funnelMap = { step_index: "step", step_type: "type", step_match: "match", conversion_rate: "rate" };
      return withUsageWarning([{ type: "text", text: JSON.stringify({ site, period, steps, results: slim(data as any[], funnelMap) }) }]);
    }
  );

  server.registerTool(
    "get_performance",
    {
      ...readTool("Page load performance"),
      description: "Get page load time metrics (average, median, p95) grouped by page path, device type, country, or browser. Only includes data from pages with load time measurements. Useful for identifying slow pages and correlating performance with engagement.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              group_by: z.enum(["page", "device", "country", "browser"]).default("page").describe("Dimension to group by"),
              limit: z.number().default(20).describe("Max results (1-1000)"),
              ...includeInternalField,
            }),
    },
    async ({ site, period, group_by, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "performance",
        group_by,
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text", text: JSON.stringify(data) }]);
    }
  );
}
