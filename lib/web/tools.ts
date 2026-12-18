// The two web tools the panel calls through /api/tools (Task 26): web_coverage ("Has this been reported?") and check_article
// ("Check against the filings"). The query is built here from the name the node's own filings give it, never from browser
// text; one search per click, cached by query. Web results are never written as records, never drawn, never counted, and
// never reach a model prompt (rule 2).
import { getBillTool, type ToolSources } from "@/lib/agent/tools";
import { parseBillId } from "@/lib/sources/lda";
import type { Db } from "@/lib/db/client";
import { parseNodeId } from "@/lib/domain";
import { getLead } from "@/lib/leads/store";
import { ownsLeadHunt } from "@/lib/leads/hunts";
import { existingNodes } from "@/lib/ask/persist";
import { cachedFor } from "@/lib/map/tap-context";
import type { SubjectKind } from "@/lib/panel/facts";
import { factRows } from "@/lib/panel/rows";
import { subjectTitle } from "@/lib/panel/statements";
import { readArticle } from "./article";
import { compareArticle, coreName, type CheckRow, type Comparison } from "./compare";
import { resultId } from "./ids";
import type { HttpDeps } from "./monid";
import { clearSaidCache } from "./member";
import { newsQuery, searchNews, webCaps, type Ran, type WebEnv, type WebHit } from "./search";

export type WebDeps = { env: WebEnv; http?: HttpDeps; now?: () => number };
export type WebSubjectArgs = { investigationId: string; nodeId?: string; leadId?: string };

export type CoverageReply = {
  status: "ok" | "none" | "could_not_check" | "no_name";
  subject: string | null;
  query: string | null;
  /** id is what check_article takes back; null when articles cannot be checked here (no Monid key). */
  results: (WebHit & { id: string | null })[];
  ran: Ran | null;
  /** Set when this reply was served from an earlier identical search: when that search ran. No new call was made. */
  savedAt: string | null;
};
/** `savedAt`: set only on a saved copy's replay (lib/share/replay.ts), when the article was read. A live check has none. */
export type CheckReply = { status: "ok" | "unreadable"; domain: string; rows: readonly CheckRow[]; checked: Comparison["checked"] | null; ran: Ran[]; ms: number; savedAt?: string | null };

const SUBJECT_OF: Readonly<Record<string, SubjectKind>> = { registrant: "registrant", client: "client", lobbyist: "lobbyist", bill: "bill" };
const TTL_MS = 6 * 3_600_000;
const MAX_CACHED = 200;
// ponytail: per-instance cache; a shared table if repeat searches across instances ever cost enough to matter.
const searches = new Map<string, { at: number; search: Awaited<ReturnType<typeof searchNews>> }>();

/** The box a web call is about, when this guest may ask: a box on their map, or the subject of a lead their hunt raised. */
export async function webSubject(db: Db, owner: string, a: WebSubjectArgs): Promise<string | null> {
  if (a.nodeId !== undefined) {
    const onMap = await existingNodes(db, owner, a.investigationId);
    return onMap?.includes(a.nodeId) ? a.nodeId : null;
  }
  if (a.leadId === undefined || !(await ownsLeadHunt(db, owner, a.investigationId, a.leadId))) return null;
  return (await getLead(db, a.leadId))?.subjectNodeId ?? null;
}

async function nameOf(db: Db, node: string, sources: ToolSources): Promise<{ name: string | null; bill: boolean }> {
  const p = parseNodeId(node);
  const title = subjectTitle(node, factRows(await cachedFor(db, node)));
  if (p?.kind !== "bill") return { name: title, bill: false };
  const b = parseBillId(p.identifier);
  const r = b ? await getBillTool(b, { db, sources }).catch(() => null) : null;
  const words = r?.status === "ok" ? r.records[0]?.title : undefined;
  return { name: words ? `${title}: ${words}` : title, bill: true };
}

/**
 * The one box on this map on the other side of `node`'s filings: its client, for a firm, or its firm, for a client (Task 27).
 * A story about who hired whom names both, so a search for one box alone finds that box's other stories. None, or several,
 * gives null and the box is searched by its own name. An in-house filer is not its own counterpart.
 */
async function counterpart(db: Db, node: string, onMap: readonly string[]): Promise<string | null> {
  const p = parseNodeId(node);
  if (p?.kind !== "client" && p?.kind !== "registrant") return null;
  const rows = factRows(await cachedFor(db, node));
  const other = new Set(rows.flatMap((r) => (p.kind === "client" ? (r.firm ? [`registrant:${r.firm.id}`] : []) : r.client ? [`client:${r.client.id}`] : [])));
  const shown = onMap.filter((n) => other.has(n));
  if (shown.length !== 1) return null;
  const name = subjectTitle(shown[0]!, factRows(await cachedFor(db, shown[0]!)));
  const own = subjectTitle(node, rows);
  return name && own && coreName(name).toLowerCase() !== coreName(own).toLowerCase() ? name : null;
}

/** `onMap`: the boxes on the investigation's map, so a firm and its one client there are searched together. */
export async function webCoverage(db: Db, node: string, deps: WebDeps, sources: ToolSources, onMap: readonly string[] = []): Promise<CoverageReply> {
  const { name, bill } = await nameOf(db, node, sources);
  if (!name) return { status: "no_name", subject: null, query: null, results: [], ran: null, savedAt: null };
  const pair = bill ? null : await counterpart(db, node, onMap);
  const firstIsFirm = parseNodeId(node)?.kind === "registrant";
  const query = pair === null ? newsQuery(name, bill) : newsQuery(firstIsFirm ? `${name} for ${pair}` : `${pair} for ${name}`);
  const now = deps.now ?? Date.now;
  const hit = searches.get(query);
  const fresh = hit && now() - hit.at < TTL_MS ? hit : null;
  const search = fresh?.search ?? (await searchNews(query, deps.env, deps.http));
  if (!fresh && search.status !== "could_not_check") {
    if (searches.size >= MAX_CACHED) searches.delete(searches.keys().next().value as string);
    searches.set(query, { at: now(), search });
  }
  const secret = webCaps(deps.env).check ? deps.env.resultSecret : undefined;
  const results = search.status === "ok" ? search.hits.map((h) => ({ ...h, id: secret ? resultId(secret, node, h.url) : null })) : [];
  return { status: search.status, subject: name, query, results, ran: search.ran, savedAt: fresh ? new Date(fresh.at).toISOString() : null };
}

/** `url` must come from resultUrl: an id this server issued for this box, never a URL the browser sent. */
export async function checkArticle(db: Db, node: string, url: string, deps: WebDeps): Promise<CheckReply> {
  const key = deps.env.monidKey ?? "";
  const subject = SUBJECT_OF[parseNodeId(node)?.kind ?? ""] ?? "client";
  const t0 = performance.now();
  const domain = new URL(url).hostname.replace(/^www\./, "");
  const [article, records] = await Promise.all([readArticle(url, key, deps.http), cachedFor(db, node)]);
  if (article.status !== "ok") return { status: "unreadable", domain, rows: [], checked: null, ran: article.ran, ms: Math.round(performance.now() - t0) };
  const name = subjectTitle(node, factRows(records)) ?? node;
  const c = compareArticle(article.text, records, subject, name);
  return { status: "ok", domain, rows: c.rows, checked: c.checked, ran: article.ran, ms: Math.round(performance.now() - t0) };
}

/** Test seam: forget cached searches. */
export const clearWebCache = (): void => {
  searches.clear();
  clearSaidCache();
};
