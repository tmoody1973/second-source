// The board's view-only order. The builder's order is alphabetical by last name and stays the default; a column sort is the
// person's own choice, by that column's own counted amount, and is never the default. A cell with no counted amount (no records
// found, could not check, waiting, not confirmed, or only unlinked rows) is never a zero: those rows go after, in the default order.
import type { BoardRow } from "@/lib/openui/committee-board-schema";

export type SortKey = "name" | "employees" | "pac" | "lobbyists";

const amountOf = (c: BoardRow["employees"] | BoardRow["pac"] | BoardRow["lobbyists"]): number | null => (c.kind === "figure" && c.rowCount > 0 ? c.amountUsd : null);

export function sortRows(rows: readonly BoardRow[], key: SortKey): readonly BoardRow[] {
  if (key === "name") return rows;
  return rows
    .map((row, at) => ({ row, at, amount: amountOf(row[key]) }))
    .sort((a, b) => Number(a.amount === null) - Number(b.amount === null) || (b.amount ?? 0) - (a.amount ?? 0) || a.at - b.at)
    .map((x) => x.row);
}
