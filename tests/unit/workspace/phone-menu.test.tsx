// @vitest-environment jsdom
// Phone plan Task 3: the compact phone top bar (components/workspace/TopBar.tsx), its Menu (components/workspace/PhoneMenu.tsx),
// and the share sheet in ShareControl. jsdom cannot measure, so
// sizes are checked by class here and by measurement in tests/e2e/phone-bar.spec.ts. A stubbed navigator.share is not a real
// share sheet: it only shows the code calls it with the link.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneMenu } from "@/components/workspace/PhoneMenu";
import { ShareControl } from "@/components/workspace/ShareControl";
import { TopBar } from "@/components/workspace/TopBar";
import { PHONE_QUERY } from "@/lib/workspace/sheet-snap";

let phone = false;
beforeEach(() => {
  phone = false;
  vi.stubGlobal("matchMedia", (q: string) => ({ media: q, matches: phone && q === PHONE_QUERY, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const noop = () => {};
const bar = (props: Partial<Parameters<typeof TopBar>[0]> = {}) =>
  render(<TopBar onAsk={noop} person="everyone" onPerson={noop} onCode={noop} codeFor="code" share={<button type="button">Share</button>} {...props} />);

describe("PhoneMenu", () => {
  const menu = () =>
    render(
      <>
        <button type="button">Before</button>
        <PhoneMenu>{() => <><button type="button" disabled>Waiting</button><button type="button">First</button><a href="/about">About</a></>}</PhoneMenu>
        <p>Outside</p>
      </>,
    );
  const button = () => screen.getByRole("button", { name: "Menu" });
  const panel = () => document.getElementById(button().getAttribute("aria-controls") ?? "")!;

  it("is one button with aria-expanded, and its panel is hidden until pressed", () => {
    menu();
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(panel()).not.toBeNull();
    expect(panel().hidden).toBe(true);
    expect(button().className).toMatch(/min-h-11/);
    expect(button().className).toMatch(/min-w-11/);
  });

  it("opens, moves focus to the first control that can take it, and keeps a later Tab free (no trap)", () => {
    menu();
    fireEvent.click(button());
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(panel().hidden).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "First" }));
    // The panel follows its button in the page, so Tab order runs button, panel, the rest; nothing listens for Tab.
    expect(button().compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    screen.getByRole("link", { name: "About" }).dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
  });

  it("closes on Escape and gives focus back to the Menu button; the Escape goes no further", () => {
    menu();
    fireEvent.click(button());
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => void screen.getByRole("button", { name: "First" }).dispatchEvent(esc));
    expect(esc.defaultPrevented).toBe(true);
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("Escape on the Menu button itself (after Shift+Tab out of the panel) closes it and keeps focus on the button", () => {
    menu();
    fireEvent.click(button());
    button().focus();
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => void button().dispatchEvent(esc));
    expect(esc.defaultPrevented).toBe(true);
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("Escape on the closed Menu button is left for others (a lit figure on the map)", () => {
    menu();
    button().focus();
    const esc = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => void button().dispatchEvent(esc));
    expect(esc.defaultPrevented).toBe(false);
  });

  it("closes on a tap outside and gives focus back to the Menu button; a tap inside leaves it open", () => {
    menu();
    fireEvent.click(button());
    fireEvent.click(screen.getByRole("button", { name: "First" }));
    expect(panel().hidden).toBe(false);
    fireEvent.click(screen.getByText("Outside"));
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it("a tap outside on a control leaves focus on that control", () => {
    menu();
    fireEvent.click(button());
    const before = screen.getByRole("button", { name: "Before" });
    before.focus();
    fireEvent.click(before);
    expect(panel().hidden).toBe(true);
    expect(document.activeElement).toBe(before);
  });

  it("hands its children a close that hides the panel and returns focus to the Menu button", () => {
    render(<PhoneMenu>{(close) => <button type="button" onClick={close}>Do it</button>}</PhoneMenu>);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Do it" }));
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Menu" }));
  });

  it("fits the screen less 16 px a side, past the safe areas, and scrolls inside itself", () => {
    menu();
    expect(panel().className).toMatch(/left-\[max\(1rem,env\(safe-area-inset-left\)\)\]/);
    expect(panel().className).toMatch(/right-\[max\(1rem,env\(safe-area-inset-right\)\)\]/);
    expect(panel().className).toMatch(/overflow-y-auto/);
    expect(panel().className).toMatch(/z-50/); // over the bottom sheet (z-30)
  });
});

describe("TopBar", () => {
  it("on a phone: the wordmark, one Menu button and the ask box; Share, Show the code, Viewing as and About are in the menu", () => {
    phone = true;
    bar();
    const header = screen.getByRole("banner");
    const menuButton = within(header).getByRole("button", { name: "Menu" });
    const panel = document.getElementById(menuButton.getAttribute("aria-controls") ?? "")!;
    expect(within(header).getByRole("heading", { name: "Second Source" })).toBeTruthy();
    expect(within(header).getByRole("textbox", { name: /Ask a question/ })).toBeTruthy();
    for (const name of ["Share", "Show the code"]) expect(panel.contains(within(header).getByRole("button", { name, hidden: true }))).toBe(true);
    expect(panel.contains(within(header).getByRole("combobox", { name: "Viewing as", hidden: true }))).toBe(true);
    expect(panel.contains(within(header).getByRole("link", { name: "About", hidden: true }))).toBe(true);
    expect(panel.hidden).toBe(true);
    // The ask box is the bar's second row; the Menu button sits on the first, beside the wordmark.
    expect(menuButton.compareDocumentPosition(within(header).getByRole("textbox", { name: /Ask a question/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("on a phone, Show the code does its work and closes the menu", () => {
    phone = true;
    const onCode = vi.fn();
    bar({ onCode });
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Show the code" }));
    expect(onCode).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("at 768 and up: no Menu; the controls sit in the bar as before", () => {
    bar();
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
    for (const name of ["Share", "Show the code"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Viewing as" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "About" })).toBeTruthy();
  });

  it("a saved link on a phone keeps its question and SAVED badge in the bar, and Ask your own question in the menu", () => {
    phone = true;
    bar({ saved: { question: "Who lobbied on S. 1367?", savedOn: "Dec 19, 2026" }, share: undefined });
    const header = screen.getByRole("banner");
    const panel = document.getElementById(within(header).getByRole("button", { name: "Menu" }).getAttribute("aria-controls") ?? "")!;
    const question = within(header).getByText("Who lobbied on S. 1367?");
    const badge = within(header).getByText("Saved Dec 19, 2026");
    expect(panel.contains(question) || panel.contains(badge)).toBe(false);
    expect(panel.contains(within(header).getByRole("link", { name: "Ask your own question", hidden: true }))).toBe(true);
    expect(within(header).queryByRole("textbox")).toBeNull();
  });
});

describe("ShareControl", () => {
  const made = { id: "abc", path: "/s/abc" };
  let writeText: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(made), { status: 200 })));
    writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });
  afterEach(() => {
    delete (navigator as { share?: unknown }).share;
  });
  const makeLink = async () => {
    render(<ShareControl investigationId="inv-1" busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await screen.findByRole("textbox", { name: /Link to this investigation/ });
  };
  const url = `${window.location.origin}/s/abc`;

  it("on a phone with a share sheet: the second press is Share… and calls it with the link, and does not copy", async () => {
    phone = true;
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    await makeLink();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Share…" })));
    expect(share).toHaveBeenCalledWith({ url });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("a share sheet the person closes (AbortError) is left alone: no copy, no message", async () => {
    phone = true;
    Object.defineProperty(navigator, "share", { value: vi.fn(async () => Promise.reject(new DOMException("closed", "AbortError"))), configurable: true });
    await makeLink();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Share…" })));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText(/was copied/)).toBeNull();
  });

  it("a share sheet that fails any other way falls back to copying the link, and says so", async () => {
    phone = true;
    Object.defineProperty(navigator, "share", { value: vi.fn(async () => Promise.reject(new DOMException("no", "NotAllowedError"))), configurable: true });
    await makeLink();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Share…" })));
    expect(writeText).toHaveBeenCalledWith(url);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/link was copied/));
  });

  it("Escape in the share box closes the box and marks the key handled, so the Menu around it stays open", async () => {
    phone = true;
    await makeLink();
    const proceeded = fireEvent.keyDown(screen.getByRole("textbox", { name: /Link to this investigation/ }), { key: "Escape" });
    expect(proceeded).toBe(false); // defaultPrevented: PhoneMenu leaves a handled Escape alone
    expect(screen.queryByRole("region", { name: "Share this investigation" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Share" })); // focus is not lost: the next Escape reaches the Menu
  });

  it("when the share sheet fails and the clipboard fails too, a status line says to copy the link from the box", async () => {
    phone = true;
    Object.defineProperty(navigator, "share", { value: vi.fn(async () => Promise.reject(new DOMException("no", "NotAllowedError"))), configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) }, configurable: true });
    await makeLink();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Share…" })));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Could not copy the link. Select it above and copy it yourself."));
    expect(screen.getByRole("textbox", { name: /Link to this investigation/ })).toBeTruthy();
  });

  it("on a phone without a share sheet: Copy link copies, as before", async () => {
    phone = true;
    await makeLink();
    expect(screen.queryByRole("button", { name: "Share…" })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it("at 768 and up nothing changes, share sheet or not: Copy link, and the 380 px box under the button", async () => {
    Object.defineProperty(navigator, "share", { value: vi.fn(), configurable: true });
    await makeLink();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Share…" })).toBeNull();
    expect(screen.getByRole("region", { name: "Share this investigation" }).className).toBe("absolute top-full right-0 z-50 mt-2 flex w-[380px] flex-col gap-3 border-2 border-bone bg-panel p-4");
  });

  it("on a phone the box sits in the menu's flow and is never wider than the screen less 32 px", async () => {
    phone = true;
    await makeLink();
    const box = screen.getByRole("region", { name: "Share this investigation" });
    expect(box.className).toMatch(/max-w-\[calc\(100vw-32px\)\]/);
    expect(box.className).not.toMatch(/absolute|w-\[380px\]/);
  });
});
