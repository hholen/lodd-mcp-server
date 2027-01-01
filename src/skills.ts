import type { McpServer } from "@modelcontextprotocol/server";
import { SkillsExtension, memorySkillFiles } from "@modelcontextprotocol/server/ext/skills";
import { SKILL_FILES } from "./skills-content.js";

// Lodd's skills (skills/<name>/SKILL.md), served through the MCP Skills
// extension. Clients that speak 2026-07-28 (Claude Code) load them as
// `lodd:<name>`; 2025 clients can list and read them too.
//
// Built once per process: the files are embedded, so the catalog never changes
// while the server runs. `strict` turns a broken SKILL.md (bad frontmatter,
// name not matching its folder) into an error instead of a skill that is
// silently left out.
//
// The finished catalog is kept, never the promise of one: on Cloudflare
// Workers a request that is cut off leaves its work unfinished for good, and
// every later request would wait for it. Two first requests at once each
// build it, which costs a few milliseconds.
let catalog: SkillsExtension | undefined;

export async function loadLoddSkills(): Promise<SkillsExtension> {
  if (!catalog) {
    const built = await SkillsExtension.load(memorySkillFiles(SKILL_FILES), { strict: true });
    catalog ??= built;
  }
  return catalog;
}

// Serves the skills on `server`. Call before the server connects. SDK 2.5
// wires an extension with attach(); later releases take it in the McpServer
// constructor's `extensions` option, so this is the one place to change.
export async function attachLoddSkills(server: McpServer): Promise<void> {
  (await loadLoddSkills()).attach(server);
}
