import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

// Invokes the real tool handlers (one representative per tool group) with a
// stubbed global.fetch, asserting on the request the handler actually sends
// (URL, query params, headers, body) and on the shape of the MCP content it
// returns. Site resolution uses the UUID fast-path except where domain
// resolution itself is under test.

const API_KEY = "ca_test_key_handlers";
const API_URL = "http://lodd.test";
const SITE_UUID = "12345678-1234-1234-1234-123456789abc";

function createMockServer() {
  const tools = {};
  return {
    registerTool: (name, config, handler) => {
      tools[name] = {
        name,
        title: config.title,
        description: config.description,
        schema: config.inputSchema,
        annotations: config.annotations,
        handler,
      };
    },
    tools,
  };
}

function jsonResponse(data, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

const realFetch = global.fetch;
let fetchCalls;

/** Stub global.fetch. `respond(url, init, callIndex)` returns a Response. */
function stubFetch(respond) {
  global.fetch = async (url, init) => {
    const call = { url: String(url), init: init ?? {} };
    fetchCalls.push(call);
    return respond(call.url, call.init, fetchCalls.length - 1);
  };
}

function urlParams(callUrl) {
  return new URL(callUrl).searchParams;
}

/** Parse the single text content item a handler returned. */
function parseContent(result) {
  assert.ok(Array.isArray(result.content), "result.content should be an array");
  assert.ok(result.content.length >= 1, "result.content should not be empty");
  assert.equal(result.content[0].type, "text");
  assert.equal(typeof result.content[0].text, "string");
  return JSON.parse(result.content[0].text);
}

async function registerTools(modulePath, registerName) {
  const server = createMockServer();
  const mod = await import(modulePath);
  mod[registerName](server);
  return server.tools;
}

describe("tool handler invocation", () => {
  let savedKey, savedUrl;

  beforeEach(() => {
    savedKey = process.env.LODD_API_KEY;
    savedUrl = process.env.LODD_API_URL;
    process.env.LODD_API_KEY = API_KEY;
    process.env.LODD_API_URL = API_URL;
    fetchCalls = [];
  });

  afterEach(() => {
    global.fetch = realFetch;
    if (savedKey === undefined) delete process.env.LODD_API_KEY;
    else process.env.LODD_API_KEY = savedKey;
    if (savedUrl === undefined) delete process.env.LODD_API_URL;
    else process.env.LODD_API_URL = savedUrl;
  });

  test("get_analytics queries current and previous period with type=analytics", async () => {
    stubFetch(() => jsonResponse({
      unique_visitors: 10, total_page_views: 25, bounce_rate: 40,
      average_duration: 30, unique_countries: 3,
    }));
    const tools = await registerTools("../dist/tools/analytics.js", "registerAnalyticsTools");

    const result = await tools.get_analytics.handler({ site: SITE_UUID, period: "7d" });

    assert.equal(fetchCalls.length, 2, "current + previous period = 2 fetches");
    for (const call of fetchCalls) {
      assert.ok(call.url.startsWith(`${API_URL}/functions/v1/analytics?`), `unexpected URL: ${call.url}`);
      const params = urlParams(call.url);
      assert.equal(params.get("type"), "analytics");
      assert.equal(params.get("site_id"), SITE_UUID, "UUID fast-path: no resolution call");
      assert.ok(!Number.isNaN(Date.parse(params.get("start_date"))), "start_date is a valid date");
      assert.ok(!Number.isNaN(Date.parse(params.get("end_date"))), "end_date is a valid date");
      assert.equal(call.init.headers["X-API-Key"], API_KEY);
    }
    // Second call is the comparison period: strictly earlier
    const currentStart = Date.parse(urlParams(fetchCalls[0].url).get("start_date"));
    const previousStart = Date.parse(urlParams(fetchCalls[1].url).get("start_date"));
    assert.ok(previousStart < currentStart, "previous period starts before current");

    const payload = parseContent(result);
    assert.equal(payload.site, SITE_UUID);
    assert.equal(payload.period, "7d");
    assert.ok(payload.current, "has current period data");
    assert.ok(payload.previous, "has previous period data");
    assert.equal(payload.changes.visitors_pct, 0, "identical periods → 0% change");
  });

  test("get_funnel serialises steps as JSON and passes filters", async () => {
    stubFetch(() => jsonResponse([
      { step_index: 0, step_type: "pageview", step_match: "/pricing", sessions: 100, conversion_rate: 100 },
      { step_index: 1, step_type: "event", step_match: "signup_click", sessions: 20, conversion_rate: 20 },
    ]));
    const tools = await registerTools("../dist/tools/analytics.js", "registerAnalyticsTools");

    const steps = [
      { type: "pageview", match: "/pricing" },
      { type: "event", match: "signup_click" },
    ];
    const result = await tools.get_funnel.handler({
      site: SITE_UUID, period: "30d", steps, filter_country: "US",
    });

    assert.equal(fetchCalls.length, 1);
    const params = urlParams(fetchCalls[0].url);
    assert.equal(params.get("type"), "funnel");
    assert.equal(params.get("site_id"), SITE_UUID);
    assert.deepEqual(JSON.parse(params.get("steps")), steps, "steps round-trip through the query string");
    assert.equal(params.get("filter_country"), "US");

    const payload = parseContent(result);
    assert.equal(payload.results.length, 2);
    assert.equal(payload.results[1].rate, 20, "conversion_rate is slimmed to rate");
  });

  test("get_ai_traffic queries type=ai_traffic and sums total views", async () => {
    stubFetch(() => jsonResponse([
      { tool: "ChatGPT", page_views: 5, unique_visitors: 4 },
      { tool: "Claude", page_views: 2, unique_visitors: 2 },
    ]));
    const tools = await registerTools("../dist/tools/breakdowns.js", "registerBreakdownTools");

    const result = await tools.get_ai_traffic.handler({ site: SITE_UUID, period: "30d" });

    assert.equal(fetchCalls.length, 1);
    const params = urlParams(fetchCalls[0].url);
    assert.equal(params.get("type"), "ai_traffic");
    assert.equal(params.get("site_id"), SITE_UUID);
    assert.ok(params.get("start_date") && params.get("end_date"), "period translated to date range");

    const payload = parseContent(result);
    assert.equal(payload.total_views, 7);
    assert.equal(payload.tools.length, 2);
    assert.equal(payload.tools[0].views, 5, "page_views is slimmed to views");
    assert.equal(payload.tools[0].visitors, 4, "unique_visitors is slimmed to visitors");
  });

  test("create_site POSTs to the analytics edge function and returns a script tag", async () => {
    stubFetch(() => jsonResponse({
      id: SITE_UUID, name: "My Blog", domain: "blog.test", tracking_secret: "ts_secret",
    }));
    const tools = await registerTools("../dist/tools/sites.js", "registerSiteTools");

    const result = await tools.create_site.handler({ name: "My Blog", domain: "blog.test" });

    assert.equal(fetchCalls.length, 1);
    const call = fetchCalls[0];
    assert.ok(call.url.startsWith(`${API_URL}/functions/v1/analytics?`));
    assert.equal(urlParams(call.url).get("type"), "create_site");
    assert.equal(call.init.method, "POST");
    assert.equal(call.init.headers["X-API-Key"], API_KEY);
    assert.deepEqual(JSON.parse(call.init.body), { name: "My Blog", domain: "blog.test" });

    const payload = parseContent(result);
    assert.equal(payload.site_id, SITE_UUID);
    assert.equal(payload.tracking_secret, "ts_secret");
    assert.ok(payload.script_tag.includes(`data-site-id="${SITE_UUID}"`), "script tag embeds the site id");
    assert.ok(payload.script_tag.includes('data-tracking-secret="ts_secret"'), "script tag embeds the secret");
  });

  test("get_overview asks for every site in one call when no site is named", async () => {
    stubFetch(() => jsonResponse({
      start_date: "2026-11-18T00:00:00.000Z", end_date: "2026-11-25T00:00:00.000Z",
      sites: [{
        site_id: SITE_UUID, domain: "lodd.dev", name: "Lodd", role: "owner",
        visitors: 30, page_views: 45, previous_visitors: 20, previous_page_views: 0,
        visitors_change_pct: 50, page_views_change_pct: null, active_visitors: 1,
        top_page: "/", top_page_views: 12, top_source: "Direct", top_source_visits: 9,
        last_page_view_at: "2026-11-25T08:00:00Z",
      }],
    }));
    const tools = await registerTools("../dist/tools/overview.js", "registerOverviewTools");

    const result = await tools.get_overview.handler({ period: "7d" });

    assert.equal(fetchCalls.length, 1, "one call for all sites");
    const params = urlParams(fetchCalls[0].url);
    assert.equal(params.get("type"), "overview");
    assert.equal(params.has("site_id"), false, "no site_id when no site is named");
    assert.ok(Date.parse(params.get("start_date")) < Date.parse(params.get("end_date")));

    const payload = parseContent(result);
    assert.equal(payload.period, "7d");
    assert.deepEqual(payload.sites[0], {
      site_id: SITE_UUID, domain: "lodd.dev", name: "Lodd", role: "owner",
      visitors: 30, views: 45, prev_visitors: 20, prev_views: 0,
      visitors_change_pct: 50, views_change_pct: null, active_now: 1,
      top_page: "/", top_page_views: 12, top_source: "Direct", top_source_visits: 9,
      last_view: "2026-11-25T08:00:00Z",
    });
  });

  test("get_overview passes the site when one is named", async () => {
    stubFetch(() => jsonResponse({ sites: [] }));
    const tools = await registerTools("../dist/tools/overview.js", "registerOverviewTools");

    const result = await tools.get_overview.handler({ site: SITE_UUID, period: "30d" });

    assert.equal(urlParams(fetchCalls[0].url).get("site_id"), SITE_UUID);
    assert.deepEqual(parseContent(result), { period: "30d", sites: [] });
  });

  test("get_visits queries type=visits, caps the limit at 100 and shortens the keys", async () => {
    stubFetch(() => jsonResponse([{
      started_at: "2026-11-25T08:41:03Z", source: "www.google.com", source_type: "referrer",
      country: "NO", device_type: "desktop", browser: "Chrome", entry_page: "/",
      pages: ["/", "/pricing"], page_count: 2, duration_seconds: 65, events: ["signup_click"],
    }]));
    const tools = await registerTools("../dist/tools/overview.js", "registerOverviewTools");

    const result = await tools.get_visits.handler({ site: SITE_UUID, period: "7d", limit: 500 });

    const params = urlParams(fetchCalls[0].url);
    assert.equal(params.get("type"), "visits");
    assert.equal(params.get("site_id"), SITE_UUID);
    assert.equal(params.get("limit"), "100");
    assert.deepEqual(parseContent(result).visits[0], {
      started: "2026-11-25T08:41:03Z", source: "www.google.com", source_type: "referrer",
      country: "NO", device: "desktop", browser: "Chrome", entry: "/",
      pages: ["/", "/pricing"], page_views: 2, seconds: 65, events: ["signup_click"],
    });
  });

  test("get_tracking_status queries type=tracking_status and returns the status with the site", async () => {
    const status = {
      installed: false, first_page_view_at: null, last_page_view_at: null,
      page_views_last_hour: 0, page_views_last_24h: 0, last_view_from_excluded_ip: false,
      next_step: "No page view has arrived yet.",
    };
    stubFetch(() => jsonResponse(status));
    const tools = await registerTools("../dist/tools/overview.js", "registerOverviewTools");

    const result = await tools.get_tracking_status.handler({ site: SITE_UUID });

    assert.equal(urlParams(fetchCalls[0].url).get("type"), "tracking_status");
    assert.deepEqual(parseContent(result), { site: SITE_UUID, ...status });
  });

  test("get_api_key_link returns a link and creates nothing; create_api_key exists only when secrets are allowed inline", async () => {
    stubFetch(() => jsonResponse({ api_key: "should-never-be-requested" }));
    const server = createMockServer();
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    registerKeyTools(server);

    assert.equal(server.tools.create_api_key, undefined, "a tool that creates nothing is not called create");
    const result = await server.tools.get_api_key_link.handler({ name: "github action & deploy" });

    assert.equal(fetchCalls.length, 0, "no request: the key is created on the account page");
    const payload = parseContent(result);
    assert.equal(payload.status, "create_on_account_page");
    assert.equal(payload.url, "https://lodd.dev/account?new_key=github%20action%20%26%20deploy#api-keys");
    assert.equal("api_key" in payload, false);
    assert.equal(server.tools.get_api_key_link.annotations.readOnlyHint, true);
  });

  test("create_api_key on the local server creates the key and returns it", async () => {
    stubFetch(() => jsonResponse({ api_key: "abc123", id: "k1", prefix: "abc123ab", name: "ci" }, { status: 201 }));
    const server = createMockServer();
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    registerKeyTools(server, { secretsInline: true });

    const result = await server.tools.create_api_key.handler({ name: "ci" });

    assert.equal(fetchCalls.length, 1);
    assert.equal(urlParams(fetchCalls[0].url).get("type"), "create_api_key");
    assert.equal(fetchCalls[0].init.method, "POST");
    assert.deepEqual(JSON.parse(fetchCalls[0].init.body), { name: "ci" });
    assert.equal(parseContent(result).api_key, "abc123");
    assert.equal(server.tools.create_api_key.annotations.readOnlyHint, false);
  });

  test("registerAllTools keeps key secrets out of tool results by default", async () => {
    stubFetch(() => jsonResponse({ api_key: "should-never-be-requested" }));
    const server = createMockServer();
    const { registerAllTools } = await import("../dist/register-tools.js");
    registerAllTools(server);

    const payload = parseContent(await server.tools.get_api_key_link.handler({ name: "ci" }));

    assert.equal(payload.status, "create_on_account_page");
    assert.equal(fetchCalls.length, 0);
  });

  test("list_sites queries type=sites and returns the sites verbatim", async () => {
    const sites = [{ id: SITE_UUID, name: "Lodd", domain: "lodd.dev" }];
    stubFetch(() => jsonResponse(sites));
    const tools = await registerTools("../dist/tools/sites.js", "registerSiteTools");

    const result = await tools.list_sites.handler({});

    assert.equal(fetchCalls.length, 1);
    assert.equal(urlParams(fetchCalls[0].url).get("type"), "sites");
    assert.equal(fetchCalls[0].init.headers["X-API-Key"], API_KEY);
    assert.deepEqual(parseContent(result), sites);
  });

  test("get_usage queries type=usage and computes percent", async () => {
    stubFetch(() => jsonResponse({ plan: "free", used: 500, limit: 2500, month: "2026-06" }));
    const tools = await registerTools("../dist/tools/usage.js", "registerUsageTools");

    const result = await tools.get_usage.handler({});

    assert.equal(fetchCalls.length, 1);
    assert.equal(urlParams(fetchCalls[0].url).get("type"), "usage");

    const payload = parseContent(result);
    assert.equal(payload.plan, "free");
    assert.equal(payload.used, 500);
    assert.equal(payload.percent, 20, "500/2500 → 20%");
  });

  test("create_trackable_link POSTs link details and returns the tracking URL", async () => {
    stubFetch(() => jsonResponse({
      short_code: "AbCd1234", destination_url: "https://lodd.dev/blog", source_type: "reddit",
    }));
    const tools = await registerTools("../dist/tools/links.js", "registerLinkTools");

    const result = await tools.create_trackable_link.handler({
      site: SITE_UUID, destination_url: "https://lodd.dev/blog", source_type: "reddit", label: "launch post",
    });

    assert.equal(fetchCalls.length, 1);
    const call = fetchCalls[0];
    const params = urlParams(call.url);
    assert.equal(params.get("type"), "create_link");
    assert.equal(params.get("site_id"), SITE_UUID);
    assert.equal(call.init.method, "POST");
    const body = JSON.parse(call.init.body);
    assert.equal(body.destination_url, "https://lodd.dev/blog");
    assert.equal(body.source_type, "reddit");
    assert.equal(body.source_label, "launch post");
    assert.match(body.short_code, /^[A-Za-z0-9]{8}$/, "generates an 8-char short code");

    const payload = parseContent(result);
    assert.equal(payload.tracking_url, "https://lodd.dev/blog?ld=AbCd1234");
  });

  test("create_trackable_link puts ld before a #fragment in the tracking URL", async () => {
    stubFetch(() => jsonResponse({
      short_code: "nZEYtgJt", destination_url: "https://assetjay.com/features#ai-receipts", source_type: "linkedin",
    }));
    const tools = await registerTools("../dist/tools/links.js", "registerLinkTools");

    const result = await tools.create_trackable_link.handler({
      site: SITE_UUID, destination_url: "https://assetjay.com/features#ai-receipts", source_type: "linkedin",
    });

    const payload = parseContent(result);
    assert.equal(payload.tracking_url, "https://assetjay.com/features?ld=nZEYtgJt#ai-receipts");
  });

  test("domain site references are resolved via type=resolve_site and cached", async () => {
    const resolvedId = "abcdefab-0000-0000-0000-00000000cafe";
    stubFetch((url) => {
      const params = urlParams(url);
      if (params.get("type") === "resolve_site") {
        return jsonResponse({ id: resolvedId, name: "Resolved", domain: "resolved-handlers.test" });
      }
      return jsonResponse([]);
    });
    const tools = await registerTools("../dist/tools/breakdowns.js", "registerBreakdownTools");

    // Full URL with protocol, www, and path — must normalise to the bare domain
    await tools.get_bot_report.handler({
      site: "https://www.resolved-handlers.test/pricing", period: "7d", limit: 20,
    });

    assert.equal(fetchCalls.length, 2, "resolve_site lookup + the actual query");
    const resolveParams = urlParams(fetchCalls[0].url);
    assert.equal(resolveParams.get("type"), "resolve_site");
    assert.equal(resolveParams.get("domain"), "resolved-handlers.test", "protocol/www/path stripped");
    const queryParams = urlParams(fetchCalls[1].url);
    assert.equal(queryParams.get("type"), "bot_report");
    assert.equal(queryParams.get("site_id"), resolvedId, "query uses the resolved site id");

    // Second call with the same domain hits the cache: no second resolve_site
    await tools.get_bot_report.handler({
      site: "https://www.resolved-handlers.test/pricing", period: "7d", limit: 20,
    });
    assert.equal(fetchCalls.length, 3, "cached resolution: only one more fetch");
    assert.equal(urlParams(fetchCalls[2].url).get("type"), "bot_report");
  });

  test("analytics API errors propagate with status and message", async () => {
    stubFetch(() => jsonResponse({ error: "invalid api key" }, { status: 401 }));
    const tools = await registerTools("../dist/tools/breakdowns.js", "registerBreakdownTools");

    await assert.rejects(
      tools.get_ai_traffic.handler({ site: SITE_UUID, period: "30d" }),
      /Analytics API error \(401\): invalid api key/
    );
  });

  test("edge function errors propagate with status and message", async () => {
    stubFetch(() => jsonResponse(
      { error: "site_exists", message: "You already have a site for dup.test." },
      { status: 409 },
    ));
    const tools = await registerTools("../dist/tools/sites.js", "registerSiteTools");

    await assert.rejects(
      tools.create_site.handler({ name: "Dup", domain: "dup.test" }),
      /Edge function error \(409\): site_exists: You already have a site for dup\.test\./
    );
  });

  test("non-JSON error bodies fall back to the status text", async () => {
    stubFetch(() => new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" }));
    const tools = await registerTools("../dist/tools/sites.js", "registerSiteTools");

    await assert.rejects(
      tools.list_sites.handler({}),
      /Analytics API error \(502\): Bad Gateway/
    );
  });

  test("fetch timeout (TimeoutError) is rethrown as 'timed out after 8s'", async () => {
    // Simulate exactly what undici does when AbortSignal.timeout fires: the
    // fetch promise rejects with a DOMException named TimeoutError. We never
    // actually wait 8 seconds.
    global.fetch = async () => {
      fetchCalls.push({});
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    };
    const tools = await registerTools("../dist/tools/breakdowns.js", "registerBreakdownTools");

    await assert.rejects(
      tools.get_ai_traffic.handler({ site: SITE_UUID, period: "30d" }),
      /Lodd analytics API timed out after 8s/
    );
    assert.equal(fetchCalls.length, 1);
  });

  test("missing API key produces a configuration error before any fetch", async () => {
    delete process.env.LODD_API_KEY;
    stubFetch(() => jsonResponse([]));
    const tools = await registerTools("../dist/tools/sites.js", "registerSiteTools");

    await assert.rejects(
      tools.list_sites.handler({}),
      /No API key configured\. Set LODD_API_KEY/
    );
    assert.equal(fetchCalls.length, 0, "must not call the API without a key");
  });
});
