"use client";

// The map group of the OpenUI library: React renderers around the one set of props in lib/map/schema.ts.
// The evidence group (Task 13) follows the map group. Later tasks add the panel and testing groups.
import { createLibrary, defineComponent, useIsStreaming, useStateField, type ComponentRenderProps, type ElementNode } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { EntityPicker } from "@/components/controls/EntityPicker";
import { Bars } from "@/components/evidence/Bars";
import { BillTimeline } from "@/components/evidence/BillTimeline";
import { CareerLine } from "@/components/evidence/CareerLine";
import { CommitteeBoard } from "@/components/evidence/CommitteeBoard";
import { CouldNotCheck } from "@/components/evidence/CouldNotCheck";
import { FilingCard } from "@/components/evidence/FilingCard";
import { Ledger } from "@/components/evidence/Ledger";
import { MemberCard } from "@/components/evidence/MemberCard";
import { MemberProfile } from "@/components/evidence/MemberProfile";
import { NoRecords } from "@/components/evidence/NoRecords";
import { PeerComparison } from "@/components/evidence/PeerComparison";
import { SourceChip } from "@/components/evidence/SourceChip";
import { StatTile } from "@/components/evidence/StatTile";
import { Timeline } from "@/components/evidence/Timeline";
import { MapCanvasView } from "@/components/map/MapCanvas";
import { CheckSteps } from "@/components/testing/CheckSteps";
import { LeadCard } from "@/components/testing/LeadCard";
import { NearMatch } from "@/components/testing/NearMatch";
import { TierChip } from "@/components/testing/TierChip";
import { VerdictChip } from "@/components/testing/VerdictChip";
import { CoverageList } from "@/components/web/CoverageList";
import * as d from "@/lib/openui/definitions";
import { MAX_NEW_NODES_RULE } from "@/lib/openui/caps";
import * as tt from "@/lib/openui/testing-schema";
import type { LinkView, NodeView } from "@/lib/map/display";
import { MapCanvas as CanvasSpec, MapLink as LinkSpec, MapNode as NodeSpec, mapCanvasProps, mapLinkViewProps, mapNodeViewProps } from "@/lib/map/schema";
import { Component, useMemo, type ReactElement, type ReactNode } from "react";

export { MAX_NEW_NODES_RULE };

const NullRender = () => null; // MapCanvas draws its own nodes and links; these two are never rendered alone.

export const MapNode = defineComponent({ name: "MapNode", description: NodeSpec.description, props: mapNodeViewProps, component: NullRender });
export const MapLink = defineComponent({ name: "MapLink", description: LinkSpec.description, props: mapLinkViewProps, component: NullRender });

// The model writes `null` for a prop it leaves out; the schemas say "absent".
const clean = (props: Record<string, unknown>) => Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null && v !== undefined));
const isElement = (v: unknown): v is ElementNode => typeof v === "object" && v !== null && (v as ElementNode).type === "element";

function read<T>(values: unknown, schema: z.ZodType<T>, typeName: string): T[] {
  if (!Array.isArray(values)) return [];
  return values.flatMap((v) => {
    if (!isElement(v) || v.typeName !== typeName) return [];
    const parsed = schema.safeParse(clean(v.props));
    return parsed.success ? [parsed.data] : [];
  });
}

function MapCanvasRenderer({ props }: ComponentRenderProps<{ nodes: unknown; links: unknown; focusNodeId?: string; layout?: "free" | "path" }>) {
  const nodes = useMemo<NodeView[]>(() => read(props.nodes, mapNodeViewProps, "MapNode"), [props.nodes]);
  const links = useMemo<LinkView[]>(() => read(props.links, mapLinkViewProps, "MapLink"), [props.links]);
  return <MapCanvasView nodes={nodes} links={links} focusNodeId={props.focusNodeId ?? undefined} layout={props.layout ?? undefined} />;
}

export const MapCanvas = defineComponent({
  name: "MapCanvas",
  description: CanvasSpec.description,
  props: mapCanvasProps(MapNode, MapLink), // the view MapNode and MapLink: what the server writes past the model's arguments
  component: MapCanvasRenderer,
});

export const mapUiLibrary = createLibrary({ components: [MapNode, MapLink, MapCanvas], root: "MapCanvas" });

/** The system prompt for the map group. The cap is also enforced in code by checkStream. */
export const mapPrompt = (): string => mapUiLibrary.prompt({ additionalRules: [MAX_NEW_NODES_RULE] });

// ---- Evidence group ----

// The model writes `null` for a prop it leaves out, at any depth; the schemas say "absent".
export const dropNulls = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(dropNulls) : v !== null && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined).map(([k, x]) => [k, dropNulls(x)])) : v;

const couldNotShow = (name: string) => <p role="status" className="text-[13px] text-bone">Could not show this item ({name})</p>;

/** A component that throws while drawing shows the same words in its place (react-lang's own boundary would draw nothing). */
class ItemBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? couldNotShow(this.props.name) : this.props.children;
  }
}

/** One renderer for every evidence component: parse against the schema; props that do not fit show "Could not show this item" once the reply is complete. */
export function evidence<T extends object>({ name, description, props }: d.Def<T>, Item: (p: T) => ReactElement) {
  const Renderer = ({ props: raw }: ComponentRenderProps<Record<string, unknown>>) => {
    const streaming = useIsStreaming(); // react-lang 1.3.0: true while the Renderer's isStreaming prop is set
    const parsed = props.safeParse(dropNulls(raw));
    if (parsed.success) return <ItemBoundary name={name}><Item {...parsed.data} /></ItemBoundary>;
    // A half-written item fails the schema while it streams: wait. Once the reply is complete, say so; never look like "nothing filed".
    return streaming ? null : couldNotShow(name);
  };
  return defineComponent({ name, description, props: props as unknown as z.ZodObject, component: Renderer });
}

export const evidenceComponents = [
  evidence(d.sourceChip, SourceChip),
  evidence(d.statTile, StatTile),
  evidence(d.ledger, Ledger),
  evidence(d.timeline, Timeline),
  evidence(d.filingCard, FilingCard),
  evidence(d.bars, Bars),
  evidence(d.careerLine, CareerLine),
  evidence(d.peerComparison, PeerComparison),
  evidence(d.memberCard, MemberCard),
  evidence(d.noRecords, NoRecords),
  evidence(d.couldNotCheck, CouldNotCheck),
];

export const evidenceUiLibrary = createLibrary({ components: evidenceComponents, root: "StatTile" });

// ---- Testing group ----
// Props are in testing-schema.ts. CheckSteps and NearMatch call the run_check and resolve_near_match tools through the
// ToolProvider context (components/testing/tool-context.tsx); the workspace gives it the same map it gives the Renderer.

function EntityPickerRenderer({ props: raw }: ComponentRenderProps<Record<string, unknown>>) {
  const streaming = useIsStreaming();
  const field = useStateField<string | undefined>("selectedEntity", raw.selectedEntity as string | undefined);
  const parsed = tt.entityPickerProps.safeParse(dropNulls({ name: raw.name, candidates: raw.candidates }));
  if (!parsed.success) return streaming ? null : couldNotShow("EntityPicker");
  const selected = typeof field.value === "string" && field.value !== "" ? field.value : undefined;
  return <EntityPicker {...parsed.data} selectedId={selected} onSelect={field.setValue} />;
}

export const EntityPickerSpec = defineComponent({
  name: d.entityPicker.name,
  description: d.entityPicker.description,
  props: d.entityPicker.props as unknown as z.ZodObject,
  component: EntityPickerRenderer,
});

export const testingComponents = [
  evidence(d.leadCard, LeadCard),
  evidence(d.checkSteps, CheckSteps),
  evidence(d.verdictChip, VerdictChip),
  evidence(d.tierChip, TierChip),
  evidence(d.nearMatch, NearMatch),
  EntityPickerSpec,
];

export const CoverageListSpec = evidence(d.coverageList, (p) => <CoverageList {...p} />);
/** The bill card: drawn only from the server's own statement (lib/panel/statements.ts); no prompt lists it. */
export const BillTimelineSpec = evidence(d.billTimeline, (p) => <BillTimeline {...p} />);
/** A member card: drawn only inside the server's bill card (BillTimeline's members), or alone from a server statement. */
export const MemberProfileSpec = evidence(d.memberProfile, (p) => <MemberProfile {...p} />);
/** The committee board: drawn only from the server's own statement (lib/panel/statements.ts committeeBoardStatement). */
export const CommitteeBoardSpec = evidence(d.committeeBoard, (p) => <CommitteeBoard {...p} />);

export const testingUiLibrary = createLibrary({ components: testingComponents, root: "LeadCard" });
