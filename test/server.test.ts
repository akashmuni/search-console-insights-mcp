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
    const now = o.endDate === "2026-12-19";
    if (o.dimensions.join() === "page") return { truncated: false, rows: [r(["https://example.com/a"], now ? 10 : 50, 500, now ? 9 : 4)] };
    return { truncated: false, rows: [] };
  },
  inspect: async () => ({}),
  sitemaps: async () => ({}),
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
  expect(tools).toHaveLength(9);
  expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
});
it("finds a falling page through the protocol", async () => {
  const j = JSON.parse((await call("find_falling_pages", { site: "sc-domain:example.com" })).text);
  expect(j.results[0]).toMatchObject({ page: "https://example.com/a", likelyCause: "ranking" });
});
it("passes Google's error to the assistant instead of crashing", async () =>
  expect(await call("find_near_misses", { site: "sc-domain:other.com" })).toEqual({ error: true, text: "Search Console returned 403: no access" }));
it("rejects bad input", async () => expect((await call("query_performance", { site: "sc-domain:example.com", days: 1 })).error).toBe(true));
