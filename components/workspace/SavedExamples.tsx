// The saved examples (Task 27): shared links' saved copies, so a click replays records and makes no search or model call.
// On the home screen, and under "Live answers are paused" when AI Gateway will not take a live answer (fix 6c).
import { EXAMPLES } from "@/lib/examples";
import { savedOn } from "@/lib/share/saved-on";

export function SavedExamples({ labelledBy }: { labelledBy: string }) {
  return (
    <ul aria-labelledby={labelledBy} className="m-0 flex w-full list-none flex-col gap-2 p-0">
      {EXAMPLES.map((e) => (
        <li key={e.shareId}>
          <a href={`/s/${e.shareId}`} className="flex flex-col gap-1 border-2 border-bone px-4 py-3 text-bone hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
            <span className="font-mono text-xs uppercase tracking-[0.08em] text-coral">Saved {savedOn(e.savedAt)}</span>
            <span className="text-[15px] font-semibold">{e.question}</span>
            <span className="text-[13px] text-mute">{e.shows}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
