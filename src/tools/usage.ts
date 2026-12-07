import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callEdgeFunction } from "../db.js";
import { readTool } from "../tool-meta.js";

export function registerUsageTools(server: McpServer) {
  server.registerTool(
    "get_usage",
    {
      ...readTool("Usage this month"),
      description: "Get current month's event usage and plan limits. Returns plan type, events used, monthly limit, and percentage.",
      inputSchema: {},
    },
    async () => {
      const data = await callEdgeFunction("analytics", {
        params: { type: "usage" },
      }) as { plan: string; used: number; limit: number; month: string };

      const percent = data.limit > 0 ? Math.round((data.used / data.limit) * 100) : 0;

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ ...data, percent }),
          },
        ],
      };
    }
  );
}
