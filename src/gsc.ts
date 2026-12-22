import { GoogleAuth } from "google-auth-library";
import type { Row } from "./analysis.js";
import type { Range } from "./dates.js";
import { SCOPE } from "./login.js";

export interface QueryOptions extends Range {
  dimensions: string[];
  page?: string;
  query?: string;
  maxRows?: number;
  /** Only results shown inside AI Overviews, AI Mode and similar. Google returns no position and no queries for these. */
  aiOnly?: boolean;
}
export interface Gsc {
  sites(): Promise<{ siteUrl: string; permissionLevel: string }[]>;
  query(site: string, o: QueryOptions): Promise<{ rows: Row[]; truncated: boolean }>;
  inspect(site: string, url: string): Promise<unknown>;
  sitemaps(site: string): Promise<unknown[]>;
}

const PAGE = 25_000;

/** Read-only client. The only scope requested is webmasters.readonly, so the server cannot change a property. */
export function createGsc(auth = new GoogleAuth({ scopes: [SCOPE] })): Gsc {
  async function call<T>(url: string, body?: unknown): Promise<T> {
    let token: string | null | undefined;
    try {
      token = await auth.getAccessToken();
    } catch {
      throw new Error("Not signed in to Google. Follow the 'Set up' steps in the README, then restart the server.");
    }
    const res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(process.env.GOOGLE_CLOUD_QUOTA_PROJECT ? { "x-goog-user-project": process.env.GOOGLE_CLOUD_QUOTA_PROJECT } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      throw new Error(`Search Console returned ${res.status}: ${j?.error?.message ?? res.statusText}`);
    }
    return (await res.json()) as T;
  }
  const base = "https://www.googleapis.com/webmasters/v3/sites";
  const at = (site: string) => `${base}/${encodeURIComponent(site)}`;

  return {
    async sites() {
      return (await call<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(base)).siteEntry ?? [];
    },
    async query(site, o) {
      const max = o.maxRows ?? 50_000;
      const filters = [
        ...(o.page ? [{ dimension: "page", operator: "equals", expression: o.page }] : []),
        ...(o.query ? [{ dimension: "query", operator: "equals", expression: o.query }] : []),
      ];
      const rows: Row[] = [];
      while (rows.length < max) {
        const rowLimit = Math.min(PAGE, max - rows.length);
        const { rows: got = [] } = await call<{ rows?: Row[] }>(`${at(site)}/searchAnalytics/query`, {
          startDate: o.startDate, endDate: o.endDate, dimensions: o.dimensions, rowLimit, startRow: rows.length,
          ...(o.aiOnly ? { type: "web", scope: "generativeAi" } : {}),
          ...(filters.length ? { dimensionFilterGroups: [{ filters }] } : {}),
        });
        rows.push(...got.map((r) => ({ ...r, keys: r.keys ?? [] })));
        if (got.length < rowLimit) return { rows, truncated: false };
      }
      return { rows, truncated: true };
    },
    inspect: (site, url) => call("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", { inspectionUrl: url, siteUrl: site }),
    async sitemaps(site) {
      // Drops "indexed": Google stopped filling it in, so it reads 0 even when pages are indexed.
      const { sitemap = [] } = await call<{ sitemap?: { contents?: { type: string; submitted: string }[] }[] }>(`${at(site)}/sitemaps`);
      return sitemap.map((s) => ({ ...s, contents: s.contents?.map(({ type, submitted }) => ({ type, submitted })) }));
    },
  };
}
