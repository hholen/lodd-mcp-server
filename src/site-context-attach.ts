// Report tools ask the analytics function for the site's short context
// profile in the same request (with_context=true), so an agent sees the
// conversion event without having to call get_site_context.
import { queryAnalytics, type QueryOptions } from "./db.js";
import { CONTEXT_NOTICE } from "./annotation-match.js";

export type SiteContextProfile = Record<string, unknown>;

// The newest notes a report carries, so a first call stays small on a site
// with many notes. list_annotations returns the newest when given a limit.
export const NOTES_LIMIT = 20;

type Params = Record<string, string | number | null | undefined>;

export type Conversion = { event: string; count: number };

export type WithContext = {
  data: unknown;
  siteContext: SiteContextProfile | null;
  // The site's newest learnings, whatever the report's period: a learning has
  // no date that matters, so a period filter would hide it.
  learnings: unknown[];
  // Only for type "analytics" on a site with a conversion event: how often it
  // fired in the requested period.
  conversion: Conversion | null;
  // Only for type "combined_sources", to the site's owner: visitors come from
  // Google search and Search Console gives no search data for the site yet.
  searchConsole: Record<string, unknown> | null;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

// The function answers { result, site_context, learnings?, conversion? } for
// the report types it supports. Anything else (an older function, a type it
// does not wrap) is the report itself, with no context.
export async function queryWithContext(params: Params, options: QueryOptions = {}): Promise<WithContext> {
  const body = await queryAnalytics({ ...params, with_context: "true" }, options);
  if (isObject(body) && "result" in body && "site_context" in body) {
    const siteContext = isObject(body.site_context) ? (body.site_context as SiteContextProfile) : null;
    const learnings = Array.isArray(body.learnings) ? body.learnings : [];
    const c = body.conversion;
    const conversion = isObject(c) && typeof c.event === "string" && typeof c.count === "number"
      ? { event: c.event, count: c.count }
      : null;
    const searchConsole = isObject(body.search_console) ? body.search_console : null;
    return { data: body.result, siteContext, learnings, conversion, searchConsole };
  }
  return { data: body, siteContext: null, learnings: [], conversion: null, searchConsole: null };
}

// Learnings that are not already among the period's notes.
export function newLearnings(learnings: unknown[], annotations: unknown[]): unknown[] {
  const shown = new Set(annotations.map((a) => (isObject(a) ? a.id : undefined)).filter(Boolean));
  return learnings.filter((l) => !(isObject(l) && shown.has(l.id)));
}

// For tools whose first block is an array: a block with the context, any
// notes for the period and the site's learnings, then the notice, unless the
// tool already shows one.
export function contextBlocks(
  siteContext: SiteContextProfile | null,
  noticeAlreadyShown: boolean,
  annotations: unknown[] = [],
  learnings: unknown[] = [],
): Array<{ type: "text"; text: string }> {
  const extraLearnings = newLearnings(learnings, annotations);
  if (!siteContext && annotations.length === 0 && extraLearnings.length === 0) return [];
  const extra: Record<string, unknown> = {};
  if (siteContext) extra.site_context = siteContext;
  if (annotations.length > 0) extra.annotations = annotations;
  if (extraLearnings.length > 0) extra.learnings = extraLearnings;
  const blocks: Array<{ type: "text"; text: string }> = [{ type: "text", text: JSON.stringify(extra) }];
  if (!noticeAlreadyShown) blocks.push({ type: "text", text: CONTEXT_NOTICE });
  return blocks;
}

// For tools whose result is an object: adds the context, the period's notes
// (under `annotationsKey`) and the learnings not among them, with the notice.
export function addContext(
  result: Record<string, unknown>,
  ctx: { siteContext: SiteContextProfile | null; learnings: unknown[] },
  annotations: unknown[],
): void {
  const extraLearnings = newLearnings(ctx.learnings, annotations);
  if (extraLearnings.length > 0) result.learnings = extraLearnings;
  if (ctx.siteContext) result.site_context = ctx.siteContext;
  if (annotations.length > 0 || extraLearnings.length > 0 || ctx.siteContext) result.notice = CONTEXT_NOTICE;
}
