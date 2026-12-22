import { describe, expect, it } from "vitest";
import { movers, cause, compare, competingPages, fallingPages, nearMisses, proposeFixes, totals, type Row } from "../src/analysis.js";
import { periods } from "../src/dates.js";

const row = (keys: string[], clicks: number, impressions: number, position: number): Row => ({ keys, clicks, impressions, position, ctr: impressions ? clicks / impressions : 0 });

describe("periods", () => {
  it("gives two equal, touching windows that end 3 days ago", () =>
    expect(periods(28, new Date("2026-12-22T12:00:00Z"))).toEqual({ current: { startDate: "2026-11-22", endDate: "2026-12-19" }, previous: { startDate: "2026-10-25", endDate: "2026-11-21" } }));
  it("uses the Pacific date, not UTC", () => expect(periods(7, new Date("2026-12-22T03:00:00Z")).current.endDate).toBe("2026-12-18"));
});

describe("totals", () => {
  it("weights position by impressions", () => expect(totals([row(["a"], 1, 100, 2), row(["b"], 0, 300, 10)]).position).toBe(8));
  it("handles no data", () => expect(totals([])).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: null }));
});

describe("falling pages", () => {
  const before = [row(["/rank"], 100, 1000, 3), row(["/demand"], 100, 1000, 3), row(["/ctr"], 100, 1000, 3), row(["/gone"], 50, 500, 5), row(["/ok"], 100, 1000, 3), row(["/tiny"], 3, 40, 9)];
  const now = [row(["/rank"], 40, 950, 7), row(["/demand"], 50, 500, 3.1), row(["/ctr"], 60, 1000, 3), row(["/ok"], 95, 1000, 3)];
  const found = fallingPages(now, before, { minClicksBefore: 10, minDropPct: 25 });
  it("names the cause", () => expect(Object.fromEntries(found.map((f) => [f.page, f.likelyCause]))).toEqual({ "/rank": "ranking", "/demand": "demand", "/ctr": "click-through", "/gone": "gone" }));
  it("puts the biggest loss first", () => expect(found[0]?.page).toBe("/rank"));
  it("calls it mixed when rank and impressions both fell", () => expect(cause(compare([row(["/x"], 1, 100, 9)], [row(["/x"], 10, 500, 4)])[0]!)).toBe("mixed"));
  it("reports no percentage for a new page", () => expect(compare([row(["/new"], 5, 50, 4)], [])[0]?.clicks.changePct).toBeNull());
});

describe("competing pages", () => {
  const rows = [row(["q1", "/a"], 5, 60, 8), row(["q1", "/b"], 2, 40, 12), row(["q2", "/a"], 9, 990, 2), row(["q2", "/c"], 0, 10, 40), row(["q3", "/a"], 0, 5, 9), row(["q3", "/b"], 0, 5, 9)];
  const found = competingPages(rows, { minImpressions: 50, minSharePct: 10 });
  it("keeps real splits, drops a stray page and thin queries", () => expect(found.map((f) => f.query)).toEqual(["q1"]));
  it("reports shares", () => expect(found[0]?.pages.map((p) => p.sharePct)).toEqual([60, 40]));
});

it("near misses respect position and impressions", () =>
  expect(nearMisses([row(["a", "/"], 0, 100, 12), row(["b", "/"], 0, 100, 3), row(["c", "/"], 0, 5, 12)], { minImpressions: 30, from: 8, to: 20 }).map((r) => r.query)).toEqual(["a"]));

describe("proposals", () => {
  const change = compare([row(["/p"], 5, 900, 9)], [row(["/p"], 20, 900, 8.9)])[0]!;
  it("cites evidence and always waits for approval", () => {
    const p = proposeFixes(change, [row(["seen, not clicked"], 0, 400, 6), row(["page two"], 1, 80, 14)], []);
    expect(p).toHaveLength(2);
    expect(p.every((x) => x.status === "needs your approval" && x.evidence.length > 0)).toBe(true);
  });
  it("proposes nothing when nothing is wrong", () => expect(proposeFixes(change, [row(["fine"], 40, 400, 3)], [])).toEqual([]));
});

it("reports impression gains when clicks did not move", () => {
  const row = (key: string, clicks: number, impressions: number) => ({ keys: [key], clicks, impressions, ctr: 0, position: 5 });
  const m = movers(compare([row("a", 0, 90), row("b", 3, 10), row("c", 0, 1)], [row("a", 0, 10), row("b", 1, 50), row("c", 0, 9)]), 5);
  expect(m.gains.map((c) => c.key)).toEqual(["b", "a"]);
  expect(m.losses.map((c) => c.key)).toEqual(["c"]);
});
