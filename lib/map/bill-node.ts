// Task 24b, rule 2: the bill the agent looked up is the first box on the map. When the model leaves its box out, the server adds
// it from the bill's own record, with a lobbied_on line from each drawn filing that names the bill's number. The lines go out
// tentative: checkStream decides solid with checkLink, exactly as for the model's lines.
import type { RecordRef } from "@/lib/domain";
import type { FactRow } from "@/lib/panel/facts";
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
 * A plain map from the records alone, for an answer the model could not write (Job C, 2026-12-17): a box for each filer and
 * client on the forms read, newest pair first, and a hired line from each pair's newest filing. Nothing but ids, names, the
 * filing's ref and its date: the lines go out tentative and checkStream decides solid and copies the filed amount, as for the
 * model's lines; missingBillStatements then adds the bill. A pair is drawn whole or not at all, up to `max` boxes; `notDrawn`
 * counts the filers and clients on the forms read that are left off.
 */
export function recordsMapStatements(rows: readonly FactRow[], max: number): { text: string; drawn: number; notDrawn: number } {
  const s = JSON.stringify;
  const all = new Set(rows.flatMap((r) => [...(r.firm ? [`registrant:${r.firm.id}`] : []), ...(r.client ? [`client:${r.client.id}`] : [])]));
  const drawn = new Set<string>();
  const pairs = new Set<string>();
  const out: string[] = [];
  const newest = [...rows].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  for (const r of newest) {
    if (!r.firm || !r.client) continue;
    const [firm, client] = [`registrant:${r.firm.id}`, `client:${r.client.id}`];
    if (pairs.has(`${firm}|${client}`)) continue;
    const fresh = [firm, client].filter((id) => !drawn.has(id));
    if (drawn.size + fresh.length > max) continue;
    pairs.add(`${firm}|${client}`);
    if (fresh.includes(firm)) out.push(`rec_n${out.length + 1} = MapNode(${s(firm)}, "lobbying_firm", ${s(r.firm.name)}, null, "tentative")`);
    if (fresh.includes(client)) out.push(`rec_n${out.length + 1} = MapNode(${s(client)}, "organization", ${s(r.client.name)}, null, "tentative")`);
    out.push(`rec_l${out.length + 1} = MapLink(${s(firm)}, ${s(client)}, "hired", ${s(r.ref)}, "tentative", null, null, ${s(r.date)})`);
    fresh.forEach((id) => drawn.add(id));
  }
  return { text: out.map((x) => `${x}\n`).join(""), drawn: drawn.size, notDrawn: all.size - drawn.size };
}
