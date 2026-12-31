import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { includeInternalField } from "../filters.js";
import { resolveSiteId } from "../resolve-site.js";
import { parsePeriod } from "../date-ranges.js";
import { slim } from "../slim.js";
import { readTool } from "../tool-meta.js";

export function registerActorTools(server: McpServer) {
  server.registerTool(
    "get_active_actors",
    {
      ...readTool("Active actors"),
      description: "List distinct actors (opaque hashed identifiers) with their event counts, first/last seen in the period, and revenue (revenue_by_currency per currency; revenue is null when an actor paid in more than one). Actors are customer-hashed — Lodd never sees the original identifier. Only includes events where an actor was set.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(50).describe("Max results (1-1000)"),
              ...includeInternalField,
            }),
    },
    async ({ site, period, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "active_actors",
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...internalParam(include_internal),
      });
      const actorsMap = { event_count: "events", total_revenue: "revenue" };
      return withUsageWarning([{ type: "text", text: JSON.stringify(slim(data as Record<string, unknown>[], actorsMap)) }]);
    }
  );

  server.registerTool(
    "get_actor_activity",
    {
      ...readTool("Actor activity"),
      description: "Get the event timeline for a specific actor hash. Shows all events in chronological order with properties and revenue. The actor is an opaque identifier — Lodd does not know who it represents.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              actor: z.string().describe("The actor hash to look up (from get_active_actors)"),
              period: z.string().default("30d").describe("Time period"),
              limit: z.number().default(100).describe("Max results (1-1000)"),
              ...includeInternalField,
            }),
    },
    async ({ site, actor, period, limit, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "actor_activity",
        actor,
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        limit: Math.min(Math.max(limit, 1), 1000),
        ...internalParam(include_internal),
      });
      // The API sends the newest events first, so a limit keeps the newest.
      // A timeline reads oldest first.
      const timeline = Array.isArray(data) ? [...data].reverse() : data;
      return withUsageWarning([{ type: "text", text: JSON.stringify(timeline) }]);
    }
  );

  server.registerTool(
    "get_actor_retention",
    {
      ...readTool("Actor retention"),
      description: "Get weekly cohort retention by actor hash. Groups actors by the week (Monday, UTC) they were first seen in all kept history (24 months), so an actor active before the period is not counted as new, then shows how many returned in weeks 1-4. A cohort is the actors first seen at or after the period's start, so a period that starts mid-week has a partial first cohort. A week that has not ended yet is null, not 0. At most the newest 52 cohorts are returned. Actors are opaque hashes: no personal data is stored or exposed.",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              period: z.string().default("90d").describe("Time period (use 90d for meaningful cohorts)"),
              ...includeInternalField,
            }),
    },
    async ({ site, period, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const range = parsePeriod(period);
      const data = await queryAnalytics({
        site_id: siteId, type: "actor_retention",
        start_date: range.start.toISOString(), end_date: range.end.toISOString(),
        ...internalParam(include_internal),
      });
      return withUsageWarning([{ type: "text", text: JSON.stringify(data) }]);
    }
  );
}
