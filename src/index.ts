#!/usr/bin/env node

import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { hasApiKey, getApiUrl } from "./auth.js";
import { setClientInfo } from "./client-info.js";
import { registerAllTools, registerSignupTools } from "./register-tools.js";

getApiUrl();

// Resolves to <package root>/package.json from dist/index.js at runtime, so the
// reported version always matches the published package instead of a hardcoded
// string that drifts on release.
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

const server = new McpServer({
  name: "lodd",
  version,
});

if (hasApiKey()) {
  // The local server runs on the user's own machine, next to the files a key
  // goes into, so create_api_key returns the key itself here.
  registerAllTools(server, { keySecretsInline: true });
} else {
  registerSignupTools(server);
}

const transport = new StdioServerTransport();
await server.connect(transport);

const info = server.server.getClientVersion();
if (info) setClientInfo(info.name, info.version);
