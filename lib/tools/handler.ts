// POST /api/tools/[name]: the calls the panel's components make (CheckSteps, NearMatch, a filing or lead lookup).
// Each reuses the code the agent's tools run, validates its arguments with zod, and answers JSON. 400 messages name the
// field and the rule, never the input. Anything tied to an investigation is checked against the guest cookie, as /api/ask is.
// Every call counts one reply against the guest's daily cap (no model spend): get_filing can reach lda.gov on a cache miss.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getFilingTool, type ToolSources } from "@/lib/agent/tools";
import { getLeadTool, getLinks } from "@/lib/agent/lead-tools";
import { json } from "@/lib/ask/handler";
import { existingNodes } from "@/lib/ask/persist";
import { TYPED_NODE_ID } from "@/lib/ask/body";
import { checksFor } from "@/lib/checks";
import type { CheckContext, Lead } from "@/lib/checks/types";
import type { Db } from "@/lib/db/client";
import { sourceRecords } from "@/lib/db/schema";
import type { NodeId, RecordRef } from "@/lib/domain";
import { flatten } from "@/lib/hunts/parse";
import { getLead, runCheck } from "@/lib/leads/store";
import { NEAR_MATCH_DECISIONS, resolveNearMatch } from "@/lib/leads/near-match";
import { guestId, type CookieReader } from "@/lib/limits/guest";
import { charge } from "@/lib/limits/spend";
import { isRecordRef } from "@/lib/map/check-link";
import type { LdaFiling } from "@/lib/sources/lda";

export type ToolDeps = {
  db: Db;
  cookies: CookieReader;
  sources: ToolSources;
  /** The filings a check reads. Default: every cached LDA filing (the hunts ran over a subset of these). */
  checkContext?: (db: Db, lead: Lead) => Promise<CheckContext>;
  /**
   * Whether this guest may write a lead's checks. Leads are app-wide and no lead is tied to an investigation yet, so the
   * default lets no one (fail closed, finding 6). Who may write is Tarik's call; reads stay open.
   */
  mayWriteLead?: (db: Db, guest: string, leadId: string) => Promise<boolean>;
};

const nobodyYet = async (): Promise<boolean> => false;

type Ctx = ToolDeps & { guest: string; cookie: HeadersInit };
const ok = (body: unknown, c: Ctx) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store", ...c.cookie } });

const id = z.guid(); // lead ids are uuids (lib/leads/raise.ts)
const nodeIdArg = z.string().max(200).regex(TYPED_NODE_ID);
const recordRefArg = z.string().max(200).refine(isRecordRef, { message: "not a record ref" });

const SCHEMAS = {
  get_filing: z.object({ uuid: z.guid() }),
  get_lead: z.object({ id }),
  get_links: z.object({ uuids: z.array(z.guid()).min(1).max(50) }),
  run_check: z.object({ leadId: id, checkId: z.string().min(1).max(100), personAnswer: z.enum(["rules_it_out", "does_not_rule_it_out"]).optional() }),
  resolve_near_match: z.object({ investigationId: z.uuid(), a: nodeIdArg, b: nodeIdArg, decision: z.enum(NEAR_MATCH_DECISIONS), evidenceRefs: z.array(recordRefArg).max(50) }),
} as const;
type Name = keyof typeof SCHEMAS;
type Args<N extends Name> = z.infer<(typeof SCHEMAS)[N]>;
const isName = (n: string): n is Name => Object.hasOwn(SCHEMAS, n);

async function allCachedFilings(db: Db): Promise<CheckContext> {
  // ponytail: reads every cached LDA filing; scope to the investigation's hunt set if the cache outgrows the demo
  const rows = await db.select({ payload: sourceRecords.payload }).from(sourceRecords).where(eq(sourceRecords.source, "lda"));
  const t = flatten(rows.map((r) => r.payload as LdaFiling));
  return { filings: t.filings, activities: t.activities };
}

/** Rule 6: a check records an outcome and may drop the lead; the lead stays on file either way. */
async function runCheckCall(a: Args<"run_check">, c: Ctx): Promise<Response> {
  const lead = await getLead(c.db, a.leadId);
  if (lead === null) return json(404, "No such lead.", c.cookie);
  const def = checksFor(lead.patternId).find((d) => d.id === a.checkId);
  if (def === undefined) return json(400, "Invalid request. checkId: not a check this lead has.", c.cookie);
  if (a.personAnswer !== undefined && def.settledBy !== "person") return json(400, "Invalid request. personAnswer: only a person check takes one.", c.cookie);
  const ctx = await (c.checkContext ?? ((db) => allCachedFilings(db)))(c.db, lead);
  return ok(await runCheck(c.db, ctx, lead.id, def.id, a.personAnswer), c);
}

/** Rule 3: two records become one only on the person's explicit confirm, with a filing behind it; nothing else merges. */
async function nearMatchCall(a: Args<"resolve_near_match">, c: Ctx): Promise<Response> {
  const onMap = await existingNodes(c.db, `guest:${c.guest}`, a.investigationId);
  if (onMap === null) return json(404, "No such investigation.", c.cookie);
  if (a.a === a.b) return json(400, "Invalid request. b: must be a different box from a.", c.cookie);
  if (!onMap.includes(a.a) || !onMap.includes(a.b)) return json(400, "Invalid request. Both boxes must be on this map.", c.cookie);
  if (a.decision === "confirm" && a.evidenceRefs.length === 0) return json(400, "Invalid request. evidenceRefs: a confirm needs at least one filing.", c.cookie);
  try {
    await resolveNearMatch(c.db, { investigationId: a.investigationId, a: a.a as NodeId, b: a.b as NodeId, decision: a.decision, evidenceRefs: a.evidenceRefs as RecordRef[] });
  } catch {
    return json(409, "That pair could not be changed: a confirmed or rejected pair is final.", c.cookie);
  }
  return ok({ status: "ok", decision: a.decision }, c);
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
  // Ownership is settled before anything is charged: a refused write costs nothing.
  if (name === "run_check" && !(await (deps.mayWriteLead ?? nobodyYet)(deps.db, guest.id, (parsed.data as Args<"run_check">).leadId))) {
    return json(403, "This lead is not tied to an investigation you own, so its checks cannot be run here.", cookie);
  }
  const paid = await charge(deps.db, { kind: "guest", id: guest.id }, "tool");
  if (!paid.ok) return json(429, paid.message, cookie);
  return call(name, parsed.data, { ...deps, guest: guest.id, cookie });
}
