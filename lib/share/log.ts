// Each request's events, saved as its stream ends (shares wave). Only what left the server for the browser is saved: the
// statements after the record check and the server's own cards, and the notices. Never the model's reply text.
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { investigationLog, investigations } from "@/lib/db/schema";
import type { Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import { keptEvents, type Segment, type SegmentKind } from "./replay";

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

/** The investigation's question and saved requests, in the order they were sent; null when `owner` does not own it. */
export async function readLog(db: Db, owner: string, investigationId: string): Promise<{ question: string; segments: Segment[] } | null> {
  const [inv] = await db.select({ question: investigations.startQuestion }).from(investigations).where(and(eq(investigations.id, investigationId), eq(investigations.owner, owner)));
  if (!inv) return null;
  const rows = await db
    .select({ kind: investigationLog.kind, nodeId: investigationLog.nodeId, person: investigationLog.person, events: investigationLog.events })
    .from(investigationLog)
    .where(eq(investigationLog.investigationId, investigationId))
    .orderBy(asc(investigationLog.startedAt), asc(investigationLog.seq));
  return { question: inv.question, segments: rows.map((r) => ({ kind: r.kind as SegmentKind, nodeId: r.nodeId, person: r.person as Person, events: r.events as StreamEvent[] })) };
}
