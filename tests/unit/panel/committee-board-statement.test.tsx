// @vitest-environment jsdom
// The committee board as the server writes it: `committee_board = CommitteeBoard(...)`, read back through the same parser and
// drawn by the same Renderer as everything else. A CommitteeBoard the model writes is dropped (lib/ask/leads.ts). Props are the
// real builder's on the real recordings (tests/unit/money/recorded.ts).
import { readFileSync, writeFileSync } from "node:fs";
import { createParser } from "@openuidev/lang-core";
import { Renderer } from "@openuidev/react-lang";
import { cleanup, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { vetPanelStatement } from "@/lib/ask/leads";
import { replyErrors } from "@/lib/ask/validate";
import type { Db } from "@/lib/db/client";
import { committeeBoard } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney } from "@/lib/money/committee-money";
import { companyBySlug, type ConfirmedCompany } from "@/lib/money/companies";
import type { PacEvidence } from "@/lib/money/pac-evidence";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { libraryForCheck, libraryForPrompt } from "@/lib/openui/prompt-library";
import { libraryFor } from "@/lib/openui/persons";
import { committeeBoardStatement } from "@/lib/panel/statements";
import { resetHttpState } from "@/lib/sources/http";
import { deps, FOUR, Q, recordedEvidence } from "../money/recorded";

const company = companyBySlug("anthropic") as ConfirmedCompany;
let money: CommitteeMoney;
let evidence: PacEvidence;
beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  // The spellings the company is set up with: only asked spellings count (filedUnder, decision 066), and the recordings hold all three.
  money = await committeeMoney({ ...Q, company: { ...Q.company, employerSpellings: company.employerSpellings } }, deps(FOUR));
  evidence = (await recordedEvidence(company))!;
});
afterAll(() => vi.unstubAllEnvs());
afterEach(cleanup);

const board = (confirmed: boolean | null, plain = false): CommitteeBoardProps => committeeBoard({ money, company, pac: { evidence, confirmed }, plain });
const withRoot = (statement: string) => `root = Panel("Senate Banking", [committee_board], "Committee")\n${statement}`;

describe("committeeBoardStatement", () => {
  it("writes committee_board = CommitteeBoard(...) that parses with no error and reads back to the same props, every state and wording", () => {
    for (const c of [null, true, false]) for (const plain of [false, true]) {
      const p = board(c, plain);
      const text = committeeBoardStatement(p);
      expect(text.startsWith("committee_board = CommitteeBoard(")).toBe(true);
      const parsed = createParser(libraryForCheck("reporter", "panel").toJSONSchema(), "Panel").parse(withRoot(text));
      expect(parsed.meta.errors.filter((e) => e.severity !== "warning")).toEqual([]);
      expect(replyErrors("panel", plain ? "everyone" : "reporter", withRoot(text))).toEqual([]);
      const el = JSON.parse(JSON.stringify(parsed)) as { root: { props: { children: { typeName: string; props: unknown }[] } } };
      const node = el.root.props.children[0]!;
      expect(node.typeName).toBe("CommitteeBoard");
      expect(node.props).toEqual(p);
    }
  });

  it("refuses props that do not fit the schema", () => {
    expect(() => committeeBoardStatement({ ...board(true), rows: [{ bioguideId: "nope" }] } as unknown as CommitteeBoardProps)).toThrow();
  });

  it("is drawn by the person's Renderer: the table, the figures and their filing links", () => {
    const p = board(true);
    const { container, getByRole } = render(<Renderer response={withRoot(committeeBoardStatement(p))} library={libraryFor("reporter")} />);
    expect(container.textContent).not.toContain("Could not show this item");
    expect(getByRole("table")).toBeTruthy();
    expect(container.querySelectorAll("tbody tr").length).toBe(p.rows.length);
    const w = p.rows.find((r) => r.bioguideId === "W000805")!.employees;
    if (w.kind !== "figure") throw new Error("expected a figure");
    for (const s of w.sourceRefs) expect(container.querySelector(`a[href="${s.url}"]`)).toBeTruthy();
  });

  it("the broadcast library draws it too", () => {
    const { container } = render(<Renderer response={withRoot(committeeBoardStatement(board(null)))} library={libraryFor("broadcast")} />);
    expect(container.querySelector("table")).toBeTruthy();
  });

  it("is never offered to the model: no prompt library lists it", () => {
    for (const scope of ["full", "panel", "map"] as const) expect(JSON.stringify(libraryForPrompt("reporter", scope).toJSONSchema())).not.toContain("CommitteeBoard");
  });
});

describe("a CommitteeBoard the model writes", () => {
  const db = {} as Db;
  it("is dropped, alone or inside a Section; the server's own statement passes", async () => {
    const mine = 'committee_board = CommitteeBoard({code: "SSBK", name: "X"}, {slug: "anthropic", label: "Anthropic"})';
    expect(await vetPanelStatement(db, mine, new Set())).toEqual({ type: "statement_dropped", name: "committee_board", reason: "model_wrote_figure", component: "CommitteeBoard" });
    expect(await vetPanelStatement(db, `x = Section("S", "", [${mine.slice("committee_board = ".length)}])`, new Set())).toMatchObject({ type: "statement_dropped", component: "CommitteeBoard" });
    const server = committeeBoardStatement(board(true));
    expect(await vetPanelStatement(db, server.trimEnd(), new Set(), new Map([["committee_board", server]]))).toEqual({ type: "statements", target: "panel", text: server });
  });
});

/** The stream the e2e check serves (tests/e2e/committee-board.spec.ts): the server's panel statements, as a first answer's are sent.
 *  No map statement: the server-drawn map is Task 7's. */
const FIXTURE = "tests/fixtures/streams/committee-board-ssbk.ndjson";
const QUESTION = "Which Senate Banking members appear in Anthropic's money records?";
const streamOf = (p: CommitteeBoardProps): string =>
  [
    { type: "statements", target: "panel", text: committeeBoardStatement(p), by: "app" },
    { type: "statements", target: "panel", text: `panel = Panel(${JSON.stringify(QUESTION)}, [committee_board], "Committee")\n`, by: "app" },
    { type: "done", timings: { firstStatementsMs: 0, totalMs: 0 } },
  ].map((e) => JSON.stringify(e)).join("\n") + "\n";

describe("the e2e stream fixture", () => {
  it("is the server's statement built from the recordings (WRITE_FIXTURES=1 rewrites it)", () => {
    const want = streamOf(board(true));
    if (process.env.WRITE_FIXTURES === "1") writeFileSync(FIXTURE, want);
    expect(readFileSync(FIXTURE, "utf8")).toBe(want);
  });
});
