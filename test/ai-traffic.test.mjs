import { test } from "node:test";
import assert from "node:assert/strict";
import { sumAiViews } from "../dist/tools/breakdowns.js";

test("sumAiViews totals page_views across tools", () => {
  const rows = [
    { tool: "ChatGPT", page_views: 900, unique_visitors: 700 },
    { tool: "Claude", page_views: 40, unique_visitors: 35 },
  ];
  assert.equal(sumAiViews(rows), 940);
});

test("sumAiViews handles empty and string counts", () => {
  assert.equal(sumAiViews([]), 0);
  assert.equal(sumAiViews([{ tool: "Gemini", page_views: "12", unique_visitors: "10" }]), 12);
});
