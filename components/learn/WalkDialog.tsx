"use client";
// Task 32b: "Walk me through this" over a finished map. The five screens, built in the browser from the investigation's own
// checked records (lib/learn/from-map.ts, lib/learn/walk.ts): no model call and no fetch, so it works the same on a shared copy.
import { useEffect, useMemo, useRef } from "react";
import { investigationInput } from "@/lib/learn/from-map";
import { walkStory } from "@/lib/learn/walk";
import type { InvestigationState } from "@/lib/workspace/investigation";
import { SIDE_WIDE, Walkthrough } from "./Walkthrough";

/** YYYY-MM-DD on the person's own clock: which Congress is in session, and the day the records were read. */
const localToday = (): string => new Date().toLocaleDateString("en-CA");

/** A shared link saves no work log (lib/share/replay.ts LIVE_ONLY): the walkthrough says so instead of going quiet about the search. */
const NO_LOG = "The work log was not saved with this copy, so this walkthrough cannot say whether the search read every form.";

/** `savedCopy`: opened on a shared link (app/s/[id]), whose saved events hold no work log. */
export function WalkDialog({ inv, question, onClose, savedCopy = false }: { inv: InvestigationState; question: string | null; onClose: () => void; savedCopy?: boolean }) {
  const story = useMemo(() => walkStory(investigationInput(inv, { today: localToday(), question })), [inv, question]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("h2")?.focus(); // the first screen is announced from its heading
  }, []);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Walk me through this"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed inset-0 z-50 overflow-y-auto bg-ground phone:scroll-pb-20"
    >
      <Walkthrough
        story={story}
        onClose={onClose}
        title="How lobbying works, on this map's forms"
        top={savedCopy && inv.work === null ? <p data-no-work-log className={`m-0 border-b border-rule py-3 text-[13px] text-bone ${SIDE_WIDE}`}>{NO_LOG}</p> : undefined}
      />
    </div>
  );
}
