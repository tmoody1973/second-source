// How firmly a fact is established (mockup 09). The four tiers are the ones the server sets (lib/domain.ts TIERS).
import type { TierChipProps } from "@/lib/openui/testing-schema";
import { CHIP } from "./style";

const TIER_TEXT = { ground_truth: "On the record", corroborated: "Corroborated", tentative: "Tentative", lead: "Lead" } as const;
const LOOK = {
  ground_truth: "border-2 border-bone bg-panel text-bone",
  corroborated: "border border-coral bg-panel text-coral",
  tentative: "border border-dashed border-bone bg-panel text-bone",
  lead: "border border-coral bg-coral text-panel",
} as const;

export function TierChip({ tier }: TierChipProps) {
  return <span className={`${CHIP} ${LOOK[tier]}`}>{TIER_TEXT[tier]}</span>;
}
