// Who is drawn for a bill question, decided in code, never by the model (ruling 2, 2026-12-18): the clients, as each is named on
// its forms (lda.gov gives a client an id per filer; two ids are never joined on a name), ranked by how many distinct forms
// naming the bill they appear on, ties by the newest posted day. The same ranked set is what the agent's bill search returns
// and what the records map draws, so the two agree. A count of forms is a count of records: it says nothing about money,
// importance, motive or side.
import type { RecordRef } from "@/lib/domain";
import type { FactRow, Party } from "@/lib/panel/facts";

export type RankedClient = {
  readonly client: Party;
  /** Distinct forms naming the bill that list this client. */
  readonly forms: number;
  /** The newest of those forms: its posted day and ref (the line a box is drawn with). */
  readonly newest: string | null;
  readonly ref: RecordRef;
  /** The filer on that form; the client itself when it files for itself. */
  readonly firm: Party | null;
  readonly selfFiled: boolean;
};
export type Ranked = { readonly top: readonly RankedClient[]; /** every client on the forms */ readonly clients: number };

/** The `max` clients with the most forms in `rows`, most first, ties by newest posted day, then by id (stable). */
export function rankClients(rows: readonly FactRow[], max: number): Ranked {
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
    (x): RankedClient => ({ client: x.client, forms: x.refs.size, newest: x.newest.date, ref: x.newest.ref, firm: x.newest.firm, selfFiled: x.newest.selfFiled === true }),
  );
  all.sort((a, b) => b.forms - a.forms || (b.newest ?? "").localeCompare(a.newest ?? "") || a.client.id - b.client.id);
  return { top: all.slice(0, max), clients: all.length };
}
