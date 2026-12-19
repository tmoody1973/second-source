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
 * Path:     wt/sources/lda/lda_hunts.py  (_base_type and slips, lines 270-354)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source. The default amendmentBase "lda" also
 *          pairs amendments 1A-4A (and 1AY-4AY) with Q1-Q4 (decision 018); "upstream" keeps the original rule.
 */

import { PyFloat, ldaPrintUrl, median, pyCollapse, pyHead, pyLen, pyStrip, q, text, url, urls, type Row } from "./common";

/** RARE_FIELDS (_hunts line 56). */
const RARE_FIELDS = ["foreign_entities", "affiliated_organizations", "covered_positions", "conviction_disclosures"] as const;

export const SLIP_COLUMNS = [
  "registrant_name", "filing_uuid", "paired_filing_uuid", "kind", "detail", "norm", "client_name",
  "filing_document_url", "query_json",
] as const;
export type SlipRow = Readonly<Record<(typeof SLIP_COLUMNS)[number], string>>;

export type SlipOptions = {
  minFilings?: number;
  rareShare?: number;
  lengthFactor?: number;
  minLongChars?: number;
  /**
   * How an amendment finds the report it corrects (decision 018). "lda" (default) also pairs
   * 1A-4A (and 1AY-4AY, the no-activity form) with Q1-Q4; "upstream" is Latent Trace's rule exactly,
   * under which 1A looks for a type "1" that no filing has, so only RA/MA/YA ever pair.
   */
  amendmentBase?: "lda" | "upstream";
};

/** The filing type an amendment amends: Q2A amends Q2; RA, MA and YA amend RR, MM and YY. */
export function baseType(ftype: unknown): string | null {
  const t = pyStrip(text(ftype)).toUpperCase();
  if (t.length < 2 || !t.endsWith("A")) return null;
  const base = t.slice(0, -1);
  return base === "R" || base === "M" || base === "Y" ? base + base : base;
}

/** The filing types an amendment may correct: [] for a non-amendment. */
export function originalTypes(ftype: unknown, mode: "lda" | "upstream"): string[] {
  const t = pyStrip(text(ftype)).toUpperCase();
  if (mode === "lda") {
    // Only the quarterly digits are added; MAY, YAY, MMY, YYY and other no-activity variants stay on the original rule on purpose.
    const m = /^([1-4])AY?$/.exec(t);
    if (m) return [`Q${m[1]}`, `Q${m[1]}Y`];
  }
  const b = baseType(ftype);
  return b ? [b] : [];
}

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    out.set(k, [...(out.get(k) ?? []), r]);
  }
  return out;
}

/** `a.get(x) or a.get(y) or ""`, stripped. */
const regKey = (r: Row): string => pyStrip(text(r.registrant_id) || text(r.registrant_name));

/**
 * A high-volume filer's departures from its own template: a field it almost always leaves blank
 * filled in (rare_field:<field>), an activity description far longer than its median
 * (long_description), and an amendment set beside the filing it amends (amendment_pair). The norm
 * column states the filer's own baseline the row departs from. A lead, never a finding.
 */
export function slips(filings: readonly Row[], activities: readonly Row[] | null, opts: SlipOptions = {}): SlipRow[] {
  const { minFilings = 10, rareShare = 0.1, lengthFactor = 3.0, minLongChars = 300, amendmentBase = "lda" } = opts;
  const query = q({
    hunt: "slips", min_filings: minFilings, rare_share: new PyFloat(rareShare),
    length_factor: new PyFloat(lengthFactor), min_long_chars: minLongChars,
  });
  const byReg = groupBy(filings, regKey);
  const actsByReg = groupBy(activities ?? [], regKey);
  const out: SlipRow[] = [];
  for (const [key, rows] of byReg) {
    const n = rows.length;
    if (n < minFilings || !key) continue;
    const base = { registrant_name: text(rows[0].registrant_name), paired_filing_uuid: "", query_json: query };
    out.push(...rareFields(rows, n, rareShare, base));
    out.push(...longDescriptions(rows, actsByReg.get(key) ?? [], lengthFactor, minLongChars, base));
    out.push(...amendmentPairs(rows, base, amendmentBase));
  }
  return out;
}

type Base = { registrant_name: string; paired_filing_uuid: string; query_json: string };

function rareFields(rows: readonly Row[], n: number, rareShare: number, base: Base): SlipRow[] {
  const out: SlipRow[] = [];
  for (const field of RARE_FIELDS) {
    if (!(field in rows[0])) continue;
    const filled = rows.filter((f) => pyStrip(text(f[field])) !== "");
    if (filled.length === 0 || filled.length / n > rareShare) continue;
    for (const f of filled) {
      out.push({
        ...base, filing_uuid: text(f.filing_uuid), kind: "rare_field:" + field, detail: pyHead(text(f[field]), 200),
        norm: `${field} empty on ${n - filled.length} of ${n} filings`,
        client_name: text(f.client_name), filing_document_url: url(f),
      });
    }
  }
  return out;
}

function longDescriptions(rows: readonly Row[], acts: readonly Row[], lengthFactor: number, minLongChars: number, base: Base): SlipRow[] {
  const lengths = acts.map((a) => pyLen(pyCollapse(text(a.description)))).filter((x) => x > 0);
  if (lengths.length === 0) return [];
  const med = median(lengths);
  const floor = Math.max(minLongChars, lengthFactor * med);
  const urlOf = urls(rows);
  const seen = new Set<string>();
  const out: SlipRow[] = [];
  for (const a of acts) {
    const desc = pyCollapse(text(a.description));
    const uuid = text(a.filing_uuid);
    const id = JSON.stringify([uuid, desc]);
    if (pyLen(desc) < floor || seen.has(id)) continue;
    seen.add(id);
    out.push({
      ...base, filing_uuid: uuid, kind: "long_description",
      detail: `${pyLen(desc)} chars: ${pyHead(desc, 160)}`,
      norm: `median description ${Math.trunc(med)} chars over ${lengths.length} activity rows`,
      client_name: text(a.client_name), filing_document_url: urlOf[uuid] || ldaPrintUrl(uuid),
    });
  }
  return out;
}

function amendmentPairs(rows: readonly Row[], base: Base, mode: "lda" | "upstream"): SlipRow[] {
  const groups = groupBy(rows, (f) => JSON.stringify([text(f.client_id) || text(f.client_name), f.filing_year ?? null, f.filing_period ?? null]));
  const out: SlipRow[] = [];
  for (const members of groups.values()) {
    for (const amend of members) {
      const wanted = originalTypes(amend.filing_type, mode);
      if (wanted.length === 0) continue;
      // Candidates are listed in preference order (Q1 before Q1Y), whatever the input order.
      const orig = wanted.flatMap((w) => members.filter((m) => pyStrip(text(m.filing_type)).toUpperCase() === w))[0];
      if (orig === undefined) continue;
      const changes = ["income", "expenses", "n_activities"]
        .filter((c) => String(orig[c] ?? "") !== String(amend[c] ?? ""))
        .map((c) => `${c} ${orig[c] ?? ""} -> ${amend[c] ?? ""}`);
      out.push({
        ...base, filing_uuid: text(amend.filing_uuid), paired_filing_uuid: text(orig.filing_uuid), kind: "amendment_pair",
        detail: changes.join("; ") || "no change in income, expenses or activity count",
        norm: `${text(amend.filing_type)} amends ${text(orig.filing_type)} for the same client and period`,
        client_name: text(amend.client_name), filing_document_url: url(amend),
      });
    }
  }
  return out;
}
