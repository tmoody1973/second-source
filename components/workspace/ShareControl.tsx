"use client";
// "Share" in the top bar (shares wave): makes a link to a frozen copy of this investigation as it is now. Anyone with the link
// sees the saved map and panels; opening it runs nothing. The owner can copy the link or delete it here.
// On a phone (phone plan Task 3) it sits in the top bar's Menu: the box opens in the menu's flow, and where the browser has a share
// sheet the second press is "Share…", which opens it with the link (a fresh tap: Safari wants one).
import { useRef, useState } from "react";
import { PHONE_QUERY } from "@/lib/workspace/sheet-snap";
import { useMediaQuery } from "@/lib/workspace/use-media-query";

type Phase = { kind: "idle" } | { kind: "making" } | { kind: "made"; id: string; url: string; copied: boolean; copyFailed?: boolean } | { kind: "deleted" } | { kind: "failed"; message: string };

const BUTTON = "min-h-11 border-2 border-bone px-3 font-mono text-xs uppercase tracking-wider text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral disabled:border-rule disabled:text-mute";
const SMALL = "min-h-11 border-2 border-bone px-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";
const FAILED = "The link could not be made. Try again.";
const BOX = "absolute top-full right-0 z-50 mt-2 flex w-[380px] flex-col gap-3 border-2 border-bone bg-panel p-4";
// Sideways (short): the link field and the two buttons share one row, the explanation and Close follow, so nothing is cut in the menu.
const PHONE_BOX = "mt-2 flex w-full max-w-[calc(100vw-32px)] flex-col gap-3 border-2 border-bone bg-panel p-4 short:flex-row short:flex-wrap short:items-center short:gap-x-2 short:gap-y-1 short:p-3";

async function errorOf(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };
  return typeof body.error === "string" ? body.error : FAILED;
}

/** `busy`: a request is still drawing; the link would miss what it has not sent yet, so Share waits for it. */
export function ShareControl({ investigationId, busy }: { investigationId: string; busy: boolean }) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [open, setOpen] = useState(false);
  const shareRef = useRef<HTMLButtonElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const sheet = phone && typeof navigator.share === "function"; // phone is false on the server, so navigator is never read there

  const make = async () => {
    setOpen(true);
    setPhase({ kind: "making" });
    try {
      const res = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ investigationId }) });
      if (!res.ok) return setPhase({ kind: "failed", message: await errorOf(res) });
      const { id, path } = (await res.json()) as { id: string; path: string };
      setPhase({ kind: "made", id, url: new URL(path, window.location.origin).toString(), copied: false });
    } catch {
      setPhase({ kind: "failed", message: FAILED });
    }
  };
  const copy = async (p: Extract<Phase, { kind: "made" }>) => {
    try {
      await navigator.clipboard.writeText(p.url);
      setPhase({ ...p, copied: true, copyFailed: false });
    } catch {
      setPhase({ ...p, copyFailed: true }); // the link stays selectable in its box; the line below says so
    }
  };
  const share = async (p: Extract<Phase, { kind: "made" }>) => {
    try {
      await navigator.share({ url: p.url });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // the person closed the sheet, or it had nowhere to send
      await copy(p); // the sheet would not open: the link goes on the clipboard instead, and the box says so
    }
  };
  const remove = async (p: Extract<Phase, { kind: "made" }>) => {
    const res = await fetch(`/api/share/${p.id}`, { method: "DELETE", headers: { "content-type": "application/json" } }).catch(() => null);
    setPhase(res?.ok ? { kind: "deleted" } : { kind: "failed", message: "The link could not be deleted. Try again." });
  };

  return (
    <div className={phone ? "relative w-full" : "relative"}>
      <button ref={shareRef} type="button" disabled={busy || phase.kind === "making"} onClick={make} aria-expanded={open} aria-controls={open ? "share-box" : undefined} title={busy ? "Share is ready once the map finishes drawing" : undefined} className={BUTTON}>
        Share
      </button>
      {open ? (
        <section id="share-box" aria-label="Share this investigation" className={phone ? PHONE_BOX : BOX} onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault(); // handled here: the Menu around the box stays open
          setOpen(false);
          shareRef.current?.focus(); // the box held focus; the Share button takes it back, so the next Escape reaches the Menu
        }}>
          {phase.kind === "making" ? <p role="status" className="m-0 text-[13px] text-bone">Saving a copy of this map and its panels…</p> : null}
          {phase.kind === "failed" ? <p role="alert" className="m-0 text-[13px] text-bone">{phase.message}</p> : null}
          {phase.kind === "deleted" ? <p role="status" className="m-0 text-[13px] text-bone">Link deleted. It opens nothing now.</p> : null}
          {phase.kind === "made" ? (
            <>
              <label htmlFor="share-url" className="font-mono text-xs uppercase tracking-[0.08em] text-mute short:basis-full">Link to this investigation as it is now</label>
              <input id="share-url" readOnly value={phase.url} onFocus={(e) => e.currentTarget.select()} className="min-h-11 rounded-none border-2 border-bone bg-ground px-2 font-mono text-xs phone:text-base text-bone short:min-w-0 short:flex-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral" />
              <p className="m-0 text-[13px] text-mute short:order-1 short:basis-full">Anyone with the link sees this map and its panels as saved, with the filings behind them. It does not update, and opening it runs nothing.</p>
              {sheet && phase.copied ? <p role="status" className="m-0 text-[13px] text-bone short:order-1 short:basis-full">The share sheet did not open, so the link was copied.</p> : null}
              {phase.copyFailed ? <p role="status" className="m-0 text-[13px] text-bone short:order-1 short:basis-full">Could not copy the link. Select it above and copy it yourself.</p> : null}
              <div className="flex gap-2 short:shrink-0">
                {sheet ? (
                  <button type="button" onClick={() => share(phase)} className={SMALL}>Share…</button>
                ) : (
                  <button type="button" onClick={() => copy(phase)} className={SMALL}>{phase.copied ? "Copied" : "Copy link"}</button>
                )}
                <button type="button" onClick={() => remove(phase)} className={SMALL}>Delete link</button>
              </div>
            </>
          ) : null}
          <button type="button" onClick={() => setOpen(false)} className="self-end text-[13px] text-bone underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral short:order-2 short:ml-auto">Close</button>
        </section>
      ) : null}
    </div>
  );
}
