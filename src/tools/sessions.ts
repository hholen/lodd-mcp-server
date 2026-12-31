import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod } from "../date-ranges.js";
import { filterFields, includeInternalField, pickFilters } from "../filters.js";
import { readTool } from "../tool-meta.js";

export function registerSessionTools(server: McpServer) {
  server.registerTool(
    "get_session_paths",
    {
      ...readTool("Common page paths"),
      description: "Find the most common page sequences visitors follow. Returns paths like '/blog → /pricing → /signup' with session counts. Useful for understanding navigation patterns and identifying the most common journeys to conversion.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(20).describe("Max paths to return (1-1000)"),
              min_sessions: z.number().default(2).describe("Minimum sessions for a path to appear"),
              max_steps: z.number().default(10).describe("Maximum pages per path (2-20)"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, limit, min_sessions, max_steps, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "session_paths",
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        min_sessions: Math.max(min_sessions, 1),
        max_steps: Math.min(Math.max(max_steps, 2), 20),
        ...filterQuery,
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text" as const, text: JSON.stringify(data) }]);
    }
  );

  server.registerTool(
    "get_dropoff_destinations",
    {
      ...readTool("Where visitors go next"),
      description: "Given a page path, show where visitors go next or if they leave the site. Useful for understanding why people leave key pages like /pricing. The '(exited)' row means the session ended after viewing that page.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              from_url: z.string().describe("URL path to analyze (e.g. '/pricing'). Substring match."),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(20).describe("Max destinations to return"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, from_url, period, limit, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "dropoff_destinations",
        from_url,
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...filterQuery,
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text" as const, text: JSON.stringify(data) }]);
    }
  );

  server.registerTool(
    "get_session_scores",
    {
      ...readTool("Session engagement"),
      description: "Classify sessions into engagement buckets: bounced (1 page), browsed (2-3 pages), engaged (4+ pages or event fired), converted (conversion event fired). Optionally specify which event defines 'converted'.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              conversion_event: z.string().optional().describe("Event name for 'converted' bucket (e.g. 'signup_complete'). If omitted, any event = converted."),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, conversion_event, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "session_scores",
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        conversion_event: conversion_event || null,
        ...filterQuery,
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text" as const, text: JSON.stringify(data) }]);
    }
  );

  server.registerTool(
    "get_event_sequences",
    {
      ...readTool("What leads to an event"),
      description: "Given a target event (like 'signup_complete'), find what actions typically precede it. Shows both pageviews and events before the target, ranked by frequency. step_position=1 is immediately before the target event.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              target_event: z.string().describe("The event to analyze (e.g. 'signup_complete')"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(20).describe("Max results"),
              lookback_steps: z.number().default(5).describe("How many steps back to look (1-10)"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, target_event, period, limit, lookback_steps, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "event_sequences",
        target_event,
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        lookback_steps: Math.min(Math.max(lookback_steps, 1), 10),
        ...filterQuery,
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text" as const, text: JSON.stringify(data) }]);
    }
  );

  server.registerTool(
    "get_content_groups",
    {
      ...readTool("Content group metrics"),
      description: "Group pages by URL pattern and get aggregate metrics per group. Useful for comparing how blog vs docs vs app pages perform. Patterns use SQL LIKE syntax where % matches anything, and match the page path (no host, query string or trailing slash). A page counts in the first group it matches, so put the narrower pattern first. Bounce rate and time on page mean what they do in get_pages.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              groups: z.array(
                z.object({
                  label: z.string().describe("Display name (e.g. 'Blog')"),
                  pattern: z.string().describe("URL LIKE pattern (e.g. '/blog/%')"),
                })
              ).min(1).describe("Groups to analyze"),
              ...filterFields,
              ...includeInternalField,
            }),
    },
    async ({ site, period, groups, include_internal, ...filters }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const filterQuery = pickFilters(filters);
      const data = await queryAnalytics({
        site_id: siteId,
        type: "content_groups",
        start_date: range.start.toISOString(),
        end_date: range.end.toISOString(),
        groups: JSON.stringify(groups),
        ...filterQuery,
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text" as const, text: JSON.stringify(data) }]);
    }
  );
}
