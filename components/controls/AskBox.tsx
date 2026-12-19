"use client";
// The one text field: a question, a bill number, a name or pasted text. Task 19 wires onSubmit.
import { useId, useRef, useState, type FormEvent } from "react";

export const ASK_LIMIT = 6000;

type AskBoxProps = {
  onSubmit: (text: string) => void;
  label?: string;
  /** The top bar's compact form (mockup 01): the label is read by screen readers only. */
  compact?: boolean;
  /** Text already in the box, not yet asked (the walkthrough's last screen, Task 32a). */
  initial?: string;
  /** A real question to start from (T30a); the label still names the field. */
  placeholder?: string;
};

export function AskBox({ onSubmit, label = "Ask or enter a name", compact = false, initial = "", placeholder }: AskBoxProps) {
  const id = useId();
  const [text, setText] = useState(initial);
  // Coming into the box selects what is in it, so typing replaces the last question (Job C). A click's mouseup would put the
  // caret down right after; it is held back only for the click that brought focus here.
  const clickedIn = useRef(false);
  // The box still holds the last question as it was asked (Task 30b, j): a paste then replaces all of it, wherever the caret or
  // selection is, since a right-click, a second click or Cmd+V after Enter can leave the caret inside it.
  const untouched = useRef(initial !== "");
  const tooLong = text.length > ASK_LIMIT;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (tooLong || text.trim() === "") return;
    untouched.current = true;
    onSubmit(text);
  };
  return (
    <form onSubmit={submit} className={`flex flex-col gap-1 text-bone ${compact ? "min-w-0 max-w-[640px] flex-1 max-md:basis-full" : ""}`}>
      <label htmlFor={id} className={compact ? "sr-only" : "text-xs text-mute"}>{label}</label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={text}
          onChange={(e) => {
            untouched.current = false;
            setText(e.target.value);
          }}
          onPaste={(e) => {
            if (!untouched.current) return;
            e.preventDefault();
            untouched.current = false;
            setText(e.clipboardData.getData("text/plain"));
          }}
          onMouseDown={(e) => {
            clickedIn.current = document.activeElement !== e.currentTarget;
          }}
          onFocus={(e) => e.currentTarget.select()}
          onMouseUp={(e) => {
            if (clickedIn.current) e.preventDefault();
            clickedIn.current = false;
          }}
          placeholder={placeholder}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? `${id}-limit` : undefined}
          className={`h-11 min-w-0 flex-1 rounded-none border-2 border-bone bg-panel text-bone placeholder:text-mute ${compact ? "px-3.5 text-[15px]" : "px-2.5 text-sm"} max-md:text-base`}
        />
        <button type="submit" disabled={tooLong} className="h-11 min-w-11 rounded-none border-2 border-bone bg-panel px-4 text-[13px] font-medium uppercase tracking-[0.06em] text-bone disabled:text-mute">
          Submit
        </button>
      </div>
      {tooLong ? (
        <p id={`${id}-limit`} role="alert" className="m-0 text-xs text-coral">
          Too long: the limit is {ASK_LIMIT.toLocaleString("en-US")} characters and this is {text.length.toLocaleString("en-US")}.
        </p>
      ) : null}
    </form>
  );
}
