// The companies the committee board has records set up for (decision 055). A company is a list a person supplied: the names its
// lobbying client records and its employees' gifts are filed under. Nothing here is guessed at runtime. Server-safe, no I/O.
import type { Company } from "./committee-money";

export type ConfirmedCompany = Company & {
  slug: string;
  label: string;
  /** A PAC FEC's own committee record ties to the company by its affiliated committee name. Evidence only (rule 3, decision 016):
   *  the board uses it only after a person confirms it, so it is never an input to a read. `checkedOn` is the day FEC was read. */
  candidatePac?: { committeeId: string; name: string; affiliatedCommitteeName: string | null; checkedOn: string };
};

export const CONFIRMED_COMPANIES: readonly ConfirmedCompany[] = [
  {
    slug: "anthropic",
    label: "Anthropic",
    clientName: "Anthropic",
    clientNames: ["Anthropic", "Anthropic, PBC"],
    employerSpellings: ["ANTHROPIC", "ANTHROPIC PBC", "ANTHROPIC, PBC"],
    // FEC's record for C00946111 (read 2026-12-18): affiliated committee "ANTHROPIC PBC", organization type Corporation. A name match,
    // so it is a candidate only; no `pacCommitteeId` here: the board supplies one after a person confirms it.
    candidatePac: { committeeId: "C00946111", name: "ANTHROPIC PBC POLITICAL ACTION COMMITTEE", affiliatedCommitteeName: "ANTHROPIC PBC", checkedOn: "2026-12-18" },
  },
];

export function companyBySlug(slug: string): ConfirmedCompany | null {
  return CONFIRMED_COMPANIES.find((c) => c.slug === slug) ?? null;
}
