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
 * Path:     wt/sources/lda/lda_hunts.py  (boilerplate, lines 226-267)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source; grouping loops rewritten for speed (same output, checked by the parity tests).
 */

import { PyFloat, cmpStr, ldaPrintUrl, pyCollapse, pyFixed, pyInt, q, text, urls, type Row } from "./common";

export const BOILERPLATE_COLUMNS = [
  "description", "kind", "n_filings", "n_registrants", "n_clients", "top_registrant", "top_registrant_share",
  "filing_uuid", "filing_document_url", "example_filing_uuids", "query_json",
] as const;
export type BoilerplateRow = Readonly<Record<(typeof BOILERPLATE_COLUMNS)[number], string>> & {
  /** Not a CSV column: the other registrants sharing the top count, code-point sorted; empty when no tie. */
  readonly top_registrant_tied_with: readonly string[];
};

export type BoilerplateOptions = {
  minCopies?: number;
  millShare?: number;
  /** Filings, used only to look up each citation URL. */
  filings?: readonly Row[] | null;
};

/** key = the description lowercased with trailing dots and edge whitespace dropped (_hunts line 236). */
function phraseKey(desc: string): string {
  return pyCollapse(desc.toLowerCase().replace(/\.+$/, ""));
}

/**
 * Upstream (lda_hunts.py 245-250) fills the registrant Counter by iterating a set of uuid strings, so
 * among registrants tied on the top count its winner follows Python's per-process hash seed and is
 * not reproducible. We pick the code-point-smallest tied name instead, and report the rest.
 */
function topRegistrant(regs: ReadonlyMap<string, number>): { top: string; n: number; tiedWith: string[] } {
  const n = Math.max(...regs.values());
  const names = [...regs].filter(([, c]) => c === n).map(([r]) => r).sort(cmpStr);
  return { top: names[0], n, tiedWith: names.slice(1) };
}

/** Counter.most_common(1): the highest count, the first one inserted on a tie. */
function mostCommon(counts: ReadonlyMap<string, number>): [string, number] {
  let best: [string, number] | null = null;
  for (const e of counts) if (best === null || e[1] > best[1]) best = e;
  if (best === null) throw new RangeError("empty counter");
  return best;
}

/**
 * Activity descriptions repeated word for word across filings. One registrant carrying millShare
 * or more of the copies across three or more clients is a template mill; three or more registrants
 * on the same phrase is the herd; the rest is a repeat. A lead, never a finding.
 */
export function boilerplate(activities: readonly Row[], opts: BoilerplateOptions = {}): BoilerplateRow[] {
  const { minCopies = 3, millShare = 0.8, filings = null } = opts;
  const query = q({ hunt: "boilerplate", min_copies: minCopies, mill_share: new PyFloat(millShare) });
  const urlOf = urls(filings);

  const groups = new Map<string, Row[]>();
  const forms = new Map<string, Map<string, number>>();
  const seen = new Set<string>();
  for (const a of activities) {
    const desc = pyCollapse(text(a.description));
    if (!desc) continue;
    const key = phraseKey(desc);
    // One row per lobbyist on an activity; the description counts once per filing.
    const id = JSON.stringify([key, text(a.filing_uuid), text(a.registrant_name), text(a.client_name)]);
    if (seen.has(id)) continue;
    seen.add(id);
    const group = groups.get(key);
    if (group) group.push(a); // local accumulator; was a copy per row (quadratic in the group size)
    else groups.set(key, [a]);
    const f = forms.get(key) ?? new Map<string, number>();
    f.set(desc, (f.get(desc) ?? 0) + 1);
    forms.set(key, f);
  }

  const out: BoilerplateRow[] = [];
  for (const [key, rows] of groups) {
    const filingIds = new Set(rows.map((r) => text(r.filing_uuid)));
    if (filingIds.size < minCopies) continue;
    const firstRow = new Map<string, Row>(); // the first row of each filing, as rows.find gave it, without a scan per filing
    for (const r of rows) if (!firstRow.has(text(r.filing_uuid))) firstRow.set(text(r.filing_uuid), r);
    const regs = new Map<string, number>();
    for (const uuid of filingIds) {
      const reg = text(firstRow.get(uuid)?.registrant_name);
      regs.set(reg, (regs.get(reg) ?? 0) + 1);
    }
    const clients = new Set(rows.map((r) => text(r.client_name)));
    const { top, n: topN, tiedWith } = topRegistrant(regs);
    const share = topN / filingIds.size;
    const kind = share >= millShare && clients.size >= 3 ? "mill" : regs.size >= 3 ? "herd" : "repeat";
    const examples = [...filingIds].sort(cmpStr);
    const first = examples[0];
    out.push({
      description: mostCommon(forms.get(key) as Map<string, number>)[0], kind,
      n_filings: pyInt(filingIds.size), n_registrants: pyInt(regs.size), n_clients: pyInt(clients.size),
      top_registrant: top, top_registrant_tied_with: tiedWith, top_registrant_share: pyFixed(share, 2),
      filing_uuid: first, filing_document_url: urlOf[first] || ldaPrintUrl(first),
      example_filing_uuids: examples.slice(0, 5).join("; "), query_json: query,
    });
  }
  return out.sort((a, b) => Number(b.n_filings) - Number(a.n_filings) || cmpStr(a.description, b.description));
}
