import { getRequestContext } from "./request-context.js";

export function hasApiKey(): boolean {
  return !!getApiKey();
}

// A key the local server got by signing in during this process, or read from
// its credentials file. Only src/local-server.ts sets it. The hosted server
// never does: there every request carries its own key in the request context.
let sessionApiKey = "";

export function setSessionApiKey(key: string): void {
  sessionApiKey = key;
}

export function getApiKey(): string {
  return getRequestContext()?.apiKey || process.env.LODD_API_KEY || sessionApiKey || "";
}

export function getApiUrl(): string {
  return getRequestContext()?.apiUrl || process.env.LODD_API_URL || "https://api.lodd.dev";
}
