"use client";
// Task 24b, "Show the code": the OpenUI Lang statements as they reach the browser, map and panel, printed as they arrive. It sits
// over the side panel, never the map, so it can be filmed beside the map drawing itself. The server has already checked every
// statement here (lib/map/check-stream.ts); what it dropped never reaches the browser, so the drawer says so.
// Streaming wave: the drawer sits above the panel, not over it, and each line is a button that lights the piece it drew while
// hovered or focused (lib/workspace/code-target.ts); pressing it brings that piece into view.
import { useEffect, useRef } from "react";
import { codeTarget } from "@/lib/workspace/code-target";
import type { CodeLine } from "@/lib/workspace/investigation";

const LIT = "data-code-highlight";
const unlight = () => document.querySelectorAll(`[${LIT}]`).forEach((el) => el.removeAttribute(LIT));
function light(sel: string | null): Element[] {
  unlight();
  if (sel === null) return [];
  const els = [...document.querySelectorAll(sel)];
  els.forEach((el) => el.setAttribute(LIT, ""));
  return els;
}

export const CODE_DRAWER_ID = "code-drawer";

export function CodeDrawer({ code, onClose }: { code: readonly CodeLine[]; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" }); // follow the newest statement
  }, [code.length]);
  useEffect(() => unlight, []); // nothing stays lit once the drawer closes
  return (
    <section id={CODE_DRAWER_ID} aria-label="The code" className="flex max-h-[55%] min-h-0 shrink-0 flex-col border-b-2 border-bone bg-ground">
      <div className="flex items-start justify-between gap-4 border-b border-rule px-6 py-4">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-bone">The code</h2>
          <p className="m-0 text-[13px] text-mute">
            OpenUI Lang, map and panel, as it arrives. Only statements that reached the browser after the server&apos;s checks. Point at a line, or tab to it, to light what it drew.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 border-2 border-bone px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4" tabIndex={0} aria-label="Statements">
        {code.length === 0 ? <p className="m-0 text-sm text-bone">No statements yet. Ask a question and they print here as they arrive.</p> : null}
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {code.map((c, i) => (
            <li key={i} className="code-line-in">
              <button
                type="button"
                onMouseEnter={() => light(codeTarget(c))}
                onMouseLeave={unlight}
                onFocus={() => light(codeTarget(c))}
                onBlur={unlight}
                onClick={() => light(codeTarget(c))[0]?.scrollIntoView?.({ block: "nearest", behavior: "smooth" })}
                className="flex w-full gap-3 border border-transparent text-left hover:border-rule focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
              >
                <span className="w-12 shrink-0 pt-px font-mono text-[11px] uppercase tracking-wider text-mute">{c.target}</span>
                <span className="block min-w-0 flex-1 whitespace-pre-wrap font-mono [overflow-wrap:anywhere] text-xs leading-relaxed text-bone">{c.text.trimEnd()}</span>
              </button>
            </li>
          ))}
        </ol>
        <div ref={end} />
      </div>
    </section>
  );
}
