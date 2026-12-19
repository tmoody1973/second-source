// POST /api/tools/[name]: the calls the panel's components make (CheckSteps, NearMatch, a filing or lead lookup).
// Each reuses the code the agent's tools run, validates its arguments with zod, and answers JSON. 400 messages name the
// field and the rule, never the input. Anything tied to an investigation is checked against the guest cookie, as /api/ask is.
// Every call counts one reply against the guest's daily cap (no model spend): get_filing can reach lda.gov on a cache miss.
import { z } from "zod";
import { getFilingTool, type ToolSources } from "@/lib/agent/tools";
import { getLeadTool, getLinks } from "@/lib/agent/lead-tools";
import { json } from "@/lib/ask/handler";
import { existingNodes } from "@/lib/ask/persist";
import { BRANCH_NODE_ID } from "@/lib/ask/body";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import type { Db } from "@/lib/db/client";
import type { NodeId, RecordRef } from "@/lib/domain";
import { getLead, runCheck } from "@/lib/leads/store";
import { firstHuntContext, ownsLeadHunt } from "@/lib/leads/hunts";
import { AlreadyDecided, NEAR_MATCH_DECISIONS, resolveNearMatch } from "@/lib/leads/near-match";
import { guestId, chargedAs, type CookieReader } from "@/lib/limits/guest";
import { charge, easternDay } from "@/lib/limits/spend";
import { isRecordRef } from "@/lib/map/check-link";
import { usableSecret } from "@/lib/env";
import { resultUrl } from "@/lib/web/ids";
import { webCaps } from "@/lib/web/search";
import { checkArticle, webCoverage, webSubject, type WebDeps } from "@/lib/web/tools";
import { readBill } from "@/lib/bill/load";
import { memberProfiles } from "@/lib/member/card";
import { rosterEntry } from "@/lib/member/roster";
import type { MemberProfileProps } from "@/lib/openui/member-schema";
import type { CongressBill } from "@/lib/sources/congress";
import { memberSaidCached } from "@/lib/web/member";
import { parseBillId } from "@/lib/sources/lda";
import { appendWebReply } from "@/lib/share/log";
import { WEB_TOOLS, type WebTool } from "@/lib/share/replay";

export type ToolDeps = {
  db: Db;
  cookies: CookieReader;
  sources: ToolSources;
  /** The filings a check reads. Default: the cached filings of the lead's first raise (lead_hunts), whoever runs the check. */
  checkContext?: (db: Db, lead: Lead) => Promise<CheckContext | null>;
  /** The web keys and HTTP for web_coverage and check_article. Default: MONID_API_KEY, EXA_API_KEY and WEB_RESULT_SECRET from the server env. */
  web?: WebDeps;
};

const serverWeb = (): WebDeps => ({ env: { monidKey: process.env.MONID_API_KEY, exaKey: process.env.EXA_API_KEY, resultSecret: usableSecret("WEB_RESULT_SECRET") } });

type Said = { bill: CongressBill; member: MemberProfileProps };
type Ctx = ToolDeps & { guest: string; cookie: HeadersInit; subject?: string; articleUrl?: string; said?: Said };
const NOT_YOURS = "This lead was not raised in an investigation you own, so its checks cannot be run here.";
const ok = (body: unknown, c: Ctx) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...c.cookie } });

const id = z.guid(); // lead ids are uuids (lib/leads/raise.ts)
const nodeIdArg = z.string().max(200).regex(BRANCH_NODE_ID); // the filed lobbying boxes; a committee or member box has no tools
const recordRefArg = z.string().max(200).refine(isRecordRef, { message: "not a record ref" });

const oneBox = (a: { nodeId?: string; leadId?: string }) => (a.nodeId === undefined) !== (a.leadId === undefined);
const webBox = { investigationId: z.uuid(), nodeId: nodeIdArg.optional(), leadId: id.optional() };

const SCHEMAS = {
  get_filing: z.object({ uuid: z.guid() }),
  get_lead: z.object({ id }),
  get_links: z.object({ uuids: z.array(z.guid()).min(1).max(50) }),
  run_check: z.object({ leadId: id, investigationId: z.uuid(), checkId: z.string().min(1).max(100), personAnswer: z.enum(["rules_it_out", "does_not_rule_it_out"]).optional() }),
  resolve_near_match: z.object({ investigationId: z.uuid(), a: nodeIdArg, b: nodeIdArg, decision: z.enum(NEAR_MATCH_DECISIONS), evidenceRefs: z.array(recordRefArg).max(50), displayOnly: z.boolean().optional() }),
  // Exactly one box: a box on the map, or the lead whose subject it is. Results come back as ids the server signed (SSRF).
  web_coverage: z.object(webBox).refine(oneBox, { message: "exactly one of nodeId and leadId" }),
  check_article: z.object({ ...webBox, resultId: z.string().min(3).max(4000) }).refine(oneBox, { message: "exactly one of nodeId and leadId" }),
  // A bill box on the map and one member of it, by bioguide id; the server finds them on the bill's own record.
  member_said: z.object({ investigationId: z.uuid(), nodeId: nodeIdArg, bioguideId: z.string().regex(/^[A-Z]\d{6}$/) }),
} as const;
type Name = keyof typeof SCHEMAS;
type Args<N extends Name> = z.infer<(typeof SCHEMAS)[N]>;
const isName = (n: string): n is Name => Object.hasOwn(SCHEMAS, n);

/** Rule 6: a check records an outcome and may drop the lead; the lead stays on file either way. */
async function runCheckCall(a: Args<"run_check">, c: Ctx): Promise<Response> {
  const lead = await getLead(c.db, a.leadId);
  if (lead === null) return json(404, "No such lead.", c.cookie);
  const def = checksFor(lead.patternId).find((d) => d.id === a.checkId);
  if (def === undefined) return json(400, "Invalid request. checkId: not a check this lead has.", c.cookie);
  if (a.personAnswer !== undefined && def.settledBy !== "person") return json(400, "Invalid request. personAnswer: only a person check takes one.", c.cookie);
  const ctx = await (c.checkContext ?? ((db, l) => firstHuntContext(db, l.id)))(c.db, lead);
  if (ctx === null) return json(403, NOT_YOURS, c.cookie); // unreachable past the ownership test, which needs a row
  return ok(await runCheck(c.db, ctx, lead.id, def.id, a.personAnswer, a.investigationId), c);
}

/**
 * Rule 3: two records become one only on the person's explicit confirm, with a filing behind it; nothing else merges. A guest's
 * confirm holds for this investigation only (security review M2): the route never writes an app-wide same_as edge, since a guest
 * has no owner path and the cited filing is not checked against the pair. The body's `displayOnly` is accepted and ignored.
 */
async function nearMatchCall(a: Args<"resolve_near_match">, c: Ctx): Promise<Response> {
  const onMap = await existingNodes(c.db, `guest:${c.guest}`, a.investigationId);
  if (onMap === null) return json(404, "No such investigation.", c.cookie);
  if (a.a === a.b) return json(400, "Invalid request. b: must be a different box from a.", c.cookie);
  if (!onMap.includes(a.a) || !onMap.includes(a.b)) return json(400, "Invalid request. Both boxes must be on this map.", c.cookie);
  if (a.decision === "confirm" && a.evidenceRefs.length === 0) return json(400, "Invalid request. evidenceRefs: a confirm needs at least one filing.", c.cookie);
  try {
    await resolveNearMatch(c.db, { investigationId: a.investigationId, a: a.a as NodeId, b: a.b as NodeId, decision: a.decision, evidenceRefs: a.evidenceRefs as RecordRef[], displayOnly: true });
  } catch (e) {
    // Decision 040: said plainly, with the answer that stands. Anything else is not a decided pair and is not called one.
    if (e instanceof AlreadyDecided) return json(409, `You already answered this pair on this map: ${e.decision === "confirm" ? "the same" : "not the same"}. That answer stays; it cannot be changed.`, c.cookie);
    console.error(`tools: resolve_near_match failed (${e instanceof Error ? e.name : "unknown"})`);
    return json(500, "Your answer could not be saved. Try again.", c.cookie);
  }
  return ok({ status: "ok", decision: a.decision }, c);
}

/** The bill box's record and the member on it, joined on bioguide id; null when the box is not a bill or they are not on it. */
async function saidSubject(d: ToolDeps, node: string, bioguideId: string): Promise<Said | "unread" | null> {
  const b = node.startsWith("bill:") ? parseBillId(node.slice(5)) : null;
  if (!b) return null;
  const r = await readBill(d, b).catch(() => null);
  if (r?.status !== "ok") return r?.status === "none" ? null : "unread";
  const member = memberProfiles(r.bill, rosterEntry).find((p) => p.bioguideId === bioguideId);
  return member ? { bill: r.bill, member } : null;
}

async function call(name: Name, args: unknown, c: Ctx): Promise<Response> {
  switch (name) {
    case "get_filing":
      return ok(await getFilingTool((args as Args<"get_filing">).uuid, { db: c.db, sources: c.sources }), c);
    case "get_lead":
      return ok(await getLeadTool(c.db, (args as Args<"get_lead">).id), c);
    case "get_links":
      return ok(await getLinks(c.db, (args as Args<"get_links">).uuids), c);
    case "run_check":
      return runCheckCall(args as Args<"run_check">, c);
    case "resolve_near_match":
      return nearMatchCall(args as Args<"resolve_near_match">, c);
    case "web_coverage":
      return ok(await webCoverage(c.db, c.subject!, c.web ?? serverWeb(), c.sources, (await existingNodes(c.db, `guest:${c.guest}`, (args as Args<"web_coverage">).investigationId)) ?? []), c);
    case "check_article":
      return ok(await checkArticle(c.db, c.subject!, c.articleUrl!, c.web ?? serverWeb()), c);
    case "member_said": {
      const w = c.web ?? serverWeb();
      return ok(await memberSaidCached(c.subject!, c.said!.bill, c.said!.member, w.env, w.http, w.now), c);
    }
    default: {
      const never: never = name;
      return never;
    }
  }
}

export async function handleTool(name: string, req: Request, deps: ToolDeps): Promise<Response> {
  if (!isName(name)) return json(404, "No such tool.");
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json(400, "Invalid request. The body must be JSON.");
  }
  const parsed = SCHEMAS[name].safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: invalid (${i.code})`);
    return json(400, `Invalid request. ${[...new Set(issues)].join("; ")}`);
  }
  const guest = guestId(deps.cookies);
  const cookie: HeadersInit = guest.setCookie ? { "set-cookie": guest.setCookie } : {};
  // Ownership is settled before anything is charged: a refused write costs nothing. A lead's checks are written only through
  // an investigation this guest owns in which a hunt raised it (lead_hunts); a lead raised before that table has no row.
  if (name === "run_check") {
    const a = parsed.data as Args<"run_check">;
    if (!(await ownsLeadHunt(deps.db, `guest:${guest.id}`, a.investigationId, a.leadId))) return json(403, NOT_YOURS, cookie);
  }
  let subject: string | undefined;
  let articleUrl: string | undefined;
  let said: Said | undefined;
  if (name === "web_coverage" || name === "check_article" || name === "member_said") {
    const env = (deps.web ?? serverWeb()).env;
    const caps = webCaps(env);
    if (!(name === "web_coverage" ? caps.search : name === "check_article" ? caps.check : caps.said)) return json(404, "No such tool.", cookie);
    subject = (await webSubject(deps.db, `guest:${guest.id}`, parsed.data as Args<"web_coverage">)) ?? undefined;
    if (subject === undefined) return json(404, "That box is not on a map you own.", cookie);
    if (name === "check_article") {
      articleUrl = resultUrl(env.resultSecret!, subject, (parsed.data as Args<"check_article">).resultId) ?? undefined;
      if (articleUrl === undefined) return json(400, "Invalid request. resultId: not a result this server returned for this box.", cookie);
    }
    if (name === "member_said") {
      const found = await saidSubject(deps, subject, (parsed.data as Args<"member_said">).bioguideId);
      if (found === "unread") return json(503, "The bill's Congress.gov record could not be read just now. Try again.", cookie);
      said = found ?? undefined;
      if (said === undefined) return json(404, "That member is not a sponsor or co-sponsor of this bill.", cookie);
    }
  }
  const paid = await charge(deps.db, { kind: "guest", id: guest.id, ...chargedAs(deps.cookies, req.headers, easternDay()) }, subject === undefined ? "tool" : "web");
  if (!paid.ok) return json(429, paid.message, cookie);
  const res = await call(name, parsed.data, { ...deps, guest: guest.id, cookie, subject, articleUrl, said });
  if (subject !== undefined && res.status === 200 && isWebTool(name)) await saveWebReply(deps.db, name, parsed.data as Args<"web_coverage">, subject, res);
  return res;
}

const isWebTool = (n: Name): n is WebTool => (WEB_TOOLS as readonly string[]).includes(n);

/** Task 27: what the person saw is saved with the box's request, so a share replays it with no new call (rule 7). */
async function saveWebReply(db: Db, tool: WebTool, args: { investigationId: string } & Record<string, unknown>, nodeId: string, res: Response): Promise<void> {
  const { investigationId, ...rest } = args;
  const reply: unknown = await res.clone().json();
  await appendWebReply(db, investigationId, nodeId, { type: "web_reply", tool, args: rest, reply, at: new Date().toISOString() });
}
