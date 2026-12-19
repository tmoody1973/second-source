// @vitest-environment jsdom
// The reporter's "show me who lobbied for the CHIPS acts" (2026-12-17): a question that names an act is resolved to real bills
// before anything is asked, and the person picks one. The pick asks about that bill in its own Congress, "lobbied on".
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Workspace } from "@/components/workspace/Workspace";
import type { BillSearch } from "@/lib/bills/search";
import { encodeEvent } from "@/lib/stream/events";
import { installReactFlowShims } from "../components/rf-shims";
import { expectNoAxeViolations } from "../components/evidence/helpers";

beforeAll(installReactFlowShims);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// Real records (GovInfo BILLSTATUS, loaded 2026-12-17).
const CHIPS: BillSearch = {
  status: "ok", phrase: "the chips acts", words: ["chips"],
  bills: [
    { id: "hr4346-117", congress: 117, type: "hr", number: 4346, label: "H.R. 4346", title: "Chips and Science Act", matchedTitle: "CHIPS Act of 2022", match: "exact", law: "Public Law 117-167", latest: { date: "2022-08-09", text: "Became Public Law No: 117-167." }, sponsor: "Rep. Ryan, Tim [D-OH-13]", url: "https://www.congress.gov/bill/117th-congress/house-bill/4346", related: [] },
    { id: "s2228-118", congress: 118, type: "s", number: 2228, label: "S. 2228", title: "Building Chips in America Act of 2023", matchedTitle: null, match: "all_words", law: "Public Law 118-105", latest: null, sponsor: null, url: "https://www.congress.gov/bill/118th-congress/senate-bill/2228", related: [] },
  ],
};

function stub(resolve: () => Response) {
  const asked: string[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/bills/resolve") return resolve();
    asked.push((JSON.parse(String(init?.body)) as { question: string }).question);
    return new Response(encodeEvent({ type: "done" }), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { asked, fetchMock };
}
const askBox = () => screen.getByRole("textbox", { name: /Ask a question/ });
const submit = (q: string) => {
  fireEvent.change(askBox(), { target: { value: q } });
  fireEvent.submit(askBox().closest("form") as HTMLFormElement);
};

describe("a question that names an act (the CHIPS question)", () => {
  it("shows real bills from every loaded Congress, asks nothing until one is picked, then asks about it in its own Congress", async () => {
    const { asked, fetchMock } = stub(() => new Response(JSON.stringify(CHIPS)));
    const { container } = render(<Workspace />);
    submit("show me who lobbied for the chips acts");
    const picker = await screen.findByRole("region", { name: "Pick a bill" });
    await waitFor(() => expect(within(picker).getByRole("heading", { name: "Did you mean one of these?" })).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith("/api/bills/resolve", expect.objectContaining({ body: JSON.stringify({ phrase: "the chips acts" }) }));
    expect(asked).toEqual([]); // nothing asked, no model call, even for an exact match of an enacted law
    expect(picker.textContent).toContain("H.R. 4346 · 117th Congress (2021 to 2022)");
    expect(picker.textContent).toContain("Public Law 117-167");
    expect(picker.textContent).toContain("CHIPS Act of 2022");
    expect(within(picker).getByRole("link", { name: "Read H.R. 4346 (117th) on Congress.gov" }).getAttribute("href")).toBe(CHIPS.status === "ok" ? CHIPS.bills[0]!.url : "");
    await expectNoAxeViolations(container);
    fireEvent.click(within(picker).getByRole("button", { name: "Who lobbied on H.R. 4346, 117th Congress" }));
    await waitFor(() => expect(asked).toEqual(["Who lobbied on H.R. 4346 in the 117th Congress?"]));
    expect(screen.queryByRole("region", { name: "Pick a bill" })).toBeNull();
    expect((askBox() as HTMLTextAreaElement).value).toBe("Who lobbied on H.R. 4346 in the 117th Congress?");
  });

  it("says No bills found when no title holds the words, and can still ask the question as typed", async () => {
    const { asked } = stub(() => new Response(JSON.stringify({ status: "none", phrase: "the unicorn parking act", words: ["unicorn", "parking"], missing: ["unicorn"] })));
    render(<Workspace />);
    submit("who lobbied on the unicorn parking act");
    await waitFor(() => expect(screen.getByRole("heading", { name: "No bills found" })).toBeTruthy());
    expect(screen.getByRole("region", { name: "Pick a bill" }).textContent).toContain("holds “unicorn”");
    fireEvent.click(screen.getByRole("button", { name: "Ask the question as typed" }));
    await waitFor(() => expect(asked).toEqual(["who lobbied on the unicorn parking act"]));
  });

  it("says could not check when the list does not answer, with Try again; Cancel closes it", async () => {
    let n = 0;
    stub(() => (++n === 1 ? new Response(JSON.stringify({ error: "Could not check. The bill list did not answer just now. Try again in a moment." }), { status: 503 }) : new Response(JSON.stringify(CHIPS))));
    render(<Workspace />);
    submit("CHIPS Act");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/^Could not check/));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Did you mean one of these?" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("region", { name: "Pick a bill" })).toBeNull();
  });

  it("a bill number goes as typed, with no title search", async () => {
    const { asked, fetchMock } = stub(() => new Response("{}"));
    render(<Workspace />);
    submit("Who lobbied on S. 1367?");
    await waitFor(() => expect(asked).toEqual(["Who lobbied on S. 1367?"]));
    expect(fetchMock).not.toHaveBeenCalledWith("/api/bills/resolve", expect.anything());
  });
});

describe("both wordings", () => {
  it("plain words for Everyone, the records' own terms otherwise; a near match never reads as a match", async () => {
    const { ActPicker } = await import("@/components/workspace/ActPicker");
    const near: BillSearch = CHIPS.status === "ok" ? { ...CHIPS, bills: [{ ...CHIPS.bills[0]!, match: "near" }] } : CHIPS;
    const props = { current: 119, onPick: vi.fn(), onAsIs: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() };
    const { rerender } = render(<ActPicker {...props} plain pick={{ kind: "found", question: "q", phrase: "chips", result: CHIPS }} />);
    expect(screen.getByText("Became law: Public Law 117-167")).toBeTruthy();
    expect(screen.getByText(/^Has a title with this name: CHIPS Act of 2022/)).toBeTruthy();
    rerender(<ActPicker {...props} plain={false} pick={{ kind: "found", question: "q", phrase: "chips", result: CHIPS }} />);
    expect(screen.getByText("Public Law 117-167")).toBeTruthy();
    expect(screen.getByText(/^Exact title match: CHIPS Act of 2022/)).toBeTruthy();
    rerender(<ActPicker {...props} plain pick={{ kind: "found", question: "q", phrase: "chips", result: near }} />);
    expect(screen.getByText(/^Near match: a title is spelled close to what you typed, not the same/)).toBeTruthy();
  });

  // Job C (2026-12-17): "CHIPS Act" listed the Consolidated Appropriations Act, 2023 because a title of it says "CHIP".
  it("a word held only in another form says what matched, in one plain line, in both wordings", async () => {
    const { ActPicker } = await import("@/components/workspace/ActPicker");
    const forms: BillSearch = {
      status: "ok", phrase: "CHIPS Act", words: ["chips"],
      bills: [{ id: "hr2617-117", congress: 117, type: "hr", number: 2617, label: "H.R. 2617", title: "Consolidated Appropriations Act, 2023", matchedTitle: "Health Extenders, Improving Access to Medicare, Medicaid, and CHIP, and Strengthening Public Health Act of 2022", match: "word_forms", forms: [{ typed: "chips", found: "CHIP" }], law: "Public Law 117-328", latest: null, sponsor: null, url: "https://www.congress.gov/bill/117th-congress/house-bill/2617", related: [] }],
    };
    const props = { current: 119, onPick: vi.fn(), onAsIs: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() };
    const { rerender } = render(<ActPicker {...props} plain pick={{ kind: "found", question: "q", phrase: "CHIPS Act", result: forms }} />);
    expect(screen.getByText(/^Matched “CHIP”, another form of “chips”, in one of its titles: Health Extenders/)).toBeTruthy();
    expect(screen.queryByText(/Every word you typed/)).toBeNull();
    rerender(<ActPicker {...props} plain={false} pick={{ kind: "found", question: "q", phrase: "CHIPS Act", result: forms }} />);
    expect(screen.getByText(/^Another word form in a title \(“CHIP” for “chips”\): Health Extenders/)).toBeTruthy();
  });

  // Decision 052: a bill found by meaning says so, and never claims what its titles hold; a meaning search that did not answer is
  // said, and never turned into "no bill is close in meaning".
  it("a bill found by meaning says so, in both wordings; the intro says meaning was searched", async () => {
    const { ActPicker } = await import("@/components/workspace/ActPicker");
    const tiktok: BillSearch = {
      status: "ok", phrase: "TikTok ban", words: ["tiktok", "ban"], meaning: "checked",
      bills: [{ id: "hr7521-118", congress: 118, type: "hr", number: 7521, label: "H.R. 7521", title: "Protecting Americans from Foreign Adversary Controlled Applications Act", matchedTitle: null, match: "meaning", law: null, latest: null, sponsor: null, url: "https://www.congress.gov/bill/118th-congress/house-bill/7521", related: [] }],
    };
    const props = { current: 119, onPick: vi.fn(), onAsIs: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn() };
    const { rerender } = render(<ActPicker {...props} plain pick={{ kind: "found", question: "q", phrase: "TikTok ban", result: tiktok }} />);
    expect(screen.getByText(/^Found by meaning: its titles are close to what you typed, not matched word for word/)).toBeTruthy();
    expect(screen.getByText(/or are close to it in meaning/)).toBeTruthy();
    rerender(<ActPicker {...props} plain={false} pick={{ kind: "found", question: "q", phrase: "TikTok ban", result: tiktok }} />);
    expect(screen.getByText(/^Meaning match \(title embedding\), not a title word match/)).toBeTruthy();
  });

  it("when the meaning search did not answer, says only the title words were checked, found or not", async () => {
    const { ActPicker } = await import("@/components/workspace/ActPicker");
    const props = { current: 119, onPick: vi.fn(), onAsIs: vi.fn(), onCancel: vi.fn(), onRetry: vi.fn(), plain: true };
    const found: BillSearch = CHIPS.status === "ok" ? { ...CHIPS, meaning: "unavailable" } : CHIPS;
    const { rerender } = render(<ActPicker {...props} pick={{ kind: "found", question: "q", phrase: "chips", result: found }} />);
    expect(screen.getByText(/The search by meaning did not answer just now, so only the words in bill titles were checked/)).toBeTruthy();
    const none: BillSearch = { status: "none", phrase: "zzqx act", words: ["zzqx"], missing: ["zzqx"], meaning: "unavailable" };
    rerender(<ActPicker {...props} pick={{ kind: "found", question: "q", phrase: "zzqx act", result: none }} />);
    expect(screen.getByText(/The search by meaning did not answer just now/)).toBeTruthy();
    expect(screen.queryByText(/close to it in meaning/)).toBeNull();
    const checked: BillSearch = { ...none, meaning: "checked" };
    rerender(<ActPicker {...props} pick={{ kind: "found", question: "q", phrase: "zzqx act", result: checked }} />);
    expect(screen.getByText(/no bill’s titles are close to it in meaning/)).toBeTruthy();
    expect(screen.queryByText(/did not answer/)).toBeNull();
  });

  it("Escape cancels", async () => {
    const { ActPicker } = await import("@/components/workspace/ActPicker");
    const onCancel = vi.fn();
    render(<ActPicker current={119} onPick={vi.fn()} onAsIs={vi.fn()} onCancel={onCancel} onRetry={vi.fn()} plain={false} pick={{ kind: "found", question: "q", phrase: "chips", result: CHIPS }} />);
    fireEvent.keyDown(screen.getByRole("heading", { name: "Did you mean one of these?" }), { key: "Escape" });
    expect(onCancel).toHaveBeenCalled();
  });
});
