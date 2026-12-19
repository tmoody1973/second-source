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
 * Path:     wt/sources/lda/lda_hunts.py  (peer_anomalies, lines 122-186)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import { PyFloat, citable, fmean, fold, ldaPrintUrl, median, num, pyFixed, pyG, pyInt, pyStrip, q, sortDesc, text, url, type Row } from "./common";

export const PEER_ANOMALY_COLUMNS = [
  "filing_uuid", "group_key", "segment", "measure", "measure_value", "group_n", "group_median", "score",
  "ratio_to_median", "direction", "low_confidence", "client_name", "filing_year", "filing_period",
  "filing_document_url", "why", "query_json",
] as const;
export type PeerAnomalyRow = Readonly<Record<(typeof PEER_ANOMALY_COLUMNS)[number], string>>;

export type PeerOptions = {
  measure?: string;
  by?: string;
  /** Column that splits a filer's rows into separate baselines; null or "" for none. */
  segment?: string | null;
  threshold?: number;
  minPeers?: number;
  perGroupCap?: number;
  minRatio?: number;
  k?: number;
  /**
   * Which field is the record's own id (filing_uuid for LDA, sub_id for FEC) and which holds its
   * citation URL. The id is written to the output `filing_uuid` column. LDA rows with no URL fall
   * back to the print page. When either key is customised, any row whose id or URL is empty or
   * null is skipped before grouping (never thrown on): it is not citable, so it is no lead and no peer.
   */
  idKey?: string;
  urlKey?: string;
};

const MAD_TO_SIGMA = 1.4826;
const MEANAD_TO_SIGMA = 1.2533;
const LOW_CONF_N = 10;

type Rec<T> = { f: T; v: number };
type Hit = { row: PeerAnomalyRow; fold: number; gk: string };

/**
 * Rows whose `measure` sits far from the filer's own baseline, both sides. Groups by (by, segment),
 * scores the log of the measure with a modified z (median and MAD, falling back to the mean
 * absolute deviation), keeps |z| >= threshold and a fold change from the group median of at least
 * minRatio, ranks by fold change and caps rows per group. Every row is a lead, never a finding.
 */
export function peerAnomalies<T extends Row>(filings: readonly T[], opts: PeerOptions = {}): PeerAnomalyRow[] {
  const {
    measure = "income", by = "registrant_name", segment = "filing_type", threshold = 3.5, minPeers = 5,
    perGroupCap = 3, minRatio = 2.0, k = 50, idKey = "filing_uuid", urlKey = "filing_document_url",
  } = opts;
  // json.dumps(params, sort_keys=True); threshold and min_ratio are floats in Python, the rest ints.
  const query = q({
    hunt: "peer_anomalies", measure, by, segment, threshold: new PyFloat(threshold), min_peers: minPeers,
    per_group_cap: perGroupCap, min_ratio: new PyFloat(minRatio), k,
  });

  const groups = new Map<string, { name: string; seg: string; recs: Rec<T>[] }>();
  for (const f of citable(filings, idKey, urlKey)) {
    const v = num(f[measure]);
    const key = pyStrip(text(f[by]));
    // deliberate deviation: !(v > 0) also drops NaN, which Python (v <= 0 is False for NaN) would let in
    if (v === null || !(v > 0) || !key) continue;
    const seg = segment ? pyStrip(text(f[segment])) : "";
    const gk = `${key}\u0000${seg}`;
    const g = groups.get(gk) ?? { name: key, seg, recs: [] };
    g.recs.push({ f, v });
    groups.set(gk, g);
  }

  const hits: Hit[] = [];
  for (const [gk, { name, seg, recs }] of groups) {
    const n = recs.length;
    if (n < minPeers) continue;
    // Math.log may differ from libm by 1 ulp; no epsilon by design, to stay identical to Python
    const ys = recs.map((r) => Math.log(r.v));
    const med = median(ys);
    const devs = ys.map((y) => Math.abs(y - med));
    const mad = median(devs);
    let scale: number;
    if (mad > 0) scale = mad * MAD_TO_SIGMA;
    else {
      const meanAd = fmean(devs);
      if (meanAd === 0) continue;
      scale = meanAd * MEANAD_TO_SIGMA;
    }
    const medianRaw = median(recs.map((r) => r.v));
    recs.forEach(({ f, v }, i) => {
      const z = (ys[i] - med) / scale;
      if (Math.abs(z) < threshold) return;
      const ratio = medianRaw ? v / medianRaw : Infinity;
      if (fold(ratio) < minRatio) return;
      const id = text(f[idKey]);
      hits.push({
        gk,
        fold: fold(ratio),
        row: {
          filing_uuid: id, group_key: name, segment: seg, measure, measure_value: pyG(v), group_n: pyInt(n),
          group_median: pyG(medianRaw), score: pyFixed(z, 2), ratio_to_median: pyFixed(ratio, 3),
          direction: z > 0 ? "high" : "low", low_confidence: n < LOW_CONF_N ? "yes" : "",
          client_name: text(f.client_name), filing_year: text(f.filing_year), filing_period: text(f.filing_period),
          filing_document_url: url(f, urlKey, ldaPrintUrl, idKey),
          why: `${measure} ${pyG(v)} is ${pyFixed(ratio, 1)}x the ${by} peer median ${pyG(medianRaw)} (z ${pyFixed(z, 1, true)}, n ${n}${seg ? `, ${segment} ${seg}` : ""})`,
          query_json: query,
        },
      });
    });
  }

  const seen = new Map<string, number>();
  const kept: PeerAnomalyRow[] = [];
  for (const h of sortDesc(hits, (x) => x.fold)) {
    const count = seen.get(h.gk) ?? 0;
    if (perGroupCap && count >= perGroupCap) continue;
    seen.set(h.gk, count + 1);
    kept.push(h.row);
  }
  return kept.slice(0, k);
}
