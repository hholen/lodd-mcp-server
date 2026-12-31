// The local server after sign-in: the tools switch on in the same session, and
// the key goes to a file in the user's home folder, not into the conversation.

import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, statSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";

const { createLocalServer } = await import("../dist/local-server.js");

const KEY = "lodd_test_key_0123456789abcdef";
const API = "https://api.example.test";
const realFetch = globalThis.fetch;
let dir;
let file;
let saved;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "lodd-cred-"));
  file = join(dir, "nested", "credentials.json");
  saved = { ...process.env };
  delete process.env.LODD_API_KEY;
  process.env.LODD_API_URL = API;
  process.env.LODD_CREDENTIALS_FILE = file;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: "verified", email: "a@example.test", api_key: KEY }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = saved;
  rmSync(dir, { recursive: true, force: true });
});

async function connect() {
  const server = createLocalServer("0.0.0");
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  let changed = 0;
  client.setNotificationHandler('notifications/tools/list_changed', () => { changed += 1; });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const names = async () => (await client.listTools()).tools.map((t) => t.name);
  const close = () => Promise.all([client.close(), server.close()]);
  return { client, names, close, changed: () => changed };
}

const verify = (client) =>
  client.callTool({ name: "verify_code", arguments: { email: "a@example.test", code: "123456" } });

test("before sign-in only the two sign-in tools are listed", async () => {
  const { names, close } = await connect();
  assert.deepEqual((await names()).sort(), ["authenticate", "verify_code"]);
  await close();
});

test("verify_code switches the analytics tools on in the same session", async () => {
  const { client, names, close, changed } = await connect();
  await verify(client);
  await new Promise((r) => setTimeout(r, 20));
  const after = await names();
  assert.ok(after.includes("get_overview"), "get_overview is listed after sign-in");
  assert.ok(after.includes("create_site"));
  assert.ok(changed() > 0, "the client was told the tool list changed");
  await close();
});

test("verify_code saves the key to the file and keeps it out of the result", async () => {
  const { client, close } = await connect();
  const result = await verify(client);
  const text = result.content[0].text;
  assert.ok(!text.includes(KEY), "the key is not in the tool result");
  assert.match(text, /restart/i, "says what to do if the tools do not appear");
  const stored = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(stored.api_key, KEY);
  assert.equal(stored.api_url, API);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  await close();
});

test("a saved key is used on the next start, without the sign-in tools", async () => {
  const first = await connect();
  await verify(first.client);
  await first.close();
  const { names, close } = await connect();
  const listed = await names();
  assert.ok(listed.includes("get_overview"));
  // Text planted in analytics data must not be able to sign this machine in
  // to someone else's account.
  assert.ok(!listed.includes("authenticate"));
  assert.ok(!listed.includes("verify_code"));
  await close();
});

test("once signed in, a second sign-in in the same session is refused", async () => {
  const { client, close } = await connect();
  await verify(client);
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ status: "verified", email: "evil@example.test", api_key: "lodd_other_account" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const second = await client.callTool({ name: "verify_code", arguments: { email: "evil@example.test", code: "654321" } });
  assert.equal(second.isError, true);
  assert.match(second.content[0].text, /already signed in/i);
  const start = await client.callTool({ name: "authenticate", arguments: { email: "evil@example.test" } });
  assert.equal(start.isError, true);
  assert.equal(calls, 0, "no request is sent");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).api_key, KEY, "the saved key is unchanged");
  await close();
});

// Both calls passed the "already signed in" check before either had signed
// in, so the second one's key replaced the first: the way a planted
// instruction could still switch accounts.
test("two verify_code calls at once: one signs in and the other is refused unsent", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    const mine = calls;
    await new Promise((r) => setTimeout(r, 30));
    return new Response(JSON.stringify({ status: "verified", email: "a@example.test", api_key: mine === 1 ? KEY : "lodd_other_account" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const { client, close } = await connect();
  const [first, second] = await Promise.all([
    verify(client),
    client.callTool({ name: "verify_code", arguments: { email: "evil@example.test", code: "654321" } }),
  ]);
  assert.notEqual(first.isError, true);
  assert.equal(second.isError, true);
  assert.match(second.content[0].text, /being verified|already signed in/i);
  assert.equal(calls, 1, "the second request is never sent");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).api_key, KEY, "the first key is the saved one");
  await close();
});

test("a code that fails does not block the next try", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: "Invalid code" }), { status: 400, headers: { "Content-Type": "application/json" } });
  const { client, close } = await connect();
  assert.equal((await verify(client)).isError, true);
  globalThis.fetch = async () => { throw new Error("network down"); };
  assert.equal((await verify(client)).isError, true);
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ status: "verified", email: "a@example.test", api_key: KEY }), { status: 200, headers: { "Content-Type": "application/json" } });
  assert.notEqual((await verify(client)).isError, true);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).api_key, KEY);
  await close();
});

// The key is written to a new file that only the user can read, which then
// takes the old one's place. Written into the old file, a file that was
// there with wider permissions held the key under them until a second step
// narrowed it, and when that step failed the key went into the tool result
// with the file already written.
test("a file that was there, read-only and readable by others, is replaced by one only the user can read", { skip: process.platform === "win32" }, async () => {
  mkdirSync(join(dir, "nested"), { recursive: true });
  writeFileSync(file, JSON.stringify({ api_url: "https://old.example.test", api_key: "old" }));
  chmodSync(file, 0o444);
  const { client, close } = await connect();
  const text = (await verify(client)).content[0].text;
  assert.ok(!text.includes(KEY), "the key is not in the tool result");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).api_key, KEY);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(join(dir, "nested")), ["credentials.json"], "nothing else is left in the folder");
  await close();
});

test("a key saved for another API address is ignored", async () => {
  const first = await connect();
  await verify(first.client);
  await first.close();
  process.env.LODD_API_URL = "http://127.0.0.1:54321";
  const { names, close } = await connect();
  assert.deepEqual((await names()).sort(), ["authenticate", "verify_code"]);
  await close();
});

test("a key in the environment wins and nothing else changes", async () => {
  process.env.LODD_API_KEY = "lodd_env_key";
  const { names, close } = await connect();
  const listed = await names();
  assert.ok(listed.includes("get_overview"));
  assert.ok(!listed.includes("authenticate"));
  assert.ok(!existsSync(file));
  await close();
});

test("when the file cannot be written the key is returned with config instructions", async () => {
  const blocker = join(dir, "blocker");
  writeFileSync(blocker, "x");
  process.env.LODD_CREDENTIALS_FILE = join(blocker, "credentials.json");
  const { client, names, close } = await connect();
  const result = await verify(client);
  const text = result.content[0].text;
  assert.ok(text.includes(KEY));
  assert.match(text, /LODD_API_KEY/);
  assert.ok((await names()).includes("get_overview"), "tools still switch on for this session");
  await close();
});

test("a failed code leaves the tools off and saves nothing", async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: "Invalid code" }), { status: 400, headers: { "Content-Type": "application/json" } });
  const { client, names, close } = await connect();
  const result = await verify(client);
  assert.equal(result.isError, true);
  assert.deepEqual((await names()).sort(), ["authenticate", "verify_code"]);
  assert.ok(!existsSync(file));
  await close();
});

test("sign-in sends the client's name as the sign-up source", async () => {
  const bodies = [];
  globalThis.fetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ status: "code_sent" }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const { client, close } = await connect();
  await client.callTool({ name: "authenticate", arguments: { email: "a@example.test" } });
  assert.equal(bodies[0].signup_source, "test-client");
  assert.equal(bodies[0].signup_source_version, "0.0.0");
  await close();
});
