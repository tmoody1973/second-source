// Does a question name an act or a topic instead of a bill number? Pure and client-safe: the ask box checks it before anything
// is sent, so a name like "the CHIPS acts" is resolved to real bills (lib/bills/search.ts) and the person picks one before any
// model call. A bill number, a question about a person or company, or anything else goes as typed.
import { billsIn, ordinal } from "@/lib/sources/lda";

/** The first Congress scripts/bills/load-bulk.mjs loads: named-act search covers this one to the current one. */
export const LOADED_FROM = 117;

const LEAD = /^(?:please\s+)?(?:(?:show|tell)\s+me\s+|find\s+|list\s+)?(?:who\s+(?:has\s+|have\s+)?(?:lobbied|lobbies|lobby)|lobbying|lobbyists?)\s+(?:for|on|about|over|regarding)\s+/i;
const NAMES_A_MEASURE = /\b(?:acts?|laws?|bills?|legislation)\b/i;
const QUESTION_START = /^(?:who|whom|whose|what|which|how|why|when|where|is|are|was|were|does|do|did|show|tell|list|find|give|can|could)\b/i;
const MAX_TOPIC_WORDS = 6;

/** The words to search bill titles for, or null when the question should go as typed. */
export function actQuery(question: string): { phrase: string } | null {
  const q = question.trim();
  if (q === "" || billsIn(q).length > 0) return null;
  const lead = LEAD.exec(q);
  const rest = (lead ? q.slice(lead[0].length) : q).replace(/[\s?.!]+$/, "").trim();
  if (rest === "") return null;
  // Any other question ("Who newly lobbied on the NO FAKES Act in 2025?") asks more than which bill: as typed.
  if (!lead && (q.includes("?") || QUESTION_START.test(q))) return null;
  if (NAMES_A_MEASURE.test(rest)) return { phrase: rest };
  const words = rest.split(/\s+/);
  if (words.length > MAX_TOPIC_WORDS) return null;
  // "who lobbied on insulin prices": a topic in lower case. "Who lobbies for Anthropic?" names a company: as typed.
  if (lead) return /[A-Z]/.test(rest) ? null : { phrase: rest };
  // A bare name ("Anthropic", "Sen. Maria Cantwell") is a person or company; a topic has a word in lower case ("AI voice cloning").
  return words.every((w) => /^[^a-z]*[A-Z]/.test(w)) ? null : { phrase: rest };
}

/** The question asked once a bill is picked: its number and its own Congress, and "lobbied on" whatever was typed (rule 4). */
export const pickQuestion = (b: { label: string; congress: number }): string => `Who lobbied on ${b.label} in the ${ordinal(b.congress)} Congress?`;
