"use client";
// Task 24b: the card a line's square opens on hover, focus or a tap. Every fact comes from the line's own filing as the server
// stamped it (lib/map/check-stream.ts, filedArgs), never from model text; a fact the filing does not give is left out.
import { formatUsd } from "@/components/evidence/style";
import { isSolid, type LinkView } from "@/lib/map/display";
import { typeWords } from "@/lib/panel/rows";
import { usePlain, useWords } from "@/lib/plain/wording-context";
import type { ReactNode } from "react";

const when = (l: LinkView): string | null =>
  l.filedPeriod && l.filedDate ? `${l.filedPeriod}, posted ${l.filedDate}` : (l.filedPeriod ?? (l.filedDate ? `Posted ${l.filedDate}` : null));

/**
 * The receipt's lines for a solid line, in order, each omitted when the filing does not give it. An in-house or expense
 * filing reads "Filed by / For" (review I2): "Client / Firm" would turn into "who hired them / lobbying firm" in Everyone,
 * which says a firm was hired when the form does not. An affiliate's expenses are not "its own lobbying".
 */
export function receiptFacts(l: LinkView): string[] {
  const own = l.selfFiled === true || l.filedKind === "expenses";
  const kind = l.filedKind === "expenses" && l.selfFiled !== true ? "expenses, reported by the filer" : l.filedKind;
  return [
    l.filedClientName ? `${own ? "For" : "Client"}: ${l.filedClientName}` : null,
    l.filedFirmName ? `${own ? "Filed by" : "Firm"}: ${l.filedFirmName}` : null,
    l.filedType ? typeWords(l.filedType) : null,
    when(l),
    l.filedUsd !== undefined ? `${formatUsd(l.filedUsd)}${kind ? ` ${kind}` : ""}, whole filing, all issues` : null,
  ].filter((x): x is string => x !== null);
}

/** `url`: the filing to open, for a solid line with a stored record. `status`: what a line without one says instead.
 *  `children`: a similar-name line's choice (SimilarDecision). */
export function LinkReceipt({ id, link, url, status, children }: { id: string; link: LinkView; url: string | null; status: string | null; children?: ReactNode }) {
  const w = useWords();
  const plain = usePlain();
  const facts = isSolid(link.tier) ? receiptFacts(link).map(w) : []; // a dashed line has no filing behind it yet
  return (
    <div
      id={id}
      role="group"
      aria-label="Filing receipt"
      className="pointer-events-auto absolute left-1/2 top-full z-10 flex w-64 -translate-x-1/2 flex-col gap-1 border-2 border-bone bg-panel p-3 text-left font-body text-xs text-bone"
    >
      {facts.map((f) => <span key={f}>{f}</span>)}
      {status ? <p role="status" className="m-0">{status}</p> : null}
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="nodrag nopan font-bold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-coral">
          {plain ? "Open the government form" : "Open the filing"}
        </a>
      ) : null}
      {children}
    </div>
  );
}
