import { test } from "node:test";
import assert from "node:assert/strict";
import { describeErrorResponse } from "../dist/db.js";

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("an API error shows its message, not just its code", async () => {
  const text = await describeErrorResponse(
    json(409, { error: "ambiguous_site", message: "You have access to 2 sites for example.com. Use the site ID instead of the domain." }),
  );
  assert.equal(text, "ambiguous_site: You have access to 2 sites for example.com. Use the site ID instead of the domain.");
});

test("an error with only a code or only a message is shown as is", async () => {
  assert.equal(await describeErrorResponse(json(400, { error: "site_id required" })), "site_id required");
  assert.equal(await describeErrorResponse(json(500, { message: "Something broke" })), "Something broke");
});

test("a non-JSON error body falls back to the status text", async () => {
  const text = await describeErrorResponse(new Response("<html>bad gateway</html>", { status: 502, statusText: "Bad Gateway" }));
  assert.equal(text, "Bad Gateway");
});
