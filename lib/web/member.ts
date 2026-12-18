// "What is <last name> saying about this bill?" (member_said): three Monid calls at once, all web results (rule 2), none a
// record, a line, a count or a model input, and nothing summarised: each item is shown as said, with its date and link.
// - Their posts on X: Crawl4AI's /x/search (`from:<handle> since:<introduced>`), only from the handle congress-legislators
//   lists for this bioguide id, never a repost or another account, kept only when the post names the bill's number or short
//   title and is dated since the bill was introduced. The match is by handle: Crawl4AI's rows carry the handle as `author`
//   and no numeric account id, so a twitter_id cannot be compared (decision 051). A visitor's timeline reaches only an account's newest few hundred posts, so the window read is reported too.
// - Their official website: Exa (lite) on the website's domain only, published since the bill was introduced, kept only when
//   the page's title names the bill (the search is by meaning, so it also returns their releases on other bills).
// - The news: Exa (lite, news), published since the bill was introduced, kept only when the headline names the member's
//   last name (the search is by meaning, so it also returns stories on the bill's subject that never mention them).
// A result with no date is left out: it cannot be shown to be from since the bill was introduced.
// Monid catalogue checked 2026-12-17: crawl4ai /x/search $0.00031 a call, healthy; exa /search lite $0.004 a call.
import type { MemberProfileProps } from "@/lib/openui/member-schema";
import type { CongressBill } from "@/lib/sources/congress";
import { billsIn, shortTitle } from "@/lib/sources/lda";
import { monidRun, type HttpDeps } from "./monid";
import { hitsOf, httpUrl, type Ran, type WebEnv, type WebHit } from "./search";

export type SaidPost = { text: string; url: string; date: string | null };
export type SaidReply = {
  member: string;
  bill: string;
  /** The day the bill was introduced: nothing older is asked for. */
  since: string | null;
  posts: {
    status: "ok" | "none" | "no_account" | "could_not_check";
    handle: string | null;
    items: SaidPost[];
    /** The posts the search reached: how many and the days of the oldest and newest; partial when X stopped short. */
    read: { count: number; from: string | null; to: string | null; partial: boolean } | null;
    ran: Ran | null;
  };
  site: { status: "ok" | "none" | "no_site" | "could_not_check"; domain: string | null; hits: WebHit[]; ran: Ran | null };
  news: { status: "ok" | "none" | "could_not_check"; hits: WebHit[]; ran: Ran | null };
  /** Set when served from an earlier identical search: when that search ran. No new call was made. */
  savedAt: string | null;
};

const X_TIMEOUT_MS = 75_000;
const EXA_TIMEOUT_MS = 20_000;
const X_HOSTS = new Set(["x.com", "twitter.com", "mobile.twitter.com"]);
const day = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** True when the text names this bill: its number ("S. 1367", "S.1367") or its short title ("NO FAKES Act", "#NOFAKESAct"). */
export function namesBill(text: string, b: Pick<CongressBill, "type" | "number" | "title">): boolean {
  const type = b.type.toLowerCase();
  if (billsIn(text).some((x) => x.type === type && x.number === Number(b.number))) return true;
  const short = shortTitle(b.title);
  return short !== null && squash(text).includes(squash(short));
}

type Row = { author?: unknown; text?: unknown; url?: unknown; created?: unknown; is_repost?: unknown };

/** A post by this handle: the row's author and the link's path both name it, on x.com or twitter.com, and it is not a repost. */
function ownPost(r: Row, handle: string): URL | null {
  const u = httpUrl(r.url);
  if (!u || u.protocol !== "https:" || !X_HOSTS.has(u.hostname.replace(/^www\./, ""))) return null;
  const [who, kind] = u.pathname.split("/").filter(Boolean);
  const same = (v: unknown) => typeof v === "string" && v.toLowerCase() === handle.toLowerCase();
  return same(r.author) && same(who) && kind === "status" && r.is_repost !== true ? u : null;
}

async function posts(handle: string | null, since: string | null, b: CongressBill, key: string, http: HttpDeps): Promise<SaidReply["posts"]> {
  if (!handle) return { status: "no_account", handle: null, items: [], read: null, ran: null };
  const query = `from:${handle}${since ? ` since:${since}` : ""}`;
  const r = await monidRun(key, "crawl4ai", "/x/search", { query, mode: "latest", limit: 100, timeout: 60 }, { ...http, timeoutMs: X_TIMEOUT_MS });
  const ran: Ran = { tool: "Crawl4AI", viaMonid: true, ms: r.ms, costUsd: r.ok ? r.costUsd : null, ok: r.ok };
  const out = r.ok ? (r.output as { rows?: unknown; data?: { meta?: { partial?: unknown } } } | null) : null;
  if (!out || !Array.isArray(out.rows)) return { status: "could_not_check", handle, items: [], read: null, ran: { ...ran, ok: false } };
  const rows = out.rows as Row[];
  const days = rows.map((x) => day(x.created)).filter((d): d is string => d !== null).sort();
  // `since:` asks X for nothing older, but a post is still kept only when its own date shows it is from since the bill was
  // introduced: an older post naming the short title is about an earlier bill of the same name.
  const recent = (d: string | null): d is string => d !== null && (since === null || d >= since);
  const items = rows
    .flatMap((x): SaidPost[] => {
      const u = ownPost(x, handle);
      const date = day(x.created);
      return u && recent(date) && typeof x.text === "string" && namesBill(x.text, b) ? [{ text: x.text, url: u.href, date }] : [];
    })
    .sort((a, z) => (z.date ?? "").localeCompare(a.date ?? ""));
  const read = { count: rows.length, from: days[0] ?? null, to: days.at(-1) ?? null, partial: out.data?.meta?.partial === true };
  return { status: items.length > 0 ? "ok" : "none", handle, items, read, ran };
}

async function exa(input: Record<string, unknown>, key: string, http: HttpDeps): Promise<{ hits: WebHit[] | null; ran: Ran }> {
  const r = await monidRun(key, "exa", "/search", { type: "lite", numResults: 5, ...input }, { ...http, timeoutMs: EXA_TIMEOUT_MS });
  const hits = r.ok ? hitsOf(r.output) : null;
  return { hits, ran: { tool: "Exa", viaMonid: true, ms: r.ms, costUsd: r.ok ? r.costUsd : null, ok: hits !== null } };
}

const hostOf = (u: string | undefined): string | null => (u ? (httpUrl(u)?.hostname.replace(/^www\./, "") ?? null) : null);
const onDomain = (h: WebHit, domain: string) => h.domain === domain || h.domain.endsWith(`.${domain}`);

/** The three searches for one member on one bill. `m` comes from memberProfiles: the server's own join on bioguide id. */
export async function memberSaid(b: CongressBill, m: MemberProfileProps, env: WebEnv, http: HttpDeps = {}): Promise<Omit<SaidReply, "savedAt">> {
  const key = env.monidKey ?? "";
  const since = b.introducedDate ?? null;
  const after = since ? { startPublishedDate: `${since}T00:00:00.000Z` } : {};
  const about = `the ${shortTitle(b.title) ?? b.title} (${m.bill.label})`;
  const handle = m.roster?.accounts.find((a) => a.service === "x")?.handle ?? null;
  const domain = hostOf(m.roster?.website);
  const [x, site, news] = await Promise.all([
    posts(handle, since, b, key, http),
    domain ? exa({ query: `Press release from ${m.name} about ${about}`, includeDomains: [domain], ...after }, key, http) : null,
    exa({ query: `News article about ${m.name} and ${about}`, category: "news", ...after }, key, http),
  ]);
  // Exa is asked for nothing older than `since`; a page from before it, or with no date, is still left out here: the
  // 118th Congress's NO FAKES Act release names S. 1367's short title too.
  const recent = (h: WebHit) => since === null || (h.date !== null && h.date >= since);
  const last = m.lastName ?? m.name.split(" ").at(-1) ?? "";
  const namesMember = (h: WebHit) => last !== "" && new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(h.title);
  const siteHits = site?.hits?.filter((h) => onDomain(h, domain!) && namesBill(h.title, b) && recent(h)) ?? [];
  const newsHits = news.hits?.filter((h) => recent(h) && namesMember(h)) ?? null;
  return {
    member: m.name,
    bill: m.bill.label,
    since,
    posts: x,
    site: !domain || !site
      ? { status: "no_site", domain: null, hits: [], ran: null }
      : site.hits === null
        ? { status: "could_not_check", domain, hits: [], ran: site.ran }
        : { status: siteHits.length > 0 ? "ok" : "none", domain, hits: siteHits, ran: site.ran },
    news: newsHits === null ? { status: "could_not_check", hits: [], ran: news.ran } : { status: newsHits.length > 0 ? "ok" : "none", hits: newsHits, ran: news.ran },
  };
}

const TTL_MS = 6 * 3_600_000;
const MAX_CACHED = 200;
// ponytail: per-instance cache, as for web_coverage; a shared table if repeat searches across instances ever cost enough.
const saved = new Map<string, { at: number; reply: Omit<SaidReply, "savedAt"> }>();

/** memberSaid, cached for six hours per bill box and member; an answer with a group that could not be checked is not kept. */
export async function memberSaidCached(node: string, b: CongressBill, m: MemberProfileProps, env: WebEnv, http: HttpDeps = {}, now: () => number = Date.now): Promise<SaidReply> {
  const k = `${node}|${m.bioguideId}`;
  const hit = saved.get(k);
  if (hit && now() - hit.at < TTL_MS) return { ...hit.reply, savedAt: new Date(hit.at).toISOString() };
  const reply = await memberSaid(b, m, env, http);
  const failed = [reply.posts.status, reply.site.status, reply.news.status].includes("could_not_check");
  if (!failed) {
    if (saved.size >= MAX_CACHED) saved.delete(saved.keys().next().value as string);
    saved.set(k, { at: now(), reply });
  }
  return { ...reply, savedAt: null };
}

/** Test seam: forget cached searches. */
export const clearSaidCache = (): void => saved.clear();
