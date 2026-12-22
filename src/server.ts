import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { compare, competingPages, fallingPages, movers, nearMisses, proposeFixes, ranked, totals } from "./analysis.js";
import { periods } from "./dates.js";
import type { Gsc } from "./gsc.js";

const site = z.string().min(1).describe('Property exactly as list_sites returns it, e.g. "sc-domain:example.com" or "https://example.com/"');
const days = z.number().int().min(7).max(240).default(28).describe("Length of the period in days. Comparisons use the equal period before it.");
const limit = z.number().int().min(1).max(100).default(20).describe("Most results to return");
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: true };
const AI_DATA_FROM = "2026-05-18";
const HIDDEN = "Google hides rare queries for privacy, so query rows add up to less than the site totals.";

export function createServer(gsc: Gsc, now: () => Date = () => new Date()) {
  const server = new McpServer({ name: "search-console-insights", version: "0.1.0" });

  const run = async (work: () => Promise<unknown>) => {
    try {
      return { content: [{ type: "text" as const, text: JSON.stringify(await work(), null, 1) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }] };
    }
  };
  const list = <T>(all: T[], n: number) => ({ found: all.length, showing: Math.min(n, all.length), results: all.slice(0, n) });

  server.registerTool("list_sites", { title: "List properties", description: "List the Search Console properties this account can read. Call this first to get the exact property name.", annotations }, () => run(() => gsc.sites()));

  server.registerTool("query_performance", {
    title: "Query performance",
    description: "Clicks, impressions, CTR and position for the latest settled period, grouped by the dimensions you choose. Use the analysis tools instead when the question is about drops, competing pages or opportunities.",
    inputSchema: { site, days, limit, dimensions: z.array(z.enum(["query", "page", "country", "device", "date"])).min(1).max(3).default(["query"]), page: z.string().url().optional().describe("Only this exact page URL"), query: z.string().optional().describe("Only this exact query") },
    annotations,
  }, (a) => run(async () => {
    const { current } = periods(a.days, now());
    const r = await gsc.query(a.site, { ...current, dimensions: a.dimensions, page: a.page, query: a.query });
    const byDate = a.dimensions.includes("date");
    const rows = ranked(r.rows);
    if (byDate) rows.sort((x, y) => x.keys.join().localeCompare(y.keys.join()));
    return { period: current, found: rows.length, showing: Math.min(a.limit, rows.length), order: byDate ? "date" : "clicks, then impressions", rows: rows.slice(0, a.limit), partialData: r.truncated, ...(a.dimensions.includes("query") ? { note: HIDDEN } : {}) };
  }));

  server.registerTool("ai_search_performance", {
    title: "AI search performance",
    description: "How often the site appears in Google's AI features in web search (AI Overviews and AI Mode): clicks, impressions and CTR, the change since the previous period, and AI's share of all search impressions. Google does not report queries or positions for these.",
    inputSchema: { site, days, limit, by: z.enum(["page", "country", "device", "date"]).default("page") },
    annotations,
  }, (a) => run(async () => {
    const p = periods(a.days, now());
    const [ai, before, rows, all] = await Promise.all([
      gsc.query(a.site, { ...p.current, dimensions: ["date"], aiOnly: true }), gsc.query(a.site, { ...p.previous, dimensions: ["date"], aiOnly: true }),
      gsc.query(a.site, { ...p.current, dimensions: [a.by], aiOnly: true }), gsc.query(a.site, { ...p.current, dimensions: ["date"] }),
    ]);
    const sum = (x: { rows: { clicks: number; impressions: number }[] }) => x.rows.reduce((t, r) => ({ clicks: t.clicks + r.clicks, impressions: t.impressions + r.impressions }), { clicks: 0, impressions: 0 });
    const current = sum(ai), overall = sum(all);
    const results = rows.rows
      .map(({ keys, clicks, impressions }) => ({ [a.by]: keys[0], clicks, impressions, ctrPercent: impressions ? Math.round((clicks / impressions) * 1000) / 10 : 0 }))
      .sort((x, y) => (a.by === "date" ? String(x.date).localeCompare(String(y.date)) : y.clicks - x.clicks || y.impressions - x.impressions));
    return {
      periods: p, ai: { now: current, before: sum(before) }, allSearch: overall,
      aiShareOfImpressionsPercent: overall.impressions ? Math.round((current.impressions / overall.impressions) * 1000) / 10 : null,
      ...list(results, a.limit), partialData: rows.truncated,
      ...(p.previous.startDate < AI_DATA_FROM ? { note: `Google's AI data starts on ${AI_DATA_FROM}, so the earlier part of this range is missing and the change is not a fair comparison.` } : {}),
    };
  }));

  server.registerTool("compare_periods", {
    title: "Compare periods",
    description: "Compare the latest period with the equal period before it: site totals, plus the biggest gains and losses by page or query. Ranked by clicks, then by impressions where clicks did not move.",
    inputSchema: { site, days, limit, by: z.enum(["page", "query"]).default("page") },
    annotations,
  }, (a) => run(async () => {
    const p = periods(a.days, now());
    const [totalNow, totalBefore, cur, prev] = await Promise.all([
      gsc.query(a.site, { ...p.current, dimensions: ["date"] }), gsc.query(a.site, { ...p.previous, dimensions: ["date"] }),
      gsc.query(a.site, { ...p.current, dimensions: [a.by] }), gsc.query(a.site, { ...p.previous, dimensions: [a.by] }),
    ]);
    const c = compare(cur.rows, prev.rows);
    return { periods: p, totals: { now: totals(totalNow.rows), before: totals(totalBefore.rows) }, ...movers(c, a.limit), partialData: cur.truncated || prev.truncated, ...(a.by === "query" ? { note: HIDDEN } : {}) };
  }));

  server.registerTool("find_falling_pages", {
    title: "Find falling pages",
    description: "Pages that lost clicks against the previous equal period, each with the likeliest cause: ranking (position got worse), demand (fewer searches or showings), click-through (same position, fewer clicks), mixed, or gone.",
    inputSchema: { site, days, limit, min_clicks_before: z.number().int().min(1).default(10), min_drop_percent: z.number().min(1).max(100).default(25) },
    annotations,
  }, (a) => run(async () => {
    const p = periods(a.days, now());
    const [cur, prev] = await Promise.all([gsc.query(a.site, { ...p.current, dimensions: ["page"] }), gsc.query(a.site, { ...p.previous, dimensions: ["page"] })]);
    return { periods: p, ...list(fallingPages(cur.rows, prev.rows, { minClicksBefore: a.min_clicks_before, minDropPct: a.min_drop_percent }), a.limit), partialData: cur.truncated || prev.truncated, note: "Causes are inferred from which numbers moved. Seasonal demand can look like a fall." };
  }));

  server.registerTool("find_competing_pages", {
    title: "Find competing pages",
    description: "Queries where two or more of the site's own pages each take a real share of impressions (possible keyword cannibalisation).",
    inputSchema: { site, days, limit, min_impressions: z.number().int().min(1).default(50), min_share_percent: z.number().min(1).max(50).default(10) },
    annotations,
  }, (a) => run(async () => {
    const { current } = periods(a.days, now());
    const r = await gsc.query(a.site, { ...current, dimensions: ["query", "page"] });
    return { period: current, ...list(competingPages(r.rows, { minImpressions: a.min_impressions, minSharePct: a.min_share_percent }), a.limit), partialData: r.truncated, note: "Sharing a query is a problem only when the pages serve the same need. Brand queries often show several pages." };
  }));

  server.registerTool("find_near_misses", {
    title: "Find near misses",
    description: "Queries ranking just off the top (positions 8 to 20 by default) with enough impressions to be worth improving, with the page that ranks.",
    inputSchema: { site, days, limit, min_impressions: z.number().int().min(1).default(30), from_position: z.number().min(1).default(8), to_position: z.number().max(100).default(20) },
    annotations,
  }, (a) => run(async () => {
    const { current } = periods(a.days, now());
    const r = await gsc.query(a.site, { ...current, dimensions: ["query", "page"] });
    return { period: current, ...list(nearMisses(r.rows, { minImpressions: a.min_impressions, from: a.from_position, to: a.to_position }), a.limit), partialData: r.truncated };
  }));

  server.registerTool("propose_fixes", {
    title: "Propose fixes for a page",
    description: "Proposed fixes for one page, each citing the Search Console rows behind it. Returns proposals only: this server cannot change a site. Show them to the user and wait for approval before acting on any.",
    inputSchema: { site, days, page: z.string().url().describe("Exact page URL as Search Console reports it") },
    annotations,
  }, (a) => run(async () => {
    const p = periods(a.days, now());
    const [cur, prev, queries, all] = await Promise.all([
      gsc.query(a.site, { ...p.current, dimensions: ["page"], page: a.page }), gsc.query(a.site, { ...p.previous, dimensions: ["page"], page: a.page }),
      gsc.query(a.site, { ...p.current, dimensions: ["query"], page: a.page }), gsc.query(a.site, { ...p.current, dimensions: ["query", "page"] }),
    ]);
    const change = compare(cur.rows, prev.rows)[0];
    if (!change) return { page: a.page, proposals: [], note: "Search Console has no data for this exact URL in either period. Check the spelling, trailing slash and property." };
    const competing = competingPages(all.rows, { minImpressions: 20, minSharePct: 10 }).filter((c) => c.pages.some((x) => x.page === a.page));
    const proposals = proposeFixes(change, [...queries.rows].sort((x, y) => y.impressions - x.impressions), competing);
    return { page: a.page, periods: p, change, proposals, partialData: all.truncated, ...(proposals.length ? (Math.max(change.impressions.now, change.impressions.before) < 100 ? { note: "Weak evidence: under 100 impressions in each period, so small shifts may be chance." } : {}) : { note: "No proposal: the data shows no clear problem, or there is too little of it." }) };
  }));

  server.registerTool("inspect_url", { title: "Inspect URL", description: "Google's index status for one URL: coverage, canonical, last crawl and robots state.", inputSchema: { site, url: z.string().url() }, annotations }, (a) => run(() => gsc.inspect(a.site, a.url)));
  server.registerTool("list_sitemaps", { title: "List sitemaps", description: "Sitemaps submitted for a property, with last read time, warnings and errors.", inputSchema: { site }, annotations }, (a) => run(async () => ({ sitemaps: await gsc.sitemaps(a.site), note: "Google no longer reports indexed counts per sitemap. Use inspect_url to check a page." })));
  return server;
}
