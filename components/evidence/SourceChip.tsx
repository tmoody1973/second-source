"use client";
// The filing behind a figure. The link is the url the cached record carries (recordFor); nothing is built from the ref.
import type { SourceChipProps } from "@/lib/openui/evidence-schema";
import { useRecordContext } from "@/lib/records/record-context";

/** Only http(s) urls are opened; a blank or odd stored value counts as "not available". */
export function openableUrl(stored: string | undefined): string | null {
  const url = stored?.trim();
  if (!url) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

const TIER_WORDS: Partial<Record<NonNullable<SourceChipProps["tier"]>, string>> = { tentative: "tentative", lead: "lead" };

export function SourceChip({ sourceRef, label, date, tier }: SourceChipProps) {
  const { recordFor } = useRecordContext();
  const url = openableUrl(recordFor(sourceRef)?.url);
  const text = date ? `${label}, ${date}` : label;
  const tierWord = tier ? TIER_WORDS[tier] : undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-xs">
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="font-mono text-coral underline underline-offset-2">
          {text}
          <span className="sr-only"> (opens the filing in a new tab)</span>
        </a>
      ) : (
        <>
          <span className="font-mono text-bone">{text}</span>
          <span className="text-mute">Record link not available</span>
        </>
      )}
      {tierWord ? <span className="font-mono uppercase tracking-[0.06em] text-mute">{tierWord}</span> : null}
    </span>
  );
}
