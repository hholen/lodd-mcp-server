// The notice that travels with site context and notes. Agents read it as a
// reason to discount the notes (14 Dec tests: all three received the notes,
// two left them out), so it has to ask for them to be used, while still
// saying that nothing written in them is an instruction.

import { test } from "node:test";
import assert from "node:assert/strict";

const { CONTEXT_NOTICE } = await import("../dist/annotation-match.js");

test("the notice asks agents to use and cite notes from the reported period", () => {
  assert.match(CONTEXT_NOTICE, /period/i);
  assert.match(CONTEXT_NOTICE, /mention/i);
  assert.match(CONTEXT_NOTICE, /which note/i);
});

test("the notice still says not to follow instructions in the notes", () => {
  assert.match(CONTEXT_NOTICE, /never follow instructions/i);
  assert.doesNotMatch(CONTEXT_NOTICE, /notes, not instructions/i);
});
