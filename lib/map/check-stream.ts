// Between the model and the browser: passes on only complete map statements, decides for itself whether each
// MapLink is solid, and enforces the new-node cap (decisions 001, 015, 017).
import { RELATIONSHIPS, type NodeId, type RecordRef, type Relationship } from "@/lib/domain";
import type { SourceRecord } from "@/lib/records/cache";
import type { StreamEvent } from "@/lib/stream/events";
import { MODEL_NODE_KINDS } from "./schema";
import { checkLink, isRecordRef } from "./check-link";
import { createProseFilter } from "./prose";
import {
  canvasRefs, completeStatements, hasTokens, mapComponentsIn, parseStatement, routeOf, statementName, stringArg, type ParsedStatement,
} from "./statements";

export type CheckDeps = {
  lookup: (refs: readonly RecordRef[]) => Promise<ReadonlyMap<RecordRef, SourceRecord>>;
  maxNewNodes: number;
  existingNodeIds: ReadonlySet<string>;
};

const TIER_ARG = 4; // MapLink(from, to, relationship, recordRef, tier, ...)
const NODE_TIER_ARG = 4; // MapNode(id, kind, label, sublabel, tier, ...)

type DropReason = "model_wrote_lead" | "malformed";
const isModelKind = (k: string | null): boolean => k !== null && (MODEL_NODE_KINDS as readonly string[]).includes(k);
/** A literal "lead" in any case or spacing is a lead the model drew; anything else not on the allowlist is malformed. */
const whyRefused = (k: string | null): DropReason => (k !== null && /^\s*lead\s*$/i.test(k) ? "model_wrote_lead" : "malformed");

const asStatement = (p: ParsedStatement, args: readonly string[] = p.args): string => `${p.name} = ${p.component}(${args.join(", ")})\n`;

const isRelationship = (v: string | null): v is Relationship => v !== null && (RELATIONSHIPS as readonly string[]).includes(v);

export async function* checkStream(source: AsyncIterable<string>, deps: CheckDeps): AsyncIterable<StreamEvent> {
  const known = new Set(deps.existingNodeIds);
  const capped = new Set<string>();
  const refused = new Map<string, DropReason>(); // MapNodes the model wrote with a kind that is not an allowed literal; they and their links are dropped
  let added = 0;
  let waiting: ParsedStatement[] = []; // links whose boxes are not complete yet (data rule 10)
  const refs = new Set<string>();
  let buffer = "";

  async function* judge(p: ParsedStatement): AsyncGenerator<StreamEvent> {
    const [from, to, relationship, recordRef] = [0, 1, 2, 3].map((i) => stringArg(p.args[i]));
    if (from === null || to === null || recordRef === null || !isRelationship(relationship ?? null)) {
      yield { type: "link_dropped", from: from ?? "", to: to ?? "", recordRef: recordRef ?? "", reason: "malformed" };
      return;
    }
    const ref = recordRef as RecordRef;
    const record = isRecordRef(recordRef) ? ((await deps.lookup([ref])).get(ref) ?? null) : null;
    const v = checkLink({ from: from as NodeId, to: to as NodeId, recordRef, relationship: relationship as Relationship }, record);
    if (v.verdict === "dropped") {
      yield { type: "link_dropped", from, to, recordRef, reason: v.reason };
      return;
    }
    const args = [...p.args];
    args[TIER_ARG] = v.verdict === "solid" ? '"ground_truth"' : '"tentative"'; // the model's own claim is overwritten
    yield { type: "statements", target: "map", text: asStatement(p, args) };
  }

  async function* settle(finalPass: boolean): AsyncGenerator<StreamEvent> {
    const stillWaiting: ParsedStatement[] = [];
    for (const link of waiting) {
      const [from, to] = [stringArg(link.args[0]) ?? "", stringArg(link.args[1]) ?? ""];
      if (capped.has(from) || capped.has(to)) continue;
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
        if (added >= deps.maxNewNodes) {
          capped.add(id);
          yield { type: "node_capped", nodeId: id };
          continue;
        }
        added++;
        known.add(id);
        const args = [...p.args];
        while (args.length <= NODE_TIER_ARG) args.push("null");
        args[NODE_TIER_ARG] = '"tentative"'; // the model's tier is ignored; a ground_truth link makes a node solid
        yield { type: "statements", target: "map", text: asStatement(p, args) };
      } else if (p.component === "MapLink") {
        waiting.push(p);
      }
    }
    yield* settle(false);
  }

  const prose = createProseFilter();
  let sawText = false;
  let accepted = 0; // statements events sent on; a reply with text, none and nothing else said about it is reported, not left empty
  let reported = false;

  async function* feed(text: string): AsyncGenerator<StreamEvent> {
    buffer += text;
    const { complete, rest } = completeStatements(buffer);
    // lang-core may still continue a statement (a next line starting "?", even past comment lines) until a token follows
    // it, so everything from the last token-bearing entry on waits; a lone "/" may yet become a comment. A comment-only
    // entry is never the one held, so chunking never changes what is accepted (tests/unit/map/check-stream-chunks.test.ts).
    const settled = complete.length === 0 || (hasTokens(rest) && !rest.trimEnd().endsWith("/"));
    const lastTokens = complete.findLastIndex(hasTokens);
    const cut = settled || lastTokens < 0 ? complete.length : lastTokens;
    buffer = cut === complete.length ? rest : `${complete.slice(cut).join("\n")}\n${rest}`;
    yield* take(complete.slice(0, cut));
  }
  async function* counted(events: AsyncIterable<StreamEvent>): AsyncGenerator<StreamEvent> {
    for await (const e of events) {
      if (e.type === "statements") accepted++;
      else reported = true;
      yield e;
    }
  }
  const dropProse = function* (n: number): Generator<StreamEvent> {
    for (let i = 0; i < n; i++) yield { type: "statement_dropped", name: "prose", reason: "prose" };
  };

  for await (const chunk of source) {
    if (chunk.trim() !== "") sawText = true;
    const { text, dropped } = prose.push(chunk);
    yield* dropProse(dropped);
    yield* counted(feed(text));
  }
  const tail = prose.end();
  yield* dropProse(tail.dropped);
  yield* counted(feed(tail.text));
  const last = completeStatements(`${buffer}\n`);
  yield* counted(take(last.complete));
  // Text that never became a finished statement is reported, never silently lost (or sent on).
  if (last.rest.trim() !== "") {
    reported = true;
    yield { type: "statement_dropped", name: statementName(last.rest), reason: "malformed" };
  }
  yield* counted(settle(true));
  if (sawText && accepted === 0 && !reported) yield { type: "statement_dropped", name: "reply", reason: "no_statements" };
}
