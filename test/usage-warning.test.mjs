import { test, describe, afterEach } from "node:test";
import assert from "node:assert/strict";
import { withUsageWarning, _setUsageWarningForTest, usageWarningFromHeaders, _captureHeadersForTest, LIST_CUT_NOTE, internalNoteFromHeaders } from "../dist/db.js";
import { runToolCall, runWithRequestContext } from "../dist/request-context.js";

afterEach(() => {
  _setUsageWarningForTest(null);
});

describe("withUsageWarning", () => {
  test("returns content unchanged when no warning is set", () => {
    const content = [{ type: "text", text: '{"views": 42}' }];
    const result = withUsageWarning(content);
    assert.deepEqual(result, { content });
  });

  test("preserves content array type and structure", () => {
    const content = [
      { type: "text", text: '{"page": "/"}' },
      { type: "text", text: '{"page": "/about"}' },
    ];
    const result = withUsageWarning(content);
    assert.ok(Array.isArray(result.content), "content should be an array");
    assert.equal(result.content.length, 2, "should have 2 items");
    assert.equal(result.content[0].type, "text");
    assert.equal(result.content[1].type, "text");
  });

  test("returns same reference when no warning (no unnecessary copy)", () => {
    const content = [{ type: "text", text: "data" }];
    const result = withUsageWarning(content);
    assert.equal(result.content, content, "should return same array reference when no warning");
  });

  test("wraps single-item content correctly", () => {
    const content = [{ type: "text", text: "hello" }];
    const result = withUsageWarning(content);
    assert.equal(result.content.length, 1);
    assert.equal(result.content[0].text, "hello");
  });

  test("handles empty content array", () => {
    const content = [];
    const result = withUsageWarning(content);
    assert.deepEqual(result, { content: [] });
  });

  test("appends warning when usage warning is set", () => {
    _setUsageWarningForTest("⚠️ Usage: 2000/2500 events (80%). Upgrade at lodd.dev/account.");
    const content = [{ type: "text", text: '{"views": 42}' }];
    const result = withUsageWarning(content);
    assert.equal(result.content.length, 2, "should have original + warning");
    assert.equal(result.content[0].text, '{"views": 42}', "original content preserved");
    assert.ok(result.content[1].text.includes("⚠️ Usage:"), "warning appended");
  });

  test("warning is appended as last item, not prepended", () => {
    _setUsageWarningForTest("⚠️ Usage: 2250/2500 events (90%). Upgrade at lodd.dev/account.");
    const content = [
      { type: "text", text: "first" },
      { type: "text", text: "second" },
    ];
    const result = withUsageWarning(content);
    assert.equal(result.content.length, 3);
    assert.equal(result.content[0].text, "first");
    assert.equal(result.content[1].text, "second");
    assert.ok(result.content[2].text.includes("90%"));
  });

  test("at 100% with nothing held yet, the warning says new events will be held back", () => {
    const warning = usageWarningFromHeaders(new Headers({ "X-Lodd-Usage-Percent": "100", "X-Lodd-Usage-Used": "2500", "X-Lodd-Usage-Limit": "2500" }));
    assert.match(warning, /2500\/2500 events \(100%\)/);
    assert.match(warning, /held back/);
    assert.doesNotMatch(warning, /paused/);
  });

  test("held events are reported whatever the percentage", () => {
    const warning = usageWarningFromHeaders(new Headers({
      "X-Lodd-Usage-Percent": "4", "X-Lodd-Usage-Used": "100", "X-Lodd-Usage-Limit": "2500", "X-Lodd-Usage-Plan": "free",
      "X-Lodd-Usage-Held": "40", "X-Lodd-Usage-Held-Since": "2026-12-03T10:00:00+00:00",
    }));
    assert.match(warning, /40 events since 3 December 2026 are recorded but held back/);
    assert.match(warning, /monthly limit of 2,500/);
    assert.match(warning, /Upgrading releases them/);
  });

  test("the API's own note is used as it is: it knows whose events are held", () => {
    const note = "4 events for this site since 3 December 2026 are recorded but held back, because the site owner's account reached its monthly limit. They are not in this report. Only the site's owner can release them. Held events are deleted after 30 days.";
    // A member reading a shared site: their own account is far from its limit and holds nothing.
    assert.equal(
      usageWarningFromHeaders(new Headers({ "X-Lodd-Usage-Percent": "0", "X-Lodd-Usage-Used": "10", "X-Lodd-Usage-Limit": "2500", "X-Lodd-Usage-Note": note })),
      `⚠️ ${note}`,
    );
    // The owner: the note, not a sentence rebuilt from the other headers.
    const own = "40 events for this site since 3 December 2026 are recorded but held back, because the account reached its monthly limit of 2,500.";
    assert.equal(
      usageWarningFromHeaders(new Headers({
        "X-Lodd-Usage-Percent": "100", "X-Lodd-Usage-Used": "2500", "X-Lodd-Usage-Limit": "2500", "X-Lodd-Usage-Plan": "free",
        "X-Lodd-Usage-Held": "40", "X-Lodd-Usage-Held-Since": "2026-12-03T10:00:00+00:00", "X-Lodd-Usage-Note": own,
      })),
      `⚠️ ${own}`,
    );
  });

  test("no warning under 80% with nothing held", () => {
    assert.equal(usageWarningFromHeaders(new Headers({ "X-Lodd-Usage-Percent": "40", "X-Lodd-Usage-Held": "0" })), null);
  });

  test("100% warning is appended to the content", () => {
    _setUsageWarningForTest("⚠️ Usage: 2500/2500 events (100%). New events are recorded but held back from reports until the limit rises. Upgrade at lodd.dev/account.");
    const content = [{ type: "text", text: "data" }];
    const result = withUsageWarning(content);
    assert.equal(result.content.length, 2);
    assert.ok(result.content[1].text.includes("held back"), "should say new events are held back");
  });

  test("warning does not mutate original content array", () => {
    _setUsageWarningForTest("⚠️ warning");
    const content = [{ type: "text", text: "original" }];
    const originalLength = content.length;
    withUsageWarning(content);
    assert.equal(content.length, originalLength, "original array should not be modified");
  });

  test("a warning belongs to one tool result: the next one does not repeat it", () => {
    // A warning is about the site that was asked about. The local server is
    // one process for every call, so a warning left behind would be shown on
    // a later result about another site.
    _setUsageWarningForTest("⚠️ 4 events for this site are recorded but held back");
    assert.equal(withUsageWarning([{ type: "text", text: "site A" }]).content.length, 2);
    assert.equal(withUsageWarning([{ type: "text", text: "site B" }]).content.length, 1);
  });

  test("a tool call starts without the warning an earlier one left unread", () => {
    _setUsageWarningForTest("⚠️ left by a tool that showed no warning");
    const inside = runToolCall(() => withUsageWarning([{ type: "text", text: "data" }]));
    assert.equal(inside.content.length, 1);
  });

  test("tool calls that overlap each keep their own warning", async () => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // On the hosted server several calls can share one request's context.
    const both = () => Promise.all([
      runToolCall(async () => {
        _setUsageWarningForTest("⚠️ site A");
        await wait(20); // the other call runs, and finishes, meanwhile
        return withUsageWarning([{ type: "text", text: "A" }]);
      }),
      runToolCall(async () => {
        await wait(5);
        _setUsageWarningForTest(null); // its own API call sent no warning
        return withUsageWarning([{ type: "text", text: "B" }]);
      }),
    ]);
    for (const run of [both, () => runWithRequestContext({ apiKey: "k", apiUrl: "https://api.example.test" }, both)]) {
      const [a, b] = await run();
      assert.deepEqual(a.content.map((block) => block.text), ["A", "⚠️ site A"]);
      assert.deepEqual(b.content.map((block) => block.text), ["B"]);
    }
  });

  test("a list cut at its limit says so, once", () => {
    const texts = (result) => result.content.map((block) => block.text);
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "true", "X-Lodd-Row-Limit": "10" }));
      assert.deepEqual(texts(withUsageWarning([{ type: "text", text: "rows" }])), ["rows", LIST_CUT_NOTE(10)]);
      assert.deepEqual(texts(withUsageWarning([{ type: "text", text: "rows" }])), ["rows"]);
    });
    assert.match(LIST_CUT_NOTE(10), /stops at its limit of 10 rows/);
    assert.match(LIST_CUT_NOTE(10), /Do not add the rows up as a total/);
  });

  test("a list full at the maximum says there may be more, not that there are", () => {
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "possible", "X-Lodd-Row-Limit": "1000" }));
      const result = withUsageWarning([{ type: "text", text: "rows" }]);
      assert.equal(result.content[1].text, LIST_CUT_NOTE(1000, true));
    });
    assert.match(LIST_CUT_NOTE(1000, true), /maximum of 1,000 rows/);
    assert.match(LIST_CUT_NOTE(1000, true), /there may be more/);
    assert.doesNotMatch(LIST_CUT_NOTE(1000, true), /there are more rows/);
    // A cut that was seen is not weakened by a later list that is only full.
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "true", "X-Lodd-Row-Limit": "10" }));
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "possible", "X-Lodd-Row-Limit": "1000" }));
      assert.equal(withUsageWarning([{ type: "text", text: "rows" }]).content[1].text, LIST_CUT_NOTE(10));
    });
  });

  test("a tool that reads several lists keeps the note when a later one is whole", () => {
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "true", "X-Lodd-Row-Limit": "20" }));
      _captureHeadersForTest(new Headers({}));
      const result = withUsageWarning([{ type: "text", text: "rows" }]);
      assert.equal(result.content[1].text, LIST_CUT_NOTE(20));
    });
  });

  test("a whole list carries no note, and the note comes before a usage warning", () => {
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-Usage-Note": "held" }));
      assert.deepEqual(withUsageWarning([{ type: "text", text: "rows" }]).content.map((block) => block.text), ["rows", "⚠️ held"]);
    });
    runToolCall(() => {
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "true", "X-Lodd-Row-Limit": "5", "X-Lodd-Usage-Note": "held" }));
      assert.deepEqual(withUsageWarning([{ type: "text", text: "rows" }]).content.map((block) => block.text), ["rows", LIST_CUT_NOTE(5), "⚠️ held"]);
    });
  });

  test("warning is cleared after reset", () => {
    _setUsageWarningForTest("⚠️ warning");
    _setUsageWarningForTest(null);
    const content = [{ type: "text", text: "data" }];
    const result = withUsageWarning(content);
    assert.equal(result.content.length, 1, "no warning after reset");
  });
});

describe("what a report left out as internal", () => {
  const TAIL = "in this period, before any filter. Pass include_internal=true to include them.";
  const headers = (pageViews, events) => new Headers({
    ...(pageViews === undefined ? {} : { "X-Lodd-Internal-Page-Views": pageViews }),
    ...(events === undefined ? {} : { "X-Lodd-Internal-Events": events }),
  });
  const note = (pageViews, events) => internalNoteFromHeaders(headers(pageViews, events));
  const texts = () => withUsageWarning([{ type: "text", text: "rows" }]).content.map((block) => block.text);

  test("both counts", () => {
    assert.equal(note("1204", "3"), `Internal traffic is not in this report: the whole site had 1,204 internal page views and 3 internal events ${TAIL}`);
  });

  test("a count that is 0 is left out, and one is singular", () => {
    assert.equal(note("0", "1"), `Internal traffic is not in this report: the whole site had 1 internal event ${TAIL}`);
    assert.equal(note("1", "0"), `Internal traffic is not in this report: the whole site had 1 internal page view ${TAIL}`);
  });

  test("no note without the headers, with zeros or with garbage", () => {
    assert.equal(note(undefined, undefined), null);
    assert.equal(note("0", "0"), null);
    assert.equal(note("abc", "-2"), null);
  });

  test("said once, after the list note and before a usage warning", () => {
    runToolCall(() => {
      _captureHeadersForTest(headers("2", "0"));
      _captureHeadersForTest(new Headers({ "X-Lodd-More-Rows": "true", "X-Lodd-Row-Limit": "5", "X-Lodd-Usage-Note": "held" }));
      assert.deepEqual(texts(), ["rows", LIST_CUT_NOTE(5), note("2", "0"), "⚠️ held"]);
      assert.deepEqual(texts(), ["rows"]);
    });
  });

  test("two calls at once each say what their own report left out", async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
    const call = (pageViews) => runToolCall(async () => {
      _captureHeadersForTest(headers(pageViews, "0"));
      await pause();
      return texts();
    });
    const [a, b, none] = await runWithRequestContext({ apiKey: "k" }, () => Promise.all([call("2"), call("7"), call(undefined)]));
    assert.deepEqual([a, b, none], [["rows", note("2", "0")], ["rows", note("7", "0")], ["rows"]]);
  });
});
