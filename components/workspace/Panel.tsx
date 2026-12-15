"use client";
// The side panel (mockups 01 to 04): 24px padding, 16px between blocks, a mono tag over the title. The workspace's
// column draws the rule on its left edge, so it is there before any panel arrives.
import type { ReactNode } from "react";

export function Panel({ title, tag, children }: { title: string; tag?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 bg-panel p-6 text-bone">
      <header>
        {tag ? <p className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">{tag}</p> : null}
        <h2 className="mt-0.5 text-2xl font-semibold">{title}</h2>
      </header>
      {children}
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
