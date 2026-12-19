// Each request's events, saved as its stream ends (shares wave). Only what left the server for the browser is saved: the
// statements after the record check and the server's own cards, and the notices. Never the model's reply text.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigationLog, investigations } from "@/lib/db/schema";
import type { Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import { keptEvents, type Segment, type SegmentKind, type WebReply } from "./replay";

export type LogRow = { investigationId: string; kind: SegmentKind; nodeId: string | null; person: Person; events: readonly StreamEvent[]; startedAt: Date };

export async function appendLog(db: Db, row: LogRow): Promise<void> {
  await db.insert(investigationLog).values({ ...row, events: [...row.events] });
}

/**
 * `events`, passed on unchanged, saving what the screen draws once they end (or the browser leaves). A request that drew
 * nothing (refused, failed) saves nothing. A failed write never breaks the answer: the log is for reloads and links only.
 */
export async function* recorded(events: AsyncGenerator<StreamEvent>, db: Db, row: Omit<LogRow, "events" | "startedAt">): AsyncGenerator<StreamEvent> {
  const startedAt = new Date();
  const sent: StreamEvent[] = [];
  try {
    for await (const e of events) {
      sent.push(e);
      yield e;
    }
  } finally {
    const kept = keptEvents(sent);
    if (kept.length > 0) {
      try {
        await appendLog(db, { ...row, events: kept, startedAt });
      } catch (e) {
        console.error("investigation log not saved:", e instanceof Error ? e.constructor.name : "unknown");
      }
    }
  }
}

const isWebReply = (e: unknown): e is WebReply => (e as { type?: unknown } | null)?.type === "web_reply";

/**
 * A web tool's reply (Task 27), added to the newest saved request that drew `nodeId`'s panel or branch (else the newest
 * request), so a reload or a share holds what the person saw. Nothing is added when nothing is saved yet. Never throws.
 */
export async function appendWebReply(db: Db, investigationId: string, nodeId: string, reply: WebReply): Promise<void> {
  try {
    // The box's own newest request first; a row whose node is null or another box only when the box has none.
    const [row] = await db
      .select({ seq: investigationLog.seq })
      .from(investigationLog)
      .where(eq(investigationLog.investigationId, investigationId))
      .orderBy(sql`(${investigationLog.nodeId} is not distinct from ${nodeId}) desc`, desc(investigationLog.startedAt), desc(investigationLog.seq))
      .limit(1);
    if (!row) return;
    await db
      .update(investigationLog)
      .set({ events: sql`${investigationLog.events} || ${JSON.stringify([reply])}::jsonb` })
      .where(and(eq(investigationLog.investigationId, investigationId), eq(investigationLog.seq, row.seq)));
  } catch (e) {
    console.error("web reply not saved:", e instanceof Error ? e.constructor.name : "unknown");
  }
}

/** The investigation's question and saved requests, in the order they were sent; null when `owner` does not own it. */
export async function readLog(db: Db, owner: string, investigationId: string): Promise<{ question: string; segments: Segment[] } | null> {
  const [inv] = await db.select({ question: investigations.startQuestion }).from(investigations).where(and(eq(investigations.id, investigationId), eq(investigations.owner, owner)));
  if (!inv) return null;
  const rows = await db
    .select({ kind: investigationLog.kind, nodeId: investigationLog.nodeId, person: investigationLog.person, events: investigationLog.events })
    .from(investigationLog)
    .where(eq(investigationLog.investigationId, investigationId))
    .orderBy(asc(investigationLog.startedAt), asc(investigationLog.seq));
  return {
    question: inv.question,
    segments: rows.map((r) => {
      const web = r.events.filter(isWebReply);
      const events = r.events.filter((e) => !isWebReply(e)) as StreamEvent[];
      return { kind: r.kind as SegmentKind, nodeId: r.nodeId, person: r.person as Person, events, ...(web.length > 0 ? { web } : {}) };
    }),
  };
}
