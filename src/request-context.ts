import { AsyncLocalStorage } from "node:async_hooks";
import type { Site } from "./types.js";

/**
 * Per-request context for the hosted (HTTP) MCP transport.
 *
 * The stdio transport sets a single API key in the process environment for the
 * lifetime of the process, which is correct because one stdio server serves one
 * user. The hosted transport (api/mcp.ts on Vercel) serves many users from one
 * process, and under Fluid Compute multiple requests run concurrently in that
 * process. Storing the per-request key anywhere process-global (e.g. process.env)
 * lets one request's key bleed into another's tool calls. AsyncLocalStorage gives
 * each request its own isolated store that survives across awaits.
 */
/** `possible`: the list was full at the maximum, where nothing past it is read. */
export interface ListCut {
  limit: number;
  possible: boolean;
}

export interface RequestContext {
  apiKey?: string;
  apiUrl?: string;
  /** The region the API's functions are to run in, named on every call of this request. */
  apiRegion?: string;
  /** Mutated during a request when the analytics API returns a usage warning. */
  usageWarning?: string | null;
  /** The limit of a list the API cut, until it has been said. */
  listCut?: ListCut | null;
  /** What a report left out as internal, until it has been said. */
  internalNote?: string | null;
  /**
   * Per-request domain→site resolution cache. Scoped here so one user's
   * resolution can never serve another user's request in the hosted
   * multi-tenant process. Lazily created by resolve-site.
   */
  siteCache?: Map<string, Site>;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** Run `fn` with an isolated request context. The store is fresh per call. */
export function runWithRequestContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run({ ...ctx }, fn);
}

/**
 * What belongs to one tool call. A usage warning is about the site that call
 * asked about (events held on it), so it must not reach another call: the
 * local server is one process for every call, and one hosted request can
 * carry several calls that run at the same time.
 */
export interface ToolCallScope {
  usageWarning: string | null;
  /** The limit of a list the API cut in this call, until it has been said. */
  listCut: ListCut | null;
  /** What this call's report left out as internal, until it has been said. */
  internalNote: string | null;
}

const toolCalls = new AsyncLocalStorage<ToolCallScope>();

/** Run one tool call with a warning store of its own. */
export function runToolCall<T>(fn: () => T): T {
  return toolCalls.run({ usageWarning: null, listCut: null, internalNote: null }, fn);
}

/** The current tool call's scope, or undefined outside a tool call. */
export function getToolCallScope(): ToolCallScope | undefined {
  return toolCalls.getStore();
}

/** The current request's context, or undefined on the stdio path. */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
