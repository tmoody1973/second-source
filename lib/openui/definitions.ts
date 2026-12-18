// What every component is called, says, and takes: no renderers, no React. The prompts are built from these on the server
// (prompt-library.ts); library.tsx and panel-library.tsx add the renderers to the very same definitions.
import { markReactive } from "@openuidev/lang-core";
import { z } from "zod";
import * as ev from "./evidence-schema";
import { billTimelineProps } from "./bill-schema";
import { callSheetProps } from "./call-sheet-schema";
import { committeeBoardProps } from "./committee-board-schema";
import { memberProfile as memberProfileProps } from "./member-schema";
import * as tt from "./testing-schema";

export type Def<T extends object = object> = { readonly name: string; readonly description: string; readonly props: z.ZodType<T> };
const def = <T extends object>(name: string, description: string, props: z.ZodType<T>): Def<T> => ({ name, description, props });

/** Marks a prop as one a $variable can bind to (what react-lang's `reactive` does). */
export const reactive = <S extends z.ZodType>(schema: S): S => {
  markReactive(schema);
  return schema;
};

export const sourceChip = def("SourceChip", "The filing behind a figure; opens that filing.", ev.sourceChipProps);
export const statTile = def("StatTile", "One figure with its unit, label and source: one record, or every record it is counted from.", ev.statTileProps);
export const ledger = def("Ledger", 'Dated money rows with their source. Set onBehalfOf on "on behalf of" rows; they stay out of the total.', ev.ledgerProps);
export const timeline = def("Timeline", "Dated events in one order, each with its source.", ev.timelineProps);
export const filingCard = def("FilingCard", "One filing broken into labelled parts, headed by the filing in words.", ev.filingCardProps);
export const bars = def("Bars", "Amounts or counts per name, as bars with each figure written out and the records behind it.", ev.barsProps);
export const careerLine = def("CareerLine", "A person's posts in order, as listed on filings.", ev.careerLineProps);
export const peerComparison = def("PeerComparison", "One subject against its peers on one named measure.", ev.peerComparisonProps);
export const memberCard = def("MemberCard", "A member of Congress: committees, bills, money received.", ev.memberCardProps);
export const noRecords = def("NoRecords", "The source answered and had no records. Draws nothing on the map.", ev.noRecordsProps);
export const couldNotCheck = def("CouldNotCheck", "The source did not answer. Offers a Retry. Never use this for no records.", ev.couldNotCheckProps);

export const leadCard = def("LeadCard", "One lead with its evidence and the checks that could rule it out. Dropped leads stay visible.", tt.leadCardProps);
export const checkSteps = def("CheckSteps", "The ordinary explanations to rule out; each step runs the run_check tool.", tt.checkStepsProps);
export const verdictChip = def("VerdictChip", "Open, holds or dropped.", tt.verdictChipProps);
export const tierChip = def("TierChip", "How firmly a fact is established. The server sets the tier.", tt.tierChipProps);
export const nearMatch = def("NearMatch", "Two records that may be the same. Never merged on a name alone; the person confirms, rejects or leaves it open.", tt.nearMatchProps);
export const entityPicker = def(
  "EntityPicker",
  "Several records answer to one name: the person picks one. Sets $selectedEntity. Never merges candidates.",
  tt.entityPickerProps.extend({ selectedEntity: reactive(z.string().optional()) }),
);

export const callSheet = def("CallSheet", "For reporters: who to ask for comment, and what the records show about each. A contact with no record is left out. A phone number needs its record.", callSheetProps);
export const textBlock = def("TextBlock", "A short plain sentence of records-and-dates text.", z.object({ text: z.string() }));

export const evidenceDefs: readonly Def[] = [sourceChip, statTile, ledger, timeline, filingCard, bars, careerLine, peerComparison, memberCard, noRecords, couldNotCheck];
/**
 * Task 26. Rendered only from code-written Lang (the "Outside the filings" section and a lead card), never offered to the
 * model: prompt-library.ts does not list it, so a model never decides when the web is searched.
 */
export const coverageList = def(
  "CoverageList",
  "Has this been reported? A button that searches news for one box (nodeId) or one lead's subject (leadId). Web results, never filings.",
  z.object({ nodeId: z.string().max(200).optional(), leadId: z.string().max(64).optional() }),
);

/**
 * The bill card, at the top of a bill's panel. Written by the server from the bill's Congress.gov record and the panel's rows
 * (lib/bill/card.ts); never offered to the model, and a BillTimeline the model writes is dropped (lib/ask/leads.ts).
 */
export const billTimeline = def(
  "BillTimeline",
  "A bill: its number and title, Congress's summary, its sponsor and co-sponsors, where it is in the process, and the lobbying forms that name it per quarter.",
  billTimelineProps,
);
/**
 * A member card behind the bill card: a sponsor or co-sponsor, with the congress-legislators snapshot's committees, website and
 * accounts for that bioguide id (lib/member/card.ts). Written by the server inside BillTimeline; never offered to the model.
 */
export const memberProfile = def(
  "MemberProfile",
  "A member of Congress on a bill: photo, chamber, party, state, committees, official website and accounts, and what they did on the bill.",
  memberProfileProps,
);
/**
 * The committee board: one committee's seats against one company's money records, three columns never added. Written by the
 * server from records already read (lib/money/board); never offered to the model, and one the model writes is dropped (lib/ask/leads.ts).
 */
export const committeeBoard = def(
  "CommitteeBoard",
  "A committee's seats against one company's money records: employee gifts, the PAC's gifts and lobbyists' gifts, never added, each figure opening its filings.",
  committeeBoardProps,
);
/** Components only the server writes: the check library accepts them, the prompt library never lists them. */
export const serverOnlyDefs: readonly Def[] = [billTimeline, memberProfile, committeeBoard];

export const testingDefs: readonly Def[] = [leadCard, checkSteps, verdictChip, tierChip, nearMatch, entityPicker];

/** The children a Panel may hold, or the parts a Stack may hold: a union of those components' refs. */
export const SECTION_DESCRIPTION = "A titled part of the side panel: a heading, one plain line on what it shows, then its components (columns 2 sets them in a grid).";
export const PANEL_DESCRIPTION = "The side panel for the selected node: a title, then the components that show its records. tag is the node kind in words.";
export const STACK_DESCRIPTION = "Root: the map, then the side panel.";

/** A union of the components' refs: what a Panel may hold, or a Stack. */
const oneOf = (items: readonly { readonly ref: object }[]) => z.union(items.map((c) => c.ref) as unknown as [z.ZodType, z.ZodType]);
export const panelProps = (children: readonly { readonly ref: object }[]) => z.object({ title: z.string(), children: z.array(oneOf(children)), tag: z.string().optional() });
export const sectionProps = (children: readonly { readonly ref: object }[]) =>
  z.object({ title: z.string(), subtitle: z.string().optional(), children: z.array(oneOf(children)), columns: z.number().int().min(1).max(2).optional() });
export const stackProps = (parts: readonly { readonly ref: object }[]) => z.object({ children: z.array(oneOf(parts)) });
