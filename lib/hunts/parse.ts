/*
 * Copyright 2026 Latent Trace
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * Upstream: https://github.com/latentrace/toolkit
 * Path:     wt/sources/lda/lda_parse.py  (and the csv writing in wt/sources/lda/run_lda.py)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import type { LdaFiling } from "@/lib/sources/lda";

export const FILING_COLUMNS = [
  "filing_uuid", "filing_type", "filing_type_display", "filing_year", "filing_period", "dt_posted",
  "income", "expenses", "termination_date", "registrant_id", "house_registrant_id", "registrant_name",
  "client_id", "client_name", "client_state", "client_country", "client_ppb_country",
  "client_general_description", "n_activities", "issue_codes", "lobbyists", "covered_positions",
  "government_entities", "foreign_entities", "affiliated_organizations", "conviction_disclosures",
  "filing_document_url",
] as const;
export const ACTIVITY_COLUMNS = [
  "filing_uuid", "filing_year", "filing_period", "registrant_id", "registrant_name", "client_id",
  "client_name", "general_issue_code", "description", "lobbyist_id", "lobbyist_first_name",
  "lobbyist_last_name", "covered_position", "new", "government_entities",
] as const;
export const FOREIGN_COLUMNS = [
  "filing_uuid", "filing_year", "client_id", "client_name", "kind", "name", "contribution",
  "ownership_percentage", "city", "country", "ppb_country",
] as const;
export const CONVICTION_COLUMNS = [
  "filing_uuid", "filing_year", "filing_period", "registrant_id", "registrant_name", "client_id",
  "client_name", "lobbyist_id", "lobbyist_first_name", "lobbyist_last_name", "date", "description",
  "filing_document_url",
] as const;
const FILING_REQUIRED = ["filing_uuid", "filing_type", "filing_year", "registrant", "client", "lobbying_activities"] as const;

export type FilingRow = Readonly<Record<(typeof FILING_COLUMNS)[number], string>>;
export type ActivityRow = Readonly<Record<(typeof ACTIVITY_COLUMNS)[number], string>>;
export type ForeignRow = Readonly<Record<(typeof FOREIGN_COLUMNS)[number], string>>;
export type ConvictionRow = Readonly<Record<(typeof CONVICTION_COLUMNS)[number], string>>;

/** A departure from the shape the toolkit read from live lda.gov responses. */
export class SchemaMismatch extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SchemaMismatch";
  }
}

type Rec = Readonly<Record<string, unknown>>;

// Python's str.split() whitespace, which differs from JS \s (adds \x1c-\x1f, \x85; drops \ufeff).
const WS = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const WS_RUN = new RegExp(`[${WS}]+`, "u");
const WS_ENDS = new RegExp(`^[${WS}]+|[${WS}]+$`, "gu");

const isObj = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * lda_parse._s: None -> "", else str(v) with whitespace runs collapsed to one space.
 * Objects and arrays throw (Python would stringify a repr into a column). JSON.parse cannot tell
 * 100 from 100.0, so integers are read as Python ints; a non-integer is read as a float and
 * reproduced only where JS and Python reprs agree (1e-4 <= |n| < 1e16); otherwise it throws.
 */
function s(v: unknown, field = "value"): string {
  if (v === null || v === undefined) return "";
  let text: string;
  if (typeof v === "boolean") text = v ? "True" : "False";
  else if (typeof v === "number") {
    const a = Math.abs(v);
    const intOk = Number.isSafeInteger(v);
    const floatOk = Number.isFinite(v) && !Number.isInteger(v) && a >= 1e-4 && a < 1e16;
    if (!intOk && !floatOk) throw new SchemaMismatch(`${field}: number ${v} has no exact Python repr`);
    text = String(v);
  } else if (typeof v === "string") text = v;
  else throw new SchemaMismatch(`${field}: expected a scalar, got ${Array.isArray(v) ? "an array" : typeof v}`);
  return text.split(WS_RUN).filter(Boolean).join(" ");
}
const strip = (t: string): string => t.replace(WS_ENDS, "");
/** s() of one named field of a record. */
const f = (r: Rec, key: string): string => s(r[key], key);

/** Python `x or {}` / `x or []`: absent or null is empty; any other wrong type throws. */
function asRec(v: unknown, field: string): Rec {
  if (v === null || v === undefined) return {};
  if (!isObj(v)) throw new SchemaMismatch(`${field}: expected an object, got ${Array.isArray(v) ? "an array" : typeof v}`);
  return v;
}
function asList(v: unknown, field: string): readonly unknown[] {
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v)) throw new SchemaMismatch(`${field}: expected a list, got ${typeof v}`);
  return v;
}
/** List elements the Python calls .get on: null or non-object elements throw. */
function recs(v: unknown, field: string): Rec[] {
  return asList(v, field).map((x) => {
    if (!isObj(x)) throw new SchemaMismatch(`${field}[]: expected an object element`);
    return x;
  });
}
const get = (r: Rec, k: string): unknown => r[k];

/** Python sorted(set(xs)): code-point order, not UTF-16 order. */
function sortedSet(xs: readonly string[]): string[] {
  const cmp = (a: string, b: string): number => {
    const x = Array.from(a), y = Array.from(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
      if (d !== 0) return d;
    }
    return x.length - y.length;
  };
  return [...new Set(xs)].sort(cmp);
}

function need(rec: unknown, index: number): asserts rec is Rec {
  if (!isObj(rec)) throw new SchemaMismatch(`filings[${index}]: expected an object, got ${rec === null ? "null" : typeof rec}`);
  const missing = FILING_REQUIRED.filter((k) => !(k in rec));
  if (missing.length) throw new SchemaMismatch(`filing ${f(rec, "filing_uuid") || "?"}: record lacks ${missing.join(", ")}`);
}

function person(lob: unknown): readonly [string, string, string] {
  const l = asRec(lob, "lobbyist");
  return [f(l, "id"), f(l, "first_name"), f(l, "last_name")];
}

/** One conviction disclosure as (lobbyist id, first, last, date, description); a bare string is the description. */
function conviction(item: unknown): readonly [string, string, string, string, string] {
  if (isObj(item)) {
    const r = item;
    const [id, first, last] = person(r["lobbyist"]);
    return [id, first, last, f(r, "date"), f(r, "description")];
  }
  return ["", "", "", "", s(item, "conviction_disclosures[]")];
}

function convictionText(item: unknown): string {
  const [, first, last, when, desc] = conviction(item);
  const who = strip(`${first} ${last}`);
  const head = who && when ? `${who} (${when})` : who || when;
  return head ? `${head}: ${desc}` : desc;
}

/** One row per conviction disclosure; none when the lists are empty. */
function convictionRows(filings: readonly LdaFiling[]): ConvictionRow[] {
  const rows: ConvictionRow[] = [];
  const seen = new Set<string>();
  filings.forEach((raw, i) => {
    need(raw, i);
    const rec: Rec = raw;
    inFiling(rec, () => {
    const uuid = f(rec, "filing_uuid");
    if (!uuid || seen.has(uuid)) return;
    seen.add(uuid);
    const reg = asRec(rec.registrant, "registrant"), cli = asRec(rec.client, "client");
    for (const item of asList(rec.conviction_disclosures, "conviction_disclosures")) {
      const [lid, first, last, when, desc] = conviction(item);
      rows.push({
        filing_uuid: uuid, filing_year: f(rec, "filing_year"), filing_period: f(rec, "filing_period"),
        registrant_id: f(reg, "id"), registrant_name: f(reg, "name"), client_id: f(cli, "id"), client_name: f(cli, "name"),
        lobbyist_id: lid, lobbyist_first_name: first, lobbyist_last_name: last, date: when, description: desc,
        filing_document_url: f(rec, "filing_document_url"),
      });
    }
    });
  });
  return rows;
}

/** Run one filing's work; a SchemaMismatch inside it is re-thrown naming the filing_uuid. */
function inFiling<T>(rec: Rec, fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (!(e instanceof SchemaMismatch)) throw e;
    throw new SchemaMismatch(`filing ${typeof rec.filing_uuid === "string" ? rec.filing_uuid : "?"}: ${e.message}`);
  }
}

const names = (xs: unknown, field: string): string[] => recs(xs, field).map((r) => f(r, "name"));

/** flatten_filings + conviction_rows: filings de-duplicated on filing_uuid, first copy wins. */
export function flatten(filings: readonly LdaFiling[]): {
  filings: readonly FilingRow[];
  activities: readonly ActivityRow[];
  foreign: readonly ForeignRow[];
  convictions: readonly ConvictionRow[];
} {
  const outF: FilingRow[] = [], outA: ActivityRow[] = [], outX: ForeignRow[] = [];
  const seen = new Set<string>();
  filings.forEach((raw, i) => {
    need(raw, i);
    const rec: Rec = raw;
    inFiling(rec, () => {
    const uuid = f(rec, "filing_uuid");
    if (seen.has(uuid)) return;
    seen.add(uuid);
    const reg = asRec(rec.registrant, "registrant"), cli = asRec(rec.client, "client");
    const base = {
      filing_uuid: uuid, filing_year: f(rec, "filing_year"), filing_period: f(rec, "filing_period"),
      registrant_id: f(reg, "id"), registrant_name: f(reg, "name"), client_id: f(cli, "id"), client_name: f(cli, "name"),
    };
    const lobbyNames: string[] = [], covered: string[] = [], ents: string[] = [], codes: string[] = [];
    const activities = recs(rec.lobbying_activities, "lobbying_activities");
    for (const a of activities) {
      const ge = names(a.government_entities, "government_entities").join("; ");
      codes.push(f(a, "general_issue_code"));
      ents.push(...ge.split("; ").filter(Boolean));
      for (const entry of recs(a.lobbyists, "lobbyists")) {
        const [lid, first, last] = person(entry["lobbyist"]);
        const cp = f(entry, "covered_position");
        lobbyNames.push(strip(`${first} ${last}`));
        if (cp) covered.push(`${first} ${last}: ${cp}`);
        outA.push({
          ...base, general_issue_code: f(a, "general_issue_code"), description: f(a, "description"),
          lobbyist_id: lid, lobbyist_first_name: first, lobbyist_last_name: last, covered_position: cp,
          new: f(entry, "new"), government_entities: ge,
        });
      }
    }
    for (const [kind, key] of [["foreign_entity", "foreign_entities"], ["affiliated_organization", "affiliated_organizations"]] as const) {
      for (const x of recs(get(rec, key), key)) {
        outX.push({
          filing_uuid: uuid, filing_year: base.filing_year, client_id: base.client_id, client_name: base.client_name,
          kind, name: f(x, "name"), contribution: f(x, "contribution"), ownership_percentage: f(x, "ownership_percentage"),
          city: f(x, "city"), country: f(x, "country"), ppb_country: f(x, "ppb_country"),
        });
      }
    }
    outF.push({
      ...base, filing_type: f(rec, "filing_type"), filing_type_display: f(rec, "filing_type_display"),
      dt_posted: f(rec, "dt_posted"), income: f(rec, "income"), expenses: f(rec, "expenses"),
      termination_date: f(rec, "termination_date"), house_registrant_id: f(reg, "house_registrant_id"),
      client_state: f(cli, "state"), client_country: f(cli, "country"), client_ppb_country: f(cli, "ppb_country"),
      client_general_description: f(cli, "general_description"), n_activities: String(activities.length),
      issue_codes: sortedSet(codes.filter(Boolean)).join("; "),
      lobbyists: sortedSet(lobbyNames.filter(Boolean)).join("; "),
      covered_positions: sortedSet(covered).join(" | "),
      government_entities: sortedSet(ents).join("; "),
      foreign_entities: names(rec.foreign_entities, "foreign_entities").join("; "),
      affiliated_organizations: names(rec.affiliated_organizations, "affiliated_organizations").join("; "),
      conviction_disclosures: asList(rec.conviction_disclosures, "conviction_disclosures").map(convictionText).join(" | "),
      filing_document_url: f(rec, "filing_document_url"),
    });
    });
  });
  return { filings: outF, activities: outA, foreign: outX, convictions: convictionRows(filings) };
}
