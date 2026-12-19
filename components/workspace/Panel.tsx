"use client";
// The side panel (mockups 01 to 04): 24px padding, 16px between blocks, a mono tag over the title. The workspace's
// column draws the rule on its left edge, so it is there before any panel arrives.
// Task 23: given its children as `items`, the Panel sorts them into tabs (lib/panel/tabs.ts) under the dials the workspace hands
// it (./panel-chrome.tsx). It is a size container: in the Expand view a Section's stat grid goes four across.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { groupTabs, tabLabel, type PanelChild } from "@/lib/panel/tabs";
import { useFreeWords, usePlain, useWords } from "@/lib/plain/wording-context";
import { usePanelChrome } from "./panel-chrome";
import { PageView, PanelPageProvider, type PanelPage } from "./panel-page";
import { PanelTabs } from "./PanelTabs";

/** One child of the Panel: its element node (for its tab) and how it draws. */
export type PanelItem = { readonly node: PanelChild; readonly view: ReactNode };

function TabbedItems({ items, tag }: { items: readonly PanelItem[]; tag?: string }) {
  const plain = usePlain();
  const { outside } = usePanelChrome();
  const tabs = groupTabs(items.map((i) => i.node), { outside: outside !== null });
  if (tabs.length <= 1) return <>{items.map((i) => i.view)}{outside}</>;
  const views = tabs.map((t) => ({ key: t.key, label: tabLabel(t.key, { plain, tag, count: t.count }), body: t.key === "outside" ? outside : t.items.map((n) => items[n]?.view) }));
  return <PanelTabs tabs={views} label={plain ? "Parts of this panel" : "Panel sections"} />;
}

/** Components drawn above the dials and the tabs: the bill card heads a bill's panel whatever tab is open. */
const ON_TOP = new Set(["BillTimeline"]);
const onTop = (i: PanelItem): boolean => typeof i.node === "object" && i.node !== null && ON_TOP.has(i.node.typeName);

/** A page opened over this panel (a member card), kept only while the panel is the same one: a new panel starts on its own content. */
function usePage(title: string) {
  const [state, setState] = useState<{ page: PanelPage; title: string } | null>(null);
  const back = useRef<HTMLElement | null>(null);
  if (state && state.title !== title) setState(null);
  const open = useCallback((page: PanelPage) => setState({ page, title }), [title]);
  const close = useCallback(() => {
    back.current = state?.page.returnTo ?? null;
    setState(null);
  }, [state]);
  useEffect(() => {
    if (state === null && back.current?.isConnected) back.current.focus();
    back.current = null;
  }, [state]);
  return { page: state?.page ?? null, open, close };
}

export function Panel({ title, tag, children, items }: { title: string; tag?: string; children?: ReactNode; items?: readonly PanelItem[] }) {
  const w = useWords();
  const { dials } = usePanelChrome();
  const { page, open, close } = usePage(title);
  const top = items?.filter(onTop) ?? [];
  const rest = items?.filter((i) => !onTop(i));
  return (
    <section aria-label={title} className="@container flex flex-col gap-4 bg-panel p-6 text-bone">
      {page ? <PageView page={page} onBack={close} /> : null}
      <div hidden={page !== null} className="flex flex-col gap-4">
        <header>
          {tag ? <p className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">{w(tag)}</p> : null}
          <h2 className="mt-0.5 text-2xl font-semibold uppercase">{title}</h2>
        </header>
        <PanelPageProvider value={open}>{top.map((i) => i.view)}</PanelPageProvider>
        {dials}
        {rest ? <TabbedItems items={rest} tag={tag} /> : children}
      </div>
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
      <div className={columns === 2 ? "grid grid-cols-2 gap-2 @3xl:grid-cols-4" : "flex flex-col gap-3"}>{children}</div>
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
