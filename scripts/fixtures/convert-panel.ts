// Converts the panel half of a Phase 0 reply into the Phase 1 component shapes (Task 19 review, finding 3). Mechanical and
// offline; the recorded strings are kept as written (rule 8). Only the shapes change:
//   FilingCard("<uuid>", "<title>", [parts]) -> FilingCard("lda:<uuid>", [{label: "Filing", value: "<title>"}, parts])
//                                              (Phase 1's card has no title, so the recorded title is its first part)
//   FilingPart("<label>", "<value>")        -> {label: "<label>", value: "<value>"}
//   FilingPart("<label>", "<value>", "<e>") -> {label: "<label>", value: "<value>", explain: "<e>"}
//   CheckStep("<id>", "<question>", "<s>")  -> {id, question, state, settledBy}         (needs_you is a person check; else code)
//   LeadCard(id, headline, pattern, status, refs) -> LeadCard(lead, headline, pattern, ["lda:<uuid>", ...], status, steps)
// A LeadCard and its CheckSteps name a lead the hunts raise over the filings the reply cites (the run_hunts call a Phase 1
// agent makes; the fixture session makes the same call). The server replaces both with the saved lead, so the model's
// lead text never reaches the screen. When the hunts raise no lead on the card's filings, the id is left as recorded and the
// pipeline drops the card as unknown_lead, which is the honest outcome.
// The pairing is this converter's tie-break, not the model's choice: on the reporter reply the card's 4 refs share 1 each
// with three raised leads, and the first in hunt order (c44aaae7, a boilerplate lead) is taken. A FilingPart or CheckStep
// left over in any other shape is an error, never passed on.
import { runHunts } from "../../lib/hunts";
import { flatten } from "../../lib/hunts/parse";
import { raiseLeads } from "../../lib/leads/raise";
import type { LdaFiling } from "../../lib/sources/lda";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const STR = String.raw`"(?:[^"\\]|\\.)*"`;

/** Every filing uuid the reply cites, once each, in order of first mention: the run_hunts input. A lead's own id is not a filing. */
export function citedUuids(text: string): string[] {
  const leadIds = new Set([...text.matchAll(/(?:LeadCard|CheckSteps)\("([0-9a-f-]{36})"/g)].map((m) => m[1]));
  return [...new Set(text.match(UUID) ?? [])].filter((u) => !leadIds.has(u));
}

const lda = (refs: string): string => refs.replace(/"([0-9a-f-]{36})"/g, '"lda:$1"');

/** The leads the hunts raise over these filings, in the order the hunts return them. */
function raisedOver(cache: readonly LdaFiling[], uuids: readonly string[]) {
  const byUuid = new Map(cache.map((f) => [f.filing_uuid, f]));
  const t = flatten(uuids.flatMap((u) => byUuid.get(u) ?? []));
  const { rows } = runHunts({ filings: t.filings, activities: t.activities, foreign: t.foreign });
  return raiseLeads(rows, { filings: t.filings, activities: t.activities });
}

export function convertPanel(text: string, cache: readonly LdaFiling[]): string {
  const lines = text.split("\n");
  const raised = raisedOver(cache, citedUuids(text));
  const listOf = (name: string): string | null => lines.find((l) => l.startsWith(`${name} = [`))?.slice(name.length + 3) ?? null;
  const ids = new Map<string, string>(); // recorded lead id -> a raised lead's id
  const leadFor = (recorded: string, refsArg: string): string => {
    const refs = new Set(((refsArg.startsWith("[") ? refsArg : listOf(refsArg)) ?? "").match(UUID) ?? []);
    // The raised lead that shares most filings with the card; ties keep the hunts' own order.
    let best: { id: string; shared: number } | null = null;
    for (const l of raised) {
      const shared = l.evidenceRefs.filter((r) => refs.has(r.slice(4))).length;
      if (shared > 0 && (best === null || shared > best.shared)) best = { id: l.id, shared };
    }
    const id = best?.id ?? recorded;
    ids.set(recorded, id);
    return id;
  };
  const stepsFor = (recorded: string): string =>
    new RegExp(String.raw`CheckSteps\("${recorded}",\s*(\[[^\]]*\]|\w+)\)`).exec(text)?.[1] ?? "[]";
  const refNames = new Set<string>();

  const shaped = lines.map((line) =>
    line
      .replace(new RegExp(String.raw`FilingCard\("([0-9a-f-]{36})",\s*(${STR}),\s*\[(\s*\]?)`, "g"), (_, uuid: string, title: string, close: string) =>
        `FilingCard("lda:${uuid}", [{label: "Filing", value: ${title}}${close.trim() === "]" ? "]" : ", "}`)
      .replace(new RegExp(String.raw`FilingPart\((${STR}),\s*(${STR}),\s*(${STR})\)`, "g"), "{label: $1, value: $2, explain: $3}")
      .replace(new RegExp(String.raw`FilingPart\((${STR}),\s*(${STR})\)`, "g"), "{label: $1, value: $2}")
      .replace(new RegExp(String.raw`CheckStep\((${STR}),\s*(${STR}),\s*"(\w+)"\)`, "g"), (_, id: string, q: string, state: string) =>
        `{id: ${id}, question: ${q}, state: "${state}", settledBy: "${state === "needs_you" ? "person" : "code"}"}`)
      .replace(new RegExp(String.raw`LeadCard\("([^"]+)",\s*(${STR}),\s*(${STR}),\s*"(\w+)",\s*(\[[^\]]*\]|\w+)\)`), (_, id: string, headline: string, pattern: string, status: string, refs: string) => {
        if (!refs.startsWith("[")) refNames.add(refs);
        return `LeadCard("${leadFor(id, refs)}", ${headline}, ${pattern}, ${refs.startsWith("[") ? lda(refs) : refs}, "${status}", ${stepsFor(id)})`;
      }),
  );
  const out = shaped
    .map((line) => line.replace(/CheckSteps\("([^"]+)",/, (m, id: string) => (ids.has(id) ? `CheckSteps("${ids.get(id)}",` : m)))
    .map((line) => ([...refNames].some((n) => line.startsWith(`${n} = [`)) ? lda(line) : line))
    .join("\n");
  const left = /\b(FilingPart|CheckStep)\(/.exec(out);
  if (left) throw new Error(`convertPanel: a ${left[1]}( in a shape it does not know is left in the reply`);
  return out;
}
