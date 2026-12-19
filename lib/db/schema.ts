import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  halfvec,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { CHECK_RESULTS, LEAD_STATUSES, RELATIONSHIPS, TIERS } from "@/lib/domain";

const list = (xs: readonly string[]) => sql.raw(xs.map((x) => `'${x}'`).join(", "));
const now = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// Accounts and work

export const orgs = pgTable("orgs", {
  id: uuid("id").primaryKey().defaultRandom(),
  clerkOrgId: text("clerk_org_id").notNull().unique(),
  plan: text("plan").notNull().default("free"),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  clerkId: text("clerk_id").notNull().unique(),
  personSetting: text("person_setting"),
  orgId: uuid("org_id").references(() => orgs.id),
});

export const investigations = pgTable("investigations", {
  id: uuid("id").primaryKey().defaultRandom(),
  // A Clerk user id, or "guest:<uuid>" for a visitor with no account.
  owner: text("owner").notNull(),
  title: text("title").notNull(),
  startQuestion: text("start_question").notNull(),
  personSetting: text("person_setting"),
  updatedAt: now(),
});

// The map

export const nodes = pgTable(
  "nodes",
  {
    id: text("id").primaryKey(), // built by nodeId()
    schema: text("schema").notNull(), // NodeKind
    name: text("name").notNull(),
    identifiers: jsonb("identifiers").$type<Record<string, string>>().notNull().default({}),
    tier: text("tier").notNull(),
  },
  (t) => [check("nodes_tier_ok", sql`${t.tier} in (${list(TIERS)})`)],
);

export const edges = pgTable(
  "edges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull().references(() => nodes.id),
    target: text("target").notNull().references(() => nodes.id),
    relationship: text("relationship").notNull(),
    tier: text("tier").notNull(),
    sourceIds: jsonb("source_ids").$type<string[]>().notNull().default([]), // RecordRef[]
    startDate: date("start_date"),
    endDate: date("end_date"),
    amountUsd: integer("amount_usd"),
  },
  (t) => [
    check("edges_relationship_ok", sql`${t.relationship} in (${list(RELATIONSHIPS)})`),
    check("edges_tier_ok", sql`${t.tier} in (${list(TIERS)})`),
    index("edges_source_idx").on(t.source),
    index("edges_target_idx").on(t.target),
    // One confirmed same-entity edge per pair; resolveNearMatch stores the pair sorted. The database is the guarantee.
    uniqueIndex("edges_same_as_pair_unique").on(t.source, t.target).where(sql`${t.relationship} = 'same_as'`),
  ],
);

export const investigationNodes = pgTable(
  "investigation_nodes",
  {
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull().references(() => nodes.id),
    x: real("x").notNull().default(0),
    y: real("y").notNull().default(0),
    collapsed: boolean("collapsed").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.investigationId, t.nodeId] })],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    patternId: text("pattern_id").notNull(),
    subjectNode: text("subject_node").notNull(),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]),
    status: text("status").notNull().default("open"),
    // The hunt row's CSV columns, so a saved lead stays checkable when the hunt tables are not loaded.
    headline: text("headline").notNull().default(""),
    row: jsonb("row").$type<Record<string, string>>().notNull().default({}),
  },
  (t) => [check("leads_status_ok", sql`${t.status} in (${list(LEAD_STATUSES)})`)],
);

export const checks = pgTable(
  "checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    checkId: text("check_id").notNull(),
    result: text("result").$type<(typeof CHECK_RESULTS)[number]>().notNull().default("not_run"),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]),
    resultText: text("result_text").notNull().default(""),
    runAt: timestamp("run_at", { withTimezone: true }),
  },
  (t) => [
    check("checks_result_ok", sql`${t.result} in (${list(CHECK_RESULTS)})`),
    unique("checks_lead_check_unique").on(t.leadId, t.checkId),
  ],
);

/**
 * A person's answer to a lead's person check, in one investigation (final review, Important 3). Code checks are app-wide in
 * `checks` (their outcome is the same whoever runs them); a person's answer counts only in the investigation that gave it, so
 * one guest cannot drop, or un-drop, a lead for anyone else. The shared `checks` row of a person check stays needs_you.
 */
export const personAnswers = pgTable(
  "person_answers",
  {
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    checkId: text("check_id").notNull(),
    result: text("result").$type<"rules_it_out" | "does_not_rule_it_out">().notNull(),
    resultText: text("result_text").notNull().default(""),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]),
    answeredAt: timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.investigationId, t.leadId, t.checkId] }),
    check("person_answers_result_ok", sql`${t.result} in ('rules_it_out', 'does_not_rule_it_out')`),
  ],
);

// A person's answer on a possible same-entity pair (decision 016). The app stores node_a < node_b in JS order (no DB check: collations differ), so (a, b) and (b, a) are one row.
/**
 * The filings each hunt that raised a lead ran over, per investigation (Task 19 review, finding 5; approved by Tarik 2026-12-15).
 * A check rebuilds its context from the EARLIEST row for its lead, so the first raise wins and an outcome does not depend on
 * who runs it (checks stay app-wide in Phase 1). A guest may write a lead's checks only through an investigation they own
 * that has a row here.
 */
export const leadHunts = pgTable(
  "lead_hunts",
  {
    leadId: uuid("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    filingUuids: jsonb("filing_uuids").$type<string[]>().notNull(),
    raisedAt: timestamp("raised_at", { withTimezone: true }).notNull().defaultNow(),
    // Insertion order: breaks a raisedAt tie the same way every time (two raises in one instant; flaky under load before).
    seq: integer("seq").notNull().generatedAlwaysAsIdentity(),
  },
  (t) => [primaryKey({ columns: [t.leadId, t.investigationId] })],
);

export const nearMatchDecisions = pgTable(
  "near_match_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    nodeA: text("node_a").notNull().references(() => nodes.id),
    nodeB: text("node_b").notNull().references(() => nodes.id),
    decision: text("decision").notNull(),
    evidenceRefs: jsonb("evidence_refs").$type<string[]>().notNull().default([]), // RecordRef[]
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("near_match_decisions_decision_ok", sql`${t.decision} in ('confirm', 'reject', 'open')`),
    unique("near_match_decisions_pair_unique").on(t.investigationId, t.nodeA, t.nodeB),
  ],
);

export const pins = pgTable(
  "pins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    nodeId: text("node_id").references(() => nodes.id),
    leadId: uuid("lead_id").references(() => leads.id),
    note: text("note"),
  },
  (t) => [check("pins_one_target", sql`(${t.nodeId} is not null) <> (${t.leadId} is not null)`)],
);

export const watches = pgTable("watches", {
  id: uuid("id").primaryKey().defaultRandom(),
  owner: text("owner").notNull(),
  subject: text("subject").notNull(),
  thresholdUsd: integer("threshold_usd"),
  cadence: text("cadence").notNull().default("daily"),
  lastRun: timestamp("last_run", { withTimezone: true }),
});

export const queueItems = pgTable(
  "queue_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    watchId: uuid("watch_id").notNull().references(() => watches.id, { onDelete: "cascade" }),
    recordRef: text("record_ref").notNull(),
    status: text("status").notNull().default("new"),
  },
  (t) => [check("queue_items_status_ok", sql`${t.status} in ('new', 'chased', 'dismissed', 'pinned')`)],
);

/**
 * What each request sent to the browser for one investigation (shares wave): the checked, server-filled events only, written
 * once as the request's stream ends. It is what a reload restores and what a share copies; it is never model text.
 */
export const investigationLog = pgTable(
  "investigation_log",
  {
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull().generatedAlwaysAsIdentity(),
    kind: text("kind").notNull(), // first, tap or panel
    nodeId: text("node_id"),
    person: text("person").notNull(),
    events: jsonb("events").$type<unknown[]>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.investigationId, t.seq] }), check("investigation_log_kind_ok", sql`${t.kind} in ('first', 'tap', 'panel')`)],
);

/**
 * A shared link (shares wave): an unguessable id and a frozen copy of the investigation's log when it was shared. Opening it
 * replays the copy (rule 7): no model call, no source call. It holds no owner, guest id, network or spend.
 */
export const shares = pgTable(
  "shares",
  {
    id: text("id").primaryKey(), // 128 random bits, base64url
    investigationId: uuid("investigation_id").notNull().references(() => investigations.id, { onDelete: "cascade" }),
    snapshot: jsonb("snapshot").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("shares_investigation_idx").on(t.investigationId)],
);

/**
 * A committee board's two reads (the money and the PAC evidence), kept for one committee, company and Eastern day (decision 064)
 * so a box press or a PAC answer reads no source again. Never keyed by the PAC answer: the money is always read with the
 * company's candidate PAC. A read with any part that could not be checked is never stored (lib/money/cache.ts).
 */
export const committeeBoardCache = pgTable(
  "committee_board_cache",
  {
    committeeCode: text("committee_code").notNull(),
    companySlug: text("company_slug").notNull(),
    day: date("day").notNull(),
    payload: jsonb("payload").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.committeeCode, t.companySlug, t.day] })],
);

// Records

export const sourceRecords = pgTable(
  "source_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(), // fec, lda, congress, govinfo
    recordId: text("record_id").notNull(),
    ref: text("ref").notNull().unique(), // RecordRef
    url: text("url").notNull(),
    payload: jsonb("payload").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("source_records_source_record_id").on(t.source, t.recordId)],
);

export const syncRuns = pgTable("sync_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").notNull(),
  query: text("query").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  rows: integer("rows").notNull().default(0),
  status: text("status").notNull().default("running"),
  // What a finished query returned: { refs, fetchedAt, truncatedFetched? }. Null for runs that cached nothing.
  refs: jsonb("refs"),
});

// Every bill of the loaded Congresses, from GovInfo's BILLSTATUS bulk files (scripts/bills/load-bulk.mjs), so a typed Act name
// or topic finds real bills before any model runs (named-act search). The key is (congress, type, number): numbers start over
// every Congress. Loaded by a script, read by lib/bills/search.ts; nothing here is written by a request.
export const bills = pgTable(
  "bills",
  {
    congress: integer("congress").notNull(),
    type: text("type").notNull(), // lda.ts BILL_TYPES: hr, s, hjres, sjres, hres, sres, hconres, sconres
    number: integer("number").notNull(),
    title: text("title").notNull(), // the display title
    policyArea: text("policy_area"),
    subjects: jsonb("subjects").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    latestActionDate: date("latest_action_date"),
    latestActionText: text("latest_action_text"),
    lawNumber: text("law_number"), // "117-167"
    lawType: text("law_type"), // "Public Law" | "Private Law"
    sponsor: text("sponsor"), // "Rep. Ryan, Tim [D-OH-13]"
    // relatedBills as Congress.gov records them: [{ congress, type, number, relationships }]. Shown as lineage, never merged.
    related: jsonb("related").$type<{ congress: number; type: string; number: number; relationships: string[] }[]>().notNull().default(sql`'[]'::jsonb`),
    updateDate: timestamp("update_date", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.congress, t.type, t.number] })],
);

// Every distinct title a bill has carried (display, popular, short titles of any version or portion, official), one row each.
export const billTitles = pgTable(
  "bill_titles",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    congress: integer("congress").notNull(),
    type: text("type").notNull(),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    titleType: text("title_type").notNull(), // "Popular Titles", "Short Title(s) as Introduced", "Display Title", …
    isPopular: boolean("is_popular").notNull().default(false),
  },
  (t) => [
    foreignKey({ columns: [t.congress, t.type, t.number], foreignColumns: [bills.congress, bills.type, bills.number], name: "bill_titles_bill_fk" }).onDelete("cascade"),
    index("bill_titles_bill_idx").on(t.congress, t.type, t.number),
    // Full-text: queries must use this exact expression to use the index (lib/bills/search.ts).
    index("bill_titles_fts_idx").using("gin", sql`to_tsvector('english', ${t.title})`),
    // Trigram (pg_trgm, created at the top of the migration): near spellings of a title.
    index("bill_titles_trgm_idx").using("gin", t.title.op("gin_trgm_ops")),
  ],
);

// One meaning vector per loaded bill (scripts/bills/embed-bills.mjs, migration 0013), so a topic typed in plain words ("AI voice
// cloning") finds a bill whose titles say it differently ("digital replicas"). openai/text-embedding-3-small through AI Gateway,
// shortened to 512 numbers and stored at half precision (halfvec): about a quarter of the space of the full 1,536 at full
// precision, for a small loss in ranking (decision 052). `textHash`: the text embedded, hashed, so a reload that changes a
// bill's titles embeds it again. Read only by lib/bills/search.ts, always joined to `bills`: a vector never stands for a bill
// that is not a loaded record.
export const EMBEDDING_DIMENSIONS = 512;
export const billEmbeddings = pgTable(
  "bill_embeddings",
  {
    congress: integer("congress").notNull(),
    type: text("type").notNull(),
    number: integer("number").notNull(),
    embedding: halfvec("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
    textHash: text("text_hash").notNull(),
    model: text("model").notNull(), // "openai/text-embedding-3-small@512"
    embeddedAt: timestamp("embedded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.congress, t.type, t.number] }),
    foreignKey({ columns: [t.congress, t.type, t.number], foreignColumns: [bills.congress, bills.type, bills.number], name: "bill_embeddings_bill_fk" }).onDelete("cascade"),
    // HNSW (an index that finds the nearest vectors without reading every row), cosine distance: queries order by
    // `embedding <=> query` to use it.
    index("bill_embeddings_hnsw_idx").using("hnsw", t.embedding.op("halfvec_cosine_ops")),
  ],
);

// Daily spend per person or guest, for the caps.
export const spendDaily = pgTable(
  "spend_daily",
  {
    day: date("day").notNull(),
    who: text("who").notNull(),
    cents: integer("cents").notNull().default(0),
    // Replies counted against the person cap. who = "guest:<uuid>" or "user:<id>"; "guest:*" is the overall guest total (cents only).
    replies: integer("replies").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.who] })],
);
