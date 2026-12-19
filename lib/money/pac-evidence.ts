// The evidence a person sees beside "Is this PAC <company>'s? yes / no" (rule 3, decision 016, decision 059). Server-only.
//
// This is EVIDENCE, never a link. The grade counts how many of two independent filings name the PAC for the company: FEC's own
// committee record (its affiliated committee name) and the company's own LD-203 report (its `pacs` list). Both are compared by
// NAME, the same name match rule 3 forbids merging on, so the result goes to a person to judge. No grade produces a solid line,
// a company-to-PAC edge, or a PAC id on the company: only the person's confirmation does (Task 8).
import { familyKey } from "@/lib/bill/rank";
import type { ConfirmedCompany } from "./companies";
import { getCommittee, type FecCommittee } from "@/lib/sources/fec";
import { getOwnContributionReports, type OwnContributionReport } from "@/lib/sources/lda";
import type { SourceResult } from "@/lib/sources/result";

export type PacGrade = "two_sources" | "one_source" | "name_only" | "not_graded";

/** Per source: `read` (it answered, and either names the company/PAC or does not) or `could_not_check` (rule 5: unread, not "no match"). */
export type FecSide = { status: "read"; mentionsCompany: boolean } | { status: "could_not_check"; reason: string };
export type Ld203Side = { status: "read"; reportsRead: number; mentionsPac: boolean } | { status: "could_not_check"; reason: string };

export type PacEvidence = {
  /** FEC's name for the real field `affiliated_committee_name` (there is no "connected organization" field on the API). */
  committee: { id: string; name: string; affiliatedCommitteeName: string | null };
  /** Each LD-203 report of the company's own that lists the PAC, with the name as the filer typed it. */
  listedOnCompanyLd203: { filingUuid: string; url: string | null; listedAs: string }[];
  fec: FecSide;
  ld203: Ld203Side;
  /** Sources that could not be read, so a missing mention in them is not "no". */
  unread: ("fec" | "ld203")[];
  /** not_graded: neither read source names it and another source was unread. */
  grade: PacGrade;
};

export type PacEvidenceDeps = {
  getCommittee: (id: string) => Promise<SourceResult<FecCommittee>>;
  getOwnReports: (names: readonly string[], years: readonly number[]) => Promise<SourceResult<OwnContributionReport>>;
};

const defaultDeps: PacEvidenceDeps = { getCommittee: (id) => getCommittee(id), getOwnReports: (n, y) => getOwnContributionReports(n, y) };

const plain = (s: string): string =>
  s.toUpperCase().replace(/&/g, " AND ").replace(/POLITICAL ACTION COMMITTEE/g, "PAC").replace(/[^\p{L}\d]+/gu, " ").trim();

/** A listed PAC name is the committee's when it equals the committee's name as typed, with "Political Action Committee" read as
 *  "PAC" and text in parentheses after it ignored as another name for it ("X PAC (AnthroPAC)"). A name only inside parentheses
 *  never matches ("Some Fund (X PAC)"): that would make evidence look stronger than the filing (final review 10). Nothing looser. */
export function pacNameMatches(listed: string, committeeName: string): boolean {
  const target = plain(committeeName);
  if (target === "") return false;
  const outside = listed.replace(/\([^)]*\)/g, " ");
  return [outside, listed.replace(/[()]/g, " ")].some((v) => plain(v) !== "" && plain(v) === target);
}

const clientNamesOf = (co: ConfirmedCompany): readonly string[] => co.clientNames ?? [co.clientName];

const mentionsCompany = (affiliated: string | null, co: ConfirmedCompany): boolean => {
  if (!affiliated || affiliated.trim().toUpperCase() === "NONE") return false;
  return [...clientNamesOf(co), ...co.employerSpellings].some((n) => familyKey(n) === familyKey(affiliated));
};

/** The reports the company filed in these years, newest first. LD-203 reports cover the half-year just ended. */
const YEARS = (now: Date): number[] => [now.getUTCFullYear() - 1, now.getUTCFullYear()];

export async function pacEvidence(co: ConfirmedCompany, deps: PacEvidenceDeps = defaultDeps, now: Date = new Date()): Promise<PacEvidence | null> {
  const cand = co.candidatePac;
  if (!cand) return null;
  const [fecRead, ldRead] = await Promise.all([deps.getCommittee(cand.committeeId), deps.getOwnReports(clientNamesOf(co), YEARS(now))]);

  const committee = fecRead.status === "ok" ? fecRead.rows.find((c) => c.committee_id === cand.committeeId) : undefined;
  const affiliated = committee ? (committee.affiliated_committee_name ?? null) : null;
  const name = committee?.name ?? cand.name;

  const fec: FecSide =
    fecRead.status === "could_not_check" ? { status: "could_not_check", reason: fecRead.reason }
    : { status: "read", mentionsCompany: mentionsCompany(affiliated, co) };

  const listed: PacEvidence["listedOnCompanyLd203"] = [];
  if (ldRead.status === "ok") {
    for (const r of ldRead.rows) for (const p of r.pacs) if (pacNameMatches(p, name)) listed.push({ filingUuid: r.filing_uuid, url: r.url, listedAs: p });
  }
  const ld203: Ld203Side =
    ldRead.status === "could_not_check" ? { status: "could_not_check", reason: ldRead.reason }
    // A page-capped read that found no listing may have missed the report that has it: unread, never "no" (rule 5).
    : ldRead.status === "ok" && ldRead.truncated && listed.length === 0 ? { status: "could_not_check", reason: ldRead.truncated.reason }
    : { status: "read", reportsRead: ldRead.status === "ok" ? ldRead.rows.length : 0, mentionsPac: listed.length > 0 };

  const unread: PacEvidence["unread"] = [...(fec.status === "could_not_check" ? ["fec" as const] : []), ...(ld203.status === "could_not_check" ? ["ld203" as const] : [])];
  const says = (fec.status === "read" && fec.mentionsCompany ? 1 : 0) + (ld203.status === "read" && ld203.mentionsPac ? 1 : 0);
  const grade: PacGrade = says === 2 ? "two_sources" : says === 1 ? "one_source" : unread.length > 0 ? "not_graded" : "name_only";

  return { committee: { id: cand.committeeId, name, affiliatedCommitteeName: affiliated }, listedOnCompanyLd203: listed, fec, ld203, unread, grade };
}
