/*
 * Copyright 2026 Latent Trace contributors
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
export class SchemaMismatch extends Error {}

type Rec = Readonly<Record<string, unknown>>;

// Python's str.split() whitespace, which differs from JS \s (adds \x1c-\x1f, \x85; drops ﻿).
const WS = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const WS_RUN = new RegExp(`[${WS}]+`, "u");
const WS_ENDS = new RegExp(`^[${WS}]+|[${WS}]+$`, "gu");

/** lda_parse._s: None -> "", else str(v) with whitespace runs collapsed to one space. */
// ponytail: JSON numbers are ints here (filing_year, ids); Python float repr is not needed.
function s(v: unknown): string {
  if (v === null || v === undefined) return "";
  const text = v === true ? "True" : v === false ? "False" : String(v);
  return text.split(WS_RUN).filter(Boolean).join(" ");
}
const strip = (t: string): string => t.replace(WS_ENDS, "");

const asRec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const asList = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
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

function need(rec: Rec): void {
  const missing = FILING_REQUIRED.filter((k) => !(k in rec));
  if (missing.length) throw new SchemaMismatch(`filing ${s(rec.filing_uuid) || "?"}: record lacks ${missing.join(", ")}`);
}

function person(lob: unknown): readonly [string, string, string] {
  const l = asRec(lob);
  return [s(l.id), s(l.first_name), s(l.last_name)];
}

/** One conviction disclosure as (lobbyist id, first, last, date, description); a bare string is the description. */
function conviction(item: unknown): readonly [string, string, string, string, string] {
  if (item && typeof item === "object" && !Array.isArray(item)) {
    const r = item as Rec;
    const [id, first, last] = person(r.lobbyist);
    return [id, first, last, s(r.date), s(r.description)];
  }
  return ["", "", "", "", s(item)];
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
  for (const rec of filings as readonly Rec[]) {
    const uuid = s(rec.filing_uuid);
    if (!uuid || seen.has(uuid)) continue;
    seen.add(uuid);
    const reg = asRec(rec.registrant), cli = asRec(rec.client);
    for (const item of asList(rec.conviction_disclosures)) {
      const [lid, first, last, when, desc] = conviction(item);
      rows.push({
        filing_uuid: uuid, filing_year: s(rec.filing_year), filing_period: s(rec.filing_period),
        registrant_id: s(reg.id), registrant_name: s(reg.name), client_id: s(cli.id), client_name: s(cli.name),
        lobbyist_id: lid, lobbyist_first_name: first, lobbyist_last_name: last, date: when, description: desc,
        filing_document_url: s(rec.filing_document_url),
      });
    }
  }
  return rows;
}

const names = (xs: unknown): string[] => asList(xs).map((f) => s(asRec(f).name));

/** flatten_filings + conviction_rows: filings de-duplicated on filing_uuid, first copy wins. */
export function flatten(filings: readonly LdaFiling[]): {
  filings: readonly FilingRow[];
  activities: readonly ActivityRow[];
  foreign: readonly ForeignRow[];
  convictions: readonly ConvictionRow[];
} {
  const outF: FilingRow[] = [], outA: ActivityRow[] = [], outX: ForeignRow[] = [];
  const seen = new Set<string>();
  for (const rec of filings as readonly Rec[]) {
    need(rec);
    const uuid = s(rec.filing_uuid);
    if (seen.has(uuid)) continue;
    seen.add(uuid);
    const reg = asRec(rec.registrant), cli = asRec(rec.client);
    const base = {
      filing_uuid: uuid, filing_year: s(rec.filing_year), filing_period: s(rec.filing_period),
      registrant_id: s(reg.id), registrant_name: s(reg.name), client_id: s(cli.id), client_name: s(cli.name),
    };
    const lobbyNames: string[] = [], covered: string[] = [], ents: string[] = [], codes: string[] = [];
    const activities = asList(rec.lobbying_activities);
    for (const a of activities.map(asRec)) {
      const ge = names(a.government_entities).join("; ");
      codes.push(s(a.general_issue_code));
      ents.push(...ge.split("; ").filter(Boolean));
      for (const entry of asList(a.lobbyists).map(asRec)) {
        const [lid, first, last] = person(entry.lobbyist);
        const cp = s(entry.covered_position);
        lobbyNames.push(strip(`${first} ${last}`));
        if (cp) covered.push(`${first} ${last}: ${cp}`);
        outA.push({
          ...base, general_issue_code: s(a.general_issue_code), description: s(a.description),
          lobbyist_id: lid, lobbyist_first_name: first, lobbyist_last_name: last, covered_position: cp,
          new: s(entry.new), government_entities: ge,
        });
      }
    }
    for (const [kind, key] of [["foreign_entity", "foreign_entities"], ["affiliated_organization", "affiliated_organizations"]] as const) {
      for (const f of asList(get(rec, key)).map(asRec)) {
        outX.push({
          filing_uuid: uuid, filing_year: base.filing_year, client_id: base.client_id, client_name: base.client_name,
          kind, name: s(f.name), contribution: s(f.contribution), ownership_percentage: s(f.ownership_percentage),
          city: s(f.city), country: s(f.country), ppb_country: s(f.ppb_country),
        });
      }
    }
    outF.push({
      ...base, filing_type: s(rec.filing_type), filing_type_display: s(rec.filing_type_display),
      dt_posted: s(rec.dt_posted), income: s(rec.income), expenses: s(rec.expenses),
      termination_date: s(rec.termination_date), house_registrant_id: s(reg.house_registrant_id),
      client_state: s(cli.state), client_country: s(cli.country), client_ppb_country: s(cli.ppb_country),
      client_general_description: s(cli.general_description), n_activities: String(activities.length),
      issue_codes: sortedSet(codes.filter(Boolean)).join("; "),
      lobbyists: sortedSet(lobbyNames.filter(Boolean)).join("; "),
      covered_positions: sortedSet(covered).join(" | "),
      government_entities: sortedSet(ents).join("; "),
      foreign_entities: names(rec.foreign_entities).join("; "),
      affiliated_organizations: names(rec.affiliated_organizations).join("; "),
      conviction_disclosures: asList(rec.conviction_disclosures).map(convictionText).join(" | "),
      filing_document_url: s(rec.filing_document_url),
    });
  }
  return { filings: outF, activities: outA, foreign: outX, convictions: convictionRows(filings) };
}
