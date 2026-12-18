// Task 24b, rule 2: the bill the agent looked up is the first box on the map. When the model leaves its box out, the server adds
// it from the bill's own record, with a lobbied_on line from each drawn filing that names the bill's number. The lines go out
// tentative: checkStream decides solid with checkLink, exactly as for the model's lines.
import type { RecordRef } from "@/lib/domain";
import type { RankedClient } from "@/lib/bill/rank";
import type { SourceRecord } from "@/lib/records/cache";
import type { CongressBill } from "@/lib/sources/congress";
import { billLabel, billMatches, type BillRef, type LdaFiling } from "@/lib/sources/lda";


export const billNodeId = (b: BillRef): string => `bill:${b.type}${b.number}-${b.congress}`;
export const billRecordRef = (b: BillRef): RecordRef => `congress:${b.congress}-${b.type}-${b.number}`;

export type Drawn = { nodeIds: ReadonlySet<string>; solidRefs: readonly RecordRef[] };

/** The MapNode and MapLink statements that add the bill, or "" when it is drawn, has no record, or no drawn filing names it. */
export function missingBillStatements(bill: BillRef, record: CongressBill | null, drawn: Drawn, filings: ReadonlyMap<RecordRef, SourceRecord>): string {
  const id = billNodeId(bill);
  if (record === null || drawn.nodeIds.has(id)) return "";
  const links = [...new Set(drawn.solidRefs)].flatMap((ref) => {
    const r = filings.get(ref);
    if (r?.source !== "lda") return [];
    const f = r.payload as LdaFiling;
    if (!billMatches(f, bill, record)) return [];
    const end = [`client:${f.client?.id}`, `registrant:${f.registrant?.id}`].find((n) => drawn.nodeIds.has(n));
    return end ? [{ end, ref, date: typeof f.dt_posted === "string" ? f.dt_posted.slice(0, 10) : null }] : [];
  });
  if (links.length === 0) return "";
  const s = JSON.stringify;
  const node = `asked_bill = MapNode(${s(id)}, "bill", ${s(`${billLabel(bill)} ${record.title}`.trim())}, null, "tentative")`;
  const lines = links.map((l, i) => `asked_bill_l${i + 1} = MapLink(${s(l.end)}, ${s(id)}, "lobbied_on", ${s(l.ref)}, "tentative", null, null, ${s(l.date)})`);
  return [node, ...lines].map((x) => `${x}\n`).join("");
}

/**
 * A plain map from the records alone, for an answer the model could not write (Job C; ruling 2, 2026-12-18): one box for each
 * ranked client (lib/bill/rank.ts: most forms naming the bill first), named as filed. Nothing but ids and names; `refs` are each
 * client's newest form, from which missingBillStatements draws the bill's lobbied_on lines, tentative until checkStream decides
 * solid and copies the filed amount, as for the model's lines. The filer is on the form each line opens.
 */
export function recordsMapStatements(ranked: readonly RankedClient[]): { text: string; refs: RecordRef[] } {
  const s = JSON.stringify;
  const text = ranked.map((c, i) => `rec_n${i + 1} = MapNode(${s(`client:${c.client.id}`)}, "organization", ${s(c.client.name)}, null, "tentative")\n`).join("");
  return { text, refs: ranked.map((c) => c.ref) };
}
