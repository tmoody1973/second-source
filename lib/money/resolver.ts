// Any company on the committee board (Task 11, decision 066). A company not set up in lib/money/companies.ts is resolved by the
// person: FEC's employer summary lists the spellings its employees' gifts are filed under, the spellings that match the typed name
// by the existing name rule start ticked and the rest unticked, and the board is built from exactly the spellings the person
// ticks (rule 3: no name merges on a name match alone, a person decides). The summary is read only to find spellings: its counts
// are shown in the picker as FEC's own count, and no figure on any board comes from it. Server-safe, no I/O beyond the read.
import { createHash } from "node:crypto";
import { isCompany } from "@/lib/sources/lda";
import { getEmployerSummaryPage, SUMMARY_PER_PAGE, type HttpOpts } from "@/lib/sources/fec-employers";
import type { CouldNotCheck } from "@/lib/sources/result";
import type { ConfirmedCompany } from "./companies";

/** Summary pages read per name: 300 committee rows, largest counts first. ponytail: a rarely used spelling past them is missed,
 *  and the picker says so (`partial`); raise this when a company's spellings are cut off in practice. */
export const RESOLVER_MAX_PAGES = 3;
/** The most spellings a board may be built from, and the longest one: FEC's own employer field is far shorter. */
export const MAX_TICKED = 25;
export const MAX_SPELLING_CHARS = 100;

export type EmployerSpelling = { spelling: string; giftCount: number };
/** `partial`: FEC lists more summary rows than were read (`read` of `of`), so a spelling may be missing. */
export type Spellings =
  | { status: "found"; spellings: readonly EmployerSpelling[]; partial: { read: number; of: number } | null; fetchedAt: string }
  | { status: "none"; fetchedAt: string }
  | { status: "could_not_check"; reason: CouldNotCheck["reason"] };

export type ResolverDeps = HttpOpts & { cycle?: number; maxPages?: number };

/** The two-year period (named for its even year) a day falls in: the board reads the same period (boardSince). */
export const cycleOf = (d: Date): number => d.getUTCFullYear() + (d.getUTCFullYear() % 2);

const summed = (rows: readonly { employer: string; count: number }[]): EmployerSpelling[] => {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.employer, (by.get(r.employer) ?? 0) + r.count);
  return [...by].map(([spelling, giftCount]) => ({ spelling, giftCount })).sort((a, b) => a.spelling.localeCompare(b.spelling)); // never ranked
};

/** The spellings FEC files `company`'s employees' gifts under in one cycle. A first page that fails is could_not_check (rule 5);
 *  a later page that fails keeps what was read and says partial. */
export async function findEmployerSpellings(company: string, deps: ResolverDeps = {}): Promise<Spellings> {
  const { cycle = cycleOf(new Date()), maxPages = RESOLVER_MAX_PAGES, ...http } = deps;
  const rows: { employer: string; count: number }[] = [];
  let of = 0;
  let fetchedAt = "";
  let page = 1;
  for (; page <= maxPages; page++) {
    const r = await getEmployerSummaryPage({ employer: company, cycle, page }, http);
    if (r.status === "could_not_check") {
      if (page === 1) return { status: "could_not_check", reason: r.reason };
      break;
    }
    if (r.status === "none") {
      if (page === 1) return { status: "none", fetchedAt: r.fetchedAt };
      break;
    }
    rows.push(...r.rows);
    ({ of, fetchedAt } = r);
    if (page >= r.pages) return { status: "found", spellings: summed(rows), partial: null, fetchedAt };
  }
  const read = Math.min(of, (page - 1) * SUMMARY_PER_PAGE);
  return { status: "found", spellings: summed(rows), partial: { read, of }, fetchedAt };
}

/** A spelling starts ticked when it is the typed name as written or by name family (lda.ts isCompany, decision 038): the rule
 *  the board already uses for client names. Nothing looser: "ANTHROPIC PBC" starts unticked for "Anthropic". */
export const tickedByDefault = (company: string, spelling: string): boolean => isCompany(spelling, [company]);

const CONTROL = /\p{Cc}/u;
/** The spellings a browser sent, checked before anything is read: each a short, readable, non-blank string, at most MAX_TICKED,
 *  once each, sorted, so two orders of one set are the same set. */
export function checkTicked(raw: readonly string[]): { ok: true; spellings: string[] } | { ok: false; message: string } {
  if (raw.length === 0) return { ok: false, message: "Tick at least one spelling to build the board." };
  if (raw.some((s) => CONTROL.test(s))) return { ok: false, message: "A spelling sent with this request cannot be read. Pick the spellings from the list again." };
  const spellings = [...new Set(raw.map((s) => s.trim().replace(/\s+/g, " ")))].sort();
  if (spellings.some((s) => s === "")) return { ok: false, message: "A spelling sent with this request is blank. Pick the spellings from the list again." };
  if (spellings.some((s) => s.length > MAX_SPELLING_CHARS)) return { ok: false, message: `A spelling sent with this request is too long (more than ${MAX_SPELLING_CHARS} characters).` };
  if (spellings.length > MAX_TICKED) return { ok: false, message: `A board can be built from at most ${MAX_TICKED} spellings. Untick some and build it again.` };
  return { ok: true, spellings };
}

/** The cache slug of a resolved company: the name (case aside), the ticked set and the confirmed lda.gov client ids (decision
 *  067), hashed, so two sets never share a row. No client ids hashes as before. */
export function resolvedSlug(company: string, spellings: readonly string[], clientIds: readonly number[] = []): string {
  const set = [...new Set(spellings)].sort();
  const ids = [...new Set(clientIds)].sort((a, b) => a - b);
  const key = ids.length > 0 ? [company.trim().toLowerCase(), set, ids] : [company.trim().toLowerCase(), set];
  return `set-${createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 24)}`;
}

/** The board's company from a person's picks: exactly the ticked spellings, the typed name as its client name, and no PAC. */
export function resolvedCompany(company: string, spellings: readonly string[], clientIds: readonly number[] = []): ConfirmedCompany {
  const employerSpellings = [...new Set(spellings)].sort();
  const ids = [...new Set(clientIds)].sort((a, b) => a - b);
  return { slug: resolvedSlug(company, employerSpellings, ids), label: company, clientName: company, clientNames: [company], employerSpellings, ...(ids.length > 0 ? { clientIds: ids } : {}) };
}
