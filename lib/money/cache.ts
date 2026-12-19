// The committee board cache (decision 064): a board's two reads, the money (committeeMoney) and the PAC evidence (pacEvidence),
// kept per committee, company and Eastern day, so a box press or a PAC answer the same day reads no source again. The key never
// holds the PAC answer: the money is always read with the company's candidate PAC (decision 063). A read with any part that
// could not be checked is not stored, so the next build reads again instead of showing a passing failure all day (rule 5).
// A page-capped read is stored with its partial marks, so the board still says partial. The same table also keeps, under committee
// codes no committee has (`~employers`, `~prepaid`), a resolved company's spellings for the day and its one-build token
// (decision 066): no migration. Server-only.
import { and, eq, lt } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { committeeBoardCache } from "@/lib/db/schema";
import type { CommitteeMoney } from "./committee-money";
import type { PacEvidence } from "./pac-evidence";
import type { Spellings } from "./resolver";

/** The stored payload's shape version, kept inside the row's payload (no column: migration 0014 is already applied). A row at
 *  any other version, or with none, is a miss and is replaced on the next put. Raise it whenever BoardReads changes shape. */
export const BOARD_CACHE_VERSION = 2; // 2: evidence may be null (a company resolved by its spellings has no PAC set up)

/** `day`: the Eastern calendar day the reads were made on (YYYY-MM-DD). */
export type BoardKey = { committeeCode: string; companySlug: string; day: string };
/** `evidence` null: the company has no candidate PAC (a company resolved by its spellings, decision 066), so none was read. */
export type BoardReads = { money: CommitteeMoney; evidence: PacEvidence | null };
/** `readAt`: when the sources were read (ISO), so the board can say so and never pass an earlier read off as just now. */
export type CachedBoard = BoardReads & { readAt: string };

/** Reasons a seat is unchecked that are facts of the roster snapshot, not a source that failed: reading again changes nothing. */
const ROSTER_GAPS: ReadonlySet<string> = new Set(["not_in_legislators", "no_candidate_id"]);

/** True when any part of the reads is a source that did not answer: a could-not-check channel or side, an unread lobbyist's
 *  report, or the PAC cross-check that could not be read (null). Walks the whole payload so no channel can be missed. */
export function readFailed(x: unknown): boolean {
  if (Array.isArray(x)) return x.some(readFailed);
  if (x === null || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  if (o.status === "could_not_check" && !ROSTER_GAPS.has(String(o.reason))) return true;
  if (Array.isArray(o.unreadLobbyists) && o.unreadLobbyists.length > 0) return true;
  if ("receivedSideTotal" in o && o.receivedSideTotal === null) return true;
  return Object.values(o).some(readFailed);
}

const isObject = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === "object" && !Array.isArray(x);

/** A minimal structural check (no schema exists for these types): this version's payload, and the shape the board reads first,
 *  under this very key. */
function boardReadsOf(payload: unknown, key: BoardKey): BoardReads | null {
  if (!isObject(payload) || payload.v !== BOARD_CACHE_VERSION || !isObject(payload.money) || !(payload.evidence === null || isObject(payload.evidence))) return null;
  const { money, evidence } = payload;
  if (!isObject(money.committee) || money.committee.code !== key.committeeCode || !Array.isArray(money.members) || !isObject(money.company)) return null;
  if (evidence !== null && (!isObject(evidence.committee) || typeof evidence.committee.id !== "string" || typeof evidence.grade !== "string")) return null;
  return { money: money as unknown as CommitteeMoney, evidence: evidence as unknown as PacEvidence | null };
}

const where = (key: BoardKey) =>
  and(eq(committeeBoardCache.committeeCode, key.committeeCode), eq(committeeBoardCache.companySlug, key.companySlug), eq(committeeBoardCache.day, key.day));

/** The reads kept under this key, or null: none kept, or a row that is not this version's board reads (a miss, replaced on put). */
export async function getCachedBoard(db: Db, key: BoardKey): Promise<CachedBoard | null> {
  const [row] = await db.select().from(committeeBoardCache).where(where(key)).limit(1);
  if (!row) return null;
  const reads = boardReadsOf(row.payload, key);
  if (!reads) {
    console.warn("committee board cache: a stored row is not this version's board reads; reading again");
    return null;
  }
  return { ...reads, readAt: row.createdAt.toISOString() };
}

/** Keeps the reads under this key (replacing any row there), unless part of them could not be checked. Returns whether kept. */
export async function putCachedBoard(db: Db, key: BoardKey, reads: BoardReads, readAt: Date): Promise<boolean> {
  if (readFailed(reads)) return false;
  const row = { committeeCode: key.committeeCode, companySlug: key.companySlug, day: key.day, payload: { v: BOARD_CACHE_VERSION, money: reads.money, evidence: reads.evidence }, createdAt: readAt };
  await db.insert(committeeBoardCache).values(row).onConflictDoUpdate({
    target: [committeeBoardCache.committeeCode, committeeBoardCache.companySlug, committeeBoardCache.day],
    set: { payload: row.payload, createdAt: readAt },
  });
  // Best effort (final review Minor): no read uses a row from an earlier day, since every key holds its own day. Only days strictly
  // before this put's day go; today's rows and a later day's (another instance's clock past midnight) are never touched.
  await db.delete(committeeBoardCache).where(lt(committeeBoardCache.day, key.day)).catch((e: unknown) => console.error(`committee board: pruning old cache rows failed (${e instanceof Error ? e.constructor.name : typeof e})`));
  return true;
}

/** Rows that are not boards: keyed under committee codes no Senate committee has, so a board key can never reach them. */
const SPELLINGS = "~employers";
const PREPAID = "~prepaid";
/** A typed company name as the spellings cache keys it: case and runs of spaces aside. */
const nameKey = (company: string): string => company.trim().replace(/\s+/g, " ").toLowerCase();

/** The spellings found for this name today, or null: none kept, or a row that is not this version's. */
export async function getCachedSpellings(db: Db, company: string, day: string): Promise<Spellings | null> {
  const [row] = await db.select().from(committeeBoardCache).where(where({ committeeCode: SPELLINGS, companySlug: nameKey(company), day })).limit(1);
  const p = row?.payload as { v?: unknown; spellings?: Spellings } | undefined;
  const got = p?.v === BOARD_CACHE_VERSION ? p.spellings : undefined;
  return got && (got.status === "found" || got.status === "none") ? got : null;
}

/** Keeps what the source answered (found, or none) for this name and day; could not check is never kept (rule 5). */
export async function putCachedSpellings(db: Db, company: string, day: string, spellings: Spellings): Promise<boolean> {
  if (spellings.status === "could_not_check") return false;
  const row = { committeeCode: SPELLINGS, companySlug: nameKey(company), day, payload: { v: BOARD_CACHE_VERSION, spellings } };
  await db.insert(committeeBoardCache).values(row).onConflictDoUpdate({ target: [committeeBoardCache.committeeCode, committeeBoardCache.companySlug, committeeBoardCache.day], set: { payload: row.payload } });
  return true;
}

/** A live resolver read took one of the hour's live boards: the first board built from its spellings in this investigation
 *  uses that same slot (decision 066: the read and the build are one live build). */
export async function putPrepaid(db: Db, investigationId: string, day: string, at: Date): Promise<void> {
  const row = { committeeCode: PREPAID, companySlug: investigationId, day, payload: { v: BOARD_CACHE_VERSION }, createdAt: at };
  await db.insert(committeeBoardCache).values(row).onConflictDoNothing();
}

/** Takes the investigation's token for `day` if it has one: one delete, so two requests at once can never both take it. A token
 *  from another day is never taken: that day's read is not this build's. */
export async function takePrepaid(db: Db, investigationId: string, day: string): Promise<boolean> {
  const gone = await db.delete(committeeBoardCache).where(and(eq(committeeBoardCache.committeeCode, PREPAID), eq(committeeBoardCache.companySlug, investigationId), eq(committeeBoardCache.day, day))).returning({ day: committeeBoardCache.day });
  return gone.length > 0;
}
