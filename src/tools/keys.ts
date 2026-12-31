import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { callEdgeFunction, queryAnalytics } from "../db.js";
import { readTool, writeTool } from "../tool-meta.js";

export interface KeyToolOptions {
  // Return a new key's secret in the tool result. Off unless the caller asks
  // for it: on the hosted endpoint a tool result lands in a conversation, and
  // a long-lived secret does not belong there. The local server turns it on.
  secretsInline?: boolean;
}

export const ACCOUNT_KEYS_URL = "https://lodd.dev/account";

// Where the user creates the key themselves, with the name filled in.
export function newKeyLink(name: string): string {
  return `${ACCOUNT_KEYS_URL}?new_key=${encodeURIComponent(name)}#api-keys`;
}

export function registerKeyTools(server: McpServer, options: KeyToolOptions = {}) {
  const nameField = z.string().default("unnamed").describe("Label for this key (e.g. 'github-action', 'cursor', 'ci-pipeline')");

  if (options.secretsInline) {
    server.registerTool(
      "create_api_key",
      {
        ...writeTool("Create API key", { destructive: false, idempotent: false }),
        description: "Generate a new API key for the current user. Use this to create keys for managed agents, CI pipelines, or other tools that need access to your Lodd analytics. The key is shown only once — save it immediately. The user gets an email saying a key was created.",
        inputSchema: z.object({
                  name: nameField,
                  scope: z.enum(["full", "read"]).optional()
                    .describe("full (default) can change things; read can only read analytics"),
                  site_ids: z.array(z.string().uuid()).min(1).max(50).optional()
                    .describe("Limit the key to these sites (IDs from list_sites). Leave out for every site."),
                }),
      },
      async ({ name, scope, site_ids }) => {
        const data = await callEdgeFunction("analytics", {
          method: "POST",
          params: { type: "create_api_key" },
          body: { name, ...(scope ? { scope } : {}), ...(site_ids ? { site_ids } : {}) },
        });
        return { content: [{ type: "text", text: JSON.stringify(data) }] };
      }
    );
  } else {
    // Named for what it does here. A tool called "create" that creates nothing
    // and is marked read-only fails directory reviews, and misleads the agent.
    server.registerTool(
      "get_api_key_link",
      {
        ...readTool("Get API key link"),
        description: "Get a link where the user creates a new API key, for a GitHub Action, a CI pipeline or another tool that needs access to their Lodd analytics. No key is created by this call and no secret is returned: give the user the link, where the name is filled in and the key is shown once after one click. They paste it where it is needed and get an email saying a key was created.",
        inputSchema: z.object({ name: nameField }),
      },
      async ({ name }) => {
        const result = {
          status: "create_on_account_page",
          name,
          url: newKeyLink(name),
          message: "Keys are created on the account page, so the secret never passes through a conversation. Give the user this link. They sign in if needed, click Create key, copy the key (it is shown once) and paste it where it is needed, for example as a repository secret.",
        };
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      }
    );
  }

  server.registerTool(
    "list_api_keys",
    {
      ...readTool("List API keys"),
      description: "List all API keys for the current user. Shows key prefix, name, creation date, and last used date. Does not reveal full keys.",
      inputSchema: z.object({}),
    },
    async () => {
      const data = await queryAnalytics({ type: "list_api_keys" });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  server.registerTool(
    "revoke_api_key",
    {
      ...writeTool("Revoke API key", { destructive: true, idempotent: true }),
      description: "Permanently deactivate an API key. The key will immediately stop working. Use list_api_keys to find key IDs. Cannot be undone. The key this connection is using cannot be revoked from here. The user gets an email saying a key was revoked.",
      inputSchema: z.object({
              key_id: z.string().uuid().describe("The UUID of the key to revoke (from list_api_keys)"),
            }),
    },
    async ({ key_id }) => {
      const data = await callEdgeFunction("analytics", {
        method: "POST",
        params: { type: "revoke_api_key" },
        body: { key_id },
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );
}
