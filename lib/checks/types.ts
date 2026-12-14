import type { CheckResult, LeadStatus, NodeId, RecordRef } from "@/lib/domain";
import type { PatternId } from "@/lib/hunts";
import type { ActivityRow, FilingRow } from "@/lib/hunts/parse";

/** The same five values the checks table stores. */
export type CheckState = CheckResult;

export type CheckOutcome = {
  state: CheckState;
  resultText: string;
  evidenceRefs: readonly RecordRef[];
};

export type DroppedBy = { checkId: string; resultText: string; evidenceRefs: readonly RecordRef[] };

export type Lead = {
  id: string;
  patternId: PatternId;
  plainName: string;
  headline: string;
  subjectNodeId: NodeId;
  evidenceRefs: readonly RecordRef[];
  status: LeadStatus;
  droppedBy?: DroppedBy;
  /** The hunt row's CSV columns. Saved with the lead so it stays checkable when the hunt tables are not loaded. */
  row: Readonly<Record<string, string>>;
};

/** The cleaned tables a code check may read. A check whose table is absent says could_not_check. */
export type CheckContext = { filings: readonly FilingRow[]; activities?: readonly ActivityRow[] };

export type CheckDef = {
  id: string;
  question: string;
  settledBy: "code" | "person";
  /** Code checks settle the question; person checks return needs_you with what the code shows. */
  run: (lead: Lead, ctx: CheckContext) => Promise<CheckOutcome>;
};

export type PersonAnswer = "rules_it_out" | "does_not_rule_it_out";
