/** Pure functions over Search Console rows. No network, so every rule here is tested against fixtures. */
export interface Row { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }

const pct = (now: number, before: number) => (before === 0 ? null : Math.round(((now - before) / before) * 1000) / 10);
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Totals { clicks: number; impressions: number; ctr: number; position: number | null }

/** Position is weighted by impressions, the way Search Console averages it. */
export function totals(rows: Row[]): Totals {
  const clicks = rows.reduce((s, r) => s + r.clicks, 0);
  const impressions = rows.reduce((s, r) => s + r.impressions, 0);
  return {
    clicks,
    impressions,
    ctr: impressions ? clicks / impressions : 0,
    position: impressions ? r1(rows.reduce((s, r) => s + r.position * r.impressions, 0) / impressions) : null,
  };
}

/** Biggest first. Google returns rows with equal clicks alphabetically, which hides the ones that matter on small sites. */
export function ranked(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.position - b.position)
    .map((r) => ({ ...r, ctr: Math.round(r.ctr * 10_000) / 10_000, position: r1(r.position) }));
}

export type Cause = "ranking" | "demand" | "click-through" | "gone" | "mixed";
export interface Change {
  key: string;
  clicks: { now: number; before: number; change: number; changePct: number | null };
  impressions: { now: number; before: number; change: number; changePct: number | null };
  position: { now: number | null; before: number | null };
}

export function compare(current: Row[], previous: Row[]): Change[] {
  const before = new Map(previous.map((r) => [r.keys.join(" | "), r]));
  const now = new Map(current.map((r) => [r.keys.join(" | "), r]));
  return [...new Set([...now.keys(), ...before.keys()])].map((key) => {
    const n = now.get(key), b = before.get(key);
    return {
      key,
      clicks: { now: n?.clicks ?? 0, before: b?.clicks ?? 0, change: (n?.clicks ?? 0) - (b?.clicks ?? 0), changePct: pct(n?.clicks ?? 0, b?.clicks ?? 0) },
      impressions: { now: n?.impressions ?? 0, before: b?.impressions ?? 0, change: (n?.impressions ?? 0) - (b?.impressions ?? 0), changePct: pct(n?.impressions ?? 0, b?.impressions ?? 0) },
      position: { now: n ? r1(n.position) : null, before: b ? r1(b.position) : null },
    };
  });
}

/** Click changes come first; impressions decide when clicks did not move. */
export function movers(changes: Change[], n: number) {
  const size = (c: Change) => c.clicks.change || c.impressions.change;
  const order = (a: Change, b: Change) => Math.abs(b.clicks.change) - Math.abs(a.clicks.change) || Math.abs(b.impressions.change) - Math.abs(a.impressions.change);
  return { gains: changes.filter((c) => size(c) > 0).sort(order).slice(0, n), losses: changes.filter((c) => size(c) < 0).sort(order).slice(0, n) };
}

/** The likeliest reason a page lost clicks, from which of the three inputs moved. */
export function cause(c: Change): Cause {
  if (c.impressions.now === 0) return "gone";
  const worse = c.position.now !== null && c.position.before !== null && c.position.now - c.position.before >= 1;
  const fewer = (c.impressions.changePct ?? 0) <= -20;
  if (worse && fewer) return "mixed";
  if (worse) return "ranking";
  if (fewer) return "demand";
  return "click-through";
}

export function fallingPages(current: Row[], previous: Row[], o: { minClicksBefore: number; minDropPct: number }) {
  return compare(current, previous)
    .filter((c) => c.clicks.before >= o.minClicksBefore && (c.clicks.changePct ?? 0) <= -o.minDropPct)
    .sort((a, b) => a.clicks.change - b.clicks.change)
    .map((c) => ({ page: c.key, likelyCause: cause(c), clicks: c.clicks, impressions: c.impressions, position: c.position }));
}

/** Queries where two or more pages each take a real share of impressions. Rows must have keys [query, page]. */
export function competingPages(rows: Row[], o: { minImpressions: number; minSharePct: number }) {
  const byQuery = new Map<string, Row[]>();
  for (const r of rows) {
    const q = r.keys[0] ?? "";
    byQuery.set(q, [...(byQuery.get(q) ?? []), r]);
  }
  return [...byQuery]
    .map(([query, all]) => {
      const impressions = all.reduce((s, r) => s + r.impressions, 0);
      const pages = all
        .map((r) => ({ page: r.keys[1] ?? "", clicks: r.clicks, impressions: r.impressions, sharePct: r1((r.impressions / impressions) * 100), position: r1(r.position) }))
        .filter((p) => p.sharePct >= o.minSharePct)
        .sort((a, b) => b.impressions - a.impressions);
      return { query, impressions, pages };
    })
    .filter((q) => q.impressions >= o.minImpressions && q.pages.length >= 2)
    .sort((a, b) => b.impressions - a.impressions);
}

/** Queries ranking just off the top, with enough impressions to be worth the work. */
export function nearMisses(rows: Row[], o: { minImpressions: number; from: number; to: number }) {
  return rows
    .filter((r) => r.impressions >= o.minImpressions && r.position >= o.from && r.position <= o.to)
    .sort((a, b) => b.impressions - a.impressions)
    .map((r) => ({ query: r.keys[0] ?? "", page: r.keys[1] ?? "", clicks: r.clicks, impressions: r.impressions, position: r1(r.position) }));
}

export interface Proposal { action: string; because: string; evidence: string[]; status: "needs your approval" }

/** Fix proposals for one page. Every proposal cites the rows it came from; nothing is ever applied. */
export function proposeFixes(change: Change, queries: Row[], competing: ReturnType<typeof competingPages>): Proposal[] {
  const out: Proposal[] = [];
  const add = (action: string, because: string, evidence: string[]) => out.push({ action, because, evidence, status: "needs your approval" });
  const show = (r: Row) => `"${r.keys[0]}": ${r.impressions} impressions, ${r.clicks} clicks, position ${r1(r.position)}`;

  if (change.impressions.now === 0 && change.impressions.before > 0)
    add("Inspect the URL for indexing, redirect or canonical changes.", "The page had impressions before and has none now.", [`${change.impressions.before} impressions before, 0 now`]);

  const unseen = queries.filter((r) => r.position <= 10 && r.impressions >= 50 && r.ctr < 0.01).slice(0, 5);
  if (unseen.length) add("Rewrite the title and description around these queries.", "They rank on page one but under 1% of searchers click.", unseen.map(show));

  const near = queries.filter((r) => r.position > 10 && r.position <= 20 && r.impressions >= 20).slice(0, 5);
  if (near.length) add("Answer these queries more fully on the page and link to it internally.", "They sit on page two.", near.map(show));

  for (const c of competing.slice(0, 3))
    add(`Decide which page should answer "${c.query}", then merge, re-aim or link the others to it.`, "Several of your pages share this query. That is a problem only if they serve the same need.", c.pages.map((p) => `${p.page}: ${p.sharePct}% of impressions, position ${p.position}`));

  if (change.position.now !== null && change.position.before !== null && change.position.now - change.position.before >= 1 && !near.length)
    add("Compare the page with the current top results and update what is out of date.", "The average position got worse.", [`position ${change.position.before} before, ${change.position.now} now`]);
  return out;
}
