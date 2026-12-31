import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { callEdgeFunction, heldNote } from "../db.js";
import { readTool } from "../tool-meta.js";

export function registerUsageTools(server: McpServer) {
  server.registerTool(
    "get_usage",
    {
      ...readTool("Usage this month"),
      description: "Get current month's event usage and plan limits. Returns plan type, events used, monthly limit, and percentage. Also returns `held`: events recorded after the limit was reached, which are kept out of reports until the limit rises and deleted after 30 days, and `held_earlier`: events still held from last month.",
      inputSchema: z.object({}),
    },
    async () => {
      const data = await callEdgeFunction("analytics", {
        params: { type: "usage" },
      }) as { plan: string; used: number; limit: number; month: string; held?: number; held_since?: string | null; held_earlier?: number };

      const percent = data.limit > 0 ? Math.floor((data.used / data.limit) * 100) : 0;
      const note = heldNote(data);

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify({ ...data, percent, ...(note ? { held_note: note } : {}) }),
          },
        ],
      };
    }
  );
}
