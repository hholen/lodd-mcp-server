import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

// Where the local server keeps the key it got by signing in, so the user does
// not have to paste it into an MCP config and restart. Outside the project
// folder on purpose: a key in .mcp.json is one `git add .` from being public.
export function credentialsPath(): string {
  return process.env.LODD_CREDENTIALS_FILE || join(homedir(), ".config", "lodd", "credentials.json");
}

// The key is stored with the API address it was issued for and is only used
// for that address, so a production key is never sent to another server.
export function readStoredKey(apiUrl: string): string {
  try {
    const stored: unknown = JSON.parse(readFileSync(credentialsPath(), "utf8"));
    if (typeof stored !== "object" || stored === null) return "";
    const { api_key, api_url } = stored as { api_key?: unknown; api_url?: unknown };
    return typeof api_key === "string" && api_url === apiUrl ? api_key : "";
  } catch {
    return "";
  }
}

// Returns the path, or null when the file could not be written (a read-only
// home folder, for example). The caller then hands the key to the user.
export function storeKey(apiUrl: string, apiKey: string): string | null {
  const path = credentialsPath();
  // A new file that only the user can read, which then takes the old one's
  // place. The mode applies when a file is created ("wx" refuses one that
  // exists), so the key is never in a file with wider permissions, and there
  // is no second step that can fail with the key already written (until
  // 0.1.29 the old file was written into and narrowed afterwards).
  const fresh = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(fresh, JSON.stringify({ api_url: apiUrl, api_key: apiKey }, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    renameSync(fresh, path);
    return path;
  } catch {
    try { rmSync(fresh, { force: true }); } catch { /* nothing was written */ }
    return null;
  }
}
