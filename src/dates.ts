export interface Range { startDate: string; endDate: string }

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * The latest `days` of settled data, and the equal period before it.
 * Search Console reports in Pacific time and the newest days are incomplete, so the window ends 3 days ago.
 */
export function periods(days: number, now = new Date(), lagDays = 3): { current: Range; previous: Range } {
  const pacific = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  const end = Date.parse(`${pacific}T00:00:00Z`) - lagDays * DAY;
  const start = end - (days - 1) * DAY;
  return {
    current: { startDate: iso(start), endDate: iso(end) },
    previous: { startDate: iso(start - days * DAY), endDate: iso(start - DAY) },
  };
}
