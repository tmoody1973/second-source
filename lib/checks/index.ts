import type { PatternId } from "@/lib/hunts";
import { BOILERPLATE_CHECKS } from "./boilerplate";
import { FOREIGN_PRINCIPAL_CHECKS } from "./foreign-principal";
import { ONE_SHOT_WHALE_CHECKS } from "./one-shot-whale";
import { PEER_ANOMALY_CHECKS } from "./peer-anomaly";
import { REVOLVING_DOOR_CHECKS } from "./revolving-door";
import { SLIP_CHECKS } from "./slip";
import type { CheckDef, CheckOutcome, PersonAnswer } from "./types";

const CHECKS: Readonly<Record<PatternId, readonly CheckDef[]>> = {
  peer_anomaly: PEER_ANOMALY_CHECKS,
  one_shot_whale: ONE_SHOT_WHALE_CHECKS,
  boilerplate: BOILERPLATE_CHECKS,
  slip: SLIP_CHECKS,
  revolving_door: REVOLVING_DOOR_CHECKS,
  foreign_principal: FOREIGN_PRINCIPAL_CHECKS,
};

/** The kill checks a lead of this pattern opens with, in the order the screen shows them. */
export const checksFor = (p: PatternId): readonly CheckDef[] => CHECKS[p];

/** A person's answer replaces needs_you; what the code showed stays in the text. */
export function withPersonAnswer(o: CheckOutcome, answer: PersonAnswer): CheckOutcome {
  const said = answer === "rules_it_out" ? "this rules the lead out" : "this does not rule the lead out";
  return { ...o, state: answer, resultText: `${o.resultText} Answered by a person: ${said}.` };
}
