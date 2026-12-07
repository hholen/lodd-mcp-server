import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { queryAnalytics, callEdgeFunction } from "../db.js";
import { readTool, writeTool } from "../tool-meta.js";

export function registerSiteTools(server: McpServer) {
  server.registerTool(
    "list_sites",
    {
      ...readTool("List sites"),
      description: "List all websites you have access to with their domains and IDs",
      inputSchema: {},
    },
    async () => {
      const sites = await queryAnalytics({ type: "sites" });

      return {
        content: [{ type: "text", text: JSON.stringify(sites) }],
      };
    }
  );

  server.registerTool(
    "create_site",
    {
      ...writeTool("Create site", { destructive: false, idempotent: false }),
      description: "Register a new website for analytics tracking. Returns the site ID, tracking secret, and the script tag to embed.",
      inputSchema: {
        name: z.string().describe("Display name for the site (e.g. 'My Blog')"),
        domain: z.string().describe("Domain to track (e.g. 'example.com'). Do not include https:// or www."),
      },
    },
    async ({ name, domain }) => {
      const site = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "create_site" },
        body: { name, domain },
      }) as { id: string; name: string; domain: string; tracking_secret: string };

      const result = {
        site_id: site.id,
        name: site.name || name,
        domain: site.domain || domain,
        tracking_secret: site.tracking_secret || "",
        script_tag: `<script src="https://lodd.dev/tracking/v1.js" data-site-id="${site.id}" data-tracking-secret="${site.tracking_secret || ""}" defer></script>`,
        instructions: "Add the script tag to your website's <head> section. Analytics will start flowing within seconds of the first page view.",
      };

      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    }
  );

  server.registerTool(
    "exclude_my_ip",
    {
      ...writeTool("Exclude my IP address", { destructive: false, idempotent: true }),
      description: "Exclude an IP address from analytics tracking for a site, so the user's own visits do not appear in the data. Needs the user's public IP address: ask them for it if you do not know it. Must be done per site.",
      inputSchema: {
        site: z.string().describe("Site domain (e.g. 'example.com') or UUID"),
        ip_address: z.string().optional().describe("The IP address to exclude. If omitted, uses the request's origin IP (only works from local MCP)."),
      },
    },
    async ({ site, ip_address }) => {
      const { resolveSiteId } = await import("../resolve-site.js");
      const siteId = await resolveSiteId(site);
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "exclude_my_ip" },
        body: { site_id: siteId, ...(ip_address ? { ip_address } : {}) },
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "share_site",
    {
      ...writeTool("Share site", { destructive: false, idempotent: true, openWorld: true }),
      description: "Give another person access to a site's analytics by email. Only the site owner can share. If they have a Lodd account they get access straight away (status \"shared\"); otherwise an invite is stored (status \"invited\") and becomes access when they sign up with that email. Either way they get an email.",
      inputSchema: {
        site: z.string().describe("Site domain or UUID"),
        email: z.string().email().describe("Email address of the user to invite"),
      },
    },
    async ({ site, email }) => {
      const { resolveSiteId } = await import("../resolve-site.js");
      const siteId = await resolveSiteId(site);
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "share_site", site_id: siteId },
        body: { email },
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "list_members",
    {
      ...readTool("List site members"),
      description: "List all users who have access to a site, with their roles (owner or member). The owner also sees invites that have not been accepted yet (role \"pending\").",
      inputSchema: {
        site: z.string().describe("Site domain or UUID"),
      },
    },
    async ({ site }) => {
      const { resolveSiteId } = await import("../resolve-site.js");
      const siteId = await resolveSiteId(site);
      const data = await queryAnalytics({ site_id: siteId, type: "list_members" });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "remove_member",
    {
      ...writeTool("Remove site member", { destructive: true, idempotent: true }),
      description: "Remove a user's access to a site, or cancel a pending invite. Only the site owner can do this. Cannot remove the owner.",
      inputSchema: {
        site: z.string().describe("Site domain or UUID"),
        email: z.string().email().describe("Email address of the user to remove"),
      },
    },
    async ({ site, email }) => {
      const { resolveSiteId } = await import("../resolve-site.js");
      const siteId = await resolveSiteId(site);
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "remove_member", site_id: siteId },
        body: { email },
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );
}
