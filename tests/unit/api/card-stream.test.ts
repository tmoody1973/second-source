// Streaming wave, item 1: a bill question's Congress.gov facts reach the screen as soon as they are read, before the forms are
// counted and long before the model writes. The card goes out first with a "counting the forms" placeholder, as server-written
// statements in the same stream; the counted card replaces it under the same name when the count lands. If the answer ends
// first, the card says the forms are still being counted, never that they are being counted now.
import { describe, expect, it } from "vitest";
import { streamCard } from "@/lib/ask/card-stream";
import type { BillLobbying, BillResult } from "@/lib/bill/card";
import type { StreamEvent } from "@/lib/stream/events";

const BILL = { congress: 119, type: "S", number: "1367", title: "NO FAKES Act of 2025", sponsors: [], cosponsors: [], committees: [], actions: [], latestAction: null };
const ok: BillResult = { status: "ok", bill: BILL as never, fetchedAt: "2026-12-17T00:00:00.000Z" };
const counted: BillLobbying = { status: "ok", rows: [{ periodKey: 20252, period: "Q2 2025" } as never, { periodKey: 20253, period: "Q3 2025" } as never], searched: ["S. 1367"] };

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((r, j) => ((resolve = r), (reject = j)));
  return { promise, resolve, reject };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const what = (e: StreamEvent) =>
  e.type === "activity" ? `activity ${e.step} ${e.state}${e.count !== undefined ? ` ${e.count}` : ""}`
  : e.type === "statements" ? `${e.target}${e.by ? ` (${e.by})` : ""}: ${e.text.slice(0, e.text.indexOf("(") + 1)}${/notCounted: "(\w+)"/.exec(e.text)?.[1] ?? (/counted: (\d+)/.exec(e.text)?.[0] ?? "")}`
  : e.type;

function setup(modelStarted = false) {
  const waits = new Set<(sec: number) => void>();
  const bill = deferred<BillResult>();
  const lobbying = deferred<BillLobbying>();
  const sent: StreamEvent[] = [];
  const pins = new Map<string, string>();
  const card = streamCard({
    nodeId: "bill:s1367-119", label: "S. 1367", title: "Who lobbied on the NO FAKES Act (S. 1367)?", stages: { bill: bill.promise, lobbying: lobbying.promise },
    send: (e) => sent.push(e), pin: (name, text) => pins.set(name, text), modelStarted: () => modelStarted, today: "2026-12-17",
    onLdaWait: (fn) => (waits.add(fn), () => waits.delete(fn)),
  });
  return { bill, lobbying, sent, pins, card, wait: (sec: number) => waits.forEach((fn) => fn(sec)), waits };
}

describe("the bill card, streamed in two steps", () => {
  it("says it is reading the bill at once; the facts go out with a counting placeholder and a panel to hold them", async () => {
    const s = setup();
    expect(s.sent.map(what)).toEqual(["activity get_bill running", "activity count_bill running"]);
    s.bill.resolve(ok);
    await s.card.first;
    expect(s.sent.slice(2).map(what)).toEqual(["activity get_bill done", "panel (app): bill_card = BillTimeline(counting", "panel (app): panel = Panel("]);
    expect(s.sent.at(-1)).toMatchObject({ text: 'panel = Panel("Who lobbied on the NO FAKES Act (S. 1367)?", [bill_card], "Bill")\n' });
    expect(s.pins.get("bill_card")).toContain('notCounted: "counting"');
  });

  it("the counted card replaces the placeholder under the same name, and the pin follows it", async () => {
    const s = setup();
    s.bill.resolve(ok);
    s.lobbying.resolve(counted);
    await s.card.first;
    await tick();
    expect(s.sent.slice(-2).map(what)).toEqual(["panel (app): bill_card = BillTimeline(counted: 2", "activity count_bill done 2"]);
    expect(s.pins.get("bill_card")).toContain("counted: 2");
    expect(s.card.finish()).toEqual([]);
  });

  it("once the model has begun its own panel, no server Panel is sent: the model's root lists the card", async () => {
    const s = setup(true);
    s.bill.resolve(ok);
    await s.card.first;
    expect(s.sent.map(what)).not.toContain("panel (app): panel = Panel(");
  });

  it("an answer that ends before the count says the forms are still being counted; a count that lands later is not sent", async () => {
    const s = setup();
    s.bill.resolve(ok);
    await s.card.first;
    expect(s.card.finish().map(what)).toEqual(["panel (app): bill_card = BillTimeline(late"]);
    s.lobbying.resolve(counted);
    await tick();
    expect(s.sent.map(what).filter((x) => x.includes("counted: 2"))).toEqual([]);
  });

  it("a bill read that throws sends no card, and says it could not check Congress.gov", async () => {
    const s = setup();
    s.bill.reject(new Error("boom"));
    s.lobbying.reject(new Error("boom"));
    await s.card.first;
    await tick();
    expect(s.sent.map(what)).toEqual(["activity get_bill running", "activity count_bill running", "activity get_bill failed", "activity count_bill failed"]);
    expect(s.card.finish()).toEqual([]);
    expect(s.pins.size).toBe(0);
  });

  // The CHIPS run (2026-12-17): lda.gov answered 429 with a 46 s wait. The row and the status line say so while the count waits.
  it("while the count runs, a wait lda.gov asked for is said on its row; it stops listening once the count lands", async () => {
    const s = setup();
    s.bill.resolve(ok);
    await s.card.first;
    s.wait(46);
    expect(s.sent.at(-1)).toMatchObject({ type: "activity", id: "card:count", step: "count_bill", state: "running", waitSec: 46 });
    s.lobbying.resolve({ ...counted, busy: { read: 50, of: 508 } } as BillLobbying);
    await tick();
    expect(s.sent.at(-1)).toMatchObject({ type: "activity", id: "card:count", state: "done", count: 2, busy: true });
    expect(s.waits.size).toBe(0);
  });
});
