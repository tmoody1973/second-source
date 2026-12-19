// The bill card's props (BillTimeline, lib/openui/bill-schema.ts), written in code from the bill's Congress.gov record and
// every lobbying filing on record that names the bill in its Congress (lib/bill/load.ts), never the panel's cut list. Pure: the panel session calls it on the server and streams the result as one statement, so every
// value on the card is the record's or a count the code made. Records and dates only: the bars count forms that name the bill,
// by the quarter each covers, and nothing here links that lobbying to anything the bill did.
import type { BillTimelineProps, BillMemberProps } from "@/lib/openui/bill-schema";
import type { FactRow } from "@/lib/panel/facts";
import type { PartRead } from "@/lib/sources/result";
import { billNumberLabel } from "@/lib/plain/summary";
import type { BillMember, BillSummary, CongressBill } from "@/lib/sources/congress";
import { memberProfiles } from "@/lib/member/card";
import type { Roster } from "@/lib/member/roster";
import { billTrack } from "./track";

export type BillResult =
  | { readonly status: "ok"; readonly bill: CongressBill; readonly fetchedAt: string }
  | { readonly status: "none" }
  | { readonly status: "could_not_check" };

/** What lda.gov did not answer when it was busy: search results read of those listed, searches with no answer, and report
 * groups whose later amendments could not be looked up. Present only when some were not read. */
export type BusyRead = { readonly read?: number; readonly of?: number; readonly searches?: number; readonly unanswered?: number; readonly unchecked?: number; readonly numbers?: PartRead; readonly title?: PartRead; readonly posted?: { readonly from: string; readonly to: string }; /** Kept from an earlier read (decision 036): when that read was. */ readonly readAt?: string; /** Read to the bill's ceiling of results, newest first (fix 4d), not cut by a busy lda.gov. */ readonly ceiling?: true };

/** Every filing on record that names the bill in its Congress, as rows; or why they were not counted. Never a page-capped list.
 * `busy`: lda.gov was too busy to answer every page, so the rows are what was read, and the card says so. */
export type BillLobbying =
  | { readonly status: "ok"; readonly rows: readonly FactRow[]; /** The phrases lda.gov was searched for. */ readonly searched: readonly string[]; /** Filings the app already held that name the bill, which that search did not return. */ readonly alsoHeld?: number; readonly busy?: BusyRead }
  | { readonly status: "not_counted"; readonly reason: "could_not_check" | "bill_record" | "no_bill" | "rate_limited" | "partial" | "late" | "counting"; readonly retryAfterSec?: number };

const MAX_EXCERPT = 320;
const PATH: Readonly<Record<BillRef["type"], string>> = {
  s: "senate-bill", hr: "house-bill", sjres: "senate-joint-resolution", hjres: "house-joint-resolution",
  sres: "senate-resolution", hres: "house-resolution", sconres: "senate-concurrent-resolution", hconres: "house-concurrent-resolution",
};
import { ordinal } from "./words";
import { parseBillId, type BillRef } from "@/lib/sources/lda";

// ---- the CRS summary ----

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…", sect: "§" };
const decode = (s: string): string =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e.startsWith("#")) {
      const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Words a period follows without ending a sentence. */
const ABBREV = /(?:\b(?:e\.g|i\.e|etc|U\.S|U\.S\.C|Sec|Secs|No|Nos|Mr|Mrs|Ms|Dr|St|Jr|Sr|Inc|Co|Corp|Ltd|vs|v|Pub|L|Stat|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.|\b[A-Z]\.)$/;

function sentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  const re = /[.!?]["”’)]?\s+(?=[A-Z(“"])/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].trimEnd().length;
    if (ABBREV.test(text.slice(start, end))) continue;
    out.push(text.slice(start, end).trim());
    start = m.index + m[0].length;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** The summary's first sentence or two as plain text. The first paragraph, when it is only the bill's bold title, is skipped. */
export function crsExcerpt(html: string): { text: string; cut: boolean } | null {
  const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1] ?? "");
  const blocks = (paras.length > 0 ? paras : [html]).filter((p, i) => !(i === 0 && /^\s*<(strong|b)>[\s\S]*<\/\1>\s*$/i.test(p)));
  const text = decode(blocks.map((p) => p.replace(/<[^>]+>/g, " ")).join(" ")).replace(/\s+/g, " ").trim();
  if (text === "") return null;
  const all = sentences(text);
  const [a = "", b] = all;
  if (a.length > MAX_EXCERPT) {
    const cutAt = a.lastIndexOf(" ", MAX_EXCERPT - 1);
    return { text: `${a.slice(0, cutAt > 0 ? cutAt : MAX_EXCERPT - 1).replace(/[,;:]$/, "")}…`, cut: true };
  }
  const two = b !== undefined && a.length + 1 + b.length <= MAX_EXCERPT;
  return { text: two ? `${a} ${b}` : a, cut: all.length > (two ? 2 : 1) };
}

/** The latest summary: the version of the bill furthest along, then the most recently updated. */
const latestSummary = (xs: readonly BillSummary[]): BillSummary | undefined =>
  [...xs].sort((x, y) => x.actionDate.localeCompare(y.actionDate) || (x.updateDate ?? "").localeCompare(y.updateDate ?? "")).at(-1);

// ---- members ----

/** "Sen. Coons, Christopher A. [D-DE]" -> "Sen. Christopher A. Coons": the name as Congress.gov files it, in reading order. */
function memberName(m: BillMember): string {
  const f = /^(\S+)\s+([^,]+),\s*([^[]+?)\s*\[/.exec(m.fullName);
  if (f) return `${f[1]} ${f[3]} ${f[2]}`;
  return [m.firstName, m.middleName, m.lastName].filter(Boolean).join(" ") || m.fullName;
}

const member = (m: BillMember): BillMemberProps | null =>
  /^[A-Z]\d{6}$/.test(m.bioguideId ?? "")
    ? { name: memberName(m), party: m.party, state: m.state, ...(typeof m.district === "number" && m.district > 0 ? { district: m.district } : {}), bioguideId: m.bioguideId }
    : null;

// ---- the card ----

function quarters(l: BillLobbying): NonNullable<BillTimelineProps["lobbying"]> {
  if (l.status === "not_counted") return { notCounted: l.reason, ...(l.retryAfterSec !== undefined ? { retryAfterSec: l.retryAfterSec } : {}) };
  const by = new Map<number, { label: string; count: number }>();
  for (const r of l.rows) {
    if (r.periodKey === null || r.period === null) continue;
    by.set(r.periodKey, { label: r.period, count: (by.get(r.periodKey)?.count ?? 0) + 1 });
  }
  const counted = [...by.entries()].sort(([a], [b]) => a - b).map(([, q]) => q);
  return { quarters: counted, noQuarter: l.rows.filter((r) => r.periodKey === null || r.period === null).length, counted: l.rows.length, searched: [...l.searched], ...(l.alsoHeld ? { alsoHeld: l.alsoHeld } : {}), ...(l.busy ? { busy: { ...l.busy } } : {}) };
}

export type BillCardInput = {
  readonly nodeId: string;
  readonly result: BillResult;
  readonly lobbying: BillLobbying;
  /** YYYY-MM-DD */ readonly today: string;
  /** The congress-legislators lookup for the member cards (lib/member/roster.ts); without it the card has none. */
  readonly roster?: Roster;
};

/** The bill's page on Congress.gov. */
export const billUrl = (b: BillRef): string => `https://www.congress.gov/bill/${ordinal(b.congress)}-congress/${PATH[b.type]}/${b.number}`;

export function billCard({ nodeId, result, lobbying: counted, today, roster }: BillCardInput): BillTimelineProps {
  const ref = nodeId.startsWith("bill:") ? parseBillId(nodeId.slice(5)) : null;
  if (!ref) throw new Error(`not a bill node: ${nodeId}`);
  const [type, number, congress] = [ref.type, String(ref.number), ref.congress];
  const lobbying = quarters(counted);
  const built = billUrl(ref);
  const head = { label: billNumberLabel(type, number), congress };
  if (result.status !== "ok") return { bill: { ...head, url: built }, status: result.status, ...(lobbying ? { lobbying } : {}) };

  const b = result.bill;
  const summary = b.summaries === undefined ? undefined : latestSummary(b.summaries);
  const excerpt = summary ? crsExcerpt(summary.text) : null;
  const sponsor = b.sponsors[0] ? member(b.sponsors[0]) : null;
  const cosponsors = [...b.cosponsors]
    .map((c, i) => ({ c, i }))
    .sort((x, y) => (x.c.sponsorshipDate ?? "9999").localeCompare(y.c.sponsorshipDate ?? "9999") || x.i - y.i)
    .flatMap(({ c }) => {
      const base = member(c);
      if (!base) return [];
      return [{ ...base, ...(c.sponsorshipDate ? { date: c.sponsorshipDate } : {}), ...(typeof c.isOriginalCosponsor === "boolean" ? { original: c.isOriginalCosponsor } : {}), ...(c.sponsorshipWithdrawnDate ? { withdrawn: c.sponsorshipWithdrawnDate } : {}) }];
    });
  const { overrides, ...track } = billTrack(b, today);
  return {
    bill: { ...head, ...(b.title ? { title: b.title } : {}), url: b.legislationUrl ?? built, sourceRef: `congress:${congress}-${type}-${number}`, fetchedAt: result.fetchedAt },
    status: "ok",
    ...(summary && excerpt ? { summary: { text: excerpt.text, version: summary.actionDesc, date: summary.actionDate, ...(excerpt.cut ? { cut: true } : {}) } } : { noSummary: b.summaries === undefined ? ("not_read" as const) : ("none_yet" as const) }),
    ...(sponsor ? { sponsor } : {}),
    cosponsors,
    track: {
      ...track,
      ...(overrides ? { overrides: [...overrides] } : {}),
      steps: track.steps.map((s) => ({ ...s, date: s.date ?? undefined, action: s.action ?? undefined })),
    },
    ...(lobbying ? { lobbying } : {}),
    ...(roster ? { members: memberProfiles(b, roster) } : {}),
  };
}
