"use client";
// The side panel (mockups 01 to 04): 24px padding, 16px between blocks, a mono tag over the title. The workspace's
// column draws the rule on its left edge, so it is there before any panel arrives.
import type { ReactNode } from "react";
import { useFreeWords, useWords } from "@/lib/plain/wording-context";

export function Panel({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) {
  const w = useWords();
  return (
    <section aria-label={title} className="flex flex-col gap-4 bg-panel p-6 text-bone">
      <header>
        {tag ? <p className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">{w(tag)}</p> : null}
        <h2 className="mt-0.5 text-2xl font-semibold uppercase">{title}</h2>
      </header>
      {children}
    </section>
  );
}

/** A titled part of the panel: heading, one plain line on what it shows, then its blocks (a 2-column grid for stat tiles). */
export function Section({ title, subtitle, columns = 1, children }: { title: string; subtitle?: string; columns?: 1 | 2; children: ReactNode }) {
  const w = useFreeWords(); // the model may write a section's title (review I5)
  return (
    <section aria-label={w(title)} className="flex flex-col gap-3">
      <header className="flex flex-col gap-0.5">
        <h3 className="font-sans text-[15px] font-semibold normal-case text-bone">{w(title)}</h3>
        {subtitle ? <p className="text-xs text-mute">{w(subtitle)}</p> : null}
      </header>
      <div className={columns === 2 ? "grid grid-cols-2 gap-2" : "flex flex-col gap-3"}>{children}</div>
    </section>
  );
}

/** The map and the panel, side by side: map two-thirds, panel one-third. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 w-full flex-1 text-bone">{children}</div>;
}

export function TextBlock({ text }: { text: string }) {
  return <p className="m-0 text-sm leading-relaxed text-bone">{text}</p>;
}
