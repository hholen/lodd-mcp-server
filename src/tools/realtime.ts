import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { internalParam, queryAnalytics, withUsageWarning } from "../db.js";
import { resolveSiteId } from "../resolve-site.js";
import { includeInternalField } from "../filters.js";
import { readTool } from "../tool-meta.js";

export function registerRealtimeTools(server: McpServer) {
  server.registerTool(
    "get_realtime",
    {
      ...readTool("Visitors right now"),
      description: "Get the number of currently active visitors on a site (visitors with activity in the last 5 minutes)",
      inputSchema: z.object({
              site: z.string().describe("Site domain or UUID"),
              ...includeInternalField,
            }),
    },
    async ({ site, include_internal }) => {
      const siteId = await resolveSiteId(site);
      const data = await queryAnalytics({ site_id: siteId, type: "current_visitors", ...internalParam(include_internal) });
      const result = { site, active_visitors: data ?? 0 };
      return withUsageWarning([{ type: "text", text: JSON.stringify(result) }]);
    }
  );
}
