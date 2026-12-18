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
import { onWait } from "@/lib/sources/http";
import type { ActivityState, StreamEvent } from "@/lib/stream/events";

export type CardStream = {
  /** Settles once the facts are sent (or could not be read); a model panel statement waits on it so the card is pinned first. */
  readonly first: Promise<void>;
  /** Settles once the count is sent (with what was counted) or failed (null); a run whose model was refused waits on it and
   *  draws its map from the count's rows (Job C). */
  readonly counted: Promise<BillLobbying | null>;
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
  onLdaWait?: (fn: (sec: number) => void) => () => void;
};

const BILL_STATE: Record<BillResult["status"], ActivityState> = { ok: "done", none: "none", could_not_check: "could_not_check" };
const COUNTING: BillLobbying = { status: "not_counted", reason: "counting" };
const LATE: BillLobbying = { status: "not_counted", reason: "late" };

export function streamCard(o: Options): CardStream {
  const at = o.at ?? (() => 0);
  const today = o.today ?? easternDay();
  let result: BillResult | null = null; // set once the facts are sent
  let counted = false;
  let finished = false;
  const activity = (id: string, step: "get_bill" | "count_bill", state: ActivityState, count?: number, more: { busy?: true; waitSec?: number } = {}) =>
    o.send({ type: "activity", atMs: at(), id, step, state, source: step === "get_bill" ? "congress" : "lda", detail: o.label, ...(count !== undefined ? { count } : {}), ...more });
  const card = (r: BillResult, l: BillLobbying): StreamEvent => {
    const text = `${billCardStatement(billCard({ nodeId: o.nodeId, result: r, lobbying: l, today, roster: rosterEntry }))}\n`;
    o.pin("bill_card", text);
    return { type: "statements", target: "panel", text, by: "app" };
  };

  activity("card:bill", "get_bill", "running");
  activity("card:count", "count_bill", "running");
  // A 429 pauses every lda.gov request in this process (lib/sources/http.ts), this count's among them: its row says how long.
  const unhear = (o.onLdaWait ?? ((fn) => onWait("lda", fn)))((sec) => {
    if (!counted && !finished) activity("card:count", "count_bill", "running", undefined, { waitSec: sec });
  });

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
      counted = true;
      unhear();
      if (finished || result === null) return null;
      o.send(card(result, l));
      if (l.status === "ok") activity("card:count", "count_bill", "done", l.rows.length, l.busy ? { busy: true } : {});
      else activity("card:count", "count_bill", "could_not_check");
      return l;
    },
    (e: unknown) => {
      counted = true;
      unhear();
      console.error(`ask: the bill card's count failed (${e instanceof Error ? e.constructor.name : typeof e})`);
      if (finished) return null;
      if (result !== null) o.send(card(result, { status: "not_counted", reason: "could_not_check" }));
      activity("card:count", "count_bill", "failed");
      return null;
    },
  );

  return {
    first,
    counted: countedP,
    finish() {
      if (finished) return [];
      finished = true;
      unhear();
      return result !== null && !counted ? [card(result, LATE)] : [];
    },
  };
}
