// server.json is Lodd's entry in the official MCP registry, which directories
// and other tools read. Until 0.1.33 it named the npm package only: no link to
// lodd.dev, no hosted server, and a key marked as required that the local
// server does not need (it signs the user in with an emailed code).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const entry = JSON.parse(read("../server.json"));

test("the entry links to lodd.dev", () => {
  assert.equal(entry.websiteUrl, "https://lodd.dev");
});

test("the entry names the hosted server", () => {
  assert.deepEqual(entry.remotes, [{ type: "streamable-http", url: "https://api.lodd.dev/mcp" }]);
});

test("the entry does not ask for a key before the local server can start", () => {
  const key = entry.packages[0].environmentVariables.find((v) => v.name === "LODD_API_KEY");
  assert.equal(key.isRequired, false);
  assert.equal(key.isSecret, true);
});
