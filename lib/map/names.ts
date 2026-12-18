// Concern 6 (decision 039): every box and line on the map has its own accessible name. lda.gov keeps a client record per firm, so
// four boxes can read "INTEL CORPORATION"; where a name repeats, the box's name adds its record id, and a line still named like
// another adds its filing period and the end of its form's id. Pure: the canvas calls these, the tests check them.

const ID_WORDS: Record<string, string> = { client: "client record", registrant: "registrant", lobbyist: "lobbyist" };

const key = (label: string) => label.trim().toLowerCase();

/** What a box's name adds when another box on the map has the same label: "client record 213615". Absent when the label is unique. */
export function boxAliases(boxes: readonly { id: string; label: string }[]): Map<string, string> {
  const count = new Map<string, number>();
  for (const b of boxes) count.set(key(b.label), (count.get(key(b.label)) ?? 0) + 1);
  const out = new Map<string, string>();
  for (const b of boxes) {
    if ((count.get(key(b.label)) ?? 0) < 2) continue;
    const [prefix, ...rest] = b.id.split(":");
    out.set(b.id, `${ID_WORDS[prefix ?? ""] ?? prefix} ${rest.join(":")}`);
  }
  return out;
}

/** A box's label as a line's name gives it: with its alias when its label repeats. */
export const namedLabel = (label: string, alias: string | undefined): string => (alias ? `${label} (${alias})` : label);

type Line = { name: string; recordRef: string; filedPeriod?: string; date?: string };

/** What each line's name adds when another line has the same name: its filing period (or date) and the end of its form's id. */
export function lineSuffixes(lines: readonly Line[]): string[] {
  const count = new Map<string, number>();
  for (const l of lines) count.set(l.name, (count.get(l.name) ?? 0) + 1);
  return lines.map((l) => {
    if ((count.get(l.name) ?? 0) < 2) return "";
    const when = l.filedPeriod ?? l.date;
    return `${when ? `, ${when}` : ""}, form ending ${l.recordRef.slice(-8)}`;
  });
}
