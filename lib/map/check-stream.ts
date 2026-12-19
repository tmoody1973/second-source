// Between the model and the browser: passes on only complete map statements, decides for itself whether each
// MapLink is solid, and enforces the new-node cap (decisions 001, 015, 017).
import { stripCounts } from "@/lib/ask/prose-counts";
import { RELATIONSHIPS, type NodeId, type RecordRef, type Relationship } from "@/lib/domain";
import { factRow } from "@/lib/panel/rows";
import type { SourceRecord } from "@/lib/records/cache";
import type { LdaFiling } from "@/lib/sources/lda";
import type { StreamEvent } from "@/lib/stream/events";
import { MODEL_LINK_ARGS, MODEL_NODE_ARGS, MODEL_NODE_KINDS } from "./schema";
import { billRef, checkLink, isRecordRef, type FecCheck } from "./check-link";
import { billRecordRef } from "./bill-node";
import type { CongressBill } from "@/lib/sources/congress";
import { hasDollars, withoutDollars } from "./display";
import { createSegmenter, type Piece } from "./prose";
import {
  canvasRefs, mapComponentsIn, parseStatement, readIsolated, routeOf, statementName, stringArg, type ParsedStatement,
} from "./statements";

export type CheckDeps = {
  lookup: (refs: readonly RecordRef[]) => Promise<ReadonlyMap<RecordRef, SourceRecord>>;
  maxNewNodes: number;
  existingNodeIds: ReadonlySet<string>;
  /** For a bill question, the only bill boxes drawn (lib/ask/bill-scope.ts): the other bills its filings name are left off, with their lines. */
  onlyBills?: ReadonlySet<string>;
  /** For a bill question, once its bill search has ranked them, the only client boxes drawn (ruling 2, lib/bill/rank.ts). Read on
   *  each box, since the search answers while the reply streams; null means no ranked set yet and nothing is limited. */
  onlyClients?: () => ReadonlySet<string> | null;
  /** A bill map's facts for a ranked client record's box (decision 039): written after the model's arguments, in
   *  mapNodeViewProps order, so the rank travels in the statement itself and a saved copy keeps it. */
  nodeFacts?: (id: string) => NodeFacts | null;
  /** The name a record on file gives this id, or null when no record backs it (rules review I8, lib/map/backing.ts). When given,
   *  a new box with no record is dropped with its lines, and every kept box is drawn under its record's name. */
  backing?: (id: string) => Promise<string | null>;
  /** What an FEC line to this member box is checked against (lib/map/check-link.ts, FecCheck): the app's own committee map only
   *  (lib/money/map.ts). Without it every FEC line fails closed, so a model's FEC line is never solid. */
  fec?: (memberNodeId: string) => FecCheck | undefined;
};
export type NodeFacts = { readonly rank: number; readonly familyForms: number; readonly familyRecords: number; readonly notDrawn: number };

const TIER_ARG = 4; // MapLink(from, to, relationship, recordRef, tier, ...)
const NODE_TIER_ARG = 4; // MapNode(id, kind, label, sublabel, tier, ...)
const NODE_LABEL_ARG = 2;
const NODE_STATE_ARG = 5; // MapNode(..., tier, state): "dropped" and "selected" are the app's to set, never the model's
const MODEL_AMOUNT_ARGS = [5, 6]; // MapLink(..., tier, amountUsd, amountLabel, date)

type DropReason = "model_wrote_lead" | "malformed" | "record_not_on_file";
const isModelKind = (k: string | null): boolean => k !== null && (MODEL_NODE_KINDS as readonly string[]).includes(k);
/** A literal "lead" in any case or spacing is a lead the model drew; anything else not on the allowlist is malformed. */
const whyRefused = (k: string | null): DropReason => (k !== null && /^\s*lead\s*$/i.test(k) ? "model_wrote_lead" : "malformed");

const asStatement = (p: ParsedStatement, args: readonly string[] = p.args): string => `${p.name} = ${p.component}(${args.join(", ")})\n`;

const isRelationship = (v: string | null): v is Relationship => v !== null && (RELATIONSHIPS as readonly string[]).includes(v);

/** The filing's own facts, as MapLink's arguments after `date`, in mapLinkViewProps order (lib/map/schema.ts). */
function filedArgs(f: LdaFiling, ref: RecordRef): string[] {
  const r = factRow(f, ref); // the panel's reading of a filing (lib/panel/rows.ts): amount, period, parties
  const self = (f.client as { client_self_select?: unknown } | undefined)?.client_self_select === true;
  const posted = typeof f.dt_posted === "string" ? f.dt_posted : null;
  return [r.amountUsd, r.amountKind, r.period, r.firm?.id, r.client?.id, r.date, r.onBehalfOf, self, f.filing_type, f.registrant?.name, f.client?.name, posted].map((v) => JSON.stringify(v ?? null));
}

export async function* checkStream(source: AsyncIterable<string>, deps: CheckDeps): AsyncIterable<StreamEvent> {
  const known = new Set(deps.existingNodeIds);
  const capped = new Set<string>();
  const offScope = new Set<string>(); // bill boxes outside a bill question's scope: left off, and their lines with them
  const refused = new Map<string, DropReason>(); // MapNodes the model wrote with a kind that is not an allowed literal; they and their links are dropped
  let added = 0;
  let waiting: ParsedStatement[] = []; // links whose boxes are not complete yet (data rule 10)
  const refs = new Set<string>();

  async function* judge(p: ParsedStatement): AsyncGenerator<StreamEvent> {
    const [from, to, relationship, recordRef] = [0, 1, 2, 3].map((i) => stringArg(p.args[i]));
    if (from === null || to === null || recordRef === null || !isRelationship(relationship ?? null)) {
      yield { type: "link_dropped", from: from ?? "", to: to ?? "", recordRef: recordRef ?? "", reason: "malformed" };
      return;
    }
    const ref = recordRef as RecordRef;
    // A line to a bill is checked against the bill's own record too: its introduction date and title (review C1).
    const bill = [from, to].flatMap((n) => (n.startsWith("bill:") ? [billRef(n.slice(5))] : [])).find((b) => b !== null);
    const billKey = bill ? billRecordRef(bill) : null;
    const found = isRecordRef(recordRef) ? await deps.lookup(billKey ? [ref, billKey] : [ref]) : new Map<RecordRef, SourceRecord>();
    const record = found.get(ref) ?? null;
    const billRecord = billKey ? found.get(billKey) : undefined;
    const facts = billRecord?.source === "congress" ? (billRecord.payload as CongressBill) : null;
    const v = checkLink({ from: from as NodeId, to: to as NodeId, recordRef, relationship: relationship as Relationship }, record, facts, deps.fec?.(to));
    if (v.verdict === "dropped") {
      yield { type: "link_dropped", from, to, recordRef, reason: v.reason };
      return;
    }
    const args = p.args.slice(0, MODEL_LINK_ARGS); // anything the model wrote past `date` is not its to write
    args[TIER_ARG] = v.verdict === "solid" ? '"ground_truth"' : '"tentative"'; // the model's own claim is overwritten
    // Dollars on the map come only from the filing (filedArgs): the model's amount and its label are dropped (review I3).
    for (const i of MODEL_AMOUNT_ARGS) if (args.length > i) args[i] = "null";
    if (v.verdict === "solid" && record?.source === "lda") {
      while (args.length < MODEL_LINK_ARGS) args.push("null");
      args.push(...filedArgs(record.payload as LdaFiling, ref));
    }
    yield { type: "statements", target: "map", text: asStatement(p, args) };
  }

  async function* settle(finalPass: boolean): AsyncGenerator<StreamEvent> {
    const stillWaiting: ParsedStatement[] = [];
    for (const link of waiting) {
      const [from, to] = [stringArg(link.args[0]) ?? "", stringArg(link.args[1]) ?? ""];
      if (capped.has(from) || capped.has(to) || offScope.has(from) || offScope.has(to)) continue;
      const why = refused.get(from) ?? refused.get(to);
      if (why) yield { type: "link_dropped", from, to, recordRef: stringArg(link.args[3]) ?? "", reason: why };
      else if (known.has(from) && known.has(to)) yield* judge(link);
      else if (finalPass) yield { type: "link_dropped", from, to, recordRef: stringArg(link.args[3]) ?? "", reason: "record_does_not_show_link" };
      else stillWaiting.push(link);
    }
    waiting = stillWaiting;
  }

  async function* take(statements: readonly string[]): AsyncGenerator<StreamEvent> {
    for (const s of statements) {
      for (const r of canvasRefs([s])) refs.add(r);
      const p = parseStatement(s);
      // lang-core, not our reader, decides whether this is a map statement; one we cannot read is dropped, never the panel's.
      // Accepted only as exactly one statement whose root is the one map component in it (counted, not a set).
      const found = mapComponentsIn(s);
      if (found.length > 0 && !(p && found.length === 1 && found[0] === p.component)) {
        if (found.includes("MapLink")) yield { type: "link_dropped", from: "", to: "", recordRef: "", reason: "malformed" };
        else yield { type: "statement_dropped", name: p?.name ?? statementName(s), reason: "malformed" };
        continue;
      }
      const route = routeOf(s, refs);
      if (route === "skip") continue;
      if (route === "panel" || !p) {
        yield { type: "statements", target: "panel", text: `${s}\n` };
      } else if (p.component === "MapNode") {
        const id = stringArg(p.args[0]);
        if (id === null) {
          yield { type: "statement_dropped", name: p.name, reason: "malformed" };
          continue;
        }
        if (known.has(id)) continue;
        const kind = stringArg(p.args[1]); // only a string literal on the allowlist is kept; a reference, null or a number is not
        if (!isModelKind(kind)) {
          const reason = whyRefused(kind);
          refused.set(id, reason);
          yield { type: "statement_dropped", name: p.name, reason };
          continue;
        }
        const ranked = id.startsWith("client:") ? (deps.onlyClients?.() ?? null) : null;
        if ((kind === "bill" && deps.onlyBills && !deps.onlyBills.has(id)) || (ranked !== null && !ranked.has(id))) {
          offScope.add(id); // not an error: the bill_scope line says which bill the answer shows, the ranked line which clients
          continue;
        }
        const filed = deps.backing ? await deps.backing(id) : undefined;
        if (filed === null) {
          refused.set(id, "record_not_on_file"); // rule 8: no record behind the id, so no box and no name saved (rules I8)
          yield { type: "statement_dropped", name: p.name, reason: "record_not_on_file" };
          continue;
        }
        if (added >= deps.maxNewNodes) {
          capped.add(id);
          yield { type: "node_capped", nodeId: id };
          continue;
        }
        added++;
        known.add(id);
        const args = p.args.slice(0, MODEL_NODE_ARGS); // anything past `state` is the server's to write
        while (args.length <= NODE_TIER_ARG) args.push("null");
        args[NODE_TIER_ARG] = '"tentative"'; // the model's tier is ignored; a ground_truth link makes a node solid
        if (args.length > NODE_STATE_ARG) args[NODE_STATE_ARG] = "null";
        // Dollars on a box come only from its filings: the model's label loses any dollar text, a sublabel with some goes.
        const label = stringArg(args[NODE_LABEL_ARG]);
        if (filed !== undefined) args[NODE_LABEL_ARG] = JSON.stringify(filed); // the record's name, never the model's (rules I8)
        else if (label !== null && hasDollars(label)) args[NODE_LABEL_ARG] = JSON.stringify(withoutDollars(label) || id);
        const sub = stringArg(args[NODE_LABEL_ARG + 1]);
        if (sub !== null && hasDollars(sub)) args[NODE_LABEL_ARG + 1] = "null";
        else if (sub !== null && stripCounts(sub) !== sub) args[NODE_LABEL_ARG + 1] = stripCounts(sub) === "" ? "null" : JSON.stringify(stripCounts(sub)); // rules I5
        const facts = deps.nodeFacts?.(id) ?? null;
        if (facts) {
          while (args.length < MODEL_NODE_ARGS) args.push("null");
          args.push(...[facts.rank, facts.familyForms, facts.familyRecords, facts.notDrawn].map((n) => String(n)));
        }
        yield { type: "statements", target: "map", text: asStatement(p, args) };
      } else if (p.component === "MapLink") {
        waiting.push(p);
      }
    }
    yield* settle(false);
  }

  let sawText = false;
  let accepted = 0; // statements events sent on; a reply with text, none and nothing else said about it is reported, not left empty
  let reported = false;

  // Each piece is read by lang-core on its own, so a statement left open can only break itself (lib/map/prose.ts).
  async function* read(piece: Exclude<Piece, { kind: "prose" }>): AsyncGenerator<StreamEvent> {
    const complete = readIsolated(piece.text);
    if (complete !== null) {
      yield* take(complete);
    } else if (mapComponentsIn(piece.text).includes("MapLink")) {
      yield { type: "link_dropped", from: "", to: "", recordRef: "", reason: "malformed" };
    } else {
      yield { type: "statement_dropped", name: piece.kind === "statement" ? piece.name : statementName(piece.text), reason: "malformed" };
    }
  }
  async function* counted(events: AsyncIterable<StreamEvent>): AsyncGenerator<StreamEvent> {
    for await (const e of events) {
      if (e.type === "statements") accepted++;
      else reported = true;
      yield e;
    }
  }
  async function* each(pieces: readonly Piece[]): AsyncGenerator<StreamEvent> {
    for (const p of pieces) {
      if (p.kind === "prose") yield { type: "statement_dropped", name: "prose", reason: "prose" }; // not `counted`: prose alone is no answer
      else yield* counted(read(p));
    }
  }

  const segmenter = createSegmenter();
  for await (const chunk of source) {
    if (chunk.trim() !== "") sawText = true;
    yield* each(segmenter.push(chunk));
  }
  yield* each(segmenter.end());
  yield* counted(settle(true));
  if (sawText && accepted === 0 && !reported) yield { type: "statement_dropped", name: "reply", reason: "no_statements" };
}
