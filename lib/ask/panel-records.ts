// The records behind a model-written panel statement (final review, Important 4; rules 1 and 8). Every record ref it names must
// be on file; an amount tied to one record (amountUsd beside its sourceRef) must be a number that record shows; a phone number
// must be carried by the record its phoneSourceRef names. Anything else drops the statement whole, never shown as written.
import type { ASTNode } from "@openuidev/lang-core";
import type { Db } from "@/lib/db/client";
import type { RecordRef } from "@/lib/domain";
import { isRecordRef } from "@/lib/map/check-link";
import { getRecords } from "@/lib/records/cache";
import type { StatementDropReason } from "@/lib/stream/events";

type Found = { reason: Extract<StatementDropReason, "record_not_on_file" | "record_does_not_show_value">; component?: string };

const REF = /^(lda|fec|congress|senate):\S+$/;
const digits = (s: string) => s.replace(/\D/g, "");

/**
 * The amounts a record files, from its own amount fields only (security review I3): an lda.gov filing's income and expenses,
 * an FEC receipt's amount. Never a year, an id or any other number in the record.
 */
const AMOUNT_FIELDS = ["income", "expenses", "amount", "contribution_receipt_amount"] as const;
function amountsOf(v: unknown): number[] {
  if (v === null || typeof v !== "object") return [];
  return AMOUNT_FIELDS.flatMap((k) => {
    const x = (v as Record<string, unknown>)[k];
    const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x.replace(/[$,]/g, "")) : NaN;
    return Number.isFinite(n) ? [n] : [];
  });
}

/** Every string and number in a record's payload. */
function leaves(v: unknown, out: { strings: string[]; numbers: number[] } = { strings: [], numbers: [] }) {
  if (typeof v === "string") {
    out.strings.push(v);
    const n = Number(v.replace(/[$,]/g, ""));
    if (v.trim() !== "" && Number.isFinite(n)) out.numbers.push(n);
  } else if (typeof v === "number") out.numbers.push(v);
  else if (Array.isArray(v)) v.forEach((x) => leaves(x, out));
  else if (v !== null && typeof v === "object") Object.values(v).forEach((x) => leaves(x, out));
  return out;
}

/** The refs, single-record amounts and phones in a statement, each with the component it sits in. */
function collect(root: ASTNode) {
  const refs: { ref: string; component?: string }[] = [];
  const amounts: { ref: string; value: number; component?: string }[] = [];
  const phones: { ref: string | null; phone: string; component?: string }[] = [];
  const visit = (n: ASTNode, component?: string): void => {
    switch (n.k) {
      case "Str":
        if (REF.test(n.v)) refs.push({ ref: n.v, component });
        return;
      case "Comp":
        n.args.forEach((a) => visit(a, n.name));
        Object.values(n.mappedProps ?? {}).forEach((a) => visit(a, n.name));
        return;
      case "Arr":
        n.els.forEach((e) => visit(e, component));
        return;
      case "Obj": {
        const get = (k: string) => n.entries.find(([key]) => key === k)?.[1];
        const str = (k: string) => { const x = get(k); return x?.k === "Str" ? x.v : null; };
        const amount = get("amountUsd");
        const ref = str("sourceRef");
        if (amount?.k === "Num" && ref) amounts.push({ ref, value: amount.v, component });
        const phone = str("phone");
        if (phone) phones.push({ ref: str("phoneSourceRef"), phone, component });
        n.entries.forEach(([, x]) => visit(x, component));
        return;
      }
      default:
        return; // refs and expressions cannot name a record
    }
  };
  visit(root);
  return { refs, amounts, phones };
}

/** Null when every record the statement leans on is on file and shows what the statement says it shows. */
export async function recordProblem(db: Db, root: ASTNode): Promise<Found | null> {
  const { refs, amounts, phones } = collect(root);
  const wanted = [...new Set(refs.map((r) => r.ref))].filter((r): r is RecordRef => isRecordRef(r));
  const have = await getRecords(db, wanted);
  const missing = refs.find((r) => !isRecordRef(r.ref) || !have.has(r.ref as RecordRef));
  if (missing) return { reason: "record_not_on_file", component: missing.component };
  const payload = (ref: string) => leaves(have.get(ref as RecordRef)?.payload);
  const badAmount = amounts.find((a) => !amountsOf(have.get(a.ref as RecordRef)?.payload).some((n) => Math.abs(n - a.value) < 0.005));
  if (badAmount) return { reason: "record_does_not_show_value", component: badAmount.component };
  const badPhone = phones.find((p) => {
    const want = digits(p.phone).slice(-10);
    return p.ref === null || want.length < 7 || !payload(p.ref).strings.some((s) => digits(s).endsWith(want));
  });
  if (badPhone) return { reason: "record_does_not_show_value", component: badPhone.component };
  return null;
}
