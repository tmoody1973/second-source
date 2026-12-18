"use client";
import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from "@xyflow/react";
import { useId, useRef, useState } from "react";
import { relationshipLabel, type Relationship } from "@/lib/domain";
import { openableUrl } from "@/components/evidence/SourceChip";
import { formatUsd } from "@/components/evidence/style";
import { isSolid, linkWidth, type LinkView } from "@/lib/map/display";
import type { Point } from "@/lib/map/route";
import { useRecordContext } from "@/lib/records/record-context";
import { LinkReceipt } from "./LinkReceipt";
import { useMapContext } from "./map-context";
import { CONFIRMED_TEXT, SimilarDecision, similarKey } from "./SimilarDecision";
import { usePlain, useWords } from "@/lib/plain/wording-context";

/**
 * `points`: the line's own route (lib/map/route.ts), so no two lines share a stretch. `marker`: where its control sits.
 * `points` run from the box that was on the map first, so a new line draws in toward the box that just arrived.
 * `dim`: a box is hovered or focused and this line does not touch it; `lit`: it does.
 */
/** `suffix`: what the name adds when another line on the map would have the same name (lib/map/names.ts, concern 6). */
export type MapEdgeData = { link: LinkView; fromLabel: string; toLabel: string; suffix?: string; dropped: boolean; points?: readonly Point[]; marker?: Point; hit?: number; dim?: boolean; lit?: boolean; [key: string]: unknown };
export type MapFlowEdge = Edge<MapEdgeData, "maplink">;

export const INFERRED_TEXT = "Inferred. Needs a check.";
export const NO_RECORD_TEXT = "Record link not available";

/** Ruling 2 (2026-12-18, decision 038; rule 3): a dashed same_as line ties client records whose names match once case,
 *  punctuation and endings such as Inc are set aside. No filing shows they are one organization, so it never says "same as". */
export const SIMILAR_NAME = "similar name, not confirmed to be one organization";
export const SIMILAR_NAME_TEXT = { official: "Similar name, not confirmed to be one organization. No shared ID. Evidence: name match only.", plain: "Similar name, not confirmed to be one organization. The forms give each its own ID; only the names match." } as const;
const similarName = (l: LinkView): boolean => l.relationship === "same_as" && !isSolid(l.tier);

/** The filing's own dollars, on a hired line only: a figure on a lobbied_on line would read as money for that bill (review I3). */
const filedAmount = (l: LinkView): string | null =>
  l.relationship === "hired" && l.filedUsd !== undefined ? `${formatUsd(l.filedUsd)}${l.filedKind ? ` ${l.filedKind}` : ""}, whole filing` : null;

/** "From <from> to <to>, <relationship>, <filed record | inferred, needs a check>[, <filed amount>]": the text equivalent of the line (DESIGN.md accessibility). */
/** `words`: Everyone's plain words for the filed amount (Task 31); the names are never rewritten. */
export const linkName = (d: MapEdgeData, words: (s: string) => string = (s) => s): string => {
  const amount = filedAmount(d.link);
  const similar = similarName(d.link);
  const relation = similar ? SIMILAR_NAME : relationshipLabel(d.link.relationship as Relationship);
  // Solid or dashed in words, not by the stroke alone (quality review 10); a similar-name line's own words already say it.
  const tier = similar ? null : isSolid(d.link.tier) ? "filed record" : "inferred, needs a check";
  return ["From " + d.fromLabel + " to " + d.toLabel, relation, tier, amount === null ? null : words(amount)].filter(Boolean).join(", ") + (d.suffix ?? "");
};

export const pathOf = (ps: readonly Point[]): string => ps.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

// A 44px target (DESIGN.md) around a small square on the line: no words on the map's lines (rule 7). Where squares stand closer
// than that, the layout shrinks each target so two never overlap and a click always opens the line it lands on (route.ts).
const control = "nodrag nopan pointer-events-auto flex items-center justify-center bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-coral";

/** Right-angle line. Solid only for one filed record (rule 1); its square opens that filing, a dashed one's says it needs a check. */
const RECEIPT_Z = 1001;

export function MapLinkEdge(props: EdgeProps<MapFlowEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, data } = props;
  const { recordFor } = useRecordContext();
  const [open, setOpen] = useState(false);
  const pointer = useRef<string>("mouse"); // the kind of pointer that pressed the square last: a touch's first tap opens the receipt
  const receiptId = useId();
  const words = useWords();
  const plain = usePlain();
  const { similar } = useMapContext();
  if (!data) return null;
  const points = data.points ?? [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }];
  const at = data.marker ?? { x: (sourceX + targetX) / 2, y: (sourceY + targetY) / 2 };
  const solid = isSolid(data.link.tier);
  const url = solid ? openableUrl(recordFor(data.link.recordRef)?.url) : null; // the stored record's own url (ruling 5d)
  const name = linkName(data, words);
  const stroke = data.dropped ? "var(--dim)" : "var(--bone)";
  const square = <span aria-hidden="true" className={`block h-2.5 w-2.5 border-2 ${solid ? "bg-bone" : "bg-ground"} ${data.dropped ? "border-dim" : "border-bone"}`} />;
  const opacity = data.dim ? 0.15 : 1;
  const size = { width: data.hit ?? 44, height: data.hit ?? 44 };
  const isSimilar = similarName(data.link);
  const marked = isSimilar && similar?.decided.get(similarKey(data.link)) === "confirm";
  const fullName = marked ? `${name}. ${CONFIRMED_TEXT[plain ? "plain" : "official"]}` : name;
  const status = url ? null : solid ? NO_RECORD_TEXT : isSimilar ? SIMILAR_NAME_TEXT[plain ? "plain" : "official"] : INFERRED_TEXT;
  const press = {
    "aria-describedby": open ? receiptId : undefined,
    onPointerDown: (e: React.PointerEvent) => void (pointer.current = e.pointerType),
    className: control,
    style: size,
  };
  return (
    <>
      <BaseEdge
        id={id}
        path={pathOf(points)}
        data-tier={solid ? "solid" : "dashed"}
        strokeDasharray={solid ? undefined : "6 6"}
        // Draw-in (app/globals.css): a solid line draws along its path, so its length is 1; a dashed one's dashes are pixels.
        pathLength={solid ? 1 : undefined}
        className={solid ? "map-line-draw" : "map-line-fade"}
        style={{ stroke, strokeWidth: linkWidth(data.link), opacity }} // width carries dollars on hired lines only; hover dims the rest
      />
      <EdgeLabelRenderer>
        {/* The receipt opens on hover or focus and stays while the pointer is over it (WCAG 1.4.13); Escape closes it. An open
            receipt is never dimmed, so its text keeps 4.5:1 (quality review 9). */}
        <div
          // Open, the receipt is lifted over the boxes, which React Flow paints after this layer (a selected box at 1000).
          style={{ position: "absolute", transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`, pointerEvents: "none", opacity: open ? 1 : opacity, zIndex: open ? RECEIPT_Z : undefined }}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => setOpen(false)}
          onFocus={() => setOpen(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        >
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={name}
              title={`${name}. Opens the filing.`}
              onClick={(e) => {
                if (pointer.current !== "touch" || open) return;
                e.preventDefault(); // a touch has no hover: its first tap shows the receipt, whose own link opens the filing
                setOpen(true);
              }}
              {...press}
            >
              {square}
            </a>
          ) : (
            <button type="button" aria-label={fullName} title={fullName} onClick={() => setOpen(true)} {...press}>{square}</button>
          )}
          {open ? (
            <LinkReceipt id={receiptId} link={data.link} url={url} status={marked ? null : status}>
              {isSimilar ? <SimilarDecision link={data.link} /> : null}
            </LinkReceipt>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
