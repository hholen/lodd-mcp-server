import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildTrackingUrl } from "../dist/tracking-url.js";

describe("buildTrackingUrl", () => {
  test("plain URL", () => {
    assert.equal(buildTrackingUrl("https://assetjay.com/features", "nZEYtgJt"), "https://assetjay.com/features?ld=nZEYtgJt");
  });

  test("URL with a fragment keeps ld before the fragment", () => {
    assert.equal(
      buildTrackingUrl("https://assetjay.com/features#ai-receipts", "nZEYtgJt"),
      "https://assetjay.com/features?ld=nZEYtgJt#ai-receipts",
    );
  });

  test("URL with an existing query appends with &", () => {
    assert.equal(buildTrackingUrl("https://example.com/p?a=1", "CODE"), "https://example.com/p?a=1&ld=CODE");
  });

  test("query plus fragment", () => {
    assert.equal(buildTrackingUrl("https://example.com/p?a=1#frag", "CODE"), "https://example.com/p?a=1&ld=CODE#frag");
  });

  test("trailing slash is preserved", () => {
    assert.equal(buildTrackingUrl("https://example.com/blog/", "CODE"), "https://example.com/blog/?ld=CODE");
  });

  test("tracker can read ld from location.search even with a fragment", () => {
    const u = new URL(buildTrackingUrl("https://example.com/p?a=1#frag", "CODE"));
    assert.equal(new URLSearchParams(u.search).get("ld"), "CODE");
    assert.equal(u.hash, "#frag");
  });
});
