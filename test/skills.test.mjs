// Skills served over MCP (the Skills extension, SEP-2640): the files under
// skills/ are what clients receive, on both protocol versions.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";

const { attachLoddSkills } = await import("../dist/skills.js");
const { SKILL_FILES } = await import("../dist/skills-content.js");

const skillsDir = fileURLToPath(new URL("../skills/", import.meta.url));

function filesOnDisk(dir, prefix = "") {
  const out = {};
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, filesOnDisk(dir, rel));
    else out[rel] = readFileSync(join(dir, rel), "utf8");
  }
  return out;
}

// Served the way api/mcp.ts serves it: createMcpHandler, a fresh server per
// request, both protocol versions. The client's fetch calls the handler
// directly, so no port is opened.
async function connect(versionNegotiation) {
  const handler = createMcpHandler(async () => {
    const server = new McpServer({ name: "lodd", version: "0.0.0" });
    await attachLoddSkills(server);
    return server;
  });
  const transport = new StreamableHTTPClientTransport(new URL("http://mcp.test/mcp"), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  const client = new Client({ name: "test", version: "0" }, versionNegotiation ? { versionNegotiation } : {});
  await client.connect(transport);
  return client;
}

test("the embedded skills match the files under skills/ (run npm run embed-skills)", () => {
  assert.deepEqual(SKILL_FILES, filesOnDisk(skillsDir));
});

for (const [era, negotiation] of [
  ["2025-11-25", undefined],
  ["2026-07-28", { mode: { pin: "2026-07-28" } }],
]) {
  test(`skills/list returns web-analytics, and its SKILL.md reads back verified (${era})`, async () => {
    const client = await connect(negotiation);
    const skills = new SkillsClient(client);
    assert.equal(skills.supported, true);
    const { skills: entries } = await skills.list();
    assert.deepEqual(entries.map((s) => s.uri), ["skill://web-analytics/SKILL.md"]);
    assert.equal(entries[0].frontmatter.name, "web-analytics");
    const file = await skills.read(entries[0]);
    assert.equal(file.text, SKILL_FILES["web-analytics/SKILL.md"]);
    await client.close();
  });
}
