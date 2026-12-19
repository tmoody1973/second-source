// A question that names a Senate committee and a company (the committee board, Task 8, decision 063). Read from the question's
// words alone: the committee by its roster name (lib/member/roster.ts) or "Senate Banking", the company by a confirmed company's
// label or slug (lib/money/companies.ts). Exact names, case set aside: nothing fuzzy. A question of the board's shape whose
// committee or company is not set up is "unknown", and the app says so plainly (Review Focus 6); it is never guessed. Pure.
import { committeeCodes, committeeName } from "@/lib/member/roster";
import { CONFIRMED_COMPANIES, companyBySlug } from "@/lib/money/companies";

export type CommitteeQuestion = { committeeCode: string; companySlug: string };
export type CommitteeScope = ({ status: "ok" } & CommitteeQuestion) | { status: "unknown" };

// "Which <committee> members appear in <company>'s money records?" and "Which members of <committee> appear in ...".
const SHAPE = /^(?:which|what)\s+(?:members\s+of\s+(.+?)|(.+?)\s+members)\s+appear\s+in\s+(.+?)(?:'s|’s|'|’)\s+money\s+records\s*\??$/i;
const SENATE = /^S[A-Z]{3}$/; // the board's committee box is backed only for a Senate code (lib/map/backing.ts)
/** Short names people use, each an exact phrase. ponytail: Banking only; add a committee's when its board is asked for. */
const ALIASES: Readonly<Record<string, string>> = { "senate banking": "SSBK" };

const words = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();
/** "the Senate Banking Committee" and "Senate Banking" are the same words; nothing else is set aside. */
const committeeWords = (s: string): string => words(s).replace(/^the /, "").replace(/ committee$/, "");

function committeeOf(text: string): string | null {
  const w = committeeWords(text);
  if (Object.hasOwn(ALIASES, w)) return ALIASES[w]!;
  return committeeCodes().find((code) => SENATE.test(code) && committeeWords(committeeName(code) ?? "") === w) ?? null;
}

function companyOf(text: string): string | null {
  const w = words(text);
  return companyBySlug(w)?.slug ?? CONFIRMED_COMPANIES.find((c) => words(c.label) === w)?.slug ?? null;
}

/** null: not the board's question. unknown: the board's question, about a committee or company with no records set up. */
export function committeeScope(question: string): CommitteeScope | null {
  const m = SHAPE.exec(question.trim());
  if (!m) return null;
  const committeeCode = committeeOf(m[1] ?? m[2] ?? "");
  const companySlug = companyOf(m[3] ?? "");
  return committeeCode && companySlug ? { status: "ok", committeeCode, companySlug } : { status: "unknown" };
}

export function parseCommitteeQuestion(question: string): CommitteeQuestion | null {
  const s = committeeScope(question);
  return s?.status === "ok" ? { committeeCode: s.committeeCode, companySlug: s.companySlug } : null;
}
