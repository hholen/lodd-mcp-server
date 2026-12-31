import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { matchAnnotationsToPages, normalisePagePath } from "../dist/annotation-match.js";

const note = { id: "1", content: "Changed pricing", page: "/pricing" };

describe("matchAnnotationsToPages", () => {
  test("matches paths with a trailing slash, a query string and a full URL", () => {
    const rows = [{ path: "/pricing/" }, { path: "/pricing?ref=x" }, { url: "https://lodd.dev/pricing" }, { page: "/pricing#top" }];
    for (const row of matchAnnotationsToPages(rows, [note])) {
      assert.deepEqual(row.annotations, [note]);
    }
  });

  // The same rule as in supabase/functions/_shared/site-context.ts.
  test("many slashes take no longer than any other text", () => {
    const path = `${"/".repeat(400_000)}x`;
    const began = performance.now();
    assert.equal(normalisePagePath(path), path);
    assert.ok(performance.now() - began < 1000);
    assert.deepEqual([normalisePagePath("//"), normalisePagePath("/a///"), normalisePagePath("//a")], ["/", "/a", "//a"]);
  });

  test("does not match a longer path", () => {
    const [row] = matchAnnotationsToPages([{ path: "/pricing-old" }], [note]);
    assert.equal("annotations" in row, false);
  });

  test("rows without a match have no annotations key, and notes without a page are ignored", () => {
    const rows = [{ path: "/blog" }];
    const [row] = matchAnnotationsToPages(rows, [{ id: "2", content: "x", page: null }, { id: "3", content: "y" }]);
    assert.equal("annotations" in row, false);
  });

  test("the home page matches '/' and a bare origin", () => {
    const home = { id: "4", content: "z", page: "/" };
    const out = matchAnnotationsToPages([{ path: "/" }, { url: "https://lodd.dev" }], [home]);
    assert.deepEqual(out.map((r) => r.annotations), [[home], [home]]);
    assert.equal(normalisePagePath("blog"), null);
  });
});
