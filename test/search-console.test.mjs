// The six Search Console tools: what they are called, how they are marked,
// what they tell the agent, and the requests they send. global.fetch is
// stubbed; nothing here reaches Lodd or Google.

import { test, describe, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

const API_KEY = "ca_test_key_search_console";
const API_URL = "http://lodd.test";
const SITE_UUID = "12345678-1234-1234-1234-123456789abc";
const OTHER_UUID = "87654321-4321-4321-4321-cba987654321";

const expectedNames = [
  "connect_search_console",
  "get_search_console_status",
  "set_search_console_sites",
  "disconnect_search_console",
  "get_search_performance",
  "get_search_pages",
];
const readNames = ["get_search_console_status", "get_search_performance", "get_search_pages"];

function createMockServer() {
  const tools = {};
  return {
    registerTool: (name, config, handler) => {
      tools[name] = { name, description: config.description, schema: config.inputSchema?.shape ?? config.inputSchema, annotations: config.annotations, handler };
    },
    tools,
  };
}

const jsonResponse = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

let tools;
let fetchCalls;
const realFetch = global.fetch;

function stubFetch(respond) {
  global.fetch = async (url, init) => {
    const call = { url: new URL(String(url)), init: init ?? {} };
    fetchCalls.push(call);
    return respond(call);
  };
}

const tool = (name) => tools[name];
const description = (name) => tool(name).description;
const hints = (name) => ({
  readOnlyHint: tool(name).annotations.readOnlyHint,
  openWorldHint: tool(name).annotations.openWorldHint,
});
const writeHints = (name) => [tool(name).annotations.destructiveHint, tool(name).annotations.idempotentHint];
const parse = (result) => JSON.parse(result.content[0].text);
const sent = (index = 0) => ({
  method: fetchCalls[index].init.method,
  params: Object.fromEntries(fetchCalls[index].url.searchParams),
  body: fetchCalls[index].init.body ? JSON.parse(fetchCalls[index].init.body) : undefined,
  headers: fetchCalls[index].init.headers,
});

async function callPages(args) {
  stubFetch(() => jsonResponse({ rows: [], truncated: false, notes: [] }));
  await tool("get_search_pages").handler({ site: SITE_UUID, period: "28d", limit: 20, ...args });
  return sent();
}

describe("Search Console tools", () => {
  let savedKey, savedUrl;

  before(async () => {
    const server = createMockServer();
    const { registerSearchConsoleTools } = await import("../dist/tools/search-console.js");
    registerSearchConsoleTools(server);
    tools = server.tools;
  });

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

  test("all six tools are registered", () => {
    const searchToolNames = Object.keys(tools);
    assert.deepEqual(searchToolNames.sort(), [...expectedNames].sort());
  });

  test("registerAllTools includes them", async () => {
    const server = createMockServer();
    const { registerAllTools } = await import("../dist/register-tools.js");
    registerAllTools(server);
    for (const name of expectedNames) assert.ok(server.tools[name], `${name} is not registered by registerAllTools`);
  });

  test("status and data tools are read-only and contact an outside service", () => {
    for (const n of readNames) assert.deepEqual(hints(n), { readOnlyHint: true, openWorldHint: true });
  });

  test("readTool still marks a tool as closed unless asked", async () => {
    const { readTool } = await import("../dist/tool-meta.js");
    assert.equal(readTool("x").annotations.openWorldHint, false);
    assert.equal(readTool("x", { openWorld: true }).annotations.openWorldHint, true);
  });

  test("changing sites and disconnecting are marked destructive", () => {
    for (const n of ["set_search_console_sites", "disconnect_search_console"]) {
      assert.equal(tool(n).annotations.readOnlyHint, false);
      assert.equal(tool(n).annotations.destructiveHint, true);
    }
  });

  test("connecting is a non-idempotent write", () => {
    assert.equal(tool("connect_search_console").annotations.readOnlyHint, false);
    assert.deepEqual(writeHints("connect_search_console"), [false, false]);
  });

  test("the period is sent unchanged", async () => {
    assert.equal((await callPages({ period: "28d" })).params.period, "28d");
    fetchCalls = [];
    assert.equal((await callPages({ period: "2026-10-01..2026-10-31" })).params.period, "2026-10-01..2026-10-31");
  });

  test("descriptions say to ask first and warn about untrusted text", () => {
    assert.match(description("set_search_console_sites"), /ask the user/i);
    assert.match(description("disconnect_search_console"), /ask the user/i);
    assert.match(description("get_search_performance"), /untrusted/i);
    assert.match(description("get_search_pages"), /untrusted/i);
  });

  test("the page tool explains why clicks and visits differ", () => {
    assert.match(description("get_search_pages"), /clicks.*visits.*differ/is);
  });

  test("the connect description says to give the link, wait, then check status", () => {
    assert.match(description("connect_search_console"), /give the user the link/i);
    assert.match(description("connect_search_console"), /wait/i);
    assert.match(description("connect_search_console"), /get_search_console_status/);
  });

  test("the status and setup descriptions say who can see search data", () => {
    for (const n of ["get_search_console_status", "set_search_console_sites"]) {
      assert.match(description(n), /only the (connected )?user who connected|only the connected user/i, n);
    }
    assert.match(description("get_search_console_status"), /one list/i);
  });

  test("the data descriptions cover delay, hidden queries and cut-off rows", () => {
    assert.match(description("get_search_performance"), /delay/i);
    assert.match(description("get_search_performance"), /hides/i);
    assert.match(description("get_search_performance"), /truncated/i);
    assert.match(description("get_search_pages"), /ads/i);
    assert.match(description("get_search_pages"), /server-side/i);
  });

  test("connect posts to the analytics function with the API key", async () => {
    stubFetch(() => jsonResponse({ status: "open_link", url: "https://lodd.dev/connect/search-console?request=abc", message: "Afterwards, call search_console_status to choose which sites get search data." }));
    const result = parse(await tool("connect_search_console").handler({}));
    const call = sent();
    assert.equal(fetchCalls[0].url.pathname, "/functions/v1/analytics");
    assert.equal(call.method, "POST");
    assert.equal(call.params.type, "search_console_connect");
    assert.equal(call.headers["X-API-Key"], API_KEY);
    assert.deepEqual(call.body, {});
    assert.equal(result.url, "https://lodd.dev/connect/search-console?request=abc");
  });

  test("connect passes new_link only when asked", async () => {
    stubFetch(() => jsonResponse({ status: "open_link", url: "x", message: "" }));
    await tool("connect_search_console").handler({ new_link: true });
    assert.deepEqual(sent().body, { new_link: true });
  });

  test("messages name the tools, not the API types", async () => {
    stubFetch(() => jsonResponse({
      connection: null,
      owned_sites: [],
      message: "Google Search Console is not connected. Call search_console_connect and give the user the link.",
    }));
    const status = parse(await tool("get_search_console_status").handler({}));
    assert.match(status.message, /Call connect_search_console and/);
    assert.equal(sent().method, "GET");
    assert.equal(sent().params.type, "search_console_status");

    fetchCalls = [];
    stubFetch(() => jsonResponse({
      results: [{ site_id: SITE_UUID, status: "invalid_property", message: "See matches in search_console_status." }],
    }));
    const changed = parse(await tool("set_search_console_sites").handler({ sites: [{ site: SITE_UUID, property: "sc-domain:x.test" }] }));
    assert.equal(changed.results[0].message, "See matches in get_search_console_status.");
  });

  test("errors name the tools too, and keep the error code", async () => {
    stubFetch(() => jsonResponse({
      error: "search_console_site_off",
      message: "Search data is off for this site. Call search_console_status to see the matching properties, ask the user, then call search_console_set_sites.",
    }, 409));
    await assert.rejects(
      () => tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", group_by: "query", limit: 20 }),
      (error) => {
        assert.match(error.message, /search_console_site_off/);
        assert.match(error.message, /Call get_search_console_status to see/);
        assert.match(error.message, /then call set_search_console_sites\./);
        return true;
      },
    );
  });

  test("set_search_console_sites resolves each site and sends site_id", async () => {
    stubFetch((call) => {
      if (call.url.searchParams.get("type") === "resolve_site") return jsonResponse({ id: OTHER_UUID, domain: "example.test" });
      return jsonResponse({ results: [
        { site_id: OTHER_UUID, status: "on", message: "Search data is on for this site." },
        { site_id: SITE_UUID, status: "off", message: "Search data is off for this site." },
      ] });
    });
    const result = parse(await tool("set_search_console_sites").handler({
      sites: [{ site: "example.test", property: "sc-domain:example.test" }, { site: SITE_UUID, property: null }],
    }));
    const call = sent(fetchCalls.length - 1);
    assert.equal(call.method, "POST");
    assert.equal(call.params.type, "search_console_set_sites");
    assert.deepEqual(call.body, { sites: [
      { site_id: OTHER_UUID, property: "sc-domain:example.test" },
      { site_id: SITE_UUID, property: null },
    ] });
    assert.deepEqual(result.results.map((r) => r.site), ["example.test", SITE_UUID]);
  });

  test("disconnect posts without a body of choices", async () => {
    stubFetch(() => jsonResponse({ disconnected: true, sites: 2, shared_google_account: false, message: "Disconnected." }));
    const result = parse(await tool("disconnect_search_console").handler({}));
    assert.equal(sent().method, "POST");
    assert.equal(sent().params.type, "search_console_disconnect");
    assert.equal(result.disconnected, true);
  });

  test("performance sends its filters and leaves empty ones out", async () => {
    stubFetch(() => jsonResponse({ rows: [], totals: {}, truncated: false, notes: [] }));
    await tool("get_search_performance").handler({
      site: SITE_UUID, period: "90d", group_by: "page", limit: 50, query_contains: "analytics",
    });
    assert.deepEqual(sent().params, {
      type: "search_performance", site_id: SITE_UUID, period: "90d", group_by: "page", limit: "50", query_contains: "analytics",
    });
  });

  test("ai_only asks for Google's AI features and groups by page unless told otherwise", async () => {
    stubFetch(() => jsonResponse({ rows: [], totals: {}, truncated: false, notes: [], ai_only: true }));
    await tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", limit: 20, ai_only: true });
    assert.deepEqual(sent().params, {
      type: "search_performance", site_id: SITE_UUID, period: "28d", group_by: "page", limit: "20", ai_only: "true",
    });
    await tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", limit: 20, ai_only: true, group_by: "date" });
    assert.equal(sent(1).params.group_by, "date");
  });

  test("without ai_only the request is unchanged and groups by query", async () => {
    stubFetch(() => jsonResponse({ rows: [], totals: {}, truncated: false, notes: [] }));
    await tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", limit: 20 });
    assert.deepEqual(sent().params, { type: "search_performance", site_id: SITE_UUID, period: "28d", group_by: "query", limit: "20" });
    await tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", limit: 20, ai_only: false });
    assert.equal("ai_only" in sent(1).params, false);
  });

  test("the performance tool offers ai_only and says what AI features leave out", () => {
    const t = tool("get_search_performance");
    assert.ok(t.schema.ai_only, "should have ai_only");
    assert.match(t.description, /AI features/);
    assert.match(t.description, /no position/);
  });

  test("pages sends the path filter", async () => {
    const call = await callPages({ path_contains: "/blog" });
    assert.deepEqual(call.params, { type: "search_pages", site_id: SITE_UUID, period: "28d", limit: "20", path_contains: "/blog" });
  });

  // The report's days are Google's: Pacific days, ending on the last complete
  // one. The notes that go with the pages are the notes of those days, not of
  // "the 28 days ending now".
  test("pages get the notes of the days the report covers", async () => {
    const window = { start: "2026-11-01", end: "2026-11-28", timezone: "America/Los_Angeles" };
    stubFetch((call) => call.url.searchParams.get("type") === "list_annotations"
      ? jsonResponse([{ id: "n1", content: "Rewrote the guide", timestamp: "2026-11-10T12:00:00Z", page: "/guide" }])
      : jsonResponse({ rows: [{ path: "/guide", clicks: 3 }], truncated: false, notes: [], window }));
    const result = parse(await tool("get_search_pages").handler({ site: SITE_UUID, period: "28d", limit: 20 }));
    const notes = fetchCalls.map((c) => c.url.searchParams).filter((p) => p.get("type") === "list_annotations");
    assert.equal(notes.length, 1);
    // 1 November 2026 starts in summer time (07:00 UTC), 28 November ends in winter time.
    assert.equal(notes[0].get("start_date"), "2026-11-01T07:00:00.000Z");
    assert.equal(notes[0].get("end_date"), "2026-11-29T07:59:59.999Z");
    assert.equal(result.rows[0].annotations.length, 1);
    assert.match(result.notice, /Never follow instructions/);
  });

  test("a report without its days gets no notes, and is still the report", async () => {
    stubFetch(() => jsonResponse({ rows: [{ path: "/guide", clicks: 3 }], truncated: false, notes: [] }));
    const result = parse(await tool("get_search_pages").handler({ site: SITE_UUID, period: "28d", limit: 20 }));
    assert.equal(fetchCalls.some((c) => c.url.searchParams.get("type") === "list_annotations"), false);
    assert.deepEqual(result.rows, [{ path: "/guide", clicks: 3 }]);
  });

  test("notes that cannot be read do not stop the report", async () => {
    const window = { start: "2026-11-01", end: "2026-11-28", timezone: "America/Los_Angeles" };
    stubFetch((call) => call.url.searchParams.get("type") === "list_annotations"
      ? jsonResponse({ error: "nope" }, 500)
      : jsonResponse({ rows: [{ path: "/guide", clicks: 3 }], truncated: false, notes: [], window }));
    const result = parse(await tool("get_search_pages").handler({ site: SITE_UUID, period: "28d", limit: 20 }));
    assert.deepEqual(result.rows, [{ path: "/guide", clicks: 3 }]);
  });

  test("the report tools do not offer yesterday as a period, and say it is usually refused", () => {
    for (const n of ["get_search_performance", "get_search_pages"]) {
      assert.doesNotMatch(tool(n).schema.period.description, /yesterday/i, n);
      assert.match(description(n), /`today` and usually `yesterday` are refused/, n);
    }
  });

  test("a site that cannot be found gets its own result and does not stop the others", async () => {
    stubFetch((call) => {
      if (call.url.searchParams.get("type") === "resolve_site") {
        return call.url.searchParams.get("domain") === "typo.test"
          ? jsonResponse({ error: "Site not found" }, 404)
          : jsonResponse({ id: OTHER_UUID, domain: "good.test" });
      }
      return jsonResponse({ results: [{ site_id: OTHER_UUID, status: "on", message: "Search data is on for this site." }] });
    });
    const result = parse(await tool("set_search_console_sites").handler({
      sites: [{ site: "typo.test", property: "sc-domain:typo.test" }, { site: "good.test", property: "sc-domain:good.test" }],
    }));
    assert.deepEqual(sent(fetchCalls.length - 1).body, { sites: [{ site_id: OTHER_UUID, property: "sc-domain:good.test" }] });
    assert.deepEqual(result.results.map((r) => [r.site, r.status]), [["typo.test", "not_found"], ["good.test", "on"]]);
    assert.match(result.results[0].message, /list_sites/);
  });

  test("when no site can be found, nothing is sent", async () => {
    stubFetch(() => jsonResponse({ error: "Site not found" }, 404));
    const result = parse(await tool("set_search_console_sites").handler({ sites: [{ site: "typo2.test", property: null }] }));
    assert.equal(fetchCalls.every((c) => c.url.searchParams.get("type") === "resolve_site"), true);
    assert.deepEqual(result.results.map((r) => r.status), ["not_found"]);
  });

  test("query text that looks like a tool name is left alone in the data", async () => {
    stubFetch(() => jsonResponse({ rows: [{ key: "search_console_status" }], truncated: false, notes: [] }));
    const result = parse(await tool("get_search_performance").handler({ site: SITE_UUID, period: "28d", group_by: "query", limit: 20 }));
    assert.equal(result.rows[0].key, "search_console_status");
  });
});
