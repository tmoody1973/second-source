"use client";
// The one text field: a question, a bill number, a name or pasted text. Task 19 wires onSubmit.
import { useId, useState, type FormEvent } from "react";

export const ASK_LIMIT = 6000;

export function AskBox({ onSubmit }: { onSubmit: (text: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const tooLong = text.length > ASK_LIMIT;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!tooLong && text.trim() !== "") onSubmit(text);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-1 text-bone">
      <label htmlFor={id} className="text-xs text-mute">Ask or enter a name</label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? `${id}-limit` : undefined}
          className="h-11 min-w-0 flex-1 rounded-none border-2 border-bone bg-panel px-2.5 text-sm text-bone"
        />
        <button type="submit" disabled={tooLong} className="h-11 min-w-11 rounded-none border-2 border-bone bg-panel px-4 text-[13px] font-medium text-bone disabled:text-mute">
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
