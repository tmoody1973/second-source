"use client";
// The filing behind a figure. The link is the url the cached record carries (recordFor); nothing is built from the ref.
import type { SourceChipProps } from "@/lib/openui/evidence-schema";
import { usePlain } from "@/lib/plain/wording-context";
import { PLAIN_SOURCE_LABEL } from "@/lib/plain/words";
import { useRecordContext } from "@/lib/records/record-context";

/** The LDA host that no longer resolves. Records cached before the move can still carry it, so links are rewritten here. */
const RETIRED_LDA_HOST = "lda.senate.gov";

/** Only http(s) urls are opened; a blank or odd stored value counts as "not available". */
export function openableUrl(stored: string | undefined): string | null {
  const url = stored?.trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.hostname !== RETIRED_LDA_HOST) return url;
    u.hostname = "lda.gov";
    return u.href;
  } catch {
    return null;
  }
}

/**
 * A raw ref is not a label: "lda:0200656a-c22b-…" shows as "LDA · 0200656a". The full ref stays in the title and the link's
 * accessible name. A display call (Task 19 fix round 2), reversible, logged for Tarik.
 */
export const shortRef = (ref: string): string => {
  const at = ref.indexOf(":");
  return `${ref.slice(0, at).toUpperCase()} · ${ref.slice(at + 1, at + 9)}`;
};

const TIER_WORDS: Partial<Record<NonNullable<SourceChipProps["tier"]>, string>> = { tentative: "tentative", lead: "lead" };

export function SourceChip({ sourceRef, label, date, tier }: SourceChipProps) {
  const { recordFor } = useRecordContext();
  const url = openableUrl(recordFor(sourceRef)?.url);
  const plain = usePlain();
  // Everyone sees "See the government form" in place of the raw ref; the full ref stays in the title and the accessible name.
  const shown = label === sourceRef ? (plain ? PLAIN_SOURCE_LABEL : shortRef(sourceRef)) : label;
  const text = date ? `${shown}, ${date}` : shown;
  const tierWord = tier ? TIER_WORDS[tier] : undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-xs">
      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={sourceRef}
          aria-label={`${text} (${sourceRef}), opens the filing in a new tab`}
          className="font-mono text-coral underline underline-offset-2"
        >
          {text}
        </a>
      ) : (
        <>
          <span className="font-mono text-bone" title={sourceRef}>{text}</span>
          <span className="text-mute">Record link not available</span>
        </>
      )}
      {tierWord ? <span className="font-mono uppercase tracking-[0.06em] text-mute">{tierWord}</span> : null}
    </span>
  );
}
