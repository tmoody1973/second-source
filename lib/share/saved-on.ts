/** "Dec 17, 2026", in Eastern time, the same on the server and in the browser (a shared link's "Saved" label and preview). */
export const savedOn = (iso: string): string => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
