// Who is drawn for a bill question, decided in code, never by the model (rulings of 2026-12-18). The same ranked set is what the
// agent's bill search returns and what the records map draws, so the two agree. Every number is a count of records: it says
// nothing about money, importance, motive or side.
//
// - Ranked by forms (ruling 1): per client record, `named` counts the forms with an activity that names the bill by its number AND
//   by one of its titles in the same text; `forms` counts every form naming it. Ranked by `named`, then `forms`, then the newest.
// - Name families (ruling 2, decision 038): lda.gov gives a company a client record per filer, so one company's forms are split.
//   Records whose names are identical after familyKey rank together as one family, used ONLY to rank and to choose what is drawn.
//   Each record is still its own box with its own forms (rule 3): a family is never one box and never one solid line.
import type { RecordRef } from "@/lib/domain";
import type { FactRow, Party } from "@/lib/panel/facts";

export type RankedClient = {
  readonly client: Party;
  /** Distinct forms naming the bill that list this client. */
  readonly forms: number;
  /** Of those, the forms with an activity naming the bill by number and by one of its titles (ruling 1). */
  readonly named: number;
  /** The newest of those forms: its posted day and ref (the line a box is drawn with). */
  readonly newest: string | null;
  readonly ref: RecordRef;
  /** The filer on that form; the client itself when it files for itself. */
  readonly firm: Party | null;
  readonly selfFiled: boolean;
  /** The client's name family (familyKey). */
  readonly family: string;
};
export type Ranked = { readonly top: readonly RankedClient[]; /** every client on the forms */ readonly clients: number };

const SUFFIX = /\s+(?:inc|corp|corporation|llc|co|company|ltd)$/;

/**
 * A client name's family (decision 038): lower case; "&" read as "and"; punctuation as spaces; a leading "The" and a trailing
 * "The" ("Roundtable, The") dropped; then trailing Inc, Corp, Corporation, LLC, Co, Company and Ltd, as often as they repeat
 * ("Co., Ltd."). Nothing else: no edit distance, no abbreviations, no other suffix ("Incorporated", "Holdings" stay).
 */
export function familyKey(name: string): string {
  let n = name.toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\d]+/gu, " ").trim().replace(/^the\s+/, "").replace(/\s+the$/, "");
  while (SUFFIX.test(n)) n = n.replace(SUFFIX, "");
  return n;
}

const byRank = (a: { named: number; forms: number; newest: string | null }, b: { named: number; forms: number; newest: string | null }) =>
  b.named - a.named || b.forms - a.forms || (b.newest ?? "").localeCompare(a.newest ?? "");

/** The `max` client records ranked (ruling 1), then by id (stable). `named`: the refs of forms naming the bill and a title. */
export function rankClients(rows: readonly FactRow[], max: number, named: ReadonlySet<RecordRef> = new Set()): Ranked {
  const by = new Map<number, { client: Party; refs: Set<RecordRef>; newest: FactRow }>();
  for (const r of rows) {
    if (!r.client) continue;
    const had = by.get(r.client.id);
    if (!had) by.set(r.client.id, { client: r.client, refs: new Set([r.ref]), newest: r });
    else {
      had.refs.add(r.ref);
      if ((r.date ?? "") > (had.newest.date ?? "")) had.newest = r;
    }
  }
  const all = [...by.values()].map(
    (x): RankedClient => ({
      client: x.client, forms: x.refs.size, named: [...x.refs].filter((ref) => named.has(ref)).length, newest: x.newest.date, ref: x.newest.ref,
      firm: x.newest.firm, selfFiled: x.newest.selfFiled === true, family: familyKey(x.client.name),
    }),
  );
  all.sort((a, b) => byRank(a, b) || a.client.id - b.client.id);
  return { top: all.slice(0, max), clients: all.length };
}

export type Family = {
  readonly key: string;
  /** Its records, each ranked as in rankClients. */
  readonly records: readonly RankedClient[];
  /** Distinct forms across its records: naming the bill and a title, and naming the bill. Never shown as one record's. */
  readonly named: number;
  readonly forms: number;
  readonly newest: string | null;
};

/** Every name family on the forms, ranked as records are (ruling 1), then by key (stable). */
export function rankFamilies(rows: readonly FactRow[], named: ReadonlySet<RecordRef> = new Set()): Family[] {
  const records = rankClients(rows, Number.POSITIVE_INFINITY, named).top;
  const ids = new Map<string, Set<number>>();
  for (const r of records) ids.set(r.family, (ids.get(r.family) ?? new Set()).add(r.client.id));
  const refs = new Map<string, Set<RecordRef>>();
  for (const r of rows) {
    if (!r.client) continue;
    const k = familyKey(r.client.name);
    refs.set(k, (refs.get(k) ?? new Set()).add(r.ref));
  }
  return [...ids.keys()]
    .map((key): Family => {
      const own = records.filter((r) => r.family === key);
      const forms = refs.get(key) ?? new Set();
      return { key, records: own, named: [...forms].filter((ref) => named.has(ref)).length, forms: forms.size, newest: own.map((r) => r.newest ?? "").sort().at(-1) || null };
    })
    .sort((a, b) => byRank(a, b) || a.key.localeCompare(b.key));
}

/**
 * The map's size (owner's rulings of 2026-12-18, decisions 039 and 040): up to 14 organization (client-record) boxes. The bill's
 * box and the outside firms' boxes are not counted, so a full map holds about 30 boxes. With FAMILY_MAX 2, about seven name
 * families fit (CHIPS: Intel, Xcel, Business Roundtable, EEI, TSMC Arizona, Applied Materials, Texas Instruments).
 */
export const MAP_ORG_CAP = 14;
/** A family draws at most its 2 records with the most forms naming the bill; the rest are counted in a note, never drawn. */
export const FAMILY_MAX = 2;

export type MapSet = { readonly families: readonly Family[]; readonly records: readonly RankedClient[] };

/**
 * Families in rank order, each giving its top `perFamily` records (its records are already ranked), until `cap` records are
 * drawn. A family that does not fit whole gives what fits, so the cap is always filled from the top of the ranking: no family
 * is skipped for a later one. `families` keeps each chosen family whole, for its counts; `records` is what is drawn.
 */
export function chooseFamilies(families: readonly Family[], cap: number = MAP_ORG_CAP, perFamily: number = FAMILY_MAX): MapSet {
  const chosen: Family[] = [];
  const records: RankedClient[] = [];
  for (const f of families) {
    const room = Math.min(perFamily, cap - records.length);
    if (room <= 0) break;
    chosen.push(f);
    records.push(...f.records.slice(0, room));
  }
  return { families: chosen, records };
}

/** The record's filer is an outside firm: it gets its own box (ruling 4). */
export const outsideFirm = (r: RankedClient): r is RankedClient & { firm: Party } => !r.selfFiled && r.firm !== null && r.firm.id !== r.client.id;

/**
 * What the map needs of one drawn record: its box, its newest form naming the bill, its outside firm (null when in-house), its
 * place in the ranking (1 first), and its family's counts from the records: distinct forms naming the bill across every record of
 * the family, how many records the family has, and, on the family's last drawn record only, how many of them are not drawn.
 */
export type MapRecord = {
  readonly id: number; readonly name: string; readonly ref: RecordRef; readonly date: string | null; readonly firm: Party | null; readonly family: string;
  readonly rank: number; readonly familyForms: number; readonly familyRecords: number; readonly notDrawn: number;
};

/** The drawn records of `set` as the map needs them, in rank order. */
export function mapRecords(set: MapSet): MapRecord[] {
  const fam = new Map(set.families.map((f) => [f.key, f]));
  const lastOf = new Map(set.records.map((r) => [r.family, r.client.id]));
  return set.records.map((r, i) => {
    const f = fam.get(r.family);
    const total = f?.records.length ?? 1;
    const drawn = set.records.filter((x) => x.family === r.family).length;
    return {
      id: r.client.id, name: r.client.name, ref: r.ref, date: r.newest, firm: outsideFirm(r) ? r.firm : null, family: r.family,
      rank: i + 1, familyForms: f?.forms ?? r.forms, familyRecords: total, notDrawn: lastOf.get(r.family) === r.client.id ? total - drawn : 0,
    };
  });
}

/** A bill question's ranked set, the same for the agent's bill search and the records map: the families chosen for the map and
 *  their records, how many client records and families the forms hold, and the bill as the line names it. */
export type BillRanking = MapSet & { readonly clients: number; readonly familiesAll: number; readonly drawn: readonly MapRecord[] };
export function rankForMap(rows: readonly FactRow[], named: ReadonlySet<RecordRef>, cap: number = MAP_ORG_CAP): BillRanking {
  const families = rankFamilies(rows, named);
  const set = chooseFamilies(families, cap);
  return { ...set, drawn: mapRecords(set), clients: families.reduce((n, f) => n + f.records.length, 0), familiesAll: families.length };
}
