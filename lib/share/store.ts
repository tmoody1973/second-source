// Shared links (shares wave): a frozen copy of an investigation's log under an unguessable id. The copy carries the question,
// the saved requests and the bill a preview names; never the owner, a guest id, a network key, spend or the investigation id.
import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigations, shares } from "@/lib/db/schema";
import { readLog } from "./log";
import type { Segment } from "./replay";

/** 1 MB of saved events: a long investigation of a dozen taps is about a tenth of it. */
export const MAX_SHARE_BYTES = 1_000_000;
const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;

export type Snapshot = { v: 1; question: string; bill: { label: string; title: string } | null; segments: Segment[] };
export type SavedShare = { snapshot: Snapshot; savedAt: string };
export type CreateResult = { status: "ok"; id: string } | { status: "not_found" } | { status: "empty" } | { status: "too_large" };

/** 128 random bits: not sequential, not guessable. */
export const newShareId = (): string => randomBytes(16).toString("base64url");
export const isShareId = (id: string): boolean => SHARE_ID.test(id);

const STRING = '"(?:[^"\\\\]|\\\\.)*"';
const CARD = new RegExp(`^bill_card = BillTimeline\\(\\{label: (${STRING}), congress: \\d+, title: (${STRING})`);

/** The bill's number and title from the bill card the server wrote from Congress.gov (`by: "app"`); a model statement never counts. */
export function billOf(segments: readonly Segment[]): Snapshot["bill"] {
  for (const seg of segments) {
    for (const e of seg.events) {
      const m = e.type === "statements" && e.by === "app" ? CARD.exec(e.text) : null;
      if (m) return { label: JSON.parse(m[1]!) as string, title: JSON.parse(m[2]!) as string };
    }
  }
  return null;
}

export async function createShare(db: Db, owner: string, investigationId: string): Promise<CreateResult> {
  const log = await readLog(db, owner, investigationId);
  if (log === null) return { status: "not_found" };
  if (log.segments.length === 0) return { status: "empty" };
  // A NearMatch statement names its investigation; the copy never does (a link runs no tool, so it needs no id).
  const text = JSON.stringify({ v: 1, question: log.question, bill: billOf(log.segments), segments: log.segments } satisfies Snapshot).replaceAll(investigationId, "saved");
  const snapshot = JSON.parse(text) as Snapshot;
  const bytes = Buffer.byteLength(text);
  if (bytes > MAX_SHARE_BYTES) return { status: "too_large" };
  const id = newShareId();
  await db.insert(shares).values({ id, investigationId, snapshot, bytes });
  return { status: "ok", id };
}

/** The saved copy behind a link, read from the database only: no model, no lda.gov, no Congress.gov, no Monid. */
export async function readShare(db: Db, id: string): Promise<SavedShare | null> {
  if (!isShareId(id)) return null;
  const [row] = await db.select({ snapshot: shares.snapshot, createdAt: shares.createdAt }).from(shares).where(eq(shares.id, id));
  return row ? { snapshot: row.snapshot as Snapshot, savedAt: row.createdAt.toISOString() } : null;
}

/** Deletes a link if `owner` owns its investigation. */
export async function deleteShare(db: Db, owner: string, id: string): Promise<boolean> {
  if (!isShareId(id)) return false;
  const mine = db.select({ id: investigations.id }).from(investigations).where(eq(investigations.owner, owner));
  const gone = await db.delete(shares).where(and(eq(shares.id, id), inArray(shares.investigationId, mine))).returning({ id: shares.id });
  return gone.length > 0;
}
