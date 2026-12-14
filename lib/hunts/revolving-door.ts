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
 * Path:     wt/sources/lda/lda_hunts.py  (_entity_match and revolving_door, lines 355-403)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import { cmpStr, ldaPrintUrl, pyStrip, q, text, tokens, urls, type Row } from "./common";

/** STOP: words that name a kind of body rather than one body (_hunts line 49). */
const STOP: ReadonlySet<string> = new Set(
  `u s us united states of the and for on in at to a an office offices department
dept committee subcommittee senate house representatives congress congressional agency
administration bureau national federal executive president secretary assistant deputy chief
staff member members affairs legislative`.split(/\s+/),
);
/** CHAMBERS (_hunts line 53). */
const CHAMBERS: Readonly<Record<string, readonly string[]>> = {
  senate: ["senate", "sen", "senator"],
  "house of representatives": ["house", "rep", "representative", "representatives", "congressman", "congresswoman"],
};

export const REVOLVING_DOOR_COLUMNS = [
  "filing_uuid", "registrant_name", "client_name", "lobbyist", "covered_position", "government_entity",
  "match_kind", "filing_document_url", "query_json",
] as const;
export type RevolvingDoorRow = Readonly<Record<(typeof REVOLVING_DOOR_COLUMNS)[number], string>>;
export type EntityMatch = "body_named" | "chamber";

/**
 * body_named when the covered position carries the body's own distinguishing words (or the whole
 * name, for a body made only of generic words); chamber when a chamber-level entity is met by a
 * chamber word in the position; null otherwise. A text match only: a lead or near match, never an
 * identifier, so it can never merge two records into one entity.
 */
export function entityMatch(entity: string, coveredPosition: string): EntityMatch | null {
  const name = entity.replace(/\([^)]*\)/g, " ").replaceAll("-", " ");
  const entTokens = tokens(name);
  const cpTokens = tokens(coveredPosition);
  const cpSet = new Set(cpTokens);
  const phrase = entTokens.join(" ");
  if (Object.hasOwn(CHAMBERS, phrase)) return CHAMBERS[phrase].some((t) => cpSet.has(t)) ? "chamber" : null;
  const distinctive = entTokens.filter((t) => !STOP.has(t));
  if (distinctive.length > 0) return distinctive.every((t) => cpSet.has(t)) ? "body_named" : null;
  if (phrase && cpTokens.join(" ").includes(phrase)) return "body_named";
  return null;
}

/** Activity rows whose covered position names a body the same filing lobbied. A lead, never a finding. */
export function revolvingDoor(activities: readonly Row[], filings?: readonly Row[] | null): RevolvingDoorRow[] {
  const query = q({ hunt: "revolving_door" });
  const urlOf = urls(filings);
  const out: RevolvingDoorRow[] = [];
  const seen = new Set<string>();
  for (const a of activities) {
    const cp = pyStrip(text(a.covered_position));
    const ents = text(a.government_entities).split(";").map(pyStrip).filter((e) => e !== "");
    if (!cp || ents.length === 0) continue;
    const who = pyStrip(`${text(a.lobbyist_first_name)} ${text(a.lobbyist_last_name)}`);
    const uuid = text(a.filing_uuid);
    for (const ent of ents) {
      // A name match only raises a lead (match_kind); it never merges records into one entity.
      const kind = entityMatch(ent, cp);
      if (kind === null) continue;
      const key = JSON.stringify([uuid, who, ent, kind]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        filing_uuid: uuid, registrant_name: text(a.registrant_name), client_name: text(a.client_name),
        lobbyist: who, covered_position: cp, government_entity: ent, match_kind: kind,
        filing_document_url: urlOf[uuid] || ldaPrintUrl(uuid), query_json: query,
      });
    }
  }
  return out.sort(
    (a, b) =>
      Number(a.match_kind !== "body_named") - Number(b.match_kind !== "body_named") ||
      cmpStr(a.filing_uuid, b.filing_uuid) || cmpStr(a.government_entity, b.government_entity),
  );
}
