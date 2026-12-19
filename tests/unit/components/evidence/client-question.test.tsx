// @vitest-environment jsdom
// The lobbying client question on the committee board (decision 067), and the not_counted lobbyists cell, from the builder's own
// props on the recordings (tests/unit/money/board-clients.test.ts builds the same board).
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CommitteeBoard } from "@/components/evidence/CommitteeBoard";
import { BoardSessionProvider } from "@/components/evidence/committee-board/session";
import { committeeBoard } from "@/lib/money/board";
import { committeeMoney, type CommitteeMoney } from "@/lib/money/committee-money";
import { resolvedCompany } from "@/lib/money/resolver";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { resetHttpState } from "@/lib/sources/http";
import { byClientName, deps, FOUR } from "../../money/recorded";
import { expectNoAxeViolations } from "./helpers";

let money: CommitteeMoney;
beforeAll(async () => {
  vi.stubEnv("FEC_API_KEY", "test-key-not-real");
  vi.stubEnv("LDA_API_KEY", "test-key-not-real");
  resetHttpState();
  money = await committeeMoney(
    { committeeCode: "SSBK", company: { clientName: "Anthropic", clientNames: ["Anthropic"], employerSpellings: ["ANTHROPIC"] }, since: "2025-01-01" },
    deps({ ...FOUR, lobbyistsOnClientForms: byClientName }),
  );
});
afterEach(cleanup);

const board = (answer: { id: number; name: string }[] | null): CommitteeBoardProps =>
  committeeBoard({ money, company: resolvedCompany("Anthropic", ["ANTHROPIC"]), pac: null, clients: { answer }, plain: false });
const group = () => screen.getByRole("group", { name: "Which lobbying client records count as Anthropic?" });

describe("the client question", () => {
  it("lists each client record unticked with its form count; no lobbyists cell or key line says no records found", async () => {
    const onClientAnswer = vi.fn();
    const { container } = render(<BoardSessionProvider value={{ onClientAnswer }}><CommitteeBoard {...board(null)} /></BoardSessionProvider>);
    const g = group();
    const pbc = within(g).getByRole("checkbox", { name: "ANTHROPIC, PBC" }) as HTMLInputElement;
    expect(pbc.checked).toBe(false);
    expect(within(g).getByRole("checkbox", { name: "AQUIA GROUP ON BEHALF OF ANTHROPIC, PBC" })).toBeTruthy();
    expect(within(g).getByText("1 form on file (lda.gov)")).toBeTruthy();
    const cells = [...container.querySelectorAll('td[data-column="lobbyists"]')].map((td) => td.textContent ?? "");
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) expect(c).toMatch(/^Not counted: lda\.gov lists 2 client records/);
    expect(container.querySelector("dl")?.textContent).toMatch(/Not counted: lda\.gov lists 2 client records/);
    expect(cells.join(" ")).not.toMatch(/No records found/);
    const noMember = screen.getByText("Lobbyists' gifts that matched no member of this committee").closest("div")!;
    expect(noMember.textContent).toMatch(/Counts only the lobbyists already counted/); // employee cells may say it: they are not in question here
    await expectNoAxeViolations(container);
  });

  it("confirm sends the ticked lda.gov client ids; it is disabled with a plain line until one is ticked", () => {
    const onClientAnswer = vi.fn();
    render(<BoardSessionProvider value={{ onClientAnswer }}><CommitteeBoard {...board(null)} /></BoardSessionProvider>);
    const count = screen.getByRole("button", { name: "Count the ticked records" }) as HTMLButtonElement;
    expect(count.disabled).toBe(true);
    expect(screen.getByText("Tick at least one client record, or press None of these.")).toBeTruthy();
    fireEvent.click(within(group()).getByRole("checkbox", { name: "ANTHROPIC, PBC" }));
    fireEvent.click(count);
    expect(onClientAnswer).toHaveBeenCalledWith({ type: "committee_client_answer", committeeCode: "SSBK", clients: [72378] });
  });

  it("none of these sends an empty set", () => {
    const onClientAnswer = vi.fn();
    render(<BoardSessionProvider value={{ onClientAnswer }}><CommitteeBoard {...board(null)} /></BoardSessionProvider>);
    fireEvent.click(screen.getByRole("button", { name: "None of these" }));
    expect(onClientAnswer).toHaveBeenCalledWith({ type: "committee_client_answer", committeeCode: "SSBK", clients: [] });
  });

  it("answered: one line in words, no control", () => {
    render(<BoardSessionProvider value={{ onClientAnswer: vi.fn() }}><CommitteeBoard {...board([])} /></BoardSessionProvider>);
    expect(screen.queryByRole("checkbox", { name: "ANTHROPIC, PBC" })).toBeNull();
    expect(screen.getByText(/A person answered that none of these client records is Anthropic/)).toBeTruthy();
  });

  it("a saved copy shows no dead control: the unanswered state in third person", () => {
    render(<BoardSessionProvider value={{ saved: true }}><CommitteeBoard {...board(null)} /></BoardSessionProvider>);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "None of these" })).toBeNull();
    expect(screen.getByText(/The person who saved this had not answered/)).toBeTruthy();
  });
});
