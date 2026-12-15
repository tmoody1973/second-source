// The one place the testing components' props are declared (the way evidence-schema.ts does for evidence).
import { z } from "zod";
import { CHECK_RESULTS, LEAD_STATUSES, TIERS } from "@/lib/domain";
import { recordRef } from "./evidence-schema";

export const NEAR_MATCH_EVIDENCE = ["both_filings_agree", "one_filing", "name_only"] as const;
export const SETTLED_BY = ["code", "person"] as const;

export const verdictChipProps = z.object({ status: z.enum(LEAD_STATUSES), reason: z.string().optional() });
export const tierChipProps = z.object({ tier: z.enum(TIERS) });

export const checkStep = z.object({
  id: z.string(),
  question: z.string(),
  state: z.enum(CHECK_RESULTS),
  settledBy: z.enum(SETTLED_BY).describe("Set by the server from the check's definition: code checks run on tap, person checks wait for the person's answer"),
  resultText: z.string().optional(),
  evidenceRefs: z.array(recordRef).optional(),
});
export const checkStepsProps = z.object({ leadId: z.string(), steps: z.array(checkStep) });

export const leadCardProps = z.object({
  leadId: z.string(),
  headline: z.string(),
  patternName: z.string(),
  evidenceRefs: z.array(recordRef),
  status: z.enum(LEAD_STATUSES),
  steps: z.array(checkStep).describe("The checks that could rule this lead out, in the order they are shown"),
  droppedBy: z.object({ checkId: z.string(), resultText: z.string() }).optional().describe("Set by the server on a dropped lead"),
});

export const matchSide = z.object({ nodeId: z.string(), label: z.string(), detail: z.string().optional() });
export const nearMatchProps = z.object({
  investigationId: z.string(),
  a: matchSide,
  b: matchSide,
  sharedFields: z.array(z.string()),
  differingFields: z.array(z.string()),
  evidence: z.enum(NEAR_MATCH_EVIDENCE),
  evidenceRefs: z.array(recordRef).optional().describe("The filings behind the suggestion; a confirm needs at least one"),
});

export const entityCandidate = z.object({ nodeId: z.string(), label: z.string(), detail: z.string(), sourceRef: recordRef });
export const entityPickerProps = z.object({ name: z.string(), candidates: z.array(entityCandidate) });

export type CheckStepData = z.infer<typeof checkStep>;
export type VerdictChipProps = z.infer<typeof verdictChipProps>;
export type TierChipProps = z.infer<typeof tierChipProps>;
export type CheckStepsProps = z.infer<typeof checkStepsProps>;
export type LeadCardProps = z.infer<typeof leadCardProps>;
export type NearMatchProps = z.infer<typeof nearMatchProps>;
export type EntityPickerProps = z.infer<typeof entityPickerProps>;

/** What the run_check tool returns (lib/leads/store.ts runCheck): the outcome, and the lead with the status its checks earned. */
export const runCheckResult = z.object({
  outcome: z.object({ state: z.enum(CHECK_RESULTS), resultText: z.string(), evidenceRefs: z.array(recordRef) }),
  lead: z.object({
    status: z.enum(LEAD_STATUSES),
    droppedBy: z.object({ checkId: z.string(), resultText: z.string() }).optional(),
  }).optional(),
});
export type RunCheckResult = z.infer<typeof runCheckResult>;
