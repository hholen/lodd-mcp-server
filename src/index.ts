#!/usr/bin/env node

import { createRequire } from "node:module";
import { serveLocal } from "./local-server.js";

// Resolves to <package root>/package.json from dist/index.js at runtime, so the
// reported version always matches the published package instead of a hardcoded
// string that drifts on release.
const { version } = createRequire(import.meta.url)("../package.json") as { version: string };

// Both protocol versions: 2025 clients as before, 2026-07-28 clients (Claude
// Code) also get the web-analytics skill.
serveLocal(version);

