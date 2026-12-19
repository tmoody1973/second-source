import type { RecordRef } from "@/lib/domain";
import { num, pyStrip, text } from "@/lib/hunts/common";
import type { FilingRow } from "@/lib/hunts/parse";
import type { CheckContext, CheckOutcome, Lead } from "./types";

export const ref = (uuid: string): RecordRef => `lda:${uuid}`;
export const uuidOf = (r: RecordRef): string => r.slice(4);

export const money = (n: number): string => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export const outcome = (state: CheckOutcome["state"], resultText: string, evidenceRefs: readonly RecordRef[] = []): CheckOutcome =>
  ({ state, resultText, evidenceRefs });

/** Rule 5: a check that cannot run says so; it never passes silently. */
export const couldNot = (what: string): CheckOutcome =>
  outcome("could_not_check", `This check could not run: ${what}.`);
export const missingField = (name: string): CheckOutcome => couldNot(`the saved lead has no ${name} value`);
export const missingTable = (name: string): CheckOutcome => couldNot(`the ${name} table was not loaded`);

/** A row field, or undefined when the key is absent (empty string is a value). */
export const rowField = (lead: Lead, name: string): string | undefined =>
  Object.hasOwn(lead.row, name) ? lead.row[name] : undefined;

export const leadFilingUuid = (lead: Lead): string => lead.row.filing_uuid || uuidOf(lead.evidenceRefs[0]);

export function leadFiling(lead: Lead, ctx: CheckContext): FilingRow | undefined {
  const id = leadFilingUuid(lead);
  return ctx.filings.find((f) => f.filing_uuid === id);
}
export const filingMissing = (lead: Lead): CheckOutcome =>
  couldNot(`filing ${leadFilingUuid(lead)} is not among the loaded filings`);

const AMENDMENT = /^(?:[1-4]A|MA|YA)Y?$/;
export const typeOf = (f: FilingRow): string => pyStrip(text(f.filing_type)).toUpperCase();
export const isAmendment = (f: FilingRow): boolean => AMENDMENT.test(typeOf(f));

export const samePair = (a: FilingRow, b: FilingRow): boolean =>
  a.registrant_id === b.registrant_id && a.client_id === b.client_id;

/** The filing's income or expenses as a number, or null when blank. */
export const amount = (f: FilingRow, measure: "income" | "expenses"): number | null => num(f[measure]);

export const periodLabel = (p: string): string => p.replaceAll("_", " ");
