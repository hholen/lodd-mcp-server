import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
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
import { registerSessionTools } from "./tools/sessions.js";
import { registerOverviewTools } from "./tools/overview.js";
import { registerSearchConsoleTools } from "./tools/search-console.js";

export interface RegisterOptions {
  // See KeyToolOptions.secretsInline. Off by default, so a new hosted entry
  // point cannot start handing out key secrets by accident.
  keySecretsInline?: boolean;
}

export function registerAllTools(server: McpServer, options: RegisterOptions = {}) {
  registerSiteTools(server);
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
  registerSessionTools(server);
  registerSearchConsoleTools(server);
}

export { registerSignupTools };
export { runWithRequestContext } from "./request-context.js";
