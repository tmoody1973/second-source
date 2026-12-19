"use client";
// Task 23: the panel's tabs, a WAI-ARIA tablist. Arrow keys, Home and End move and select (automatic activation); only the
// selected tab is in the Tab order. Every tab's panel stays mounted and is hidden when not selected, so a check running in
// Leads or a web search in Outside the filings keeps its state across a switch, and so does the Expand view.
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { TabKey } from "@/lib/panel/tabs";

export type TabView = { readonly key: TabKey; readonly label: string; readonly body: ReactNode };

const TAB =
  "min-h-11 border-2 border-bone bg-panel px-3 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bone aria-selected:bg-bone aria-selected:text-on-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

export function PanelTabs({ tabs, label }: { tabs: readonly TabView[]; label: string }) {
  const id = useId();
  const [chosen, setChosen] = useState<TabKey>(tabs[0]?.key ?? "overview");
  const active = tabs.some((t) => t.key === chosen) ? chosen : (tabs[0]?.key ?? "overview"); // its content went: the first tab
  const buttons = useRef(new Map<TabKey, HTMLButtonElement>());

  const move = (e: KeyboardEvent, at: number) => {
    const last = tabs.length - 1;
    const to = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[e.key];
    const next = to === undefined ? undefined : tabs[to];
    if (!next) return;
    e.preventDefault();
    setChosen(next.key);
    buttons.current.get(next.key)?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-2">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => void (el ? buttons.current.set(t.key, el) : buttons.current.delete(t.key))}
            type="button"
            role="tab"
            id={`${id}-tab-${t.key}`}
            aria-selected={t.key === active}
            aria-controls={`${id}-panel-${t.key}`}
            tabIndex={t.key === active ? 0 : -1}
            onClick={() => setChosen(t.key)}
            onKeyDown={(e) => move(e, i)}
            className={TAB}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.key} role="tabpanel" id={`${id}-panel-${t.key}`} aria-labelledby={`${id}-tab-${t.key}`} hidden={t.key !== active} tabIndex={0} className="flex flex-col gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
          {t.body}
        </div>
      ))}
    </div>
  );
}
