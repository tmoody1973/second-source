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
 * Path:     wt/sources/lda/lda_hunts.py  (one_shot_whales, lines 189-225)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import { PyFloat, bisectLeft, citable, ldaPrintUrl, num, percentile, pyFixed, pyG, pyInt, pySum, pyStrRepr, pyStrip, q, sortDesc, text, url, type Row } from "./common";

export const ONE_SHOT_WHALE_COLUMNS = [
  "filing_uuid", "group_key", "group_count", "group_sum", "sum_percentile_rank", "measure", "measure_value",
  "registrant_name", "filing_year", "filing_period", "filing_document_url", "why", "query_json",
] as const;
export type OneShotWhaleRow = Readonly<Record<(typeof ONE_SHOT_WHALE_COLUMNS)[number], string>>;

export type WhaleOptions = {
  by?: string;
  measure?: string;
  maxCount?: number;
  rarityPct?: number;
  k?: number;
  /** As in PeerOptions: the record's own id field and citation URL field; rows with an empty id or URL are skipped when either is customised. */
  idKey?: string;
  urlKey?: string;
};

/**
 * A `by` group seen at most maxCount times whose summed `measure` lands at or above the rarityPct
 * percentile of all group sums: one fight rather than a relationship. A lead, never a finding.
 */
export function oneShotWhales<T extends Row>(filings: readonly T[], opts: WhaleOptions = {}): OneShotWhaleRow[] {
  const {
    by = "client_name", measure = "income", maxCount = 1, rarityPct = 95.0, k = 50,
    idKey = "filing_uuid", urlKey = "filing_document_url",
  } = opts;
  const query = q({ hunt: "one_shot_whales", by, measure, max_count: maxCount, rarity_pct: new PyFloat(rarityPct), k });

  const groups = new Map<string, { f: T; v: number }[]>();
  for (const f of citable(filings, idKey, urlKey)) {
    const v = num(f[measure]);
    const key = pyStrip(text(f[by]));
    if (v === null || !key) continue;
    const g = groups.get(key) ?? [];
    g.push({ f, v });
    groups.set(key, g);
  }
  if (groups.size === 0) return [];

  const sums = new Map([...groups].map(([name, recs]) => [name, pySum(recs.map((r) => r.v))]));
  const ordered = [...sums.values()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const thresh = percentile(ordered, rarityPct);

  const out: OneShotWhaleRow[] = [];
  for (const [name, recs] of groups) {
    const total = sums.get(name) as number;
    if (recs.length > maxCount || total < thresh) continue;
    const rank = (100.0 * bisectLeft(ordered, total)) / ordered.length;
    for (const { f, v } of recs) {
      out.push({
        filing_uuid: text(f[idKey]), group_key: name, group_count: pyInt(recs.length), group_sum: pyG(total),
        sum_percentile_rank: pyFixed(rank, 1), measure, measure_value: pyG(v),
        registrant_name: text(f.registrant_name), filing_year: text(f.filing_year), filing_period: text(f.filing_period),
        filing_document_url: url(f, urlKey, ldaPrintUrl, idKey),
        why: `${by} ${pyStrRepr(name)} appears ${recs.length} time(s) with total ${measure} ${pyG(total)}, above ${pyFixed(rank, 0)}% of ${by} totals`,
        query_json: query,
      });
    }
  }
  return sortDesc(out, (r) => Number(r.group_sum)).slice(0, k);
}
