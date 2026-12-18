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
 * The map's readable size (ruling 3): about 14 boxes, counting the bill, each client record and each outside firm drawn (an
 * in-house filer has no firm box). Decision 038.
 */
export const MAP_BOX_CAP = 14;

export type MapSet = { readonly families: readonly Family[]; readonly records: readonly RankedClient[]; /** boxes drawn, the bill included */ readonly boxes: number };

/**
 * Whole families in rank order while their boxes fit `cap` (the bill's box included): the first that does not fit ends it, so what
 * is drawn is always the top of the ranking. A first family too big alone gives its own top records that fit.
 */
export function chooseFamilies(families: readonly Family[], cap: number): MapSet {
  const firms = new Set<number>();
  const chosen: Family[] = [];
  const records: RankedClient[] = [];
  let boxes = 1; // the bill
  const cost = (rs: readonly RankedClient[]) => rs.length + new Set(rs.flatMap((r) => (outsideFirm(r) && !firms.has(r.firm.id) ? [r.firm.id] : []))).size;
  const take = (rs: readonly RankedClient[]) => {
    boxes += cost(rs);
    for (const r of rs) if (outsideFirm(r)) firms.add(r.firm.id);
    records.push(...rs);
  };
  for (const f of families) {
    if (boxes + cost(f.records) <= cap) {
      chosen.push(f);
      take(f.records);
      continue;
    }
    if (chosen.length === 0) {
      const part: RankedClient[] = [];
      for (const r of f.records) if (boxes + cost([...part, r]) <= cap) part.push(r);
      if (part.length > 0) {
        chosen.push({ ...f, records: part });
        take(part);
      }
    }
    break;
  }
  return { families: chosen, records, boxes };
}

/** The record's filer is an outside firm: it gets its own box (ruling 4). */
export const outsideFirm = (r: RankedClient): r is RankedClient & { firm: Party } => !r.selfFiled && r.firm !== null && r.firm.id !== r.client.id;

/** What the map needs of one ranked record: its box, its newest form naming the bill, its outside firm (null when in-house). */
export type MapRecord = { readonly id: number; readonly name: string; readonly ref: RecordRef; readonly date: string | null; readonly firm: Party | null; readonly family: string };
export const mapRecord = (r: RankedClient): MapRecord => ({ id: r.client.id, name: r.client.name, ref: r.ref, date: r.newest, firm: outsideFirm(r) ? r.firm : null, family: r.family });

/** A bill question's ranked set, the same for the agent's bill search and the records map: the families chosen for the map and
 *  their records, how many client records and families the forms hold, and the bill as the line names it. */
export type BillRanking = MapSet & { readonly clients: number; readonly familiesAll: number };
export function rankForMap(rows: readonly FactRow[], named: ReadonlySet<RecordRef>, cap: number = MAP_BOX_CAP): BillRanking {
  const families = rankFamilies(rows, named);
  return { ...chooseFamilies(families, cap), clients: families.reduce((n, f) => n + f.records.length, 0), familiesAll: families.length };
}
