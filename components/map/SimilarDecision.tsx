"use client";
// Ruling 6 of 2026-12-18 (decision 039; rule 3): a dashed similar-name line opens the same choice the panel's near match gives a
// lead (components/testing/NearMatch.tsx, resolve_near_match). Its answer is kept for this map's display only: a confirm keeps
// both boxes and the dashed line and says the person marked them as one; a reject hides the similarity. Nothing merges.
import { useState } from "react";
import type { LinkView } from "@/lib/map/display";
import { usePlain } from "@/lib/plain/wording-context";
import { useMapContext } from "./map-context";

export type SimilarAnswer = "confirm" | "reject" | "open";

export const similarKey = (l: Pick<LinkView, "from" | "to">): string => `${l.from}|${l.to}`;

export const CONFIRMED_TEXT = {
  official: "You marked these as one organization, for this map's display only. No shared ID: each client record keeps its own box.",
  plain: "You marked these as one company, for this map only. The forms give each its own ID, so each keeps its own box.",
} as const;

const BUTTONS = {
  official: [["confirm", "Same organization"], ["reject", "Not the same"], ["open", "Leave open"]],
  plain: [["confirm", "Same company"], ["reject", "Not the same"], ["open", "Leave open"]],
} as const;

const BTN = "nodrag nopan min-h-11 border-2 border-bone bg-ground px-2 font-body text-xs font-bold uppercase text-bone hover:bg-bone hover:text-ground focus-visible:outline-2 focus-visible:outline-coral";

/** The choice under a similar-name line's receipt; nothing when the map cannot record one (a saved copy, no investigation yet). */
export function SimilarDecision({ link }: { link: LinkView }) {
  const { similar } = useMapContext();
  const plain = usePlain();
  const [left, setLeft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!similar) return null;
  if (similar.decided.get(similarKey(link)) === "confirm") return <p role="status" className="m-0">{CONFIRMED_TEXT[plain ? "plain" : "official"]}</p>;
  if (left) return <p role="status" className="m-0">Your answer is saved: left open.</p>;
  async function answer(d: SimilarAnswer) {
    setError(null);
    try {
      await similar!.decide(link, d);
      if (d === "open") setLeft(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The tool did not answer");
    }
  }
  return (
    <div role="group" aria-label={plain ? "Is this one company?" : "Is this one organization?"} className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {BUTTONS[plain ? "plain" : "official"].map(([d, label]) => (
          <button key={d} type="button" className={BTN} onClick={() => void answer(d)}>{label}</button>
        ))}
      </div>
      {error ? <p role="alert" className="m-0 font-semibold">Could not save your answer: {error}</p> : null}
    </div>
  );
}
