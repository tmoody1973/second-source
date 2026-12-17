// A saved investigation drawn again (shares wave): the events each request sent to the browser, fed through the same reducer
// the live workspace uses, so a reload or a shared link shows what was on screen. Pure, and safe in the browser: no request,
// no model call, no source call (rule 7).
import { DEFAULT_PERSON, type Person } from "@/lib/openui/persons-core";
import type { StreamEvent } from "@/lib/stream/events";
import { applyEvent, initialState, startPanel, type InvestigationState } from "@/lib/workspace/investigation";

export type SegmentKind = "first" | "tap" | "panel";
/** One request's saved events: a first answer, a tap's branch, or a box's panel. */
export type Segment = { kind: SegmentKind; nodeId: string | null; person: Person; events: readonly StreamEvent[] };

/** What belonged to the live request only: its working list, a limit or error notice, its end. None of it is drawn again. */
const LIVE_ONLY: ReadonlySet<StreamEvent["type"]> = new Set(["activity", "limit", "error", "done"]);
export const keptEvents = (events: readonly StreamEvent[]): StreamEvent[] => events.filter((e) => !LIVE_ONLY.has(e.type));

const apply = (s: InvestigationState, events: readonly StreamEvent[]) => events.reduce(applyEvent, s);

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
