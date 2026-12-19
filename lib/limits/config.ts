// Daily caps (decisions 007 and 010). Person caps count replies; the overall guest ceiling counts cents.
export const GUEST_DAILY_REPLIES = 30;
export const USER_DAILY_REPLIES = 150;
export const GUEST_OVERALL_DAILY_CENTS = 2500;
/**
 * One network's guests together (the client IP, hashed), beside each cookie's own cap: a script that drops its cookie gets a
 * new guest every request, and without this could spend the whole guest ceiling (final review, Important 1). A fifth of the
 * ceiling, and three guests' replies, so a shared office or school network still works.
 */
export const GUEST_NETWORK_DAILY_CENTS = 500;
export const GUEST_NETWORK_DAILY_REPLIES = 90;

/**
 * What one call costs against the ceiling, in cents. A repair is the same reply fixed, so it adds no reply (see spend.ts).
 * A panel tool call (/api/tools) runs no model: it costs a reply against the person's cap and nothing against the ceiling.
 * A web call (news search or article read through Monid or Exa, Task 26) costs a reply and 1 cent: Monid returned $0.004 for
 * a search and $0 or $0.001 for a read on 2026-12-17, so 1 cent covers either with room. "What is <member> saying about this
 * bill?" makes three Monid calls for one charge: X posts $0.00031 and two Exa searches $0.004 each, $0.0083 in all on 2026-12-17.
 */
// Measured on the Task 20 live run (AI Gateway cost figures, Dec 15 2026); see decision 020.
// board: a committee board (decision 064) runs no model: a reply on the person's cap, nothing against the ceiling.
export const COST_CENTS = { first_answer: 25, panel: 4, tap_map: 1, repair: 2, tool: 0, web: 1, board: 0 } as const;
export type ChargeKind = keyof typeof COST_CENTS;

/**
 * Every web call (news search, article read, member said: all through Monid when its key is set), from guests and users alike,
 * adds its cents to one "web:*" row a day (security review minor 6). Past this the web tools refuse until midnight Eastern.
 * $3 a day at the 1-cent estimate is about 300 web calls. The hard stop is still the spend limit set in Monid's dashboard: a
 * Monid run we stop waiting for keeps running there.
 */
export const WEB_DAILY_CENTS = 300;

/**
 * The most one agent session may use (final review, Important 2): eve asks this before every model call (agent/agent.ts). The
 * owner's number: do not change it here to make a test pass. A first answer reserves this whole amount up front (security review
 * C1, fix wave 1) and is settled to what it really cost when it ends, so the caps bound what is spent, not only what is started.
 */
export const SESSION_CAP = { costUsd: 1, inputTokens: 1_000_000, outputTokens: 20_000 } as const;

/**
 * The presenter's browser (T30a) has its own daily row, "presenter:*", in place of the network row, the overall guest ceiling and
 * the web row (security review I3): guests using up the shared ceilings never lock the demo out. $10 a day covers a full
 * rehearsal and the demo at the measured 25 cents a first answer, with room for the $1 reserve of each first answer in flight.
 */
export const PRESENTER_DAILY_CENTS = 1000;

export const PERSON_CAP_MESSAGE = "You've used today's free answers. They reset at midnight Eastern.";
export const NETWORK_CAP_MESSAGE = "Your network has used today's free answers. They reset at midnight Eastern.";
export const WEB_CAP_MESSAGE = "Today's web lookups are used up. They reset at midnight Eastern.";
/**
 * Every committee board built in a day, app-wide, guests' and users' (final review Minor): a board costs nothing against the guest
 * ceiling, so without this nothing bounded boards served from the cache across networks (each writes 36-165 KB to the log).
 * 12 times the live cap (10 an hour, 240 a day). The presenter is not counted here.
 */
export const BOARD_DAILY_REPLIES = 3000;
export const BOARD_CAP_MESSAGE = "Committee boards are used up for today across the app. They reset at midnight Eastern.";
export const PRESENTER_CAP_MESSAGE = "Today's presenter budget is used up. It resets at midnight Eastern.";
/** A second /api/ask from the same guest while one is still open (security review C1b): nothing is charged. */
export const ONE_AT_A_TIME_MESSAGE = "One answer at a time. Wait for the answer on screen to finish, then ask again.";
export const OVERALL_CEILING_MESSAGE =
  "Second Source has reached today's limit for guests. Signing in will lift it once sign-in is built; it resets at midnight Eastern.";
