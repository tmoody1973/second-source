// The lobbying client question on a board for a company resolved by its spellings (decision 067), on the recordings: the recorded
// lobbying forms kept by the real client-name rule (byClientName), so a typed "Anthropic" leaves the forms filed for the client
// "ANTHROPIC, PBC" (lda.gov client 72378) and the client "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" (54583) as near clients.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { committeeBoard } from "@/lib/money/board";
import { savedView } from "@/lib/money/board/saved-view";
import { committeeMoney, type CommitteeMoney } from "@/lib/money/committee-money";
import { resolvedCompany } from "@/lib/money/resolver";
import { committeeBoardProps, type CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { resetHttpState } from "@/lib/sources/http";
import { byClientName, deps, FOUR } from "./recorded";

const BANNED = ["received money", "donated by", "influence", "lobbied for", "lobbied against", "on behalf of the hearing", "bought", "paid off", "owned by", "controls"];
const PBC = { id: 72378, name: "ANTHROPIC, PBC" };

const read = (clientIds: number[] = []): Promise<CommitteeMoney> =>
  committeeMoney(
    { committeeCode: "SSBK", company: { clientName: "Anthropic", clientNames: ["Anthropic"], employerSpellings: ["ANTHROPIC"], ...(clientIds.length ? { clientIds } : {}) }, since: "2025-01-01" },
    deps({ ...FOUR, lobbyistsOnClientForms: byClientName }),
  );
const build = (money: CommitteeMoney, answer: { id: number; name: string }[] | null, plain = false): CommitteeBoardProps =>
  committeeBoard({ money, company: resolvedCompany("Anthropic", ["ANTHROPIC"], (answer ?? []).map((c) => c.id)), pac: null, clients: { answer }, plain });

let money: CommitteeMoney;
beforeEach(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  money = await read();
});
afterEach(() => vi.unstubAllEnvs());

describe("lobbying client names for a resolved company (decision 067)", () => {
  it("unanswered: no lobbyists cell says no records found while near clients exist; each says not counted, and the board asks", () => {
    expect(money.nearClients.map((c) => c.id)).toEqual([54583, 72378]);
    for (const plain of [false, true]) {
      const p = build(money, null, plain);
      expect(() => committeeBoardProps.parse(p)).not.toThrow();
      expect(p.rows.map((r) => r.lobbyists.kind)).not.toContain("none");
      expect(p.rows.some((r) => r.lobbyists.kind === "not_counted")).toBe(true);
      expect(p.labels.notCounted).toMatch(/^Not counted: /);
      expect(p.labels.notCounted).toMatch(/2 client/);
      expect(p.labels.notCounted).not.toMatch(/no records found/i);
      // The count of lobbyists' gifts that matched no member is true only of the lobbyists counted: it says so, never a bare figure.
      expect(p.details.giftsMatchingNoMember).toMatchObject({ kind: "checked", waiting: expect.stringMatching(/not (counted|included) yet/) });
      expect(p.clientQuestion).toMatchObject({ answer: null, near: [{ id: 54583, name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC", forms: null }, { ...PBC, forms: 1 }] });
    }
  });

  it("answered none of these: the lobbyists cells say no records found again, and the answer is said in words", () => {
    const p = build(money, []);
    expect(p.rows.some((r) => r.lobbyists.kind === "not_counted")).toBe(false);
    expect(p.clientQuestion?.answer).toEqual([]);
    expect(p.clientQuestion?.answerText).toMatch(/none of these client records is Anthropic/);
    expect(p.details.giftsMatchingNoMember).not.toHaveProperty("waiting");
  });

  it("answered with a client record: the money read with its lda.gov id counts its lobbyists, and the question shows it ticked", async () => {
    resetHttpState();
    const counted = await read([PBC.id]);
    // The recorded lobbyist on that client's form (BRIAN BALLARD, 65360) is now the company's; his recorded LD-203 lines name none
    // of the four stand-in seats, so each cell is a checked "no records found", which is now true: a person answered.
    expect(counted.lobbyistsNamed.map((l) => l.id)).toEqual([65360]);
    expect(counted.nearClients.map((c) => c.id)).toEqual([54583]);
    const p = build(counted, [PBC]);
    expect(p.rows.every((r) => r.lobbyists.kind === "none")).toBe(true);
    expect(p.clientQuestion?.answer).toEqual([PBC.id]);
    expect(p.clientQuestion?.near.map((c) => c.id)).toEqual([54583, 72378]); // the ticked one stays on the list, ticked
    expect(p.clientQuestion?.answerText).toMatch(/ANTHROPIC, PBC/);
    expect(p.company.slug).toBe(resolvedCompany("Anthropic", ["ANTHROPIC"], [PBC.id]).slug);
  });

  // Final review Important 4: no client question, but the near clients' lobbyists were still never read, so an empty cell is not
  // counted (rule 5), in words that point to no question.
  it("a company set up has no client question; an empty lobbyists cell beside a near client is not counted, never none", () => {
    const p = committeeBoard({ money, company: resolvedCompany("Anthropic", ["ANTHROPIC"]), pac: null, plain: false });
    expect(p.clientQuestion).toBeNull();
    expect(p.rows.some((r) => r.lobbyists.kind === "not_counted")).toBe(true);
    expect(p.rows.some((r) => r.lobbyists.kind === "none")).toBe(false);
    expect(p.labels.notCounted).toMatch(/2 client records .* not one of its confirmed client names/);
  });

  it("a saved copy: the unanswered question in third-person words, and a footer line naming the ticked spellings; applying twice changes nothing", () => {
    const s = savedView(build(money, null));
    expect(s.clientQuestion?.answerText).toMatch(/The person who saved this had not answered/);
    expect(s.footer.lines.filter((l) => l.includes("ticked: ANTHROPIC."))).toHaveLength(1);
    expect(s.footer.lines.join(" ")).toMatch(/Any other spelling FEC listed was not counted/);
    expect(savedView(s)).toEqual(s);
    expect(JSON.stringify({ q: s.clientQuestion, f: s.footer })).not.toMatch(/\byou\b/i);
  });

  it("no string the client question or its cells add holds a banned phrase", () => {
    for (const answer of [null, [], [PBC]] as const) {
      for (const plain of [false, true]) {
        const p = build(money, answer === null ? null : [...answer], plain);
        const text = JSON.stringify({ q: p.clientQuestion, l: p.labels.notCounted, s: p.saved.spellingsLine }).toLowerCase();
        for (const b of BANNED) expect(text, b).not.toContain(b);
      }
    }
  });
});
