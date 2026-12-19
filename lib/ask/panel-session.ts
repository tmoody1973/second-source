// The tapped box's side panel (decision 020): written from the node's filings the app already holds (ask() gathers them before
// the charge), with the six hunts run here over those filings and one model call with no tools. The hunts are reported through
// onHunts exactly as an agent's run_hunts call is, so lead vetting and lead_hunts work as on the agent path.
import { runHuntsTool } from "@/lib/agent/lead-tools";
import { billCard } from "@/lib/bill/card";
import { easternDay } from "@/lib/eastern-day";
import { rosterEntry } from "@/lib/member/roster";
import type { BillLoader } from "@/lib/bill/load";
import type { Db } from "@/lib/db/client";
import type { ChatMessage, ChatModel } from "@/lib/model/gateway";
import { billRecordRef } from "@/lib/map/bill-node";
import { plainFor } from "@/lib/openui/persons-core";
import { promptFor } from "@/lib/openui/prompts";
import type { BillFacts } from "@/lib/plain/summary";
import { getRecords } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import { parseBillId } from "@/lib/sources/lda";
import { factRows } from "@/lib/panel/rows";
import { panelFigures } from "@/lib/panel/statements";
import { MODEL_FOR } from "./models";
import { ReplyCutOff, type SessionFn } from "./session";

/** `onUsage`: the cost AI Gateway reports for the call, passed on so the panel is charged it (security review I1). */
export type PanelChat = (req: { model: ChatModel; messages: readonly ChatMessage[]; signal: AbortSignal; onUsage?: (costUsd: number) => void }) => AsyncIterable<string>;

/** The id the in-process hunt is reported under; one per request, as a single run_hunts call would be. */
export const PANEL_HUNTS_CALL = "panel:run_hunts";

/** A bill node's Congress.gov record, when the app already holds it (Task 31's bill line); null otherwise. No fetch here. */
async function cachedBill(db: Db, nodeId: string | undefined): Promise<BillFacts | null> {
  const b = nodeId?.startsWith("bill:") ? parseBillId(nodeId.slice(5)) : null;
  if (!b) return null;
  const ref = billRecordRef(b);
  const r = (await getRecords(db, [ref])).get(ref);
  return r?.source === "congress" ? (r.payload as CongressBill) : null;
}

/** The bill card's props for a bill node (null for any other node, or when the loader itself fails). Its bars count every
 * filing that names the bill (the loader's own read), never this panel's cut rows. */
export async function cardFor(load: BillLoader | undefined, nodeId: string | undefined) {
  if (!load || !nodeId) return null;
  try {
    const got = await load(nodeId);
    return got ? billCard({ nodeId, result: got.bill, lobbying: got.lobbying, today: easternDay(), roster: rosterEntry }) : null;
  } catch (e) {
    console.error(`panel: the bill card failed (${e instanceof Error ? e.constructor.name : typeof e})`);
    return null;
  }
}

/** `loadBill`: reads a bill node's Congress.gov record for the bill card (lib/bill/load.ts); without it no card is written. */
export function panelSession(db: Db, chat: PanelChat, loadBill?: BillLoader): SessionFn {
  return async function* (req) {
    const found = req.records;
    if (found?.status !== "ok" || found.records.length === 0) throw new Error("a panel is written only from the node's records");
    const uuids = found.records.map((r) => r.nativeId);
    // The figures go out first, before the hunts and the model (decision 021): counted in code, so they arrive at once.
    const cut = found.total !== undefined ? { shown: found.records.length, total: found.total } : null;
    let figures: ReturnType<typeof panelFigures> = null;
    let rows: ReturnType<typeof factRows> = [];
    try {
      rows = factRows(found.records);
      const card = await cardFor(loadBill, req.nodeId);
      const plain = plainFor(req.person) ? { plain: true, bill: card ? null : await cachedBill(db, req.nodeId) } : undefined;
      figures = req.nodeId ? panelFigures(req.nodeId, rows, cut, plain, card) : null;
    } catch (e) {
      // A filing the counting cannot read: no figures rather than wrong ones, and the panel is still written.
      console.error(`panel: the figures failed (${e instanceof Error ? e.constructor.name : typeof e})`);
    }
    if (figures) {
      req.onFigures?.(figures.byName);
      if (req.nodeId) req.onRows?.({ nodeId: req.nodeId, rows, cut: figures.facts.cut, plain: plainFor(req.person) });
      yield figures.text;
    }
    const written = figures
      ? `The app has already written these statements from the records; every figure in them is counted in code:\n${figures.modelText}\nThey are on screen now. Write your own root = Panel(...) listing them by name (${figures.order.join(", ")}) in the order the recipe and the question call for, then anything you add. Never write these statements again, and never write a StatTile or Bars.`
      : "The app wrote no figures for this node: write no StatTile or Bars.";
    const t0 = performance.now();
    let leads: string;
    try {
      const hunts = await runHuntsTool(db, uuids);
      req.onHunts(PANEL_HUNTS_CALL, uuids);
      leads = `Leads the app's hunts raised from these records (JSON):\n${JSON.stringify(hunts)}`;
    } catch (e) {
      // As a run_hunts call that failed on the agent path: it supplies no leads, and the panel is still written.
      console.error(`panel: the hunts failed (${e instanceof Error ? e.constructor.name : typeof e})`);
      req.onActivity?.({ id: "panel_hunts", step: "hunts", state: "could_not_check", cause: "failed" }); // the app says it (rules I7)
      leads = "Leads: the hunts could not run over these records, so there are no leads to show. Write no LeadCard or CheckSteps.";
    }
    const huntsMs = Math.round(performance.now() - t0);
    const ask = [`Selected node: ${req.nodeId}`, `Question: ${(req.question ?? "").trim() || "Show what the records say about this node."}`, "Write the side panel for the selected node from these records and leads only, in OpenUI Lang and no other text."].join("\n");
    const messages: ChatMessage[] = [
      { role: "system", content: promptFor("panel", req.person) },
      { role: "user", content: `${found.text}\n\n${leads}\n\n${written}\n\n${ask}` },
    ];
    const t1 = performance.now();
    let first: number | null = null;
    try {
      for await (const chunk of chat({ model: MODEL_FOR.panel, messages, signal: req.signal, onUsage: req.onUsage })) {
        first ??= Math.round(performance.now() - t1);
        yield chunk;
      }
    } catch (e) {
      if (req.signal.aborted) throw new ReplyCutOff("aborted"); // the browser left; the gateway call was aborted with it
      throw e;
    } finally {
      // Numbers only: the eve trace no longer covers the panel, so this line is its timing record.
      console.info(`panel: hunts ${huntsMs} ms, model first chunk ${first ?? "none"} ms, model ${Math.round(performance.now() - t1)} ms`);
    }
  };
}
