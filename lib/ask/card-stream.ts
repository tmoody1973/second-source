// Streaming wave, item 1: a bill question's card goes to the screen in two steps, as server-written statements in the answer's
// own stream. The Congress.gov facts go out the moment they are read, with a "counting the forms" placeholder where the bars
// go; the counted card replaces it under the same name (OpenUI keeps the last statement for a name) when every form is read.
// Every value on either card is the record's or a count the code made. An answer that ends first says the forms are still
// being counted. Activity rows say what is being read, so the working list and the status line never claim more.
import { billCard, type BillLobbying, type BillResult } from "@/lib/bill/card";
import { easternDay } from "@/lib/eastern-day";
import type { CardStages } from "@/lib/bill/load";
import { rosterEntry } from "@/lib/member/roster";
import { billCardStatement } from "@/lib/panel/statements";
import { onWait, type WaitListener } from "@/lib/sources/http";
import type { ActivityState, StreamEvent } from "@/lib/stream/events";

export type CardStream = {
  /** Settles once the facts are sent (or could not be read); a model panel statement waits on it so the card is pinned first. */
  readonly first: Promise<void>;
  /** Settles once the count is sent (with what was counted) or failed (null), or the card's own wait ran out ("late"). */
  readonly counted: Promise<BillLobbying | null>;
  /**
   * The model could not answer (Job D): the count itself is waited for past the card's own wait, its row keeps saying what
   * lda.gov asked us to wait, and the counted card is sent when it lands. Null when there is no card or `stop` came first
   * (the route's time nearly up, or the person left); the card then ends as still being counted.
   */
  keepCounting(stop: Promise<unknown>): Promise<BillLobbying | null>;
  /** The answer is ending: a card still waiting on its count says the forms are still being counted. Nothing is sent after. */
  finish(): StreamEvent[];
};
type Options = {
  nodeId: string;
  /** "S. 1367", for the activity rows. */
  label: string;
  /** The server's panel heading until the model writes its own: the question. */
  title: string;
  stages: CardStages;
  send: (e: StreamEvent) => void;
  /** The card's current statement, so the model's Panel lists it first and a model-written bill_card is refused. */
  pin: (name: string, text: string) => void;
  /** True once the model has sent a panel statement: its own Panel then holds the card. */
  modelStarted: () => boolean;
  at?: () => number;
  today?: string;
  /** Hears each wait lda.gov asks for (lib/sources/http.ts); returns the way to stop listening. */
  onLdaWait?: (fn: WaitListener) => () => void;
};

const BILL_STATE: Record<BillResult["status"], ActivityState> = { ok: "done", none: "none", could_not_check: "could_not_check" };
const COUNTING: BillLobbying = { status: "not_counted", reason: "counting" };
const LATE: BillLobbying = { status: "not_counted", reason: "late" };
const isLate = (l: BillLobbying): boolean => l.status === "not_counted" && l.reason === "late";

export function streamCard(o: Options): CardStream {
  const at = o.at ?? (() => 0);
  const today = o.today ?? easternDay();
  let result: BillResult | null = null; // set once the facts are sent
  let shown: BillLobbying | null = null; // the count the card shows, once it shows one ("late" included)
  let keep = false; // keepCounting was asked: a "late" from the card's own wait is not sent, the count itself is waited for
  let finished = false;
  const landed = () => shown !== null && !isLate(shown);
  const activity = (id: string, step: "get_bill" | "count_bill", state: ActivityState, count?: number, more: { busy?: true; waitSec?: number; limited?: true } = {}) =>
    o.send({ type: "activity", atMs: at(), id, step, state, source: step === "get_bill" ? "congress" : "lda", detail: o.label, ...(count !== undefined ? { count } : {}), ...more });
  const card = (r: BillResult, l: BillLobbying): StreamEvent => {
    const text = `${billCardStatement(billCard({ nodeId: o.nodeId, result: r, lobbying: l, today, roster: rosterEntry }))}\n`;
    o.pin("bill_card", text);
    return { type: "statements", target: "panel", text, by: "app" };
  };
  // A 429 pauses every lda.gov request in this process (lib/sources/http.ts), this count's among them: its row says how long.
  const listen = () =>
    (o.onLdaWait ?? ((fn) => onWait("lda", fn)))((sec, asked) => {
      if (!landed() && !finished) activity("card:count", "count_bill", "running", undefined, asked ? { waitSec: sec } : { limited: true });
    });
  let unhear: (() => void) | null = listen();
  const stopListening = () => {
    unhear?.();
    unhear = null;
  };
  /** The card with its count, and the count's row; once per count that lands. */
  const show = (l: BillLobbying) => {
    if (finished || result === null || landed()) return;
    shown = l;
    o.send(card(result, l));
    if (l.status === "ok") activity("card:count", "count_bill", "done", l.rows.length, l.busy ? { busy: true } : {});
    else activity("card:count", "count_bill", "could_not_check");
  };

  activity("card:bill", "get_bill", "running");
  activity("card:count", "count_bill", "running");

  const first = o.stages.bill.then(
    (r) => {
      if (finished) return;
      activity("card:bill", "get_bill", BILL_STATE[r.status]);
      result = r;
      o.send(card(r, COUNTING));
      if (!o.modelStarted()) o.send({ type: "statements", target: "panel", text: `panel = Panel(${JSON.stringify(o.title)}, [bill_card], "Bill")\n`, by: "app" });
    },
    (e: unknown) => {
      console.error(`ask: the bill card's record failed (${e instanceof Error ? e.constructor.name : typeof e})`);
      if (!finished) activity("card:bill", "get_bill", "failed");
    },
  );

  const countedP = first.then(() => o.stages.lobbying).then(
    (l) => {
      if (keep && isLate(l) && o.stages.uncapped) return l; // keepCounting sends the count when it lands
      stopListening();
      if (finished || result === null) return null;
      show(l);
      return l;
    },
    (e: unknown) => {
      stopListening();
      console.error(`ask: the bill card's count failed (${e instanceof Error ? e.constructor.name : typeof e})`);
      if (finished) return null;
      if (result !== null && !landed()) {
        shown = { status: "not_counted", reason: "could_not_check" };
        o.send(card(result, shown));
      }
      activity("card:count", "count_bill", "failed");
      return null;
    },
  );

  return {
    first,
    counted: countedP,
    async keepCounting(stop) {
      const uncapped = o.stages.uncapped;
      if (!uncapped) return countedP;
      keep = true;
      await first;
      if (result === null || finished) return null;
      if (landed()) return shown;
      if (shown !== null) {
        // The card already said "late": it is counting again, and says lda.gov's waits again.
        activity("card:count", "count_bill", "running");
        unhear ??= listen();
      }
      const l = await Promise.race([uncapped, stop.then(() => null)]);
      if (l === null || finished) return null;
      stopListening();
      show(l);
      return shown;
    },
    finish() {
      if (finished) return [];
      finished = true;
      stopListening();
      return result !== null && shown === null ? [card(result, LATE)] : [];
    },
  };
}
