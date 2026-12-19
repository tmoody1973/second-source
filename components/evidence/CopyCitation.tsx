"use client";
// "Copy citation" on a figure (Task 30b, item 7). The text is written by lib/panel/citation.ts when pressed; this puts it on the clipboard,
// says so, and when the browser refuses, shows the text to select by hand. Never a blank or a silent failure.
import { useEffect, useId, useState } from "react";

type State = "idle" | "copied" | "failed";

/** `cite`: writes the citation, called on the press, so its day is read then. */
export function CopyCitation({ cite, what }: { cite: () => string; what: string }) {
  const [state, setState] = useState<State>("idle");
  const [text, setText] = useState("");
  const id = useId();
  useEffect(() => {
    if (state !== "copied") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);
  const copy = async () => {
    const t = cite();
    setText(t);
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(t);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <span className="flex flex-col gap-1 text-xs">
      <span className="flex flex-wrap items-center gap-x-2">
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy citation for ${what}`}
          className="min-h-6 cursor-pointer font-mono text-xs uppercase tracking-wider text-coral underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral"
        >
          Copy citation
        </button>
        <span role="status" className="text-mute">{state === "copied" ? "Copied" : ""}</span>
      </span>
      {state === "failed" ? (
        <>
          <label htmlFor={id} className="text-bone">Could not copy. Select the citation below and copy it.</label>
          <textarea id={id} readOnly value={text} rows={4} onFocus={(e) => e.currentTarget.select()} className="w-full resize-y rounded-none border border-rule bg-ground p-2 font-mono text-xs max-md:text-base text-bone" />
        </>
      ) : null}
    </span>
  );
}
