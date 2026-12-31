// Every tool must reach clients with a title and behaviour hints.
// Checked on what tools/list actually returns from a real McpServer, so a
// tool registered without readTool()/writeTool() fails here.

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { McpServer, InMemoryTransport } from "@modelcontextprotocol/server";

// Tools that change or remove something the user cannot get back.
// update_site_context overwrites saved fields, and OpenAI allows destructiveHint false
// "only for additive writes".
const DESTRUCTIVE = new Set(["revoke_api_key", "remove_member", "set_search_console_sites", "disconnect_search_console", "update_site_context", "unmark_internal_actor"]);
// Tools that write without destroying anything.
const WRITES = new Set([
  "create_site",
  "create_api_key",
  "create_trackable_link",
  "create_annotation",
  "share_site",
  "exclude_my_ip",
  "mark_internal_network",
  "mark_internal_actor",
  "authenticate",
  "verify_code",
  "connect_search_console",
]);

async function listTools(register) {
  const server = new McpServer({ name: "test", version: "0.0.0" });
  register(server);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "0.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const { tools } = await client.listTools();
  return { tools, close: () => Promise.all([client.close(), server.close()]) };
}

describe("tool titles and behaviour hints", () => {
  let tools;
  let close;

  before(async () => {
    const { registerAllTools, registerSignupTools } = await import("../dist/register-tools.js");
    ({ tools, close } = await listTools((server) => {
      // As the local server registers them: create_api_key returns the key.
      registerAllTools(server, { keySecretsInline: true });
      registerSignupTools(server);
    }));
  });

  after(() => close());

  test("tools/list returns all 59 tools", () => {
    assert.equal(tools.length, 59);
  });

  test("every tool has a title, at the top level and in annotations", () => {
    for (const tool of tools) {
      assert.ok(typeof tool.title === "string" && tool.title.length > 0, `${tool.name} has no title`);
      assert.equal(tool.annotations?.title, tool.title, `${tool.name} annotations.title differs from title`);
    }
  });

  test("every tool says whether it is read-only, and writing tools whether they destroy", () => {
    for (const tool of tools) {
      const a = tool.annotations ?? {};
      assert.equal(typeof a.readOnlyHint, "boolean", `${tool.name} has no readOnlyHint`);
      assert.equal(typeof a.openWorldHint, "boolean", `${tool.name} has no openWorldHint`);
      // All four hints on every tool: directory reviews check for explicit values.
      assert.equal(typeof a.destructiveHint, "boolean", `${tool.name} has no destructiveHint`);
      assert.equal(typeof a.idempotentHint, "boolean", `${tool.name} has no idempotentHint`);
      if (a.readOnlyHint === true) {
        assert.equal(a.destructiveHint, false, `${tool.name} reads only, so it cannot be destructive`);
        assert.equal(a.idempotentHint, true, `${tool.name} reads only, so calling it again changes nothing`);
      }
    }
  });

  test("the hints match what each tool does", () => {
    for (const tool of tools) {
      const a = tool.annotations;
      if (DESTRUCTIVE.has(tool.name)) {
        assert.equal(a.readOnlyHint, false, `${tool.name} should not be read-only`);
        assert.equal(a.destructiveHint, true, `${tool.name} should be destructive`);
      } else if (WRITES.has(tool.name)) {
        assert.equal(a.readOnlyHint, false, `${tool.name} should not be read-only`);
        assert.equal(a.destructiveHint, false, `${tool.name} should not be destructive`);
      } else {
        assert.equal(a.readOnlyHint, true, `${tool.name} should be read-only, or be added to WRITES/DESTRUCTIVE`);
        assert.ok(tool.name.startsWith("get_") || tool.name.startsWith("list_"), `${tool.name} is read-only but not named get_/list_`);
      }
    }
  });

  test("on the hosted endpoint the key tool only returns a link, so it is read-only and not named create", async () => {
    const { registerAllTools } = await import("../dist/register-tools.js");
    const hosted = await listTools((server) => registerAllTools(server));
    const createKey = hosted.tools.find((t) => t.name === "get_api_key_link");
    assert.equal(hosted.tools.some((t) => t.name === "create_api_key"), false);
    assert.equal(createKey.title, "Get API key link");
    await hosted.close();

    assert.equal(hosted.tools.length, 57);
    assert.equal(createKey.annotations.readOnlyHint, true);
    assert.match(createKey.description, /No key is created by this call and no secret is returned/);
  });

  test("only tools that email someone or ask Google reach outside Lodd", () => {
    const open = tools.filter((t) => t.annotations.openWorldHint).map((t) => t.name).sort();
    assert.deepEqual(open, [
      "authenticate",
      "disconnect_search_console",
      "get_search_console_status",
      "get_search_pages",
      "get_search_performance",
      "set_search_console_sites",
      "share_site",
    ]);
  });
});
