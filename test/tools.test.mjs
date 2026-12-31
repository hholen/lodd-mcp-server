import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

function createMockServer() {
  const tools = {};
  return {
    registerTool: (name, config, handler) => {
      tools[name] = {
        name,
        title: config.title,
        description: config.description,
        schema: config.inputSchema?.shape ?? config.inputSchema,
        annotations: config.annotations,
        handler,
      };
    },
    tools,
  };
}

describe("analytics tools filter support", () => {
  let tools;

  test("registers tools with filter params", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerAnalyticsTools(server);
    tools = server.tools;

    assert.ok(tools.get_analytics, "get_analytics registered");
    assert.ok(tools.get_timeseries, "get_timeseries registered");
    assert.ok(tools.get_funnel, "get_funnel registered");
  });

  test("get_timeseries accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerAnalyticsTools(server);
    const schema = server.tools.get_timeseries.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_timeseries should have ${key}`);
    }
  });

  test("get_funnel accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerAnalyticsTools(server);
    const schema = server.tools.get_funnel.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_funnel should have ${key}`);
    }
  });

  test("get_analytics accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerAnalyticsTools(server);
    const schema = server.tools.get_analytics.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_analytics should have ${key}`);
    }
  });
});

describe("breakdown tools filter support", () => {
  test("get_traffic_sources accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerBreakdownTools(server);
    const schema = server.tools.get_traffic_sources.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_traffic_sources should have ${key}`);
    }
  });

  test("get_countries excludes filter_country but has other 5 filters", async () => {
    const server = createMockServer();
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerBreakdownTools(server);
    const schema = server.tools.get_countries.schema;

    assert.equal(schema.filter_country, undefined, "get_countries should NOT have filter_country");
    for (const key of ["filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_countries should have ${key}`);
    }
  });

  test("get_bot_report is registered without filters", async () => {
    const server = createMockServer();
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerBreakdownTools(server);

    assert.ok(server.tools.get_bot_report, "get_bot_report should be registered");
    assert.ok(server.tools.get_bot_report.schema.site, "should have site param");
    assert.ok(server.tools.get_bot_report.schema.period, "should have period param");
    assert.equal(server.tools.get_bot_report.schema.filter_country, undefined, "should not have filters");
  });

  test("get_tech_breakdown accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerBreakdownTools(server);
    const schema = server.tools.get_tech_breakdown.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_tech_breakdown should have ${key}`);
    }
  });
});

describe("IP exclusion tool", () => {
  test("exclude_my_ip is registered with site and optional ip_address", async () => {
    const server = createMockServer();
    const { registerSiteTools } = await import("../dist/tools/sites.js");
    registerSiteTools(server);

    assert.ok(server.tools.exclude_my_ip, "exclude_my_ip should be registered");
    const schema = server.tools.exclude_my_ip.schema;
    assert.ok(schema.site, "should have site param");
    assert.ok(schema.ip_address, "should have ip_address param");
  });
});

describe("performance tool", () => {
  test("get_performance is registered with group_by param", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerAnalyticsTools(server);

    assert.ok(server.tools.get_performance, "get_performance should be registered");
    const schema = server.tools.get_performance.schema;
    assert.ok(schema.site, "should have site param");
    assert.ok(schema.period, "should have period param");
    assert.ok(schema.group_by, "should have group_by param");
    assert.ok(schema.limit, "should have limit param");
  });
});

describe("entry/exit pages tool", () => {
  test("get_entry_exit_pages is registered with filters", async () => {
    const server = createMockServer();
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerBreakdownTools(server);

    assert.ok(server.tools.get_entry_exit_pages, "get_entry_exit_pages should be registered");
    const schema = server.tools.get_entry_exit_pages.schema;
    assert.ok(schema.site, "should have site param");
    assert.ok(schema.period, "should have period param");
    assert.ok(schema.limit, "should have limit param");
    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_entry_exit_pages should have ${key}`);
    }
  });
});

describe("conversion attribution tools", () => {
  test("get_conversion_pages is registered with event_name param", async () => {
    const server = createMockServer();
    const { registerConversionTools } = await import("../dist/tools/conversions.js");
    registerConversionTools(server);

    assert.ok(server.tools.get_conversion_pages, "get_conversion_pages should be registered");
    const schema = server.tools.get_conversion_pages.schema;
    assert.ok(schema.site, "should have site param");
    assert.ok(schema.event_name, "should have event_name param");
    assert.ok(schema.period, "should have period param");
    assert.ok(schema.limit, "should have limit param");
    assert.equal(schema.filter_country, undefined, "should not have filters (attribution is unfiltered)");
  });

  test("get_source_conversions is registered with event_name param", async () => {
    const server = createMockServer();
    const { registerConversionTools } = await import("../dist/tools/conversions.js");
    registerConversionTools(server);

    assert.ok(server.tools.get_source_conversions, "get_source_conversions should be registered");
    const schema = server.tools.get_source_conversions.schema;
    assert.ok(schema.site, "should have site param");
    assert.ok(schema.event_name, "should have event_name param");
    assert.ok(schema.period, "should have period param");
  });
});

describe("API key management tools", () => {
  test("create_api_key is registered with name param", async () => {
    const server = createMockServer();
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    registerKeyTools(server, { secretsInline: true });

    assert.ok(server.tools.create_api_key, "create_api_key should be registered");
    assert.ok(server.tools.create_api_key.schema.name, "should have name param");
  });

  test("list_api_keys is registered with no required params", async () => {
    const server = createMockServer();
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    registerKeyTools(server);

    assert.ok(server.tools.list_api_keys, "list_api_keys should be registered");
  });

  test("revoke_api_key is registered with key_id param", async () => {
    const server = createMockServer();
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    registerKeyTools(server);

    assert.ok(server.tools.revoke_api_key, "revoke_api_key should be registered");
    assert.ok(server.tools.revoke_api_key.schema.key_id, "should have key_id param");
  });
});

describe("event tools filter support", () => {
  test("get_event_counts accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerEventTools } = await import("../dist/tools/events.js");
    registerEventTools(server);
    const schema = server.tools.get_event_counts.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_event_counts should have ${key}`);
    }
  });

  test("get_event_timeseries accepts all 6 filters", async () => {
    const server = createMockServer();
    const { registerEventTools } = await import("../dist/tools/events.js");
    registerEventTools(server);
    const schema = server.tools.get_event_timeseries.schema;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_event_timeseries should have ${key}`);
    }
  });

  test("get_event_breakdown takes one or two properties, a measure and all 6 filters", async () => {
    const server = createMockServer();
    const { registerEventTools } = await import("../dist/tools/events.js");
    registerEventTools(server);
    const { schema } = server.tools.get_event_breakdown;

    for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
      assert.ok(schema[key], `get_event_breakdown should have ${key}`);
    }
    assert.equal(schema.group_by.safeParse(["endpoint", "status"]).success, true);
    assert.equal(schema.group_by.safeParse(["a", "b", "c"]).success, false);
    assert.equal(schema.measure.safeParse(undefined).success, true);
  });

  test("get_events does NOT have filters (raw event records)", async () => {
    const server = createMockServer();
    const { registerEventTools } = await import("../dist/tools/events.js");
    registerEventTools(server);
    const schema = server.tools.get_events.schema;

    assert.equal(schema.filter_country, undefined, "get_events should not have filter_country");
  });
});

describe("annotation tools", () => {
  test("create_annotation is registered with site, content, and optional timestamp", async () => {
    const server = createMockServer();
    const { registerAnnotationTools } = await import("../dist/tools/annotations.js");
    registerAnnotationTools(server);

    assert.ok(server.tools.create_annotation, "create_annotation registered");
    const schema = server.tools.create_annotation.schema;
    assert.ok(schema.site, "has site param");
    assert.ok(schema.content, "has content param");
    assert.ok(schema.timestamp, "has timestamp param");
  });

  test("list_annotations is registered with site and period", async () => {
    const server = createMockServer();
    const { registerAnnotationTools } = await import("../dist/tools/annotations.js");
    registerAnnotationTools(server);

    assert.ok(server.tools.list_annotations, "list_annotations registered");
    const schema = server.tools.list_annotations.schema;
    assert.ok(schema.site, "has site param");
    assert.ok(schema.period, "has period param");
  });
});

describe("site sharing tools", () => {
  test("share_site is registered with site and email", async () => {
    const server = createMockServer();
    const { registerSiteTools } = await import("../dist/tools/sites.js");
    registerSiteTools(server);

    assert.ok(server.tools.share_site, "share_site registered");
    const schema = server.tools.share_site.schema;
    assert.ok(schema.site, "has site param");
    assert.ok(schema.email, "has email param");
  });

  test("list_members is registered with site", async () => {
    const server = createMockServer();
    const { registerSiteTools } = await import("../dist/tools/sites.js");
    registerSiteTools(server);

    assert.ok(server.tools.list_members, "list_members registered");
    const schema = server.tools.list_members.schema;
    assert.ok(schema.site, "has site param");
  });

  test("remove_member is registered with site and email", async () => {
    const server = createMockServer();
    const { registerSiteTools } = await import("../dist/tools/sites.js");
    registerSiteTools(server);

    assert.ok(server.tools.remove_member, "remove_member registered");
    const schema = server.tools.remove_member.schema;
    assert.ok(schema.site, "has site param");
    assert.ok(schema.email, "has email param");
  });
});

describe("session analytics tools", () => {
  test("get_session_paths is registered with expected params", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    assert.ok(server.tools.get_session_paths, "get_session_paths registered");
    const schema = server.tools.get_session_paths.schema;
    assert.ok(schema.site, "has site param");
    assert.ok(schema.period, "has period param");
    assert.ok(schema.limit, "has limit param");
    assert.ok(schema.min_sessions, "has min_sessions param");
    assert.ok(schema.max_steps, "has max_steps param");
  });

  test("get_dropoff_destinations requires from_url", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    assert.ok(server.tools.get_dropoff_destinations, "get_dropoff_destinations registered");
    assert.ok(server.tools.get_dropoff_destinations.schema.from_url, "has from_url param");
  });

  test("get_session_scores has optional conversion_event", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    assert.ok(server.tools.get_session_scores, "get_session_scores registered");
    assert.ok(server.tools.get_session_scores.schema.conversion_event, "has conversion_event param");
  });

  test("get_event_sequences requires target_event", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    assert.ok(server.tools.get_event_sequences, "get_event_sequences registered");
    assert.ok(server.tools.get_event_sequences.schema.target_event, "has target_event param");
    assert.ok(server.tools.get_event_sequences.schema.lookback_steps, "has lookback_steps param");
  });

  test("get_content_groups requires groups array", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    assert.ok(server.tools.get_content_groups, "get_content_groups registered");
    assert.ok(server.tools.get_content_groups.schema.groups, "has groups param");
  });

  test("all session tools have filter support", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);

    for (const toolName of ["get_session_paths", "get_dropoff_destinations", "get_session_scores", "get_event_sequences", "get_content_groups"]) {
      const schema = server.tools[toolName].schema;
      for (const key of ["filter_country", "filter_browser", "filter_os", "filter_device_type", "filter_utm_source", "filter_referrer_contains"]) {
        assert.ok(schema[key], `${toolName} should have ${key}`);
      }
    }
  });
});

describe("session tools parameter validation", () => {
  test("get_session_paths: min_sessions has a default of 2", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_session_paths.schema;

    assert.equal(schema.min_sessions._def.type, "default", "min_sessions should have a default");
    assert.equal(schema.min_sessions._def.defaultValue, 2, "default should be 2");
  });

  test("get_session_paths: max_steps has a default of 10", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_session_paths.schema;

    assert.equal(schema.max_steps._def.type, "default", "max_steps should have a default");
    assert.equal(schema.max_steps._def.defaultValue, 10, "default should be 10");
  });

  test("get_session_paths: limit has a default of 20", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_session_paths.schema;

    assert.equal(schema.limit._def.type, "default", "limit should have a default");
    assert.equal(schema.limit._def.defaultValue, 20, "default should be 20");
  });

  test("get_dropoff_destinations: from_url is required (no default, not optional)", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_dropoff_destinations.schema;

    assert.equal(schema.from_url.isOptional(), false, "from_url should not be optional");
    assert.notEqual(schema.from_url._def?.type, "default", "from_url should not have a default");
  });

  test("get_session_scores: conversion_event is optional", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_session_scores.schema;

    assert.equal(schema.conversion_event.isOptional(), true, "conversion_event should be optional");
  });

  test("get_event_sequences: target_event is required", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_event_sequences.schema;

    assert.equal(schema.target_event.isOptional(), false, "target_event should be required");
  });

  test("get_event_sequences: lookback_steps has a default of 5", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_event_sequences.schema;

    assert.equal(schema.lookback_steps._def.type, "default", "lookback_steps should have a default");
    assert.equal(schema.lookback_steps._def.defaultValue, 5, "default should be 5");
  });

  test("get_content_groups: groups is required and rejects empty arrays", async () => {
    const server = createMockServer();
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    registerSessionTools(server);
    const schema = server.tools.get_content_groups.schema;

    assert.equal(schema.groups.isOptional(), false, "groups should be required");
    // min(1) means empty arrays are rejected
    const result = schema.groups.safeParse([]);
    assert.equal(result.success, false, "empty array should fail validation");
  });
});

describe("tool description quality", () => {
  let allTools;

  test("registers all tools from all tool files", async () => {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    const { registerEventTools } = await import("../dist/tools/events.js");
    const { registerSessionTools } = await import("../dist/tools/sessions.js");
    const { registerSiteTools } = await import("../dist/tools/sites.js");
    const { registerConversionTools } = await import("../dist/tools/conversions.js");
    const { registerKeyTools } = await import("../dist/tools/keys.js");
    const { registerLinkTools } = await import("../dist/tools/links.js");
    const { registerRealtimeTools } = await import("../dist/tools/realtime.js");
    const { registerUsageTools } = await import("../dist/tools/usage.js");
    const { registerActorTools } = await import("../dist/tools/actors.js");
    const { registerAnnotationTools } = await import("../dist/tools/annotations.js");
    const { registerSiteContextTools } = await import("../dist/tools/site-context.js");
    const { registerSignupTools } = await import("../dist/tools/signup.js");
    const { registerOverviewTools } = await import("../dist/tools/overview.js");
    const { registerSearchConsoleTools } = await import("../dist/tools/search-console.js");

    registerSearchConsoleTools(server);
    registerOverviewTools(server);
    registerAnalyticsTools(server);
    registerBreakdownTools(server);
    registerEventTools(server);
    registerSessionTools(server);
    registerSiteTools(server);
    registerConversionTools(server);
    registerKeyTools(server);
    registerLinkTools(server);
    registerRealtimeTools(server);
    registerUsageTools(server);
    registerActorTools(server);
    registerAnnotationTools(server);
    registerSiteContextTools(server);
    registerSignupTools(server);

    allTools = server.tools;
    const toolCount = Object.keys(allTools).length;
    // Exact count on purpose: when you add or remove a tool, update this number
    // deliberately (and check docs/README mention the new tool) rather than
    // letting the count drift unnoticed.
    assert.equal(toolCount, 59, `Expected exactly 59 tools, got ${toolCount}. If you added/removed a tool intentionally, update this assertion.`);
  });

  test("every tool description is at least 20 characters", async () => {
    assert.ok(allTools, "tools must be registered first");
    for (const [name, tool] of Object.entries(allTools)) {
      assert.ok(
        typeof tool.description === "string" && tool.description.length >= 20,
        `${name} description too short (${tool.description?.length ?? 0} chars): "${tool.description}"`
      );
    }
  });

  test("no tool description contains banned word 'genuinely'", async () => {
    assert.ok(allTools, "tools must be registered first");
    for (const [name, tool] of Object.entries(allTools)) {
      assert.ok(
        !tool.description.toLowerCase().includes("genuinely"),
        `${name} description contains banned word "genuinely"`
      );
    }
  });

  test("every tool name uses snake_case", async () => {
    assert.ok(allTools, "tools must be registered first");
    const snakeCaseRe = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
    for (const name of Object.keys(allTools)) {
      assert.ok(
        snakeCaseRe.test(name),
        `Tool name "${name}" is not snake_case`
      );
    }
  });
});

describe("site context tools and annotations next to pages", () => {
  const SITE = "12345678-1234-1234-1234-123456789abc";
  const realFetch = global.fetch;
  let savedKey, savedUrl;

  async function load() {
    const server = createMockServer();
    const { registerSiteContextTools } = await import("../dist/tools/site-context.js");
    const { registerAnnotationTools } = await import("../dist/tools/annotations.js");
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    registerSiteContextTools(server);
    registerAnnotationTools(server);
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    registerBreakdownTools(server);
    registerAnalyticsTools(server);
    return server.tools;
  }

  test("get_site_context and update_site_context are registered with the right fields", async () => {
    const tools = await load();
    assert.ok(tools.get_site_context);
    assert.ok(tools.update_site_context);
    for (const key of ["market", "language", "audience", "conversion_event", "about"]) {
      assert.ok(tools.update_site_context.schema[key].isOptional(), `${key} should be optional`);
      assert.ok(tools.update_site_context.schema[key].isNullable(), `${key} should accept null`);
    }
    assert.match(tools.update_site_context.description, /visitor data/);
    assert.equal(tools.update_site_context.annotations.readOnlyHint, false);
    assert.equal(tools.update_site_context.annotations.destructiveHint, true);
    assert.equal(tools.update_site_context.annotations.idempotentHint, true);
    assert.equal(tools.get_site_context.annotations.readOnlyHint, true);
  });

  test("create_annotation and list_annotations take kind, link and page", async () => {
    const tools = await load();
    for (const key of ["kind", "link", "page"]) assert.ok(tools.create_annotation.schema[key], `create_annotation ${key}`);
    for (const key of ["kind", "page"]) assert.ok(tools.list_annotations.schema[key], `list_annotations ${key}`);
    assert.match(tools.create_annotation.description, /kind 'learning'/);
    // An agent notes its own deploy. What the user only mentions, a new price
    // as much as a post, is saved once they agree.
    assert.match(tools.create_annotation.description, /you deployed a visible change/);
    assert.match(tools.create_annotation.description, /the user says they did something, such as changing a price or promoting the site.*In the second case ask before saving, unless they asked you to\./);
    // The main defence against a stranger's text being read back by every agent.
    assert.match(tools.create_annotation.description, /Never record text that comes from visitors/);
  });

  describe("get_pages with notes", () => {
    beforeEach(() => {
      savedKey = process.env.LODD_API_KEY;
      savedUrl = process.env.LODD_API_URL;
      process.env.LODD_API_KEY = "ca_test";
      process.env.LODD_API_URL = "http://lodd.test";
    });
    afterEach(() => {
      global.fetch = realFetch;
      if (savedKey === undefined) delete process.env.LODD_API_KEY; else process.env.LODD_API_KEY = savedKey;
      if (savedUrl === undefined) delete process.env.LODD_API_URL; else process.env.LODD_API_URL = savedUrl;
    });

    const stub = (annotations) => {
      global.fetch = async (url) => {
        const type = new URL(String(url)).searchParams.get("type");
        const body = type === "list_annotations"
          ? annotations
          : [{ url: "https://lodd.dev/pricing", page_views: 10, unique_visitors: 5 }, { url: "https://lodd.dev/blog", page_views: 4, unique_visitors: 2 }];
        return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
      };
    };

    test("attaches annotations to the matching row and adds the notice", async () => {
      const { CONTEXT_NOTICE } = await import("../dist/annotation-match.js");
      const tools = await load();
      stub([{ id: "a1", content: "New plan table", timestamp: "2026-12-01T00:00:00Z", kind: "change", link: null, page: "/pricing/" }]);
      const result = await tools.get_pages.handler({ site: SITE, period: "30d", limit: 20 });
      const out = JSON.parse(result.content[0].text);
      assert.ok(Array.isArray(out));
      assert.equal(out[0].annotations[0].content, "New plan table");
      assert.equal("annotations" in out[1], false);
      assert.ok(result.content.slice(1).some((block) => block.text === CONTEXT_NOTICE));
    });

    test("stays a plain array when no note is about a page", async () => {
      const tools = await load();
      stub([]);
      const result = await tools.get_pages.handler({ site: SITE, period: "30d", limit: 20 });
      const out = JSON.parse(result.content[0].text);
      assert.ok(Array.isArray(out));
      assert.equal(result.content.length, 1);
    });
    test("still returns the pages when the notes fetch fails", async () => {
      const tools = await load();
      global.fetch = async (url) => {
        const type = new URL(String(url)).searchParams.get("type");
        if (type === "list_annotations") return new Response(JSON.stringify({ error: "boom" }), { status: 500, headers: { "Content-Type": "application/json" } });
        return new Response(JSON.stringify([{ url: "https://lodd.dev/pricing", page_views: 10, unique_visitors: 5 }]), { status: 200, headers: { "Content-Type": "application/json" } });
      };
      const result = await tools.get_pages.handler({ site: SITE, period: "30d", limit: 20 });
      const out = JSON.parse(result.content[0].text);
      assert.ok(Array.isArray(out));
      assert.equal(out.length, 1);
      assert.equal(result.content.length, 1);
    });

    test("get_timeseries adds the notice next to annotations", async () => {
      const { CONTEXT_NOTICE } = await import("../dist/annotation-match.js");
      const tools = await load();
      stub([{ id: "a1", content: "x", timestamp: "2026-12-01T00:00:00Z", kind: "change", link: null, page: null }]);
      const result = await tools.get_timeseries.handler({ site: SITE, period: "30d" });
      const out = JSON.parse(result.content[0].text);
      assert.equal(out.notice, CONTEXT_NOTICE);
      assert.equal(out.annotations.length, 1);
    });

    test("get_snapshot adds the notice when it carries last_annotation", async () => {
      const { CONTEXT_NOTICE } = await import("../dist/annotation-match.js");
      const tools = await load();
      stub([{ id: "a1", content: "x", timestamp: "2026-12-01T00:00:00Z", kind: "change", link: null, page: null }]);
      const result = await tools.get_snapshot.handler({ site: SITE });
      const out = JSON.parse(result.content[0].text);
      assert.ok(out.last_annotation);
      assert.equal(out.notice, CONTEXT_NOTICE);
    });

    test("get_snapshot has no notice without annotations", async () => {
      const tools = await load();
      stub([]);
      const result = await tools.get_snapshot.handler({ site: SITE });
      const out = JSON.parse(result.content[0].text);
      assert.equal("notice" in out, false);
    });

    test("list_annotations adds the notice block only when the list is not empty", async () => {
      const { CONTEXT_NOTICE } = await import("../dist/annotation-match.js");
      const tools = await load();
      stub([{ id: "a1", content: "x", timestamp: "2026-12-01T00:00:00Z", kind: "learning", link: null, page: null }]);
      const full = await tools.list_annotations.handler({ site: SITE, period: "30d" });
      assert.equal(JSON.parse(full.content[0].text).length, 1);
      assert.equal(full.content[1].text, CONTEXT_NOTICE);
      stub([]);
      const empty = await tools.list_annotations.handler({ site: SITE, period: "30d" });
      assert.equal(empty.content.length, 1);
    });
  });
});

describe("site context in reports", () => {
  const SITE = "12345678-1234-1234-1234-123456789abc";
  const PROFILE = { market: null, language: "en", conversion_event: "signup_complete", has_audience: true, has_about: true };
  const realFetch = global.fetch;
  let savedKey, savedUrl, urls;

  beforeEach(() => {
    savedKey = process.env.LODD_API_KEY;
    savedUrl = process.env.LODD_API_URL;
    process.env.LODD_API_KEY = "ca_test";
    process.env.LODD_API_URL = "http://lodd.test";
    urls = [];
  });
  afterEach(() => {
    global.fetch = realFetch;
    if (savedKey === undefined) delete process.env.LODD_API_KEY; else process.env.LODD_API_KEY = savedKey;
    if (savedUrl === undefined) delete process.env.LODD_API_URL; else process.env.LODD_API_URL = savedUrl;
  });

  async function load() {
    const server = createMockServer();
    const { registerAnalyticsTools } = await import("../dist/tools/analytics.js");
    const { registerBreakdownTools } = await import("../dist/tools/breakdowns.js");
    const { registerEventTools } = await import("../dist/tools/events.js");
    registerAnalyticsTools(server);
    registerBreakdownTools(server);
    registerEventTools(server);
    return server.tools;
  }

  const plainBody = (type) => {
    if (type === "list_annotations") return [];
    if (type === "analytics") return { total_page_views: 10, unique_visitors: 5, bounce_rate: 50, average_duration: 30 };
    if (type === "snapshot") return { visitors_today: 3, visitors_yesterday: 2 };
    if (type === "timeseries") return [{ date_label: "2026-12-13", page_views: 4, unique_visitors: 2 }];
    if (type === "top_pages") return [{ url: "https://lodd.dev/pricing", page_views: 10, unique_visitors: 5 }];
    if (type === "combined_sources") return [{ source: "google.com", page_views: 3, unique_visitors: 2 }];
    if (type === "event_counts") return [{ event_name: "signup_complete", count: 1, unique_sessions: 1 }];
    return {};
  };

  // `edge` decides what the function answers to with_context=true:
  // "profile", "none" (site_context null) or "old" (ignores the parameter).
  // `extra(u)` adds fields to a wrapped answer (learnings, conversion).
  const stub = (edge, annotations = [], extra = () => ({})) => {
    global.fetch = async (url) => {
      const u = new URL(String(url));
      urls.push(u);
      const type = u.searchParams.get("type");
      let body = type === "list_annotations" ? annotations : plainBody(type);
      if (u.searchParams.get("with_context") === "true" && edge !== "old") {
        body = edge === "profile"
          ? { result: body, site_context: PROFILE, notice: CONTEXT, ...extra(u) }
          : { result: body, site_context: null, ...extra(u) };
      }
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    };
  };
  let CONTEXT;
  const noticeCount = (result) => result.content.filter((block) => block.text === CONTEXT).length;
  const contextBlock = (result) =>
    result.content.slice(1).map((block) => { try { return JSON.parse(block.text); } catch { return null; } })
      .find((parsed) => parsed && !Array.isArray(parsed) && "site_context" in parsed);

  const objectTools = [
    ["get_analytics", { site: SITE, period: "7d" }],
    ["get_snapshot", { site: SITE }],
    ["get_timeseries", { site: SITE, period: "7d" }],
  ];
  const arrayTools = [
    ["get_traffic_sources", { site: SITE, period: "7d", limit: 20 }],
    ["get_event_counts", { site: SITE, period: "7d" }],
  ];

  for (const [name, args] of objectTools) {
    test(`${name} carries site_context`, async () => {
      ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
      const tools = await load();
      stub("profile");
      const out = JSON.parse((await tools[name].handler(args)).content[0].text);
      assert.deepEqual(out.site_context, PROFILE);
      assert.equal(out.notice, CONTEXT);
      // get_analytics asks both periods with context, for the conversion count.
      assert.equal(urls.filter((u) => u.searchParams.get("with_context") === "true").length, name === "get_analytics" ? 2 : 1);
    });
  }

  for (const [name, args] of arrayTools) {
    test(`${name} keeps its array and adds the context block`, async () => {
      ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
      const tools = await load();
      stub("profile");
      const result = await tools[name].handler(args);
      assert.ok(Array.isArray(JSON.parse(result.content[0].text)));
      assert.deepEqual(contextBlock(result).site_context, PROFILE);
      assert.equal(noticeCount(result), 1);
    });
  }

  test("get_pages shows the notice once with row notes and context", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    stub("profile", [{ id: "a1", content: "New plan table", timestamp: "2026-12-01T00:00:00Z", kind: "change", link: null, page: "/pricing" }]);
    const result = await tools.get_pages.handler({ site: SITE, period: "7d", limit: 20 });
    const rows = JSON.parse(result.content[0].text);
    assert.equal(rows[0].annotations[0].content, "New plan table");
    assert.deepEqual(contextBlock(result).site_context, PROFILE);
    assert.equal(noticeCount(result), 1);
  });

  const LEARNING = { id: "l1", content: "Sign-ups are counted by two events. Add them together.", timestamp: "2026-12-14T11:40:20Z", link: null };

  test("get_analytics reports the conversion event for both periods", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    const starts = [];
    stub("profile", [], (u) => {
      starts.push(u.searchParams.get("start_date"));
      return { conversion: { event: "signup_complete", count: starts.length === 1 ? 4 : 2 } };
    });
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    const [current, previous] = [...starts].sort().reverse();
    assert.ok(current > previous, "both periods were asked with context");
    assert.equal(out.conversions.event, "signup_complete");
    assert.equal(typeof out.conversions.current, "number");
    assert.equal(out.conversions.current + out.conversions.previous, 6);
    assert.equal(typeof out.conversions.change_pct, "number");
  });

  // The count for the period before could not be read. Zero would say
  // "there were none", and the change would read as growth from nothing.
  test("get_analytics says the previous conversions are not known, not zero", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    let asked = 0;
    stub("profile", [], () => {
      asked += 1;
      return asked === 1 ? { conversion: { event: "signup_complete", count: 4 } } : {};
    });
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    assert.equal(out.conversions.current, 4);
    assert.equal(out.conversions.previous, null);
    assert.equal(out.conversions.change_pct, null);
    assert.match(out.conversions.note, /previous period/);
    // Why it is not there is not known here: a read that failed, another
    // conversion event in that period's answer, an older API. So the note
    // names no cause.
    assert.doesNotMatch(out.conversions.note, /could not be read/);
  });

  test("get_analytics has no conversions when no conversion event is set", async () => {
    const tools = await load();
    stub("profile");
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    assert.equal("conversions" in out, false);
  });

  test("get_analytics carries learnings, whatever the period", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    stub("profile", [], () => ({ learnings: [LEARNING] }));
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "2026-12-07..2026-12-13" })).content[0].text);
    assert.deepEqual(out.learnings, [LEARNING]);
    assert.equal(out.notice, CONTEXT);
  });

  test("a learning already among the period's notes is not repeated", async () => {
    const tools = await load();
    stub("profile", [{ ...LEARNING, kind: "learning", page: null }], () => ({ learnings: [LEARNING] }));
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    assert.equal(out.annotations.length, 1);
    assert.equal("learnings" in out, false);
  });

  for (const [name, args] of arrayTools) {
    test(`${name} carries learnings in the context block`, async () => {
      ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
      const tools = await load();
      stub("none", [], () => ({ learnings: [LEARNING] }));
      const result = await tools[name].handler(args);
      const block = result.content.slice(1).map((b) => { try { return JSON.parse(b.text); } catch { return null; } })
        .find((parsed) => parsed && !Array.isArray(parsed) && "learnings" in parsed);
      assert.deepEqual(block.learnings, [LEARNING]);
      assert.equal(noticeCount(result), 1);
    });
  }

  for (const [name, args] of objectTools.filter(([n]) => n !== "get_analytics")) {
    test(`${name} carries learnings`, async () => {
      const tools = await load();
      stub("none", [], () => ({ learnings: [LEARNING] }));
      const out = JSON.parse((await tools[name].handler(args)).content[0].text);
      assert.deepEqual(out.learnings, [LEARNING], name);
    });
  }

  for (const edge of ["none", "old"]) {
    test(`no context (${edge}): reports are unchanged`, async () => {
      ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
      const tools = await load();
      stub(edge);
      for (const [name, args] of objectTools) {
        const out = JSON.parse((await tools[name].handler(args)).content[0].text);
        assert.equal("site_context" in out, false, name);
        assert.equal("notice" in out, false, name);
      }
      const analytics = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
      assert.equal(analytics.current.visitors, 5);
      for (const [name, args] of [...arrayTools, ["get_pages", { site: SITE, period: "7d", limit: 20 }]]) {
        const result = await tools[name].handler(args);
        assert.ok(Array.isArray(JSON.parse(result.content[0].text)), name);
        assert.equal(result.content.length, 1, name);
      }
    });
  }

  const NOTE = { id: "n1", content: "Clearer titles", timestamp: "2026-12-12T08:19:55Z", kind: "seo", link: null, page: null };

  test("get_analytics carries the period's notes", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    stub("none", [NOTE]);
    const out = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    assert.equal(out.annotations.length, 1);
    assert.equal(out.annotations[0].content, "Clearer titles");
    assert.equal(out.notice, CONTEXT);
  });

  test("get_traffic_sources carries the period's notes", async () => {
    ({ CONTEXT_NOTICE: CONTEXT } = await import("../dist/annotation-match.js"));
    const tools = await load();
    for (const edge of ["profile", "none"]) {
      stub(edge, [NOTE]);
      const result = await tools.get_traffic_sources.handler({ site: SITE, period: "7d", limit: 20 });
      assert.ok(Array.isArray(JSON.parse(result.content[0].text)));
      const extra = result.content.slice(1).map((block) => { try { return JSON.parse(block.text); } catch { return null; } })
        .find((parsed) => parsed && !Array.isArray(parsed) && "annotations" in parsed);
      assert.equal(extra.annotations.length, 1, edge);
      assert.equal(noticeCount(result), 1, edge);
    }
  });

  test("an empty report says the call worked and nothing matched", async () => {
    const { EMPTY_RESULT_NOTE } = await import("../dist/db.js");
    const tools = await load();
    global.fetch = async (url) => {
      const type = new URL(String(url)).searchParams.get("type");
      const body = type === "list_annotations" ? [] : type === "analytics" ? plainBody(type) : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    for (const [name, args] of [
      ["get_traffic_sources", { site: SITE, period: "7d", limit: 20 }],
      ["get_pages", { site: SITE, period: "7d", limit: 20 }],
      ["get_event_counts", { site: SITE, period: "7d" }],
    ]) {
      const result = await tools[name].handler(args);
      assert.deepEqual(JSON.parse(result.content[0].text), [], name);
      assert.ok(result.content.some((block) => block.text === EMPTY_RESULT_NOTE), name);
    }
    // A report with rows, or one that is an object, gets no note.
    stub("none");
    for (const [name, args] of [["get_traffic_sources", { site: SITE, period: "7d", limit: 20 }], ["get_analytics", { site: SITE, period: "7d" }]]) {
      const result = await tools[name].handler(args);
      assert.equal(result.content.some((block) => block.text === EMPTY_RESULT_NOTE), false, name);
    }
  });

  test("get_traffic_sources passes on the Search Console hint, and only when there is one", async () => {
    const tools = await load();
    const HINT = { status: "not_connected", next_step: "connect_search_console", message: "Visitors come from Google search..." };
    const hintBlock = (result) =>
      result.content.slice(1).map((block) => { try { return JSON.parse(block.text); } catch { return null; } })
        .find((parsed) => parsed && !Array.isArray(parsed) && "search_console" in parsed);
    stub("none", [], () => ({ search_console: HINT }));
    const withHint = await tools.get_traffic_sources.handler({ site: SITE, period: "7d", limit: 20 });
    assert.ok(Array.isArray(JSON.parse(withHint.content[0].text)));
    assert.deepEqual(hintBlock(withHint)?.search_console, HINT);
    stub("none");
    const without = await tools.get_traffic_sources.handler({ site: SITE, period: "7d", limit: 20 });
    assert.equal(hintBlock(without), undefined);
    assert.equal(without.content.length, 1);
  });

  test("a failing notes fetch leaves the report", async () => {
    const tools = await load();
    global.fetch = async (url) => {
      const type = new URL(String(url)).searchParams.get("type");
      if (type === "list_annotations") return new Response(JSON.stringify({ error: "boom" }), { status: 500, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify(plainBody(type)), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const analytics = JSON.parse((await tools.get_analytics.handler({ site: SITE, period: "7d" })).content[0].text);
    assert.equal(analytics.current.visitors, 5);
    assert.equal("annotations" in analytics, false);
    const sources = await tools.get_traffic_sources.handler({ site: SITE, period: "7d", limit: 20 });
    assert.ok(Array.isArray(JSON.parse(sources.content[0].text)));
    assert.equal(sources.content.length, 1);
  });

  test("the new note fetches ask for the 20 newest notes", async () => {
    const tools = await load();
    stub("none", [NOTE]);
    await tools.get_analytics.handler({ site: SITE, period: "90d" });
    await tools.get_traffic_sources.handler({ site: SITE, period: "90d", limit: 20 });
    const notes = urls.filter((u) => u.searchParams.get("type") === "list_annotations");
    assert.equal(notes.length, 2);
    for (const u of notes) assert.equal(u.searchParams.get("limit"), "20");
  });
});
