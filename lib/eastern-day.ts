// The calendar day in Washington. A record read at 11:30 pm Eastern was read that day, not the next UTC one (Job C, 2026-12-17).
// Pure, so the browser and the server both use it.
const FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD in New York for a moment; a value already written as a day stays that day, and one that is no date is left as is. */
export function easternDay(at: Date | string = new Date()): string {
  if (typeof at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(at)) return at;
  const d = typeof at === "string" ? new Date(at) : at;
  return Number.isNaN(d.getTime()) ? String(at) : FORMAT.format(d);
}
