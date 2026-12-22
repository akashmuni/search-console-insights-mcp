import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeAll, expect, it } from "vitest";
import type { Gsc } from "../src/gsc.js";
import { createServer } from "../src/server.js";

const r = (keys: string[], clicks: number, impressions: number, position: number) => ({ keys, clicks, impressions, position, ctr: clicks / impressions });
const gsc: Gsc = {
  sites: async () => [{ siteUrl: "sc-domain:example.com", permissionLevel: "siteOwner" }],
  query: async (site, o) => {
    if (site !== "sc-domain:example.com") throw new Error("Search Console returned 403: no access");
    if (o.aiOnly) return { truncated: false, rows: [{ keys: [o.dimensions[0] === "date" ? o.endDate : "https://example.com/a"], clicks: 0, impressions: 4, ctr: 0 } as never] };
    const now = o.endDate === "2026-12-19";
    if (o.dimensions.join() === "page") return { truncated: false, rows: [r(["https://example.com/a"], now ? 10 : 50, 500, now ? 9 : 4)] };
    if (o.dimensions.join() === "query") return { truncated: false, rows: [r(["aaa"], 0, 1, 80), r(["zzz"], 0, 90, 5.4146), r(["mmm"], 2, 3, 3)] };
    if (o.dimensions.join() === "date") return { truncated: false, rows: [r(["2026-12-19"], 5, 9, 2), r(["2026-12-18"], 0, 1, 2)] };
    return { truncated: false, rows: [] };
  },
  inspect: async () => ({}),
  sitemaps: async () => [],
};
const client = new Client({ name: "test", version: "1" });
beforeAll(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(gsc, () => new Date("2026-12-22T12:00:00Z")).connect(a);
  await client.connect(b);
});
const call = async (name: string, args: Record<string, unknown> = {}) => {
  const res = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { error: res.isError ?? false, text: res.content[0]?.text ?? "" };
};

it("marks every tool read-only", async () => {
  const { tools } = await client.listTools();
  expect(tools).toHaveLength(10);
  expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
});
it("finds a falling page through the protocol", async () => {
  const j = JSON.parse((await call("find_falling_pages", { site: "sc-domain:example.com" })).text);
  expect(j.results[0]).toMatchObject({ page: "https://example.com/a", likelyCause: "ranking" });
});
it("passes Google's error to the assistant instead of crashing", async () =>
  expect(await call("find_near_misses", { site: "sc-domain:other.com" })).toEqual({ error: true, text: "Search Console returned 403: no access" }));
it("rejects bad input", async () => expect((await call("query_performance", { site: "sc-domain:example.com", days: 1 })).error).toBe(true));

it("puts the biggest rows first, not alphabetical ones, and keeps dates in order", async () => {
  const q = async (dimensions: string[], limit: number) => JSON.parse((await call("query_performance", { site: "sc-domain:example.com", dimensions, limit })).text);
  const top = await q(["query"], 2);
  expect(top.rows.map((x: { keys: string[] }) => x.keys[0])).toEqual(["mmm", "zzz"]);
  expect(top).toMatchObject({ found: 3, showing: 2 });
  expect(top.rows[1].position).toBe(5.4);
  expect((await q(["date"], 5)).rows[0].keys).toEqual(["2026-12-18"]);
});

it("reports AI search without inventing a position, and warns before the data starts", async () => {
  const ask = async (days: number) => JSON.parse((await call("ai_search_performance", { site: "sc-domain:example.com", days })).text);
  const j = await ask(28);
  expect(j).toMatchObject({ ai: { now: { impressions: 4 } }, allSearch: { impressions: 10 }, aiShareOfImpressionsPercent: 40 });
  expect(j.results[0]).toEqual({ page: "https://example.com/a", clicks: 0, impressions: 4, ctrPercent: 0 });
  expect(j.note).toBeUndefined();
  expect((await ask(120)).note).toContain("2026-05-18");
});
