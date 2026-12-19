"use client";
// A page the side panel shows in place of its own content (a member card opened from the bill card), with one Back button.
// The panel's content stays mounted under `hidden`, so its open tab, lists and checks are as they were on Back, and focus
// goes back to the control that opened the page. Outside a Panel there is no opener, and nothing offers to open a page.
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";

export type PanelPage = { readonly view: ReactNode; readonly back: string; readonly returnTo: HTMLElement | null };
export type OpenPage = (page: PanelPage) => void;

const PanelPageContext = createContext<OpenPage | null>(null);
export const PanelPageProvider = PanelPageContext.Provider;
export const useOpenPage = (): OpenPage | null => useContext(PanelPageContext);

const BACK =
  "inline-flex min-h-11 items-center gap-2 self-start border-2 border-bone px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

/** The page, with Back first. On open, focus goes to the page's first heading (it carries tabIndex -1). */
export function PageView({ page, onBack }: { page: PanelPage; onBack: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("h3[tabindex='-1']")?.focus();
  }, [page]);
  return (
    <div ref={ref} className="flex flex-col gap-4">
      <button type="button" className={BACK} onClick={onBack}>
        <span aria-hidden="true">←</span>
        {page.back}
      </button>
      {page.view}
    </div>
  );
}
