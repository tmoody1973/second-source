// Where a lead stands: Open, Holds or Dropped (mockups 02 and 09). Words say what the checks found, nothing about anyone's reasons.
import type { VerdictChipProps } from "@/lib/openui/testing-schema";
import { CHIP } from "./style";

export const verdictText = ({ status, reason }: VerdictChipProps): string =>
  status === "holds" ? "Holds: no check ruled it out" : status === "dropped" ? (reason ? `Dropped: ${reason}` : "Dropped") : "Open";

const LOOK = {
  open: "border border-coral bg-coral text-panel",
  holds: "border-2 border-bone bg-panel text-bone",
  dropped: "border border-dashed border-mute bg-panel text-mute",
} as const;

export function VerdictChip(props: VerdictChipProps) {
  return <span className={`${CHIP} ${LOOK[props.status]}`}>{verdictText(props)}</span>;
}
