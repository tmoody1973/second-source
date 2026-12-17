// The WHO screen's answer to the GUESS screen. Apart from lib/learn/story.ts so the browser never loads the saved records.
import type { LearnStory } from "./story";

/** "You guessed about 20. The forms name 58." Within a fifth of the count reads "Close". Null guess: the count alone. */
export function verdict(s: Pick<LearnStory, "count">, guess: number | null): string {
  const n = s.count.names;
  if (guess === null) return `The forms name ${n}.`;
  return `You guessed about ${guess}. ${Math.abs(guess - n) <= n * 0.2 ? "Close: the" : "The"} forms name ${n}.`;
}
