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
 * Path:     wt/sources/lda/lda_hunts.py  (foreign_principals, lines 403-437)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import { ldaPrintUrl, cmpStr, pyStrip, q, text, url, type Row } from "./common";

export const FOREIGN_PRINCIPAL_COLUMNS = [
  "filing_uuid", "client_name", "foreign_entity", "ownership_percentage", "contribution", "country",
  "ppb_country", "registrant_name", "issue_codes", "government_entities", "fara_check", "fara_check_how",
  "filing_document_url", "query_json",
] as const;
export type ForeignPrincipalRow = Readonly<Record<(typeof FOREIGN_PRINCIPAL_COLUMNS)[number], string>>;

const FARA_HOW =
  "run_fara: look the registrant up as a FARA registrant and the foreign entity up as a " +
  "foreign principal; a hit is a record, a zero carries the search's matching rule";

/**
 * One row per foreign entity disclosed on a filing (ownership or contribution), with the FARA check
 * left pending. Affiliated organizations are not foreign principals and are left out. With no
 * foreign table (null or undefined), falls back to each filing's own foreign_entities list.
 */
export function foreignPrincipals(filings: readonly Row[], foreign?: readonly Row[] | null): ForeignPrincipalRow[] {
  const query = q({ hunt: "foreign_principals" });
  const byUuid = new Map<string, Row>(filings.map((f) => [text(f.filing_uuid), f]));
  const out: ForeignPrincipalRow[] = [];
  const pending = { fara_check: "pending", fara_check_how: FARA_HOW, query_json: query } as const;
  if (foreign != null) {
    for (const r of foreign) {
      if (text(r.kind) !== "foreign_entity") continue;
      const f = byUuid.get(text(r.filing_uuid));
      out.push({
        filing_uuid: text(r.filing_uuid), client_name: text(r.client_name), foreign_entity: text(r.name),
        ownership_percentage: text(r.ownership_percentage), contribution: text(r.contribution),
        country: text(r.country), ppb_country: text(r.ppb_country), registrant_name: text(f?.registrant_name),
        issue_codes: text(f?.issue_codes), government_entities: text(f?.government_entities),
        filing_document_url: f ? url(f) : ldaPrintUrl(text(r.filing_uuid)), ...pending,
      });
    }
  } else {
    for (const f of filings) {
      for (const name of text(f.foreign_entities).split(";").map((x) => pyStrip(x)).filter((x) => x !== "")) {
        out.push({
          filing_uuid: text(f.filing_uuid), client_name: text(f.client_name), foreign_entity: name,
          ownership_percentage: "", contribution: "", country: "", ppb_country: "",
          registrant_name: text(f.registrant_name), issue_codes: text(f.issue_codes),
          government_entities: text(f.government_entities), filing_document_url: url(f), ...pending,
        });
      }
    }
  }
  return out.sort((a, b) => cmpStr(a.filing_uuid, b.filing_uuid) || cmpStr(a.foreign_entity, b.foreign_entity));
}
