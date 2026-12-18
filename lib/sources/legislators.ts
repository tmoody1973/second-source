import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

// Phase 1 reads the bundled snapshot of unitedstates/congress-legislators (legislators-current.json).
// A refresh job that replaces this file is a later phase; until then these are the members as of the recording.
const BUNDLED = "tests/fixtures/legislators/legislators-current.json.gz";

export type Legislator = {
  bioguide: string;
  lis?: string;
  /** FEC candidate ids. Empty means no campaign records, never zero dollars (data rule 6). */
  fec: readonly string[];
  name: string;
  /** The snapshot's name parts, for an exact comparison with a name written on a form (never a merge). */
  first?: string;
  last?: string;
  nickname?: string;
  party: string;
  state: string;
  chamber: "sen" | "rep";
  /** The current term began by appointment. */
  appointed: boolean;
  phone?: string;
};

export type Legislators = { all: readonly Legislator[] };

type RawTerm = { type: "sen" | "rep"; how?: string; state: string; party: string; phone?: string };
type Raw = {
  id: { bioguide: string; lis?: string; fec?: readonly string[] };
  name: { official_full?: string; first: string; last: string; nickname?: string };
  terms: readonly RawTerm[];
};

function toLegislator(r: Raw): Legislator {
  const t = r.terms[r.terms.length - 1];
  return {
    bioguide: r.id.bioguide,
    ...(r.id.lis ? { lis: r.id.lis } : {}),
    fec: r.id.fec ?? [],
    name: r.name.official_full ?? `${r.name.first} ${r.name.last}`,
    first: r.name.first,
    last: r.name.last,
    ...(r.name.nickname ? { nickname: r.name.nickname } : {}),
    party: t.party,
    state: t.state,
    chamber: t.type,
    appointed: t.how === "appointment",
    ...(t.phone ? { phone: t.phone } : {}),
  };
}

type Index = { all: Legislators; lis: ReadonlyMap<string, Legislator>; bio: ReadonlyMap<string, Legislator> };
let loaded: Promise<Index> | null = null;
let index: Index | null = null;

export function load(): Promise<Legislators> {
  loaded ??= readFile(BUNDLED).then((gz) => {
    const all = (JSON.parse(gunzipSync(gz).toString("utf8")) as Raw[]).map(toLegislator);
    index = {
      all: { all },
      lis: new Map(all.flatMap((l) => (l.lis ? [[l.lis, l] as const] : []))),
      bio: new Map(all.map((l) => [l.bioguide, l] as const)),
    };
    return index;
  });
  return loaded.then((i) => i.all);
}

// The two lookups need load() to have resolved; before that they answer null, which is "unknown", not an error.
export const byLis = (lisId: string): Legislator | null => index?.lis.get(lisId) ?? null;
export const byBioguide = (id: string): Legislator | null => index?.bio.get(id) ?? null;

export function memberMoneyStatus(
  l: Legislator,
): "has_campaign_records" | "appointed_no_campaign_records" | "no_campaign_records" {
  if (l.fec.length > 0) return "has_campaign_records";
  return l.appointed ? "appointed_no_campaign_records" : "no_campaign_records";
}
