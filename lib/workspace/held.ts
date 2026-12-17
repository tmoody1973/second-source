"use client";
// Streaming wave, item 4: no layout jump when panel pieces arrive out of order. While the answer streams, a piece listed in a
// Panel or Section after one not yet written is held back, so the late piece never lands above what is already on screen. Once
// the answer is done nothing is held: a piece that never came leaves no gap.
import { createContext, useContext } from "react";

const STRING = /"(?:[^"\\]|\\.)*"/g;
const STATEMENT = /^\s*([A-Za-z_]\w*)\s*=\s*(\w+)\((.*)$/;
const REF_LIST = /\[\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*\]/;

/** The names to hold back in `program` (OpenUI Lang, one statement a line); empty once the answer is done. */
export function heldPieces(program: string, streaming: boolean): ReadonlySet<string> {
  if (!streaming) return EMPTY;
  const lists = new Map<string, readonly string[]>(); // the latest statement under a name wins, as OpenUI draws it
  const defined = new Set<string>();
  for (const line of program.split("\n")) {
    const m = STATEMENT.exec(line);
    if (!m) continue;
    const [, name, call, rest] = m as unknown as [string, string, string, string];
    defined.add(name);
    const refs = call === "Panel" || call === "Section" ? REF_LIST.exec(rest.replace(STRING, '""'))?.[1] : undefined;
    if (refs) lists.set(name, refs.split(",").map((r) => r.trim()));
    else lists.delete(name);
  }
  const held = new Set<string>();
  for (const refs of lists.values()) {
    const gap = refs.findIndex((r) => !defined.has(r));
    if (gap !== -1) refs.slice(gap + 1).forEach((r) => held.add(r));
  }
  return held;
}

const EMPTY: ReadonlySet<string> = new Set();
const HeldContext = createContext<ReadonlySet<string>>(EMPTY);
export const HeldProvider = HeldContext.Provider;
export const useHeld = (): ReadonlySet<string> => useContext(HeldContext);
