// The saved committee board shown when a live one is refused (Task 10, decision 065): the board statement the server itself sent
// on the saved example's live run, read back out of that example's shared link. Replaying it reads the database only: no FEC,
// no lda.gov, no model (rule 7). It is drawn under its own committee and company, in the saved-copy wording ("the person who
// saved this", never "you"), with its own read time, and a note says whether it answers what was asked (rule 5: a saved board
// is never presented as read just now, and never as another committee's or company's board).
import { parseExpression, split, tokenize, type ASTNode } from "@openuidev/lang-core";
import type { Db } from "@/lib/db/client";
import { EXAMPLES } from "@/lib/examples";
import { committeeName } from "@/lib/member/roster";
import { savedView } from "@/lib/money/board/saved-view";
import { companyBySlug } from "@/lib/money/companies";
import { committeeBoardProps, type CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { committeeScope } from "@/lib/ask/committee-scope";
import { savedOn } from "./saved-on";
import { readShare, type SavedShare } from "./store";

/** A saved board, its props already in the saved-copy wording. `readLine`: its footer's line saying when the filings were read. */
export type SavedBoard = { question: string; savedAt: string; props: CommitteeBoardProps; readLine: string };
/** What the refused request asked: its committee and company, and the PAC answer it carries (null when none was given yet). */
/** `companyLabel`: the company as asked, when it is not a confirmed company's slug (a company resolved by its spellings). */
export type AskedBoard = { committeeCode: string; companySlug: string; answer: "yes" | "no" | null; companyLabel?: string };

const BOARD_KEYS = Object.keys(committeeBoardProps.shape);
const READ_LINE = /^Read from the FEC and lda\.gov filings on /;

/** A literal OpenUI value as plain data (nulls kept); a component call or a reference inside it is not data (undefined). */
function value(n: ASTNode): unknown {
  switch (n.k) {
    case "Str":
    case "Num":
    case "Bool":
      return n.v;
    case "Null":
      return null;
    case "Arr":
      return n.els.map(value);
    case "Obj":
      return Object.fromEntries(n.entries.map(([k, v]) => [k, value(v)]));
    default:
      return undefined;
  }
}

/** `committee_board = CommitteeBoard(...)` read back into its props, checked against the board's schema; null otherwise. */
export function readCommitteeBoard(text: string): CommitteeBoardProps | null {
  try {
    const st = split(tokenize(text))[0];
    const root = st ? parseExpression(st.tokens) : null;
    if (root?.k !== "Comp" || root.name !== "CommitteeBoard") return null;
    const obj = Object.fromEntries(root.args.flatMap((a, i) => (BOARD_KEYS[i] === undefined ? [] : [[BOARD_KEYS[i], value(a)]])));
    const parsed = committeeBoardProps.safeParse(obj);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The newest board the server wrote (`by: "app"`) in a shared link's saved events, in the saved-copy wording. Null when there
 * is none, when its PAC question is still waiting (its buttons would answer for a board that is not the visitor's), or when it
 * has no read time (a saved board must say when its filings were read).
 */
export function savedBoardOf(share: SavedShare): SavedBoard | null {
  const texts = share.snapshot.segments.flatMap((s) => s.events.flatMap((e) => (e.type === "statements" && e.by === "app" && e.text.startsWith("committee_board = CommitteeBoard(") ? [e.text] : [])));
  const props = texts.length > 0 ? readCommitteeBoard(texts[texts.length - 1]!) : null;
  const readLine = props?.footer.lines.find((l) => READ_LINE.test(l));
  if (!props || props.pacQuestion?.answer === "waiting" || !readLine) return null;
  return { question: share.snapshot.question, savedAt: share.savedAt, props: savedView(props), readLine };
}

/** The saved example board on the home page (lib/examples.ts: the example whose question is a committee board's), from its
 *  shared link in this database; null when there is none here (production before its share row is copied, decision 065). */
export async function savedExampleBoard(db: Db): Promise<SavedBoard | null> {
  const kept = savedExamples.get(db);
  if (kept) return kept;
  const example = EXAMPLES.find((e) => committeeScope(e.question)?.status === "ok");
  const share = example ? await readShare(db, example.shareId) : null;
  const board = share ? savedBoardOf(share) : null;
  if (board) savedExamples.set(db, board); // a missing row or a read that throws is asked again next time
  return board;
}
/** The saved example, read once per process and database: the share never changes and is ~344 KB (final review Minor). */
const savedExamples = new WeakMap<Db, SavedBoard>();

const asked = (a: AskedBoard): string => `${committeeName(a.committeeCode) ?? a.committeeCode} and ${a.companyLabel ?? companyBySlug(a.companySlug)?.label ?? a.companySlug}`;

/**
 * The plain line above a saved board shown for a refused request. It opens with `reason`, the refusal's own line, so the reason is
 * on the first screen (the limit notice itself comes after the board, which can be thousands of pixels tall); then whether the
 * board answers what was asked, and when its filings were read.
 */
export function fallbackNote(saved: SavedBoard, a: AskedBoard, reason: string): string {
  const { props: p } = saved;
  const when = `saved ${savedOn(saved.savedAt)}`;
  const head = `${reason} No fresh board was built, so`;
  if (p.committee.code !== a.committeeCode || p.company.slug !== a.companySlug) {
    return `${head} this is a saved example for a different question, "${saved.question}", ${when}. It is not a board for ${asked(a)}. ${saved.readLine}`;
  }
  const theirs = p.pacQuestion?.answer ?? null;
  if (a.answer !== null && a.answer !== theirs) {
    return `${head} this is the saved example board for the same committee and company, ${when}, but the person who saved it answered ${theirs} to the PAC question and you answered ${a.answer}: its PAC column follows their answer, not yours. ${saved.readLine}`;
  }
  return `${head} this is the saved example board for the same committee and company, ${when}. ${saved.readLine}`;
}
