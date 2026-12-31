import type { McpServer } from "@modelcontextprotocol/server";
import { registerSignupTools } from "./tools/signup.js";
import { registerSiteTools } from "./tools/sites.js";
import { registerAnalyticsTools } from "./tools/analytics.js";
import { registerBreakdownTools } from "./tools/breakdowns.js";
import { registerEventTools } from "./tools/events.js";
import { registerRealtimeTools } from "./tools/realtime.js";
import { registerLinkTools } from "./tools/links.js";
import { registerUsageTools } from "./tools/usage.js";
import { registerConversionTools } from "./tools/conversions.js";
import { registerKeyTools } from "./tools/keys.js";
import { registerActorTools } from "./tools/actors.js";
import { registerAnnotationTools } from "./tools/annotations.js";
import { registerSiteContextTools } from "./tools/site-context.js";
import { registerSessionTools } from "./tools/sessions.js";
import { registerOverviewTools } from "./tools/overview.js";
import { registerSearchConsoleTools } from "./tools/search-console.js";
import { runToolCall } from "./request-context.js";

export interface RegisterOptions {
  // See KeyToolOptions.secretsInline. Off by default, so a new hosted entry
  // point cannot start handing out key secrets by accident.
  keySecretsInline?: boolean;
  // See SiteToolOptions.secretsInline. Off by default for the same reason.
  trackingSecretsInline?: boolean;
  // See SiteToolOptions.requestIpIsUser. Off by default: only a server that
  // runs on the user's machine may let the API use the request's address.
  requestIpIsUser?: boolean;
}

/**
 * The same server, with every tool it registers run as a tool call of its
 * own (runToolCall): the usage warning one call picks up is never shown by
 * another. Done here, so it holds for the local and the hosted server alike.
 */
function withToolCalls(server: McpServer): McpServer {
  type Handler = (...args: unknown[]) => unknown;
  const register = server.registerTool.bind(server) as (name: unknown, config: unknown, handler: Handler) => unknown;
  const registerTool = (name: unknown, config: unknown, handler: Handler) =>
    register(name, config, (...args: unknown[]) => runToolCall(() => handler(...args)));
  return new Proxy(server, {
    get(target, property) {
      if (property === "registerTool") return registerTool;
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
    },
  });
}

export function registerAllTools(target: McpServer, options: RegisterOptions = {}) {
  const server = withToolCalls(target);
  registerSiteTools(server, {
    secretsInline: options.trackingSecretsInline === true,
    requestIpIsUser: options.requestIpIsUser === true,
  });
  registerOverviewTools(server);
  registerAnalyticsTools(server);
  registerBreakdownTools(server);
  registerEventTools(server);
  registerRealtimeTools(server);
  registerLinkTools(server);
  registerUsageTools(server);
  registerConversionTools(server);
  registerKeyTools(server, { secretsInline: options.keySecretsInline === true });
  registerActorTools(server);
  registerAnnotationTools(server);
  registerSiteContextTools(server);
  registerSessionTools(server);
  registerSearchConsoleTools(server);
}

export { registerSignupTools };
export { runWithRequestContext } from "./request-context.js";
export { attachLoddSkills } from "./skills.js";
