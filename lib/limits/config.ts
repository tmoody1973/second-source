// Daily caps (decisions 007 and 010). Person caps count replies; the overall guest ceiling counts cents.
export const GUEST_DAILY_REPLIES = 30;
export const USER_DAILY_REPLIES = 150;
export const GUEST_OVERALL_DAILY_CENTS = 2500;

/** What one model call costs against the ceiling, in cents. A repair is the same reply fixed, so it adds no reply (see spend.ts). */
export const COST_CENTS = { first_answer: 5, panel: 1, tap_map: 1, repair: 2 } as const;
export type ChargeKind = keyof typeof COST_CENTS;

export const PERSON_CAP_MESSAGE = "You've used today's free answers. They reset at midnight Eastern.";
export const OVERALL_CEILING_MESSAGE =
  "Second Source has reached today's limit for guests. Signing in will lift it once sign-in is built; it resets at midnight Eastern.";
