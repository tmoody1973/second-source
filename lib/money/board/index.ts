// The committee board: one Senate committee's seats against one company's money records, built from records already read
// (committeeMoney) and the PAC evidence (pacEvidence), with no read and no model call. The props are what the board component
// renders and the map reuses. Three columns, never added; rows alphabetical, never ranked; the PAC shown only after a person
// says yes (rule 3, decision 016); "could not check" is never "no records found" (rule 5); records and dates only (rule 4). Pure.
import type { CommitteeMoney } from "@/lib/money/committee-money";
import type { ConfirmedCompany } from "@/lib/money/companies";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import { CAVEAT_KEYS, type CaveatKey, type CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { apartBlock, detailsBlock, sharedBlock } from "./blocks";
import { alphabetical, boardRow, type PacAnswer } from "./cells";
import { pacQuestion } from "./question";
import { clientQuestion, notCountedLabel, spellingsLine, withNotCounted, type ClientAnswer } from "./clients";
import { caveatText, columns, footerLines, labels, savedWords, type Ctx } from "./words";

export type CommitteeBoardInput = {
  money: CommitteeMoney;
  company: ConfirmedCompany;
  /** `confirmed`: the person's answer; null until they answer. null: the company has no PAC set up (decision 066). */
  pac: { evidence: PacEvidence; confirmed: PacAnswer } | null;
  /** A company resolved by its spellings (decision 067): the person's answer to the lobbying client question. Absent or null for
   *  a company set up, which has no client question. */
  clients?: { answer: ClientAnswer } | null;
  plain: boolean;
};

type Body = Omit<CommitteeBoardProps, "caveats" | "footer" | "labels" | "columns" | "plain" | "committee" | "company" | "since" | "saved" | "clientQuestion">;

/** Which caveats the board's own content carries, read from what was built, so neither wording can leave one out. */
function caveatKeys(b: Body): CaveatKey[] {
  const cells = JSON.stringify({ rows: b.rows, shared: b.shared, u: b.details.unattributed, g: b.details.giftsMatchingNoMember, x: b.details.pacCrossCheck });
  const u = b.details.unattributed.result;
  const on: Record<CaveatKey, boolean> = {
    could_not_check: cells.includes('"kind":"could_not_check"'),
    partial: cells.includes('"partial":true'),
    near_client: b.details.nearClients.length > 0,
    shared: b.shared.result.kind === "checked" && b.shared.result.committees.length > 0,
    unattributed: u.kind === "could_not_check" || u.committeeCount > 0 || u.partial === true,
    pac_unconfirmed: b.pacQuestion?.answer === "waiting",
    pac_declined: b.pacQuestion?.answer === "no",
    no_pac: b.pacQuestion === null,
    name_on_form: b.rows.some((r) => r.lobbyists.kind === "figure"),
    near: b.details.near.length > 0,
    unlinked: b.details.unlinked.length > 0,
    unread_lobbyists: b.details.unreadLobbyists.length > 0,
    sponsored: b.rows.some((r) => r.pac.kind === "figure" && r.pac.recipients.some((x) => x.sponsoredByMember)),
    apart: b.apart.lines.length > 0,
  };
  return CAVEAT_KEYS.filter((k) => on[k]);
}

/** The PAC is shown only when the person said yes to the PAC the money was read with: anything else is a caller's mistake. */
function guard({ money, pac }: CommitteeBoardInput): void {
  if (pac?.confirmed === true && money.company.pacCommitteeId !== pac.evidence.committee.id) {
    throw new Error(`committee board: the person confirmed ${pac.evidence.committee.id}, but the money was read with ${money.company.pacCommitteeId ?? "no PAC"}`);
  }
}

export function committeeBoard(input: CommitteeBoardInput): CommitteeBoardProps {
  guard(input);
  const { money, company, pac, plain, clients = null } = input;
  // No PAC set up: nothing PAC-related is shown (as after a no), and every PAC cell says why.
  const answer = pac === null ? false : pac.confirmed;
  const members = alphabetical(money.members);
  const asked = clients === null ? null : clientQuestion(money, company.label, clients.answer, plain);
  // A company set up has no client question: a near client lda.gov listed is outside its confirmed names, never read (rule 5).
  const unconfirmedNear = clients === null && money.nearClients.length > 0;
  const rows = withNotCounted(members.map((m) => boardRow(m, answer, plain)).map((r) => (pac === null ? { ...r, pac: { kind: "no_pac" as const } } : r)), asked, unconfirmedNear);
  const body: Body = {
    rows,
    shared: sharedBlock(money, rows, plain),
    apart: apartBlock(members, answer, plain),
    details: detailsBlock(money, members, rows, answer, plain, clients !== null),
    pacQuestion: pac === null ? null : pacQuestion(pac.evidence, company.label, answer, plain),
  };
  const ctx: Ctx = { company: company.label, seats: money.seats.count, rosterAsOf: money.rosterAsOf, nearClients: money.nearClients.length };
  return {
    committee: { code: money.committee.code, name: money.committee.name },
    company: { slug: company.slug, label: company.label },
    since: money.since,
    plain,
    columns: columns(company.label, plain),
    labels: { ...labels(plain), notCounted: unconfirmedNear ? notCountedLabel(company.label, money.nearClients.length, plain, false) : notCountedLabel(company.label, asked?.near.length ?? null, plain) },
    ...body,
    caveats: caveatKeys(body).map((key) => ({ key, text: caveatText(key, ctx, plain) })),
    footer: { seats: money.seats.count, rosterAsOf: money.rosterAsOf, lines: footerLines(ctx, plain) },
    saved: { ...savedWords(answer, company.label, plain, pac !== null), spellingsLine: clients === null ? null : spellingsLine(company.employerSpellings, plain) },
    clientQuestion: asked,
  };
}

export type { PacAnswer } from "./cells";
