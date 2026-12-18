// The owner's ruling (streaming wave): a first answer's TextBlocks never carry a count or a dollar figure the model wrote. The
// live case had the model write "114 filings ... the 40 newest" beside bars that counted 235. Every number on screen is the
// server's, so a sentence with one is taken out and the server's coverage line, from what the searches really returned, is said
// in its place. Bill numbers, years, Congresses, quarters and dates are not counts and stay as written.
import { readWindow } from "@/lib/bill/words";
import { BILL_IN_TEXT, withoutBills } from "@/lib/sources/lda";

/** What the first answer's searches returned, summed from the agent's own activity (lib/ask/activity.ts). */
/** `busy`: lda.gov was too busy to answer every page, so `filings` is what was read, not all there are. */
export type Read = { filings: number; truncated: boolean; busy?: boolean; hunted: number | null; posted?: { from: string; to: string } };

const filingsWord = (n: number, plain: boolean) => `${n} ${plain ? (n === 1 ? "government form" : "government forms") : n === 1 ? "filing" : "filings"}`;

/** "What the app read: 41 filings from the Senate LDA search; the lead hunts ran on 40 of them." "" when nothing was searched. */
export function coverageLine(r: Read, plain: boolean): string {
  const search = plain ? "the lobbying search" : "the Senate LDA search";
  // Busy with nothing read is a search that could not check, never "no filings" (rules review I1).
  if (r.filings <= 0) return r.busy ? `What the app read: no ${plain ? "government forms" : "filings"}; lda.gov was busy, so ${search} could not check.` : "";
  if (r.busy) {
    const window = r.posted ? ` ${readWindow({ posted: r.posted }, plain)}` : "";
    const head = `What the app read: ${filingsWord(r.filings, plain)} from ${search} before lda.gov was busy; the rest were not read, so this is not the full count.${window}`;
    if (r.hunted === null || r.hunted <= 0) return head;
    return plain ? `${head} ${r.hunted} of them were checked for possible leads.` : `${head} The lead hunts ran on ${r.hunted} of them.`;
  }
  const head = r.truncated ? `What the app read: the first ${filingsWord(r.filings, plain)} ${search} returned` : `What the app read: ${filingsWord(r.filings, plain)} from ${search}`;
  if (r.hunted === null || r.hunted <= 0) return `${head}.`;
  return plain ? `${head}; ${r.hunted} of them were checked for possible leads.` : `${head}; the lead hunts ran on ${r.hunted} of them.`;
}

const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?";
// Numbers that are names or dates, not counts: masked before a sentence is looked at.
const NOT_COUNTS: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/g, // 2026-01-20
  new RegExp(`\\b${MONTH}\\s+\\d{1,2}\\b`, "g"), // Apr 9
  /\b\d+(?:st|nd|rd|th)\b/gi, // 119th
  /\bQ[1-4]\b/g, // Q2
  /\b(?:19|20)\d{2}\b/g, // 2025
];

/** A dollar sign, a digit, or a number spelled with "million" or "billion" left once names and dates are masked. */
function carriesCount(sentence: string): boolean {
  const masked = NOT_COUNTS.reduce((s, re) => s.replace(re, " "), withoutBills(sentence));
  return /[$\d]|\b(?:million|billion)\b/i.test(masked);
}

const COUNT = /\$?\d[\d,]*(?:\.\d+)?\s*%?(?:\s*(?:thousand|million|billion)\b)?|\b(?:million|billion)\b|%/gi;
const HELD = 0xe000; // private-use characters stand in for the masked names and dates while counts are taken out

/** A title or label with every count, dollar figure and percentage taken out; bill numbers, years, Congresses, quarters and dates stay (rules review I5). */
export function stripCounts(text: string): string {
  if (!carriesCount(text) && !text.includes("%")) return text;
  const kept: string[] = [];
  const masked = [BILL_IN_TEXT, ...NOT_COUNTS].reduce((s, re) => s.replace(re, (m) => String.fromCharCode(HELD + kept.push(m) - 1)), text);
  const out = masked.replace(COUNT, "").replace(/\s{2,}/g, " ").replace(/^[\s,;.–-]+|[\s,;–-]+$/g, "");
  return out.replace(/[\ue000-\uf8ff]/g, (c) => kept[c.charCodeAt(0) - HELD] ?? "");
}

const TEXT_BLOCK = /^(\s*[A-Za-z_]\w*\s*=\s*TextBlock\()("(?:[^"\\]|\\.)*")(\)\s*)$/;
// A period after a single capital ("S. 1367", "H.R.") or a common abbreviation does not end a sentence.
const SENTENCE_END = /(?<=[.!?])(?<!\b[A-Z]\.)(?<!\b(?:Res|Con|Inc|Co|Corp|Jr|Sr|Mr|Mrs|Ms|Dr|St|No|vs|etc)\.)\s+/;
const sentencesOf = (t: string) => t.split(SENTENCE_END).filter((s) => s.trim() !== "");

/**
 * A TextBlock statement with every sentence that carries a count or a dollar figure taken out, and `line` said once in their
 * place. Any other statement comes back as it is. null when nothing is left to say.
 */
export function scrubProseCounts(statement: string, line: string): string | null {
  const m = TEXT_BLOCK.exec(statement);
  if (!m) return statement;
  let text: string;
  try {
    text = JSON.parse(m[2] as string) as string;
  } catch {
    return statement; // not a plain string literal: the panel checks deal with it as written
  }
  const all = sentencesOf(text);
  const kept = all.filter((s) => !carriesCount(s));
  if (kept.length === all.length) return statement;
  const out = [...kept, ...(line ? [line] : [])].join(" ");
  return out === "" ? null : `${m[1]}${JSON.stringify(out)}${m[3]}`;
}

/**
 * One answer's scrubber (Task 27): the coverage line goes to the first TextBlock that lost a sentence, by statement name, so a
 * block sent again as it streams keeps it and no later block repeats it. `line` is read at each call: the counts grow.
 */
export function onceScrubber(line: () => string): (statement: string) => string | null {
  let owner: string | null = null;
  return (statement) => {
    const name = /^\s*([A-Za-z_]\w*)\s*=/.exec(statement)?.[1] ?? null;
    const mine = owner === null || owner === name;
    const out = scrubProseCounts(statement, mine ? line() : "");
    if (owner === null && out !== statement && TEXT_BLOCK.test(statement)) owner = name;
    return out;
  };
}
