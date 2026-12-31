# @lodd/mcp-server

First-party web analytics for AI agents. You add a script, Lodd collects your site's traffic, and your agent queries your own data over MCP. It's the analytics platform, not a connector to one.

52 MCP tools covering traffic, events, funnels, conversions, sources, performance, and actor analytics. No dashboard. Your agent queries structured JSON directly.

## Quick start

```bash
npx -y @lodd/mcp-server
```

Set `LODD_API_KEY` in your environment. Get a key at [lodd.dev](https://lodd.dev).

## Cursor plugin

This repo is also a plugin for Cursor and Grok Build. It connects to Lodd's hosted server and adds a skill that shows the agent how to read your numbers. You don't need Node or an API key.

To install it from this repo:

```bash
git clone https://github.com/hholen/lodd-mcp-server ~/.cursor/plugins/local/lodd
```

Reload the window, connect `lodd` under the MCP servers, and sign in with the code we email you. A new address gets a free account.

Then open your website's project and ask:

- "Add Lodd analytics to this site"
- "Where did my visitors come from this week?"
- "Which pages lead to sign-ups?"

The plugin is `.cursor-plugin/plugin.json`, `mcp.json`, `skills/` and `assets/`. The rest of the repo is the npm package, which the plugin doesn't use.

## Claude Code / Cursor

Add to your MCP config:

```json
{
  "mcpServers": {
    "lodd": {
      "command": "npx",
      "args": ["-y", "@lodd/mcp-server"],
      "env": {
        "LODD_API_KEY": "your-api-key"
      }
    }
  }
}
```

## Claude Desktop / claude.ai

Add `https://api.lodd.dev/mcp` as an MCP connector. OAuth handles auth automatically.

## What you can ask

- "How's traffic this week?"
- "Show me the pages with the highest bounce rate"
- "Build a funnel from homepage to signup to purchase"
- "Which traffic sources drive the most conversions?"
- "Something unusual is happening today. Investigate."

## Tools

52 tools across analytics, breakdowns, events, conversions, actors, annotations, trackable links, Google Search Console, and account management. Full reference at [lodd.dev/docs](https://lodd.dev/docs).

## REST API

Same data is also available via REST at `api.lodd.dev/v1/`. API docs at [lodd.dev/api](https://lodd.dev/api). OpenAPI spec at [lodd.dev/openapi.yaml](https://lodd.dev/openapi.yaml).

## Pricing

Free up to 2,500 events/month. EUR 9.99/month for 100K events. All tools included on both tiers.

## Links

- [Documentation](https://lodd.dev/docs)
- [API reference](https://lodd.dev/api)
- [Agent setup instructions](https://lodd.dev/llms.txt)
- [lodd.dev](https://lodd.dev)
