// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BillScopeLine, FamilyLine, MapStatus, PanelNotices, rankedLine } from "@/components/workspace/Notices";
import { WordingProvider } from "@/lib/plain/wording-context";
import { Workspace } from "@/components/workspace/Workspace";
import { EXAMPLES } from "@/lib/examples";
import { evidence } from "@/lib/openui/library";
import { createLibrary } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { channelOf, type Notice } from "@/lib/workspace/investigation";
import { encodeEvent, type StreamEvent } from "@/lib/stream/events";
import { RecordProvider } from "@/lib/records/record-context";
import { installReactFlowShims } from "../components/rf-shims";
import { expectNoAxeViolations } from "../components/evidence/helpers";

beforeAll(installReactFlowShims);
afterEach(cleanup);

const notice = (event: StreamEvent): Notice => ({ channel: channelOf(event), event });
const MAP = 'root = MapCanvas([n1, n2], [])\nn1 = MapNode("registrant:76855", "lobbying_firm", "DLA PIPER LLP (US)", null, "tentative")\nn2 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")';

const renderPanel = (events: StreamEvent[], onRetry = vi.fn()) =>
  render(
    <RecordProvider value={{ recordFor: () => null, onRetry }}>
      <PanelNotices notices={events.map(notice)} subject="INVARIANT LLC" />
    </RecordProvider>,
  );

describe("a bill question says which Congress it shows (the owner's S. 1367 bug)", () => {
  const SCOPE: StreamEvent = {
    type: "bill_scope",
    text: "Showing S. 1367 from the current Congress (2025-2026). Bill numbers start over every two years.",
    other: { label: "Search S. 1367 from 2023-2024 instead", question: "Who lobbied on S. 1367 in the 118th Congress?" },
  };
  it("shows the words at the top of the panel, with a link that puts the other Congress's question in the box", async () => {
    const { container } = render(<BillScopeLine notices={[notice(SCOPE)]} />);
    expect(screen.getByText(SCOPE.text)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Search S. 1367 from 2023-2024 instead" });
    expect(link.getAttribute("href")).toBe(`/?q=${encodeURIComponent("Who lobbied on S. 1367 in the 118th Congress?")}`);
    expect(channelOf(SCOPE)).toBe("map");
    await expectNoAxeViolations(container);
  });
  it("is not a panel notice and is not counted as a dropped part", () => {
    const { container } = renderPanel([SCOPE]);
    expect(container.textContent).toBe("");
    render(<MapStatus map={MAP} notices={[notice(SCOPE)]} />);
    expect(screen.queryByText(/not shown/)).toBeNull();
    expect(screen.queryByText(SCOPE.text)).toBeNull();
  });
});

// Job C (2026-12-17): a map the server drew from the records because the model could not answer says so on the map's line.
describe("a map drawn from the records without the model", () => {
  it("is tagged on the map's status line, with how many filers and clients were left off", () => {
    const e = { type: "records_map", drawn: 13, notDrawn: 172 } as const;
    expect(channelOf(e)).toBe("map");
    render(<MapStatus map={MAP} notices={[notice(e)]} />);
    expect(screen.getByText("Drawn from the records alone, without the model")).toBeTruthy();
    expect(screen.getByText("172 filers and clients on the forms read not drawn")).toBeTruthy();
  });
  it("says nothing of it on a model's map", () => {
    render(<MapStatus map={MAP} notices={[]} />);
    expect(screen.queryByText(/without the model/)).toBeNull();
  });
});

// Rulings 1 and 2 (2026-12-18, decision 038): a bill question's boxes are its client records ranked by forms naming the bill and a
// title in one activity, then by forms naming it, and the map's line says exactly that, in either voice.
describe("the client records drawn for a bill, ranked by forms", () => {
  const bill = { label: "H.R. 4346", title: "CHIPS and Science Act" };
  const e = { type: "ranked", shown: 9, of: 9, others: 306, order: [], bill } as const;
  it("goes on the map's line in the official wording, in place of the filers-and-clients count", () => {
    expect(channelOf(e)).toBe("map");
    render(<MapStatus map={MAP} notices={[notice({ type: "records_map", drawn: 13, notDrawn: 306 }), notice(e)]} />);
    expect(screen.getByText("The 9 client records, ranked by name family (client records whose names match once case, punctuation and endings such as Inc are set aside), each family by its combined filings that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by all filings naming H.R. 4346; 306 other client records not drawn")).toBeTruthy();
    expect(screen.queryByText(/filers and clients on the forms read/)).toBeNull();
  });
  it("and in plain words", () => {
    render(<WordingProvider value={{ plain: true, bill: false }}><MapStatus map={MAP} notices={[notice(e)]} /></WordingProvider>);
    // Concern 9 (decision 039): Everyone never reads "organizations" for client records that may be one company.
    expect(screen.getByText("The 9 companies and groups on the forms (the same company can appear more than once), ranked in groups of similar names (names that match once case, punctuation and endings such as Inc are set aside), each group by its combined forms that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by every form naming H.R. 4346; 306 others not drawn")).toBeTruthy();
  });
  it("plain words never call the drawn records organizations; official wording keeps client records", () => {
    for (const r of [{ shown: 1, of: 1, others: 0 }, { shown: 12, of: 12, others: 303 }, { shown: 4, of: 12, others: 1 }]) {
      expect(rankedLine({ ...r, bill }, true)).not.toMatch(/organi[sz]ation/i);
      expect(rankedLine({ ...r, bill }, true)).toMatch(/the same company can appear more than once/);
      expect(rankedLine({ ...r, bill }, false)).toMatch(/client records?/);
    }
    expect(rankedLine({ shown: 1, of: 1, others: 0, bill }, true)).toMatch(/^The 1 company or group on the forms \(the same company can appear more than once\)/);
  });
  it("a model that drew part of the ranked set: says which part, never 'the top 4' (live CHIPS run, 2026-12-18)", () => {
    render(<WordingProvider value={{ plain: true, bill: false }}><MapStatus map={MAP} notices={[notice({ type: "ranked", shown: 4, of: 12, others: 311 })]} /></WordingProvider>);
    expect(screen.getByText("4 of the 12 companies and groups on the forms (the same company can appear more than once), ranked in groups of similar names (names that match once case, punctuation and endings such as Inc are set aside), each group by its combined forms that name this bill and one of its titles in the same activity, then by every form naming it; 311 others not drawn")).toBeTruthy();
  });
  // Fix round 1: a map drawn from a count lda.gov was too busy to finish says its numbers are of the filings it answered only.
  it("a partial count: says the filings are the ones lda.gov answered and the list may be longer; a complete one is unchanged", () => {
    const r = { shown: 4, of: 12, others: 3, bill };
    expect(rankedLine(r, false)).toBe("4 of the 12 client records, ranked by name family (client records whose names match once case, punctuation and endings such as Inc are set aside), each family by its combined filings that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by all filings naming H.R. 4346; 3 other client records not drawn");
    expect(rankedLine({ ...r, partial: true }, false)).toBe("4 of the 12 client records in the filings lda.gov answered, ranked by name family (client records whose names match once case, punctuation and endings such as Inc are set aside), each family by its combined filings that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by all filings naming H.R. 4346; 3 other client records not drawn; lda.gov was busy, so there may be more filings than these");
    expect(rankedLine({ ...r, partial: true }, true)).toBe("4 of the 12 companies and groups on the forms lda.gov answered (the same company can appear more than once), ranked in groups of similar names (names that match once case, punctuation and endings such as Inc are set aside), each group by its combined forms that name H.R. 4346 and one of its titles, such as the CHIPS and Science Act, in the same activity, then by every form naming H.R. 4346; 3 others not drawn; lda.gov was busy, so the list may be longer");
    expect(rankedLine({ shown: 1, of: 1, others: 0, bill, partial: true }, false)).toMatch(/^The 1 client record in the filings lda\.gov answered, /);
    for (const plain of [true, false]) expect(rankedLine({ ...r, partial: true }, plain)).not.toMatch(/\b(most|top|important|for|against|total|all of)\b/i);
  });
  it("a partial ranked event reaches the map's line", () => {
    render(<WordingProvider value={{ plain: false, bill: false }}><MapStatus map={MAP} notices={[notice({ type: "ranked", shown: 1, of: 1, others: 0, partial: true })]} /></WordingProvider>);
    expect(screen.getByText(/in the filings lda\.gov answered.*lda\.gov was busy, so there may be more filings than these$/)).toBeTruthy();
  });
  it("never says the most, the top, important, for or against", () => {
    for (const plain of [true, false]) expect(rankedLine({ shown: 4, of: 12, others: 1, bill }, plain)).not.toMatch(/\b(most|top|important|for|against)\b/i);
  });
});

describe("the map line says how many nodes are on screen (task 24b)", () => {
  it("says 'N of M shown' when the canvas draws fewer nodes than the map holds", () => {
    render(<MapStatus map={MAP} notices={[]} shown={1} />);
    expect(screen.getByText("Map · 1 of 2 nodes shown · 0 leads")).toBeTruthy();
  });
  it("says only the total when every node is drawn", () => {
    render(<MapStatus map={MAP} notices={[]} shown={2} />);
    expect(screen.getByText("Map · 2 nodes · 0 leads")).toBeTruthy();
  });
});

// Every StreamEvent but statements and done is shown or counted; the switches behind them are exhaustive (a `never` check).
describe("every event the server can send is shown or counted (ruling 4)", () => {
  it("link_dropped adds to the 'lines not drawn' count", () => {
    const drop: StreamEvent = { type: "link_dropped", from: "a", to: "b", recordRef: "lda:x", reason: "record_not_on_file" };
    render(<MapStatus map={MAP} notices={[notice(drop), notice(drop)]} />);
    expect(screen.getByText("2 lines not drawn: no matching filing")).toBeTruthy();
    expect(screen.getByText("Map · 2 nodes · 0 leads")).toBeTruthy();
  });

  it("node_capped and dropped statements with no component are counted on the map line", () => {
    render(
      <MapStatus
        map=""
        notices={[notice({ type: "node_capped", nodeId: "lobbyist:1" }), notice({ type: "statement_dropped", name: "prose", reason: "prose" }), notice({ type: "statement_dropped", name: "p", reason: "panel_on_tap" })]}
      />,
    );
    expect(screen.getByText(/1 box not drawn: over the limit for one answer/)).toBeTruthy();
    expect(screen.getByText(/2 parts of the reply not shown/)).toBeTruthy();
  });

  it("a dropped item with a component says 'Could not show this item' and names it, never blank", () => {
    renderPanel([
      { type: "statement_dropped", name: "f1", reason: "invalid_props", component: "FilingCard" },
      { type: "statement_dropped", name: "f2", reason: "invalid_props", component: "FilingCard" },
      { type: "statement_dropped", name: "f2", reason: "invalid_props", component: "FilingCard" }, // the same statement twice counts once
      { type: "statement_dropped", name: "lead", reason: "unknown_lead", component: "LeadCard" },
    ]);
    expect(screen.getByText("Could not show 2 items (FilingCard)")).toBeTruthy();
    expect(screen.getByText("Could not show this item (LeadCard)")).toBeTruthy();
  });

  it("could_not_check renders CouldNotCheck with a working Retry", () => {
    const onRetry = vi.fn();
    renderPanel([{ type: "could_not_check", source: "lda", retryAfterSec: 30 }], onRetry);
    expect(screen.getByText("The Senate's lobbying database (lda.gov) didn't answer.")).toBeTruthy();
    screen.getByRole("button", { name: "Try again" }).click();
    expect(onRetry).toHaveBeenCalledWith("lda");
  });

  it("no_records renders NoRecords, never could-not-check", () => {
    renderPanel([{ type: "no_records", source: "lda" }]);
    expect(screen.getByText("No records found")).toBeTruthy();
    expect(screen.queryByText(/Could not check/)).toBeNull();
  });

  it("limit shows the Task 16 message as written", () => {
    renderPanel([{ type: "limit", reason: "person_cap", message: "You've used today's free answers. They reset at midnight Eastern." }]);
    expect(screen.getByText("You've used today's free answers. They reset at midnight Eastern.")).toBeTruthy();
  });

  it("reply_cut_off, repaired and error each say so in plain words", () => {
    renderPanel([{ type: "reply_cut_off", reason: "length" }, { type: "repaired" }, { type: "error", message: "The tap could not be completed. Try again." }]);
    expect(screen.getByText(/The reply was cut short/)).toBeTruthy();
    expect(screen.getByText(/repaired once/)).toBeTruthy();
    expect(screen.getByText("The tap could not be completed. Try again.")).toBeTruthy();
  });
});

describe("Try again (T30a, the two bugs parked from Task 29)", () => {
  const err = (message: string, retry: string): Notice => ({ channel: "panel", event: { type: "error", message }, retry });
  it("each error's Try again sends its own request, even when the same words came twice from other requests", () => {
    const onRetry = vi.fn();
    render(
      <RecordProvider value={{ recordFor: () => null, onRetry }}>
        <PanelNotices notices={[err("Panel failed.", "error:panel"), err("Tap failed.", "error:tap"), err("Panel failed.", "error:panel")]} subject="X" />
      </RecordProvider>,
    );
    const alerts = screen.getAllByRole("alert");
    expect(alerts.map((a) => a.textContent)).toEqual(["Panel failed.Try again", "Tap failed.Try again"]);
    fireEvent.click(alerts[0]!.querySelector("button")!);
    fireEvent.click(alerts[1]!.querySelector("button")!);
    expect(onRetry.mock.calls).toEqual([["error:panel"], ["error:tap"]]);
  });
  it("an error while a box is open names that box (Task 30b, e); with no box open it says only its own words", () => {
    const { unmount } = render(
      <RecordProvider value={{ recordFor: () => null, onRetry: () => {} }}>
        <PanelNotices notices={[err("The tap could not be completed. Try again.", "error:tap")]} subject="INTEL CORPORATION" box="INTEL CORPORATION" />
      </RecordProvider>,
    );
    expect(screen.getByRole("alert").querySelector("p")?.textContent).toBe("The panel for INTEL CORPORATION did not finish. The tap could not be completed. Try again.");
    unmount();
    renderPanel([{ type: "error", message: "The answer could not be completed. Try again." }]);
    expect(screen.getByRole("alert").querySelector("p")?.textContent).toBe("The answer could not be completed. Try again.");
  });
  it("an error with no request behind it has no Try again", () => {
    renderPanel([{ type: "error", message: "No request." }]);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("invalid component props (ruling 5e)", () => {
  it("a component that throws while drawing shows 'Could not show this item' in its place", () => {
    const Boom = (): never => {
      throw new Error("bad props");
    };
    const spec = evidence({ name: "Boom", description: "throws", props: z.object({ x: z.string() }) as never }, Boom as never);
    const lib = createLibrary({ components: [spec], root: "Boom" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Renderer response={'root = Boom("y")'} library={lib} />);
    expect(screen.getByText("Could not show this item (Boom)")).toBeTruthy();
  });
});

describe("the workspace", () => {
  it("starts empty with the ask box, the person switch and the legend; no sample names", () => {
    const { container } = render(<Workspace />);
    expect(screen.getByRole("heading", { level: 1, name: "Second Source" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: /Ask a question/ })).toBeTruthy();
    const who = screen.getByRole("combobox", { name: "Viewing as" }) as HTMLSelectElement;
    expect([...who.options].map((o) => o.value)).toEqual(["everyone", "reporter", "broadcast"]); // Everyone first and chosen; the unbuilt three are hidden (Task 31)
    expect(who.value).toBe("everyone");
    // T30a: an empty map says nothing about counts; the box shows a real question to start from
    expect(screen.queryByText(/0 nodes/)).toBeNull();
    expect((screen.getByRole("textbox", { name: /Ask a question/ }) as HTMLInputElement).placeholder).toBe("Try: Who lobbied on the NO FAKES Act (S. 1367)?");
    expect(container.textContent).not.toMatch(/Acme|Sen\. Example|J\. Sample/);
  });

  it("offers the beginner walkthrough before anything is asked (Task 32a)", () => {
    render(<Workspace />);
    expect(screen.getByText("New to this?")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Show me how lobbying works" }).getAttribute("href")).toBe("/learn");
  });

  it("draws no map key on the home screen: there is no map yet, and the key sat on top of the example cards", () => {
    render(<Workspace />);
    expect(screen.getByText("New to this?")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Legend" })).toBeNull();
  });

  it("offers saved examples that open a saved copy, never a new search (Task 27)", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace />);
    const list = screen.getByRole("list", { name: "Or open a saved example" });
    const links = within(list).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(EXAMPLES.map((e) => `/s/${e.shareId}`));
    for (const e of EXAMPLES) {
      expect(within(list).getByText(e.question)).toBeTruthy();
      expect(within(list).getByText(e.shows)).toBeTruthy();
    }
    expect(within(list).getAllByText("Saved Dec 17, 2026")).toHaveLength(2); // the lobbying copies
    expect(within(list).getAllByText("Saved Dec 19, 2026")).toHaveLength(1); // the committee board (Task 10)
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the walkthrough's last screen lands here with its question typed, not asked (Task 32a)", () => {
    window.history.replaceState(null, "", "/?q=Who%20lobbied%20on%20S.%201367%3F");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace />);
    expect((screen.getByRole("textbox", { name: /Ask a question/ }) as HTMLInputElement).value).toBe("Who lobbied on S. 1367?");
    expect(fetchMock).not.toHaveBeenCalled(); // a live answer costs money: the person presses Submit
    window.history.replaceState(null, "", "/");
    vi.unstubAllGlobals();
  });

  it("has no axe violations when empty", async () => {
    const { container } = render(<Workspace />);
    await expectNoAxeViolations(container);
  });
});

describe("switching the person (finding 4)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Show the code opens a drawer beside the map with the statements that reached the browser (task 24b)", async () => {
    const events: StreamEvent[] = [
      { type: "statements", target: "map", text: 'n1 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")\n' },
      { type: "statements", target: "panel", text: 'root = Panel("Asked as reporter", [t])\nt = TierChip("ground_truth")\n' },
      { type: "done" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    const { container } = render(<Workspace />);
    const toggle = screen.getByRole("button", { name: "Show the code" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("On the record")).toBeTruthy());
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const drawer = screen.getByRole("region", { name: "The code" });
    expect(drawer.textContent).toContain("Only statements that reached the browser after the server's checks.");
    expect(drawer.textContent).toContain('n1 = MapNode("client:70592"');
    expect(drawer.textContent).toContain('root = Panel("Asked as reporter", [t])');
    expect(screen.getByRole("region", { name: "Map" })).toBeTruthy(); // the map stays on screen beside it
    await expectNoAxeViolations(container);
    fireEvent.click(toggle);
    expect(screen.queryByRole("region", { name: "The code" })).toBeNull();
  });

  it("each code line lights the piece it drew on hover or keyboard focus, and Enter brings it into view (streaming wave)", async () => {
    const events: StreamEvent[] = [
      { type: "statements", target: "map", text: 'n1 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")\n' },
      { type: "statements", target: "panel", text: 'root = Panel("Asked as reporter", [t])\n' },
      { type: "statements", target: "panel", text: 't = TierChip("ground_truth")\n' },
      { type: "done" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    const { container } = render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("On the record")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Show the code" }));
    const drawer = screen.getByRole("region", { name: "The code" });
    const chip = container.querySelector('[data-openui-source="t"]') as HTMLElement;
    expect(chip.textContent).toContain("On the record");
    const line = within(drawer).getByRole("button", { name: /t = TierChip/ });
    fireEvent.mouseEnter(line);
    expect(chip.hasAttribute("data-code-highlight")).toBe(true);
    fireEvent.mouseLeave(line);
    expect(container.querySelector("[data-code-highlight]")).toBeNull();
    const box = within(drawer).getByRole("button", { name: /n1 = MapNode/ });
    fireEvent.focus(box);
    const lit = container.querySelector('[data-node-id="client:70592"]') as HTMLElement;
    expect(lit.hasAttribute("data-code-highlight")).toBe(true);
    const into = vi.fn();
    lit.scrollIntoView = into;
    fireEvent.click(box); // a button: Enter and Space press it
    expect(into).toHaveBeenCalled();
    fireEvent.blur(box);
    expect(container.querySelector("[data-code-highlight]")).toBeNull();
  });

  it("a stream that fails midway keeps what was drawn, says so, and offers Try again; the status line goes (streaming wave)", async () => {
    const enc = new TextEncoder();
    const sent: StreamEvent[] = [
      { type: "activity", atMs: 10, id: "card:count", step: "count_bill", state: "running", source: "lda", detail: "S. 1367" },
      { type: "statements", target: "panel", text: 'root = Panel("Who lobbied on S. 1367?", [t])\n', by: "app" },
      { type: "statements", target: "panel", text: 't = TierChip("ground_truth")\n', by: "app" },
      { type: "statements", target: "map", text: 'n1 = MapNode("client:70592", "organization", "FANUC AMERICA CORPORATION", null, "tentative")\n' },
    ];
    let pull = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (pull === 0) c.enqueue(enc.encode(sent.map(encodeEvent).join("")));
        else c.error(new TypeError("network"));
        pull += 1;
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    const { container } = render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on S. 1367?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/could not reach second source/i));
    expect(screen.getByText("On the record")).toBeTruthy();
    expect(container.querySelector('[data-node-id="client:70592"]')).toBeTruthy();
    expect(within(screen.getByRole("alert")).getByRole("button", { name: /try again/i })).toBeTruthy();
    expect(screen.queryByTestId("live-status")).toBeNull();
  });

  it("keeps drawing the panel with the library it was asked for, and says the switch applies to the next box", async () => {
    const events: StreamEvent[] = [
      { type: "statements", target: "panel", text: 'root = Panel("Asked as reporter", [t])\nt = TierChip("ground_truth")\n' },
      { type: "done" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("On the record")).toBeTruthy()); // TierChip is in the reporter library only
    expect(screen.queryByText(/applies to the next box/)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "broadcast" } });
    expect(screen.getByText("On the record")).toBeTruthy();
    expect(screen.getByText("This panel was built for Everyone. Broadcast applies to the next box you pick.")).toBeTruthy();
  });

  it("Everyone sees plain words, with the official wording one click away (Task 31)", async () => {
    const events: StreamEvent[] = [
      { type: "statements", target: "panel", text: 'root = Panel("ANTHROPIC", [t], "Organization")\nt = StatTile(4, "filings", "Filings in these records", null, null, "Q3 2026")\n' },
      { type: "done" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("Government forms in these records")).toBeTruthy());
    expect(screen.getByText("Company or group")).toBeTruthy();
    expect(screen.getByText("July–September 2026")).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Show official wording" });
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByText("Filings in these records")).toBeTruthy();
    expect(screen.getByText("Organization")).toBeTruthy();
    expect(screen.getByText("Q3 2026")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show official wording" }).getAttribute("aria-pressed")).toBe("true");
    // T30a: the code-written summary is Everyone's sentence and does not switch; the toggle says so while it is on
    const note = "Labels and figures now use the forms' own terms. The summary sentence stays in plain words.";
    expect(screen.getByText(note)).toBeTruthy();
    expect(document.getElementById(toggle.getAttribute("aria-describedby") ?? "")?.textContent).toBe(note);
    fireEvent.click(toggle);
    expect(screen.queryByText(note)).toBeNull();
  });

  it("Reporter's panel draws the official wording and offers no toggle", async () => {
    const events: StreamEvent[] = [
      { type: "statements", target: "panel", text: 'root = Panel("ANTHROPIC", [t], "Organization")\nt = StatTile(4, "filings", "Filings in these records")\n' },
      { type: "done" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } })));
    render(<Workspace />);
    fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "reporter" } });
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("Filings in these records")).toBeTruthy());
    expect(screen.getByText("Organization")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show official wording" })).toBeNull();
  });

  it("a model-written Query in the panel calls no tool: each /api/tools call spends a guest reply (I2)", async () => {
    const events: StreamEvent[] = [
      {
        type: "statements",
        target: "panel",
        text: 'root = Panel("Asked as reporter", [t, x])\nt = TierChip("ground_truth")\nq = Query("get_filing", {ref: "lda:2280fc65-a4cc-4736-9acb-dc61c127742a"}, {title: "none yet"})\nx = TextBlock(q.title)\n',
      },
      { type: "done" },
    ];
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => new Response(events.map(encodeEvent).join(""), { status: 200, headers: { "x-investigation-id": "6b1d2a40-5e1f-4c2a-9d0e-7f3a8b9c0d11" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<Workspace />);
    fireEvent.change(screen.getByRole("textbox", { name: /Ask a question/ }), { target: { value: "Who lobbied on AI?" } });
    fireEvent.submit(screen.getByRole("textbox", { name: /Ask a question/ }).closest("form") as HTMLFormElement);
    await waitFor(() => expect(screen.getByText("On the record")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50)); // let any query the renderer starts reach fetch
    expect(fetchMock.mock.calls.map(([url]) => String(url)).filter((u) => u.includes("/api/tools"))).toEqual([]);
  });
});

// Ruling 7 (decision 039): a family's sum is shown only with its label, in the panel of an opened box of that family.
describe("the family line in the panel", () => {
  // Test records only (never shown in the app).
  const FAM = [
    'n1 = MapNode("client:1", "organization", "ACME CORPORATION", null, "tentative", null, 1, 7, 4, 0)',
    'n2 = MapNode("client:2", "organization", "XYZ INC", null, "tentative", null, 2, 3, 1, 0)',
  ].join("\n");
  it("says the forms across the family's records, in official and plain words, and nothing for a record with no similar names", () => {
    const { unmount } = render(<FamilyLine map={FAM} nodeId="client:1" />);
    expect(screen.getByTestId("family-line").textContent).toBe("7 filings across 4 client records with similar names. Each client record is its own box; no shared ID shows they are one organization.");
    unmount();
    render(<WordingProvider value={{ plain: true, bill: false }}><FamilyLine map={FAM} nodeId="client:1" /></WordingProvider>);
    expect(screen.getByTestId("family-line").textContent).toBe("7 forms across 4 records with similar names. Each record is its own box; the forms do not show they are one company.");
    cleanup();
    render(<FamilyLine map={FAM} nodeId="client:2" />);
    expect(screen.queryByTestId("family-line")).toBeNull();
  });
});
