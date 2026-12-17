// The one place the evidence components' props are declared (the way lib/map/schema.ts does for the map).
// Every figure carries sourceRef (the record behind it); every claim may carry the tier the server set.
import { z } from "zod";
import { TIERS, type RecordRef } from "@/lib/domain";

export const FILED_BY = ["committee", "campaign"] as const;
export const MONEY_STATUS = ["has_campaign_records", "appointed_no_campaign_records"] as const;
export const TIMELINE_KINDS = ["bill_action", "vote", "filing", "donation", "other"] as const;
export const CHAMBERS = ["Senate", "House"] as const;

/** Same shape as RecordRef in lib/domain.ts; zod infers exactly that template type. */
export const recordRef = z.templateLiteral([z.enum(["lda", "fec", "congress", "senate"]), ":", z.string().min(1)]);
const _check: z.infer<typeof recordRef> extends RecordRef ? true : never = true;
void _check;

const sourceLabel = z.string().optional().describe("Link text for the record; the ref is shown when absent");
const tier = z.enum(TIERS).optional().describe("Set by the server from the record check; the model's value is ignored");

export const sourceChipProps = z.object({ sourceRef: recordRef, label: z.string(), date: z.string().optional(), tier });
export const statTileProps = z.object({
  value: z.union([z.string(), z.number()]),
  unit: z.string(),
  label: z.string(),
  sourceRef: recordRef.optional().describe("The one record behind the figure"),
  sourceRefs: z.array(recordRef).optional().describe("Every record a computed figure is summed or counted from"),
  sub: z.string().optional().describe("One plain line on what the figure covers"),
  tier,
});

export const ledgerRow = z.object({
  date: z.string(),
  from: z.string(),
  to: z.string(),
  amountUsd: z.number(),
  amountLabel: z.string().describe('What the amount is, e.g. "whole filing, all issues"'),
  filedBy: z.enum(FILED_BY).optional().describe("Who filed this side of a donation"),
  onBehalfOf: z.boolean().optional().describe('True when the filing reads "A on behalf of B" or "OBO" (decision 012); kept out of the total'),
  sourceRef: recordRef,
  sourceLabel,
  badges: z.array(z.string()).optional().describe('What the filing says it is, e.g. "Q2 2026", "Amendment"'),
  tier,
});
export const ledgerProps = z.object({ rows: z.array(ledgerRow), groupBy: z.enum(["from", "to"]).optional(), total: z.boolean().optional() });

export const timelineEvent = z.object({ date: z.string(), label: z.string(), kind: z.enum(TIMELINE_KINDS), sourceRef: recordRef, sourceLabel, tier });
export const timelineProps = z.object({
  events: z.array(timelineEvent),
  highlightRange: z.object({ from: z.string(), to: z.string() }).optional(),
});

export const filingPart = z.object({ label: z.string(), value: z.string(), explain: z.string().optional() });
export const filingCardProps = z.object({ filingRef: recordRef, parts: z.array(filingPart), title: z.string().optional().describe('The filing in words, e.g. "Q1 2026 report: FANUC AMERICA CORPORATION"'), tier });

export const bar = z.object({ label: z.string(), value: z.number(), sourceRefs: z.array(recordRef).min(1), note: z.string().optional() });
export const barsProps = z.object({ measure: z.string().describe('What the bars measure, e.g. "reported income, whole filings, all issues"'), unit: z.string(), bars: z.array(bar) });

export const careerPost = z.object({
  title: z.string(),
  employer: z.string(),
  from: z.string().optional(),
  to: z.string().optional(),
  sourceRef: recordRef,
  sourceLabel,
  tier,
});
export const careerLineProps = z.object({ posts: z.array(careerPost) });

export const peerEntry = z.object({ label: z.string(), value: z.number(), sourceRef: recordRef, sourceLabel });
export const peerComparisonProps = z.object({
  subject: peerEntry,
  peers: z.array(peerEntry),
  measure: z.string().describe('What is measured, e.g. "lobbying income, whole filings, 2026"'),
  unit: z.string().describe('"USD" or a plain unit word'),
});

export const memberInfo = z.object({
  name: z.string(),
  portraitUrl: z.string().optional(),
  party: z.string(),
  state: z.string(),
  chamber: z.enum(CHAMBERS),
  since: z.string(),
});
export const memberBill = z.object({ bill: z.string(), role: z.string(), status: z.string(), sourceRef: recordRef, sourceLabel });
export const memberCardProps = z.object({
  member: memberInfo,
  committees: z.array(z.string()),
  bills: z.array(memberBill),
  received: z.array(ledgerRow),
  moneyStatus: z.enum(MONEY_STATUS),
});

export const noRecordsProps = z.object({ subject: z.string(), source: z.string() });
export const couldNotCheckProps = z.object({ source: z.string(), retryAfterSec: z.number().optional() });

export type LedgerRowData = z.infer<typeof ledgerRow>;
export type SourceChipProps = z.infer<typeof sourceChipProps>;
export type StatTileProps = z.infer<typeof statTileProps>;
export type LedgerProps = z.infer<typeof ledgerProps>;
export type TimelineProps = z.infer<typeof timelineProps>;
export type FilingCardProps = z.infer<typeof filingCardProps>;
export type CareerLineProps = z.infer<typeof careerLineProps>;
export type PeerComparisonProps = z.infer<typeof peerComparisonProps>;
export type BarsProps = z.infer<typeof barsProps>;
export type MemberCardProps = z.infer<typeof memberCardProps>;
export type NoRecordsProps = z.infer<typeof noRecordsProps>;
export type CouldNotCheckProps = z.infer<typeof couldNotCheckProps>;
