// @vitest-environment jsdom
// The committee board (CommitteeBoard): one committee's seats against one company's money records, three columns never added.
// Props are the real builder's (lib/money/board) on the real recordings and the in-memory states of tests/unit/money/recorded.ts.
import { readdirSync, readFileSync } from "node:fs";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CommitteeBoard, type PacAnswerEvent } from "@/components/evidence/CommitteeBoard";
import { committeeBoard } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney } from "@/lib/money/committee-money";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { resetHttpState } from "@/lib/sources/http";
import { deps, FOUR, Q, recordedEvidence, STATES } from "../../money/recorded";
import { expectNoAxeViolations } from "./helpers";

const company = companyBySlug("anthropic") as ConfirmedCompany;
const USED = ["recorded", "employeesUnread", "employeeUnlinked", "employeeAllUnlinked", "jointUnread", "pacUnread", "lobbyistsUnread", "unattributedUnread",
  "pacPageCap", "oneLobbyistUnread", "unattributedPageCapEmpty", "pacReceivedPageCap", "pacReceivedUnread"] as const;
type State = (typeof USED)[number];
const money = {} as Record<State, CommitteeMoney>;
let evidence: PacEvidence;

beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  evidence = (await recordedEvidence(company))!;
  for (const s of USED) {
    resetHttpState();
    money[s] = await committeeMoney(Q, deps({ ...FOUR, ...STATES[s] }));
  }
});
afterAll(() => vi.unstubAllEnvs());
afterEach(cleanup);

const props = (state: State = "recorded", confirmed: boolean | null = true, plain = false): CommitteeBoardProps =>
  committeeBoard({ money: money[state], company, pac: { evidence, confirmed }, plain });
const draw = (p: CommitteeBoardProps, onPacAnswer?: (e: PacAnswerEvent) => void) => render(<CommitteeBoard {...p} onPacAnswer={onPacAnswer} />);
const bodyRows = (c: HTMLElement) => [...c.querySelectorAll("tbody tr")] as HTMLElement[];
const seatOf = (tr: HTMLElement) => tr.getAttribute("data-seat");
const rowFor = (c: HTMLElement, id: string) => c.querySelector(`tbody tr[data-seat="${id}"]`) as HTMLElement;
const cellText = (c: HTMLElement, id: string, col: "employees" | "pac" | "lobbyists") => (rowFor(c, id).querySelector(`[data-column="${col}"]`) as HTMLElement).textContent ?? "";
const BANNED = /received money|donated by|influence|lobbied for|lobbied against|on behalf of the hearing|\bbought\b|paid off|owned by|\bcontrols\b/i;

describe("the table", () => {
  it("is a real table: column headers with scope, one row per seat with a row header, alphabetical by last name", () => {
    const { container, getByRole } = draw(props());
    const table = getByRole("table");
    const cols = [...table.querySelectorAll("thead th")];
    expect(cols.length).toBe(4);
    for (const th of cols) expect(th.getAttribute("scope")).toBe("col");
    expect(bodyRows(container).map(seatOf)).toEqual(["R000618", "R000605", "S001184", "W000805"]);
    for (const tr of bodyRows(container)) expect(tr.querySelector("th")?.getAttribute("scope")).toBe("row");
    expect(within(rowFor(container, "W000805")).getByRole("rowheader").textContent).toContain("Mark R. Warner");
  });

  it("the subtitle says the records' date range in full: dated <since> or later, never a sentence left hanging on \"on\"", () => {
    const p = props();
    const text = draw(p).container.textContent ?? "";
    expect(text).toContain(`records dated ${p.since} or later`);
    expect(text).not.toMatch(/records dated \S+ on\b/);
  });

  it("the table is named for screen readers, and a filings count opens on a 44 px target (final review a11y)", () => {
    const { getByRole, container } = draw(props());
    expect(getByRole("table").getAttribute("aria-label")).toMatch(/\S/);
    const summaries = [...container.querySelectorAll("td summary")];
    expect(summaries.length).toBeGreaterThan(0);
    for (const s of summaries) expect(s.className).toMatch(/\bmin-h-11\b/);
  });

  it("each column header has a sort button; sorting changes the order, never a figure, and pressing again goes back to alphabetical", () => {
    const { container, getByRole, getByText } = draw(props());
    const before = Object.fromEntries(bodyRows(container).map((tr) => [seatOf(tr), tr.textContent]));
    for (const name of [/employee gifts/i, /^sort by pac/i, /lobbyists' gifts/i]) expect(getByRole("button", { name })).toBeTruthy();
    const seatHead = container.querySelector("thead th") as HTMLElement;
    expect(seatHead.getAttribute("aria-sort")).toBe("ascending"); // the default: alphabetical
    const emp = getByRole("button", { name: /employee gifts/i });
    fireEvent.click(emp);
    const sorted = bodyRows(container).map(seatOf);
    expect(sorted).not.toEqual(["R000618", "R000605", "S001184", "W000805"]);
    expect(sorted[0]).toBe("W000805"); // the only employee figure
    expect(emp.closest("th")?.getAttribute("aria-sort")).toBe("descending");
    expect(seatHead.hasAttribute("aria-sort")).toBe(false);
    for (const tr of bodyRows(container)) expect(tr.textContent).toBe(before[seatOf(tr)!]);
    expect(getByText(/^Sorted by Employee gifts\./).getAttribute("role")).toBe("status");
    expect(container.textContent!.replace(/not a ranking/gi, "")).not.toMatch(/\brank|top \d|highest|most money|largest/i);
    expect(getByRole("status").textContent).toMatch(/not a ranking/i); // said beside the sorted table, not only in the footer
    // No line on screen claims the rows are alphabetical while they are not: alphabetical is only ever the opening order.
    const claims = [...container.querySelectorAll("p, li, span, summary, h3, h4")]
      .filter((el) => el.children.length === 0 && /alphabetical/i.test(el.textContent ?? ""))
      .map((el) => el.textContent ?? "")
      .filter((t) => !/\b(opens|open|start|starts|again)\b/i.test(t));
    expect(claims).toEqual([]);
    fireEvent.click(emp);
    expect(bodyRows(container).map(seatOf)).toEqual(["R000618", "R000605", "S001184", "W000805"]);
  });

  it("every counted row behind every figure is a link to its own filing", () => {
    const p = props();
    const { container } = draw(p);
    const hrefs = new Set([...container.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")));
    const urls = p.rows.flatMap((r) => [r.employees, r.viaJoint.cell, r.pac, r.lobbyists].flatMap((c) => (c.kind === "figure" ? c.sourceRefs.map((s) => s.url) : [])));
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(hrefs).toContain(u);
  });

  it("a figure whose rows all lack a filing link is never a bare $0: it says how many rows were found and not counted", () => {
    const p = props("employeeAllUnlinked");
    const cell = p.rows.find((r) => r.bioguideId === "W000805")!.employees;
    expect(cell).toMatchObject({ kind: "figure", amountUsd: 0, rowCount: 0 });
    const { container } = draw(p);
    const text = cellText(container, "W000805", "employees");
    expect(text).not.toMatch(/\$0(?![\d,.])/);
    expect(text).toContain(p.labels.unlinked);
    expect(text).toContain(String(cell.kind === "figure" ? cell.unlinkedRows : -1));
  });

  it("a figure with some unlinked rows shows its amount and the unlinked count in words beside it", () => {
    const p = props("employeeUnlinked");
    const { container } = draw(p);
    expect(cellText(container, "W000805", "employees")).toContain(p.labels.unlinked);
  });
});

describe("every cell kind, in words", () => {
  it("none: 'No records found', only where the source answered with nothing", () => {
    const { container } = draw(props());
    expect(cellText(container, "R000618", "employees")).toContain("No records found");
    expect(cellText(container, "W000805", "employees")).not.toContain("No records found");
  });

  it.each([["employees", "employeesUnread", "W000805"], ["pac", "pacUnread", "W000805"], ["lobbyists", "lobbyistsUnread", "W000805"]] as const)(
    "could_not_check in %s: says could not check with its reason; never 'no records found', never $0",
    (col, state, id) => {
      const p = props(state);
      const cell = p.rows.find((r) => r.bioguideId === id)![col];
      if (cell.kind !== "could_not_check") throw new Error(`expected could_not_check, got ${cell.kind}`);
      const text = cellText(draw(p).container, id, col);
      expect(text).toMatch(/could not check/i);
      expect(text).toContain(cell.note);
      expect(text).not.toContain("No records found");
      expect(text).not.toMatch(/\$0(?![\d,.])/);
    },
  );

  it("partial: a cut-short figure says partial beside its amount; a cut-short none is the partial words, never 'No records found'", () => {
    const p = props("pacPageCap");
    const { container } = draw(p);
    const ro = cellText(container, "R000605", "pac"); // on the PAC report's unread page
    expect(ro).toContain(p.labels.partialNone);
    expect(ro).not.toBe(p.labels.none);
    const figures = p.rows.filter((r) => r.pac.kind === "figure");
    expect(figures.length).toBeGreaterThan(0);
    for (const r of figures) expect(cellText(container, r.bioguideId, "pac")).toContain(p.labels.partial);
    cleanup();
    const l = props("oneLobbyistUnread");
    const c2 = draw(l).container;
    for (const r of l.rows) {
      const want = r.lobbyists.kind === "figure" ? l.labels.partial : l.labels.partialNone;
      expect(cellText(c2, r.bioguideId, "lobbyists")).toContain(want);
    }
  });

  it("could_not_check on the via-joint line is said too, never silent", () => {
    const p = props("jointUnread");
    const cell = p.rows[0]!.viaJoint.cell;
    if (cell.kind !== "could_not_check") throw new Error("expected could_not_check");
    expect(cellText(draw(p).container, p.rows[0]!.bioguideId, "employees")).toContain(cell.note);
  });

  it("waiting: every PAC cell waits for a person's yes; the other columns still show", () => {
    const p = props("recorded", null);
    const { container } = draw(p);
    for (const r of p.rows) expect(cellText(container, r.bioguideId, "pac")).toContain("Waiting for you to confirm the PAC");
    expect(cellText(container, "W000805", "employees")).toMatch(/\$[1-9]/);
  });

  it("not confirmed: every PAC cell says so and no PAC figure is drawn", () => {
    const p = props("recorded", false);
    const { container } = draw(p);
    for (const r of p.rows) {
      expect(cellText(container, r.bioguideId, "pac")).toContain(p.labels.notConfirmed);
      expect(cellText(container, r.bioguideId, "pac")).not.toContain("$");
    }
  });

  it("the via-joint line names the joint committee and is never added to the member's own figure", () => {
    const { container } = draw(props());
    const text = cellText(container, "R000618", "employees");
    expect(text).toContain("via joint committee");
    expect(text).toContain("PETE RICKETTS VICTORY FUND");
    expect(text).toContain("$57,000");
    expect(text).toContain("No records found"); // his own committees' answer, beside, not summed
  });

  it("the lobbyists' column carries the 'name on form' tag", () => {
    const { container } = draw(props());
    expect((container.querySelectorAll("thead th")[3] as HTMLElement).textContent).toContain("name on form");
  });
});

describe("the PAC question", () => {
  it("waiting with a handler: the evidence beside the question and real yes and no buttons that send a typed answer", () => {
    const sent: PacAnswerEvent[] = [];
    const p = props("recorded", null);
    const { getByRole } = draw(p, (e) => void sent.push(e));
    const q = getByRole("group", { name: p.pacQuestion!.question });
    for (const s of p.pacQuestion!.sources) expect(q.textContent).toContain(s.text);
    expect(q.textContent).toContain(p.pacQuestion!.gradeText);
    fireEvent.click(within(q).getByRole("button", { name: "Yes" }));
    fireEvent.click(within(q).getByRole("button", { name: "No" }));
    expect(sent).toEqual([
      { type: "committee_pac_answer", committeeCode: "SSBK", companySlug: "anthropic", pacCommitteeId: "C00946111", answer: "yes" },
      { type: "committee_pac_answer", committeeCode: "SSBK", companySlug: "anthropic", pacCommitteeId: "C00946111", answer: "no" },
    ]);
  });

  it("no buttons without a handler (a replay), and none once answered; the answer is said in the builder's words", () => {
    const waiting = props("recorded", null);
    const a = draw(waiting);
    expect(a.queryByRole("button", { name: "Yes" })).toBeNull();
    expect(a.container.textContent).toContain(waiting.pacQuestion!.answerText);
    cleanup();
    const yes = props("recorded", true);
    const b = draw(yes, () => {});
    expect(b.queryByRole("button", { name: "Yes" })).toBeNull();
    expect(b.container.textContent).toContain(yes.pacQuestion!.answerText);
  });

  it("once answered, the question folds to one closed line with the answer; the evidence stays inside", () => {
    const p = props("recorded", true);
    const { container } = draw(p);
    const d = [...container.querySelectorAll("details")].find((x) => x.querySelector(":scope > summary")?.textContent?.includes(p.pacQuestion!.question)) as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(d.querySelector(":scope > summary")!.textContent).toContain(p.pacQuestion!.answerText);
    for (const s of p.pacQuestion!.sources) expect(d.textContent).toContain(s.text);
  });

  it("before anyone answers, the PAC column's 'as the PAC filed it' is not shown as a claim", () => {
    const p = props("recorded", null);
    const { container } = draw(p);
    expect(container.textContent).not.toContain(p.columns.find((c) => c.key === "pac")!.says);
    cleanup();
    const yes = props("recorded", true);
    expect(draw(yes).container.textContent).toContain(yes.columns.find((c) => c.key === "pac")!.says);
  });
});

describe("the blocks under the table", () => {
  it("the shared joint committee: once, labelled shared, with its own figure; could not check says so", () => {
    const p = props();
    const { getByRole } = draw(p);
    const shared = getByRole("region", { name: /shared joint committee/i });
    expect(shared.textContent).toContain("NRSC VICTORY");
    expect(shared.textContent).toContain(p.shared.note);
    expect(shared.textContent).toContain("No records found"); // NRSC VICTORY's reports carry no counted row: said, never blank
    cleanup();
    const un = props("jointUnread");
    if (un.shared.result.kind !== "could_not_check") throw new Error("expected could_not_check");
    expect(draw(un).getByRole("region", { name: /shared joint committee/i }).textContent).toContain(un.shared.result.note);
  });

  it("how this was counted: a closed details block with every part, the PAC cross-check only once confirmed", () => {
    const p = props();
    const { container } = draw(p);
    const how = [...container.querySelectorAll("details")].find((d) => d.querySelector(":scope > summary")?.textContent?.match(/how this was counted/i)) as HTMLDetailsElement;
    expect(how).toBeTruthy();
    expect(how.open).toBe(false);
    for (const line of p.details.howCounted) expect(how.textContent).toContain(line);
    for (const e of p.details.employersAsFiled) expect(how.textContent).toContain(e.employer);
    expect(how.textContent).toContain("AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC");
    expect(how.textContent).toContain(p.details.pacCrossCheck!.label);
    expect(p.details.pacCrossCheck!.rows.find((r) => r.bioguideId === "S001184")!.result).toEqual({ kind: "none" });
    expect(how.textContent).toContain(`Tim Scott: ${p.labels.none}`); // the builder's none, in its words
    expect(how.textContent).not.toMatch(/Tim Scott: \$0/);
    if (p.details.giftsMatchingNoMember.kind !== "checked") throw new Error("expected checked");
    expect(how.textContent).toContain(String(p.details.giftsMatchingNoMember.count));
  });

  it("the PAC cross-check: a receiving side cut short reads partial, never 'No records found'; unread says could not check", () => {
    const p = props("pacReceivedPageCap");
    const how = draw(p).container.textContent ?? "";
    for (const r of p.rows) {
      expect(how).toContain(`${r.name}: ${p.labels.partialNone}`);
      expect(how).not.toContain(`${r.name}: ${p.labels.none}`);
    }
    cleanup();
    const u = props("pacReceivedUnread");
    const text = draw(u).container.textContent ?? "";
    for (const r of u.details.pacCrossCheck!.rows) {
      if (r.result.kind !== "could_not_check") throw new Error("expected could_not_check");
      expect(text).toContain(r.result.note);
    }
  });

  it("every could-not-check block carries the label, even when the builder's note does not open with it", () => {
    const note = "the transfers onto the members' committees could not be read";
    for (const [state, at] of [["jointUnread", "shared"], ["lobbyistsUnread", "noMember"], ["unattributedUnread", "unattributed"]] as const) {
      const p = props(state);
      const un = { kind: "could_not_check" as const, reason: "x", note };
      const q: CommitteeBoardProps =
        at === "shared" ? { ...p, shared: { ...p.shared, result: un } }
        : at === "noMember" ? { ...p, details: { ...p.details, giftsMatchingNoMember: un } }
        : { ...p, details: { ...p.details, unattributed: { ...p.details.unattributed, result: un } } };
      expect(draw(q).container.textContent, at).toContain(`${p.labels.couldNotCheck}: ${note}`);
      cleanup();
    }
  });

  it("employer spellings as filed say partial when an employer read failed, and not otherwise (final review 10)", () => {
    const words = /Partial: some employer reads failed or stopped early/;
    expect(draw(props("employeesUnread")).container.textContent).toMatch(words);
    cleanup();
    expect(draw(props("recorded")).container.textContent).not.toMatch(words);
  });

  it("gifts that matched no member: could not check says so", () => {
    const p = props("lobbyistsUnread");
    const g = p.details.giftsMatchingNoMember;
    if (g.kind !== "could_not_check") throw new Error("expected could_not_check");
    expect(draw(p).container.textContent).toContain(g.note);
  });

  it("joint committees FEC links to no member: closed, the label and the count on the closed line, no dollar sum there", () => {
    const p = props();
    const { container } = draw(p);
    const u = [...container.querySelectorAll("details")].find((d) => d.querySelector(":scope > summary")?.textContent?.includes(p.details.unattributed.label)) as HTMLDetailsElement;
    expect(u).toBeTruthy();
    expect(u.open).toBe(false);
    const summary = u.querySelector(":scope > summary")!.textContent ?? "";
    expect(summary).toMatch(/\b1\b/);
    expect(summary).not.toContain("$");
    expect(u.textContent).toContain("TEAM CRAMER");
    expect(u.textContent).toContain(p.details.unattributed.note);
    // its words sit in this block, not again in the notes above the table
    expect(container.textContent!.split(p.details.unattributed.note).length - 1).toBe(1);
    cleanup();
    const un = props("unattributedUnread");
    if (un.details.unattributed.result.kind !== "could_not_check") throw new Error("expected could_not_check");
    expect(draw(un).container.textContent).toContain(un.details.unattributed.result.note);
  });

  it("joint committees FEC links to no member, read cut short: the closed line carries the count and the partial words, no dollars", () => {
    const p = props("unattributedPageCapEmpty");
    const { container } = draw(p);
    const u = [...container.querySelectorAll("details")].find((d) => d.querySelector(":scope > summary")?.textContent?.includes(p.details.unattributed.label)) as HTMLDetailsElement;
    const summary = u.querySelector(":scope > summary")!.textContent ?? "";
    expect(summary).toContain(p.labels.partial);
    expect(summary).toMatch(/\b0\b/);
    expect(summary).not.toContain("$");
  });

  it("the footer: the roster date line and that the three are never added", () => {
    const p = props();
    const { container } = draw(p);
    for (const line of p.footer.lines) expect(container.textContent).toContain(line);
    expect(container.textContent).toContain(`seats as listed by congress-legislators on ${p.footer.rosterAsOf}`);
    expect(container.textContent).toMatch(/never added/);
  });

  it("caveats are shown (except the unattributed one, which its own block carries)", () => {
    const p = props();
    const { container } = draw(p);
    for (const c of p.caveats.filter((x) => x.key !== "unattributed")) expect(container.textContent).toContain(c.text);
  });
});

describe("wording, totals and access", () => {
  it("draws the builder's plain words in the Everyone setting, with no logic of its own", () => {
    const p = props("recorded", true, true);
    const { container } = draw(p);
    for (const line of p.footer.lines) expect(container.textContent).toContain(line);
    expect(container.textContent).toContain(p.columns[0]!.says);
  });

  it("no banned phrase and no total anywhere on screen, in any state or wording", () => {
    for (const s of USED) for (const c of [null, true, false]) for (const plain of [false, true]) {
      const text = draw(props(s, c, plain), () => {}).container.textContent ?? "";
      expect(text).not.toMatch(BANNED);
      expect(text).not.toMatch(/\btotal\b|combined|grand/i);
      cleanup();
    }
  }, 60_000); // 78 renders (13 states, 3 answers, 2 wordings): past the default 10 s when the full suite loads the machine

  it("keyboard only: every control is a button, a link or a summary; nothing is taken out of the tab order", () => {
    const { container } = draw(props("recorded", null), () => {});
    expect(container.querySelector('[tabindex="-1"]')).toBeNull();
    for (const a of container.querySelectorAll("a")) expect(a.getAttribute("href")).toBeTruthy();
    const region = container.querySelector('[role="region"][tabindex="0"]');
    expect(region?.querySelector("table")).toBeTruthy(); // the scrolling table can be reached and scrolled from the keyboard
    expect(container.querySelectorAll("summary").length).toBeGreaterThanOrEqual(2);
  });

  it("no click handler on a div or span in the component's source", () => {
    const dir = "components/evidence/committee-board";
    const files = ["components/evidence/CommitteeBoard.tsx", ...readdirSync(dir).map((f) => `${dir}/${f}`)];
    for (const f of files) expect(readFileSync(f, "utf8")).not.toMatch(/<(div|span|td|tr|p|li)\b[^>]*\bon(Click|KeyDown|KeyUp)=/);
  });

  it("has no axe violations, waiting or confirmed", async () => {
    for (const c of [null, true]) {
      const { container } = draw(props("recorded", c), () => {});
      await expectNoAxeViolations(container);
      cleanup();
    }
  });
});
