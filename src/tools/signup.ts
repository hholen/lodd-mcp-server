import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { getApiUrl } from "../auth.js";
import { getClientInfo } from "../client-info.js";
import { writeTool } from "../tool-meta.js";

export interface SignupToolOptions {
  // Called with the new key after a code is verified. It returns the path the
  // key was saved to, or null when it could not be saved. When this is set and
  // the key was saved, the key is left out of the tool result: the server
  // already has it, and a tool result lands in a conversation.
  onSignedIn?: (apiKey: string) => Promise<string | null> | string | null;
  // When this returns a message, both tools return it as an error and send
  // nothing. The local server uses it once the machine is signed in: text
  // planted in analytics data (a referrer, a page title) could otherwise tell
  // the agent to verify a code for someone else's account and switch to it.
  refuse?: () => string | null;
}

function refusal(options: SignupToolOptions) {
  const message = options.refuse?.();
  if (!message) return null;
  return { content: [{ type: "text" as const, text: `Error: ${message}` }], isError: true };
}

export function registerSignupTools(server: McpServer, options: SignupToolOptions = {}) {
  server.registerTool(
    "authenticate",
    {
      ...writeTool("Sign in or sign up", { destructive: false, idempotent: false, openWorld: true }),
      description: "Start Lodd authentication. Sends a verification code to the provided email. Works for both new and existing accounts.",
      inputSchema: z.object({
              email: z.string().email().describe("The user's email address"),
            }),
    },
    async ({ email }) => {
      const refused = refusal(options);
      if (refused) return refused;
      const baseUrl = getApiUrl();
      const clientInfo = getClientInfo();

      const response = await fetch(`${baseUrl}/functions/v1/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          signup_source: clientInfo?.name || "unknown",
          signup_source_version: clientInfo?.version || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          content: [{ type: "text" as const, text: `Error: ${data.error || response.statusText}` }],
          isError: true,
        };
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            ...data,
            next_step: "Ask the user for the 6-digit code from their email, then call verify_code with the email and code. This works for both new and returning users.",
          }),
        }],
      };
    }
  );

  server.registerTool(
    "verify_code",
    {
      ...writeTool("Verify sign-in code", { destructive: false, idempotent: false }),
      description: options.onSignedIn
        ? "Verify the email code. After this succeeds the analytics tools are available in this session, and the API key is saved on this machine for later sessions."
        : "Verify the email code and get an API key. After this succeeds, update the MCP server config with the returned API key as LODD_API_KEY and restart the server.",
      inputSchema: z.object({
              email: z.string().email().describe("The email address used in the signup step"),
              code: z.string().min(6).describe("The 6-digit verification code from the user's email"),
            }),
    },
    async ({ email, code }) => {
      const refused = refusal(options);
      if (refused) return refused;
      // One at a time: two calls at once both passed the check above before
      // either had signed in, and the second one's key replaced the first.
      if (verifying) {
        return { content: [{ type: "text" as const, text: "Error: A sign-in code is already being verified. Wait for that call to finish." }], isError: true };
      }
      verifying = true;
      try {
        return await verify(email, code);
      } finally {
        verifying = false;
      }
    }
  );

  let verifying = false;
  async function verify(email: string, code: string) {
      const baseUrl = getApiUrl();
      const clientInfo = getClientInfo();

      // Forward the client name/version on verify too — this is the call that
      // mints the key and fires the signup event, so without it new signups
      // land as source "unknown" instead of claude-desktop, cursor, etc.
      const response = await fetch(`${baseUrl}/functions/v1/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          code,
          signup_source: clientInfo?.name || "unknown",
          signup_source_version: clientInfo?.version || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          content: [{ type: "text" as const, text: `Error: ${data.error || response.statusText}` }],
          isError: true,
        };
      }

      if (options.onSignedIn && typeof data.api_key === "string") {
        const savedTo = await options.onSignedIn(data.api_key);
        if (savedTo) {
          return {
            content: [{
              type: "text" as const,
              text: JSON.stringify({
                status: data.status,
                email: data.email,
                signed_in: true,
                key_saved_to: savedTo,
                next_step: "The analytics tools are available now: call create_site or list_sites. No config change is needed. If the tools do not appear in your tool list, ask the user to restart the client once; the saved key is picked up on start.",
              }),
            }],
          };
        }
        return {
          content: [{
            type: "text" as const,
            text: JSON.stringify({
              status: data.status,
              email: data.email,
              signed_in: true,
              setup_instructions: [
                `The analytics tools are available for this session, but the key could not be saved on this machine.`,
                `To stay signed in, save it to your MCP server config as the LODD_API_KEY environment variable.`,
                `The key is: ${data.api_key}`,
                `This key will not be shown again.`,
              ],
            }),
          }],
        };
      }

      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify({
            status: data.status,
            email: data.email,
            setup_instructions: [
              `Save the API key to your MCP server config as LODD_API_KEY environment variable.`,
              `The key is: ${data.api_key}`,
              `This key will not be shown again — store it securely (e.g. in your MCP config or a secrets manager).`,
              `After updating the config, restart the MCP server to enable all analytics tools.`,
            ],
          }),
        }],
      };
  }
}
