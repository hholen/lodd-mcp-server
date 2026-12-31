// The local server (npx @lodd/mcp-server) on both protocol versions, served by
// serveLocal() the way the bin serves it: 2026-07-28 clients (Claude Code) get
// the skill, sign-in still switches the tools on in the same session, and the
// client's name still reaches the sign-up call.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";

const { serveLocal } = await import("../dist/local-server.js");
const { setClientInfo } = await import("../dist/client-info.js");

const KEY = "lodd_test_key_0123456789abcdef";
const realFetch = globalThis.fetch;
let dir;
let saved;
let signupBodies;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lodd-proto-"));
  saved = { ...process.env };
  delete process.env.LODD_API_KEY;
  process.env.LODD_API_URL = "https://api.example.test";
  process.env.LODD_CREDENTIALS_FILE = join(dir, "credentials.json");
  signupBodies = [];
  // The client name is kept per process; start every test without one.
  setClientInfo("", "");
  globalThis.fetch = async (_url, init) => {
    signupBodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ status: "verified", email: "a@example.test", api_key: KEY }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = saved;
  rmSync(dir, { recursive: true, force: true });
});

const ERAS = [
  ["2025-11-25", undefined],
  ["2026-07-28", { mode: { pin: "2026-07-28" } }],
];

async function connect(versionNegotiation) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const handle = serveLocal("0.0.0", { transport: serverTransport });
  let changed = 0;
  const client = new Client(
    { name: "test-client", version: "1.2.3" },
    {
      ...(versionNegotiation ? { versionNegotiation } : {}),
      listChanged: { tools: { autoRefresh: false, debounceMs: 0, onChanged: () => { changed += 1; } } },
    }
  );
  await client.connect(clientTransport);
  const names = async () => (await client.listTools()).tools.map((t) => t.name).sort();
  const close = async () => { await client.close(); await handle.close(); };
  return { client, names, close, changed: () => changed };
}

for (const [era, negotiation] of ERAS) {
  test(`serves the web-analytics skill (${era})`, async () => {
    process.env.LODD_API_KEY = KEY;
    const { client, close } = await connect(negotiation);
    const { skills } = await new SkillsClient(client).list();
    assert.deepEqual(skills.map((s) => s.frontmatter.name), ["web-analytics"]);
    await close();
  });

  test(`sign-in switches the analytics tools on, and tells the client (${era})`, async () => {
    const { client, names, close, changed } = await connect(negotiation);
    assert.deepEqual(await names(), ["authenticate", "verify_code"]);
    await client.callTool({ name: "verify_code", arguments: { email: "a@example.test", code: "123456" } });
    await new Promise((r) => setTimeout(r, 50));
    assert.ok((await names()).includes("get_overview"));
    assert.ok(changed() > 0, "the client was told the tool list changed");
    await close();
  });

  test(`a held-events warning about one site is not repeated on a call about another (${era})`, async () => {
    process.env.LODD_API_KEY = KEY;
    const HELD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const QUIET = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const note = "4 events for this site are recorded but held back, because the site owner's account reached its monthly limit.";
    globalThis.fetch = async (url, init) => {
      const query = new URL(url).searchParams;
      const json = (body, headers = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json", ...headers } });
      if (query.get("type") === "list_links") {
        return json([], query.get("site_id") === HELD ? { "X-Lodd-Usage-Note": note } : {});
      }
      if (query.get("type") === "create_link") {
        const sent = JSON.parse(init.body);
        return json({ short_code: sent.short_code, destination_url: sent.destination_url });
      }
      // create_annotation and anything else: an answer with no usage headers.
      return json({ id: "1", date: "2026-12-01", text: "x" });
    };
    const { client, close } = await connect(negotiation);
    const text = (result) => result.content.map((block) => block.text).join("\n");

    const held = await client.callTool({ name: "list_trackable_links", arguments: { site: HELD } });
    assert.ok(text(held).includes(note), "the held site's own result carries the note");
    const created = await client.callTool({ name: "create_trackable_link", arguments: { site: QUIET, destination_url: "https://quiet.example.test/", source_type: "twitter" } });
    assert.ok(!text(created).includes("held back"), `a call about another site repeated the note: ${text(created)}`);

    // Also when the call in between showed no warning of its own.
    await client.callTool({ name: "list_trackable_links", arguments: { site: HELD } });
    const quiet = await client.callTool({ name: "list_trackable_links", arguments: { site: QUIET } });
    assert.ok(!text(quiet).includes("held back"));
    await close();
  });

  test(`two calls that overlap each get their own site's warning (${era})`, async () => {
    process.env.LODD_API_KEY = KEY;
    const HELD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const QUIET = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const note = "4 events for this site are recorded but held back, because the site owner's account reached its monthly limit.";
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    globalThis.fetch = async (url) => {
      const held = new URL(url).searchParams.get("site_id") === HELD;
      // The held site's headers arrive at once and its body late, so the
      // other call starts and ends while this one is still reading.
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        headers: new Headers(held ? { "X-Lodd-Usage-Note": note } : {}),
        json: async () => { if (held) await wait(60); return []; },
      };
    };
    const { client, close } = await connect(negotiation);
    const text = (result) => result.content.map((block) => block.text).join("\n");
    const slow = client.callTool({ name: "list_trackable_links", arguments: { site: HELD } });
    await wait(20);
    const quick = await client.callTool({ name: "list_trackable_links", arguments: { site: QUIET } });
    assert.ok(!text(quick).includes("held back"), "the quiet site's result carried the other site's note");
    assert.ok(text(await slow).includes(note), "the held site's result lost its note to the other call");
    await close();
  });

  test(`the client's name reaches the sign-up call as its source (${era})`, async () => {
    const { client, close } = await connect(negotiation);
    await client.callTool({ name: "verify_code", arguments: { email: "a@example.test", code: "123456" } });
    assert.equal(signupBodies[0].signup_source, "test-client");
    assert.equal(signupBodies[0].signup_source_version, "1.2.3");
    await close();
  });
}
