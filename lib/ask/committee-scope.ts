// A question that names a Senate committee and a company (the committee board, Task 8, decision 063; any company, Task 11,
// decision 066). Read from the question's words alone: the committee by its roster name (lib/member/roster.ts) or "Senate
// Banking", exact names, case set aside, nothing fuzzy; an unknown committee is "unknown" and the app says so plainly (Review
// Focus 6). The company is either one set up in lib/money/companies.ts ("confirmed", by label or slug) or the words typed, kept
// as typed and marked "needs_resolving": a person then picks the employer spellings that count (rule 3). A company phrase that
// cannot be a name (no letter or digit, too long, control characters) is "unclear", answered plainly, never guessed. Pure.
import { committeeCodes, committeeName } from "@/lib/member/roster";
import { CONFIRMED_COMPANIES, type ConfirmedCompany } from "@/lib/money/companies";

/** The board's key: a committee and a company slug (a confirmed company's, or a resolved company's from its ticked spellings). */
export type CommitteeQuestion = { committeeCode: string; companySlug: string };
/** What a question asks for. `kind` says outright whether the company is set up or must be resolved: there is no default. */
export type CommitteeRequest = ({ kind: "confirmed" } & CommitteeQuestion) | { kind: "needs_resolving"; committeeCode: string; companyName: string };
export type CommitteeScope = ({ status: "ok" } & CommitteeRequest) | { status: "unknown" } | { status: "unclear" };

/** The longest company name read from a question. */
export const MAX_COMPANY_CHARS = 80;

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

/** The typed company name, spaces tidied; null when it cannot be a name. */
function nameOf(text: string): string | null {
  const name = text.replace(/\s+/g, " ").trim();
  if (/\p{Cc}/u.test(text) || name.length > MAX_COMPANY_CHARS || !/[\p{L}\d]/u.test(name)) return null;
  return name;
}

/** null: not the board's question. unknown: an unknown committee. unclear: a company phrase that cannot be a name. */
export function committeeScope(question: string, companies: readonly ConfirmedCompany[] = CONFIRMED_COMPANIES): CommitteeScope | null {
  const m = SHAPE.exec(question.trim());
  if (!m) return null;
  const committeeCode = committeeOf(m[1] ?? m[2] ?? "");
  if (!committeeCode) return { status: "unknown" };
  const companyName = nameOf(m[3] ?? "");
  if (!companyName) return { status: "unclear" };
  const w = words(companyName);
  const set = companies.find((c) => c.slug === w || words(c.label) === w);
  return set ? { status: "ok", kind: "confirmed", committeeCode, companySlug: set.slug } : { status: "ok", kind: "needs_resolving", committeeCode, companyName };
}

export function parseCommitteeQuestion(question: string, companies?: readonly ConfirmedCompany[]): CommitteeRequest | null {
  const s = committeeScope(question, companies);
  if (s?.status !== "ok") return null;
  return s.kind === "confirmed" ? { kind: s.kind, committeeCode: s.committeeCode, companySlug: s.companySlug } : { kind: s.kind, committeeCode: s.committeeCode, companyName: s.companyName };
}
