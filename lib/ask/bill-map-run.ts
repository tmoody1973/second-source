// "Show on the map" (spec 2026-12-19): a first answer that names a bill (`bill: "s1367-119"`) is drawn by the server from that
// bill's lobbying filings, with NO model call, on the same events a first answer sends. In order: the bill is checked (billMapRef)
// before anything is charged; one reply is counted on the person's allowance and network row at no cost ("tool", as the
// walkthrough's own reads); the bill's Congress.gov record is read: when it answers "no such bill" the reply stays counted (1 reply,
// 0 cents) and nothing is saved, and only a read that could not be made gives the reply back; else the investigation is made, the
// bill card is sent, the full count is waited for (bounded
// like the model-failed path, and by the person leaving), and the map is drawn by the records-map code in run.ts (fromRecords),
// through the same checks as a model's statements. Its boxes are saved as the stream ends; every stream ends with `done`.
import { LOADED_FROM } from "@/lib/bills/detect";
import { ordinal } from "@/lib/bill/words";
import type { BillResult } from "@/lib/bill/card";
import type { CardStages } from "@/lib/bill/load";
import { easternDay } from "@/lib/eastern-day";
import { currentCongress } from "@/lib/learn/walk";
import { charge, settle } from "@/lib/limits/spend";
import { billNodeId } from "@/lib/map/bill-node";
import { billLabel, parseBillId, type BillRef } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { sideChannel } from "@/lib/stream/side";
import type { AskBody } from "./body";
import { billMapRef } from "./bill-map-ref";
import { streamCard } from "./card-stream";
import { createInvestigation, persistMap } from "./persist";
import { cardStages, done, fromRecords, since, type AskDeps, type AskStart, type Clock, type Tally } from "./run";

/** The records_map row's detail: a phrase, as Job D's are ("Live answers are paused"); the live line adds what it waits for. */
const DETAIL = "No model asked on this map";
const NOT_A_BILL = "That is not a bill the app can open.";
const BAD_NUMBER = "That bill number cannot be opened here.";
const FAILED: StreamEvent = { type: "error", message: "The answer could not be completed. Try again." };
const errorClass = (e: unknown): string => (e instanceof Error ? e.constructor.name : typeof e);

/** A start with nothing made: never saved in the investigation's log (as the board's refusals, decision 065). */
const nothing = (clock: Clock, e: StreamEvent): AskStart => ({ status: "ok", investigationId: null, events: (async function* () { yield e; yield done(clock); })(), record: false });

/** The bill's own record, read before anything is made; null when there are no card reads or the read threw (a plain error). */
async function billOf(stages: CardStages | null): Promise<BillResult | null> {
  if (!stages) return null;
  return stages.bill.catch((e: unknown) => (console.error(`bill map: reading the bill's record failed (${errorClass(e)})`), null));
}

/** Why a bill is refused, in a plain line that never repeats what was sent. */
function refusal(bill: string, day: string): string {
  const parsed = parseBillId(bill);
  if (!parsed) return NOT_A_BILL;
  if (!Number.isSafeInteger(parsed.number) || parsed.number <= 0) return BAD_NUMBER;
  return `Only bills of the ${ordinal(LOADED_FROM)} to the ${ordinal(currentCongress(day))} Congress can be drawn here.`;
}

/** The bill's map, or null when the request names no bill (every other path then runs as before). */
export async function billMapAsk(body: AskBody, deps: AskDeps, known: readonly string[]): Promise<AskStart | null> {
  if (body.kind !== "first_answer" || body.bill === undefined) return null;
  const clock: Clock = { t0: performance.now(), firstStatementsMs: null };
  const day = easternDay(deps.now?.() ?? new Date());
  const ref = billMapRef(body, day);
  if (!ref) return nothing(clock, { type: "error", message: refusal(body.bill, day) });
  const paid = await charge(deps.db, deps.who, "tool", day);
  if (!paid.ok) return nothing(clock, { type: "limit", reason: paid.reason, message: paid.message });
  const stages = cardStages(deps, billNodeId(ref));
  const bill = await billOf(stages);
  // Congress.gov answered "no such bill": a result (rule 5), so the reply stays counted. A refund here would let made-up bill ids
  // read Congress.gov for free on the app's one key, the caps never filling (final review).
  if (bill?.status === "none") return nothing(clock, { type: "no_records", source: "congress" });
  if (!stages || bill?.status !== "ok") {
    // The record could not be read: nothing was started, so the reply is given back.
    await settle(deps.db, deps.who, "tool", day, { reserved: 0, cents: 0, refundReply: true }).catch((e: unknown) => console.error(`bill map: giving the reply back failed (${errorClass(e)})`));
    return nothing(clock, bill === null ? FAILED : { type: "could_not_check", source: "congress" });
  }
  const question = (body.question ?? "").trim() || `Who lobbied on ${billLabel(ref)}?`;
  const investigationId = body.investigationId ?? (await createInvestigation(deps.db, `${deps.who.kind}:${deps.who.id}`, { title: question.slice(0, 80), startQuestion: question, personSetting: body.person }));
  return { status: "ok", investigationId, events: billMap(deps, ref, stages, { investigationId, known, question, clock }) };
}

type Run = { investigationId: string; known: readonly string[]; question: string; clock: Clock };

async function* billMap(deps: AskDeps, ref: BillRef, stages: CardStages, run: Run): AsyncGenerator<StreamEvent> {
  const { investigationId, known, question, clock } = run;
  const tally: Tally = { read: { filings: 0, truncated: false, hunted: null }, investigationId, hunted: new Map(), perCall: new Map(), nodes: new Map(), links: [], panel: [], dropped: new Set(), added: 0 };
  const side = sideChannel<StreamEvent>();
  // No model writes a panel here, so the card's own Panel holds it to the end.
  const card = streamCard({ nodeId: billNodeId(ref), label: billLabel(ref), title: question, stages, at: () => since(clock), send: (e) => side.push(e), pin: () => undefined, modelStarted: () => false });
  tally.card = card;
  try {
    await card.first; // the bill card and its panel go out before the wait for the count
    yield* side.drain();
    yield* fromRecords(tally, deps, side, new Set(), DETAIL, [ref], known, clock);
  } catch (e) {
    console.error(`bill map: drawing the map failed (${errorClass(e)})`);
    yield FAILED; // never "no records found" (rules review I3)
  } finally {
    await persistMap(deps.db, investigationId, [...tally.nodes.values()], tally.links).catch((e: unknown) => console.error(`bill map: saving the map failed (${errorClass(e)})`));
  }
  yield* side.drain(); // a count that landed after the map was drawn
  yield* card.finish();
  yield done(clock);
}
