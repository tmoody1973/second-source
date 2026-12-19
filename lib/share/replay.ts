// A saved investigation drawn again (shares wave): the events each request sent to the browser, fed through the same reducer
// the live workspace uses, so a reload or a shared link shows what was on screen. Pure, and safe in the browser: no request,
// no model call, no source call (rule 7).
import type { ToolMap } from "@/components/testing/tool-context";
import { DEFAULT_PERSON, type Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import { applyEvent, initialState, startPanel, type InvestigationState } from "@/lib/workspace/investigation";

export type SegmentKind = "first" | "tap" | "panel";
export const WEB_TOOLS = ["web_coverage", "check_article", "member_said"] as const;
export type WebTool = (typeof WEB_TOOLS)[number];
/**
 * A web tool's reply as the browser got it (Task 27), saved beside the request that drew its box. `args` without the
 * investigation id. Web results are never records: replaying one draws nothing on the map and counts nothing.
 */
export type WebReply = { type: "web_reply"; tool: WebTool; args: Record<string, unknown>; reply: unknown; at: string };
/** One request's saved events: a first answer, a tap's branch, or a box's panel; and any web replies pressed on that box. */
export type Segment = { kind: SegmentKind; nodeId: string | null; person: Person; events: readonly StreamEvent[]; web?: readonly WebReply[] };

/** What belonged to the live request only: its working list, a limit, error or paused notice, its end. None of it is drawn again. */
const LIVE_ONLY: ReadonlySet<StreamEvent["type"]> = new Set(["activity", "limit", "error", "model_paused", "done", "source_wait"]);
export const keptEvents = (events: readonly StreamEvent[]): StreamEvent[] => events.filter((e) => !LIVE_ONLY.has(e.type));

const apply = (s: InvestigationState, events: readonly StreamEvent[]) => events.filter((e) => e.type !== "source_wait").reduce(applyEvent, s); // a wait was live: a replay makes no calls (rule 7)

function step(s: InvestigationState, seg: Segment): InvestigationState {
  switch (seg.kind) {
    case "first":
      return apply(initialState(seg.person), seg.events);
    case "panel":
      return apply({ ...startPanel(s, seg.person), person: seg.person, selectedNodeId: seg.nodeId }, seg.events);
    case "tap":
      return apply({ ...s, person: seg.person, selectedNodeId: seg.nodeId }, seg.events);
  }
}

/** The screen after every saved request, in the order they were sent. */
export const replay = (segments: readonly Segment[]): InvestigationState =>
  segments.reduce(step, initialState(segments[0]?.person ?? DEFAULT_PERSON));

/** `s` with the last saved panel for `nodeId` in place of the panel shown; null when none was saved for that box. */
export function panelOf(segments: readonly Segment[], s: InvestigationState, nodeId: string): InvestigationState | null {
  const seg = segments.findLast((x) => x.kind === "panel" && x.nodeId === nodeId);
  if (!seg) return null;
  // Show the code keeps every line once: only the panel's own lines go again.
  const shown = apply({ ...startPanel(s, seg.person), selectedNodeId: nodeId }, seg.events);
  return { ...shown, code: s.code };
}

/** A web press, as a key: the tool and its arguments in a fixed order, without the investigation id. */
export const webKey = (tool: string, args: Record<string, unknown>): string =>
  `${tool}:${JSON.stringify(Object.keys(args).filter((k) => k !== "investigationId").sort().map((k) => [k, args[k]]))}`;

const NOT_SAVED = "This is a saved copy, and this was not looked up when it was saved. Open Second Source and ask the question to run it.";

/**
 * The web tools of a saved copy (Task 27): each press the copy saved gets its saved reply back, with when it was searched; any
 * other press is refused in words. No request is made (rule 7). `nodes`: the boxes a news search was saved for.
 */
export function savedWeb(segments: readonly Segment[]): { tools: ToolMap; caps: { search: boolean; check: boolean; said: boolean }; nodes: ReadonlySet<string> } {
  const replies = new Map<string, WebReply>();
  for (const r of segments.flatMap((s) => s.web ?? [])) replies.set(webKey(r.tool, r.args), r);
  const saved = [...replies.values()];
  const has = (t: WebTool) => saved.some((r) => r.tool === t);
  const answer = (tool: WebTool) => async (args: Record<string, unknown>) => {
    const r = replies.get(webKey(tool, args));
    if (!r) throw new Error(NOT_SAVED);
    const reply = r.reply as Record<string, unknown>;
    // Every saved reply says when it ran (Task 28): an old search or reading is never shown as a new one.
    return { ...reply, savedAt: reply.savedAt ?? r.at };
  };
  return {
    tools: Object.fromEntries(WEB_TOOLS.filter(has).map((t) => [t, answer(t)])),
    caps: { search: has("web_coverage"), check: has("check_article"), said: has("member_said") },
    nodes: new Set(saved.filter((r) => r.tool === "web_coverage" && typeof r.args.nodeId === "string").map((r) => r.args.nodeId as string)),
  };
}
