// Task 24b, rule 2: the bill the agent looked up is the first box on the map. When the model leaves its box out, the server adds
// it from the bill's own record, with a lobbied_on line from each drawn filing that names the bill's number. The lines go out
// tentative: checkStream decides solid with checkLink, exactly as for the model's lines.
import type { RecordRef } from "@/lib/domain";
import type { MapRecord } from "@/lib/bill/rank";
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

const joined = (linked: ReadonlySet<string>, a: string, b: string): boolean => linked.has(`${a}|${b}`) || linked.has(`${b}|${a}`);

/**
 * The ranked records the map does not hold yet, in rank order (rulings 3 and 4, 2026-12-18; decision 038): each one's box, the
 * outside firm on its newest form naming the bill (none for an in-house filer, which the In-house tag shows), the hired line from
 * that form, and its lobbied_on line once the bill is on the map (else missingBillStatements draws the bill with it). Stops at the
 * first record whose boxes would pass `cap`, the bill's box counted, so what is drawn stays the top of the ranking. Every line
 * goes out tentative: checkStream decides solid from the form and copies the filed amount. `linked`: "from|to" of lines drawn.
 */
export function rankedStatements(records: readonly MapRecord[], onMap: ReadonlySet<string>, linked: ReadonlySet<string>, billId: string, cap: number): string {
  const s = JSON.stringify;
  const have = new Set(onMap);
  let boxes = have.size + (have.has(billId) ? 0 : 1);
  const out: string[] = [];
  for (const r of records) {
    const c = `client:${r.id}`;
    const f = r.firm ? `registrant:${r.firm.id}` : null;
    if (!have.has(c)) {
      if (boxes + 1 + (f && !have.has(f) ? 1 : 0) > cap) break;
      out.push(`rk_c${r.id} = MapNode(${s(c)}, "organization", ${s(r.name)}, null, "tentative")`);
      have.add(c);
      boxes += 1;
    }
    if (f && r.firm && !have.has(f) && boxes + 1 <= cap) {
      out.push(`rk_f${r.firm.id} = MapNode(${s(f)}, "lobbying_firm", ${s(r.firm.name)}, null, "tentative")`);
      have.add(f);
      boxes += 1;
    }
    if (f && have.has(f) && !joined(linked, f, c)) out.push(`rk_h${r.id} = MapLink(${s(f)}, ${s(c)}, "hired", ${s(r.ref)}, "tentative", null, null, ${s(r.date)})`);
    if (have.has(billId) && !joined(linked, c, billId)) out.push(`rk_b${r.id} = MapLink(${s(c)}, ${s(billId)}, "lobbied_on", ${s(r.ref)}, "tentative", null, null, ${s(r.date)})`);
  }
  return out.map((x) => `${x}\n`).join("");
}

/**
 * Ruling 2 (2026-12-18; rule 3): drawn records of one name family, joined in rank order by a dashed same_as line, "similar name,
 * not confirmed to be one organization". Never solid: no filing shows two client ids are one organization, and nothing here is
 * merged. Written by the app only: checkStream drops any same_as line the model writes. Its ref is the later record's newest form.
 */
export function similarNameStatements(records: readonly MapRecord[], onMap: ReadonlySet<string>, linked: ReadonlySet<string>): string[] {
  const s = JSON.stringify;
  const drawn = records.filter((r) => onMap.has(`client:${r.id}`));
  const out: string[] = [];
  for (const [i, r] of drawn.entries()) {
    const prev = drawn.slice(0, i).findLast((p) => p.family === r.family);
    if (!prev || joined(linked, `client:${prev.id}`, `client:${r.id}`)) continue;
    out.push(`rk_s${prev.id}_${r.id} = MapLink(${s(`client:${prev.id}`)}, ${s(`client:${r.id}`)}, "same_as", ${s(r.ref)}, "tentative")\n`);
  }
  return out;
}
