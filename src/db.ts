import { hostTimeZone } from "./date-ranges.js";
import { getApiUrl, getApiKey } from "./auth.js";
import { getClientInfo } from "./client-info.js";
import { getRequestContext, getToolCallScope } from "./request-context.js";
import type { ListCut } from "./request-context.js";

export function getConfig(): { baseUrl: string; apiKey: string } {
  return { baseUrl: getApiUrl(), apiKey: getApiKey() };
}

/** The hosted server names a region; the local one leaves it to the API. */
function regionHeader(): Record<string, string> {
  const region = getRequestContext()?.apiRegion;
  return region ? { "x-region": region } : {};
}

function clientHeader(): Record<string, string> {
  const info = getClientInfo();
  return info ? { "X-MCP-Client": `${info.name}/${info.version}` } : {};
}

const FETCH_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(`Lodd analytics API timed out after ${FETCH_TIMEOUT_MS / 1000}s`);
    }
    throw err;
  }
}

// Fallback for the stdio path, where there is no per-request AsyncLocalStorage
// context (one process serves one user). On the hosted path the warning is
// stored per-request in the context so it can't bleed across concurrent users.
// What one API answer leaves for the tool result: a usage warning, the limit
// of a list that was cut, and what was left out as internal. Kept per tool
// call; outside one (tests, and nothing else by design) it falls back to the
// request, then to the process.
const processNotes: { usageWarning: string | null; listCut: ListCut | null; internalNote: string | null } =
  { usageWarning: null, listCut: null, internalNote: null };

function notes(): { usageWarning?: string | null; listCut?: ListCut | null; internalNote?: string | null } {
  return getToolCallScope() ?? getRequestContext() ?? processNotes;
}

function setUsageWarning(warning: string | null): void {
  notes().usageWarning = warning;
}

function getUsageWarning(): string | null {
  return notes().usageWarning ?? null;
}

/**
 * What an agent is told when a list stops at its limit. Without it a top 10
 * is read as the whole: rows are added up as a total, and what is not listed
 * is taken to be absent.
 */
export const LIST_CUT_NOTE = (limit: number, possible = false): string =>
  (possible
    ? `A list here is full at the maximum of ${limit.toLocaleString("en-GB")} rows, so there may be more than shown. `
    : `A list here stops at its limit of ${limit.toLocaleString("en-GB")} rows: there are more rows than shown. `) +
  "Do not add the rows up as a total, and do not conclude that something is absent because it is not listed. " +
  (possible
    ? "A shorter period or a filter gives a list that fits."
    : "Ask again with a higher limit, where the tool takes one, to see more.");

/**
 * The sentence an agent gets while events are held back: events recorded after
 * the account reached its monthly limit are kept out of every report until the
 * limit rises. Same text as supabase/functions/_shared/held-note.ts.
 */
export function heldNote(data: { plan?: string; limit: number; held?: number; held_since?: string | null }): string | null {
  const held = data.held ?? 0;
  if (!(held > 0)) return null;
  const one = held === 1;
  const date = data.held_since ? new Date(data.held_since) : null;
  const since = date && !isNaN(date.getTime())
    ? ` since ${date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`
    : "";
  const release = data.plan === "paid"
    ? `Reply to the limit email from Lodd to have ${one ? "it" : "them"} released.`
    : `Upgrading releases ${one ? "it" : "them"}: lodd.dev/account.`;
  return `${held.toLocaleString("en-GB")} ${one ? "event" : "events"}${since} ${one ? "is" : "are"} recorded but held back, ` +
    `because the account reached its monthly limit of ${data.limit.toLocaleString("en-GB")}. ` +
    `${one ? "It is" : "They are"} not in the reports. ${release} Held events are deleted after 30 days.`;
}

/** The usage line added to a tool result, from the API's X-Lodd-Usage-* headers. */
export function usageWarningFromHeaders(headers: Headers): string | null {
  // The API's own sentence, when it sends one: it knows whose events are held
  // (a shared site's are its owner's, not the caller's). The rest is for an
  // API that sends none.
  const sent = headers.get("X-Lodd-Usage-Note");
  if (sent) return `⚠️ ${sent}`;
  const pct = parseInt(headers.get("X-Lodd-Usage-Percent") || "0", 10);
  const held = parseInt(headers.get("X-Lodd-Usage-Held") || "0", 10);
  const limitNumber = parseInt(headers.get("X-Lodd-Usage-Limit") || "", 10);
  if (held > 0 && Number.isFinite(limitNumber)) {
    const note = heldNote({
      plan: headers.get("X-Lodd-Usage-Plan") ?? undefined,
      limit: limitNumber,
      held,
      held_since: headers.get("X-Lodd-Usage-Held-Since"),
    });
    if (note) return `⚠️ ${note}`;
  }
  if (pct >= 80) {
    const used = headers.get("X-Lodd-Usage-Used") || "?";
    const limit = headers.get("X-Lodd-Usage-Limit") || "?";
    return pct >= 100
      ? `⚠️ Usage: ${used}/${limit} events (${pct}%). New events are recorded but held back from reports until the limit rises. Upgrade at lodd.dev/account.`
      : `⚠️ Usage: ${used}/${limit} events (${pct}%). Upgrade at lodd.dev/account.`;
  }
  return null;
}

function countHeader(headers: Headers, name: string): number {
  const value = Number(headers.get(name) ?? "0");
  return Number.isInteger(value) && value > 0 ? value : 0;
}

/**
 * The sentence an agent gets when a report left internal rows out, from the
 * API's X-Lodd-Internal-* headers: site-wide counts for the report's period.
 * Without it, someone who marks their own network sees smaller numbers and
 * nothing that says why.
 */
export function internalNoteFromHeaders(headers: Headers): string | null {
  const pageViews = countHeader(headers, "X-Lodd-Internal-Page-Views");
  const events = countHeader(headers, "X-Lodd-Internal-Events");
  const parts: string[] = [];
  if (pageViews > 0) parts.push(`${pageViews.toLocaleString("en-GB")} internal ${pageViews === 1 ? "page view" : "page views"}`);
  if (events > 0) parts.push(`${events.toLocaleString("en-GB")} internal ${events === 1 ? "event" : "events"}`);
  if (parts.length === 0) return null;
  return `Internal traffic is not in this report: the whole site had ${parts.join(" and ")} in this period, before any filter. ` +
    "Pass include_internal=true to include them.";
}

/** include_internal for a report request: sent only when true. */
export function internalParam(includeInternal: boolean | undefined): { include_internal?: "true" } {
  return includeInternal === true ? { include_internal: "true" } : {};
}

function captureHeaders(headers: Headers, listCut = true, internalNote = true): void {
  setUsageWarning(usageWarningFromHeaders(headers));
  // An answer without the counts leaves the note alone: a tool asks for its
  // report and its notes at once, and the notes must not clear it.
  const internal = internalNote ? internalNoteFromHeaders(headers) : null;
  if (internal) notes().internalNote = internal;
  // Kept until said: a tool may read several lists, and a later whole one
  // does not make an earlier cut one whole.
  const more = headers.get("X-Lodd-More-Rows");
  if (listCut && (more === "true" || more === "possible")) {
    const limit = parseInt(headers.get("X-Lodd-Row-Limit") || "", 10);
    const store = notes();
    // A cut that was seen is not replaced by one that is only possible.
    const keep = store.listCut && !store.listCut.possible && more === "possible";
    if (Number.isFinite(limit) && limit > 0 && !keep) store.listCut = { limit, possible: more === "possible" };
  }
}

export function _captureHeadersForTest(headers: Headers): void {
  captureHeaders(headers);
}

export function _setUsageWarningForTest(warning: string | null): void {
  setUsageWarning(warning);
}

// A bare [] reads like a failed or missing call, and agents carry on as if it
// had worked. Every report that comes back as an empty list says so.
export const EMPTY_RESULT_NOTE =
  "Empty result: the call worked, and nothing matched this site, period and filters. Say that there is no data rather than guessing. A longer period or fewer filters may find some; if you expected data, get_tracking_status shows whether the site is recording.";

export function withUsageWarning(content: { type: "text"; text: string }[]): { content: { type: "text"; text: string }[] } {
  const out = content[0]?.text === "[]" ? [content[0], { type: "text" as const, text: EMPTY_RESULT_NOTE }, ...content.slice(1)] : content;
  // Each is shown once.
  const store = notes();
  const cut = store.listCut ?? null;
  const internal = store.internalNote ?? null;
  const warning = getUsageWarning();
  if (cut === null && !internal && !warning) return { content: out };
  store.listCut = null;
  store.internalNote = null;
  store.usageWarning = null;
  return {
    content: [
      ...out,
      ...(cut !== null ? [{ type: "text" as const, text: LIST_CUT_NOTE(cut.limit, cut.possible) }] : []),
      ...(internal ? [{ type: "text" as const, text: internal }] : []),
      ...(warning ? [{ type: "text" as const, text: warning }] : []),
    ],
  };
}

/**
 * The text to show an agent for a failed API call. The API answers with
 * { error: "<code>", message: "<what to do>" } for errors it expects, such as
 * a domain you already have a site for; showing only the code leaves the agent guessing.
 */
export async function describeErrorResponse(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { error?: unknown; message?: unknown }
    | null;
  const code = typeof body?.error === "string" ? body.error : "";
  const message = typeof body?.message === "string" ? body.message : "";
  if (code && message && message !== code) return `${code}: ${message}`;
  return code || message || response.statusText || "unknown error";
}

/** The machine's timezone for a report, or nothing when it is UTC, the API's own default. */
export function reportZone(): string | undefined {
  const zone = hostTimeZone();
  return zone === "UTC" ? undefined : zone;
}

export interface QueryOptions {
  // Notes fetched to go with a report. They are a list of their own, and a
  // cut there says nothing about the report's rows.
  attached?: boolean;
  // False for a request whose period is not the one the result reports on
  // (the period before, in get_analytics): what it left out is not said.
  internalNote?: boolean;
}

export async function queryAnalytics(
  params: Record<string, string | number | null | undefined>,
  options: QueryOptions = {},
): Promise<unknown> {
  const { baseUrl, apiKey } = getConfig();

  if (!apiKey) {
    throw new Error("No API key configured. Set LODD_API_KEY environment variable.");
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null) {
      // The API refuses a limit that is not a whole number, and the tools'
      // schemas take any number. Only the fraction goes: a zero or a negative
      // one is the API's to answer, as before.
      const whole = key === "limit" && typeof value === "number" ? Math.trunc(value) : value;
      searchParams.set(key, String(whole));
    }
  }

  // A period's days were cut in the machine's timezone (parsePeriod), so the
  // report groups its rows by the same days. A report that works out "today"
  // for itself (the snapshot) names the zone in its own call: reportZone().
  if (searchParams.has("start_date") && !searchParams.has("timezone")) {
    const zone = reportZone();
    if (zone) searchParams.set("timezone", zone);
  }

  const url = `${baseUrl}/functions/v1/analytics?${searchParams.toString()}`;

  const response = await fetchWithTimeout(url, {
    method: "GET",
    headers: {
      "X-API-Key": apiKey,
      "Content-Type": "application/json",
      ...regionHeader(),
      ...clientHeader(),
    },
  });

  if (!response.ok) {
    throw new Error(`Analytics API error (${response.status}): ${await describeErrorResponse(response)}`);
  }

  captureHeaders(response.headers, !options.attached, options.internalNote !== false);
  return response.json();
}

export async function callEdgeFunction(
  functionName: string,
  options: {
    method?: string;
    params?: Record<string, string | number | null | undefined>;
    body?: unknown;
  } = {}
): Promise<unknown> {
  const { baseUrl, apiKey } = getConfig();
  const { method = "GET", params, body } = options;

  if (!apiKey) {
    throw new Error("No API key configured. Set LODD_API_KEY environment variable.");
  }

  let url = `${baseUrl}/functions/v1/${functionName}`;
  if (params) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value != null) searchParams.set(key, String(value));
    }
    url += `?${searchParams.toString()}`;
  }

  const headers: Record<string, string> = {
    "X-API-Key": apiKey,
    "Content-Type": "application/json",
    ...regionHeader(),
    ...clientHeader(),
  };

  const response = await fetchWithTimeout(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`Edge function error (${response.status}): ${await describeErrorResponse(response)}`);
  }

  return response.json();
}
