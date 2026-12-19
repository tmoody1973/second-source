import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDb, type Db } from "@/lib/db/client";
import { spendDaily } from "@/lib/db/schema";
import { BOARD_CAP_MESSAGE, BOARD_DAILY_REPLIES, COST_CENTS, WEB_DAILY_CENTS, WEB_CAP_MESSAGE, GUEST_DAILY_REPLIES, GUEST_NETWORK_DAILY_CENTS, GUEST_NETWORK_DAILY_REPLIES, GUEST_OVERALL_DAILY_CENTS, NETWORK_CAP_MESSAGE, PRESENTER_CAP_MESSAGE, PRESENTER_DAILY_CENTS, SESSION_CAP, USER_DAILY_REPLIES } from "@/lib/limits/config";
import { charge, easternDay, reserveCents, settle, topUp } from "@/lib/limits/spend";

const PERSON_CAP = "You've used today's free answers. They reset at midnight Eastern.";
const OVERALL = "Second Source has reached today's limit for guests. Signing in will lift it once sign-in is built; it resets at midnight Eastern.";
const DAY = "2026-12-15";
const NEXT = "2026-12-16";
const G1 = { kind: "guest", id: "3f0c1a52-8d1e-4f4b-9a57-0d6c2b8e7a11" } as const;
const G2 = { kind: "guest", id: "a1b2c3d4-0000-4000-8000-000000000002" } as const;
const U1 = { kind: "user", id: "user_abc" } as const;

/** What a first answer takes up front: the agent session's whole cap (security review C1), settled when it ends. */
const FA = reserveCents("first_answer");

let db: Db;
beforeEach(async () => {
  db = await createTestDb(); // a fresh database per test: no state leaks between cases
}, 60_000);

const row = async (who: string, day = DAY) => (await db.select().from(spendDaily).where(and(eq(spendDaily.day, day), eq(spendDaily.who, who))))[0];
const seed = (who: string, cents: number, replies: number, day = DAY) => db.insert(spendDaily).values({ day, who, cents, replies });

describe("config", () => {
  it("holds the approved values", () => {
    expect([GUEST_DAILY_REPLIES, USER_DAILY_REPLIES, GUEST_OVERALL_DAILY_CENTS]).toEqual([30, 150, 2500]);
    expect(COST_CENTS).toEqual({ first_answer: 25, panel: 4, tap_map: 1, repair: 2, tool: 0, web: 1, board: 0 }); // tool: a panel tool call, no model (Task 19 finding 6); web: Task 26; board: decision 064
  });
});

describe("easternDay", () => {
  it("is the New York calendar day, across the midnight offset", () => {
    expect(easternDay(new Date("2026-12-15T04:59:00Z"))).toBe("2026-12-14"); // 23:59 EST
    expect(easternDay(new Date("2026-12-15T05:00:00Z"))).toBe("2026-12-15"); // 00:00 EST
    expect(easternDay(new Date("2026-07-15T03:59:00Z"))).toBe("2026-07-14"); // 23:59 EDT
  });
});

describe("charge: person caps", () => {
  it("records replies and cents on the person's row and on guest:* for a guest", async () => {
    expect(await charge(db, G1, "first_answer", DAY)).toEqual({ ok: true });
    expect(await charge(db, G1, "tap_map", DAY)).toEqual({ ok: true });
    expect(await row(`guest:${G1.id}`)).toMatchObject({ cents: FA + 1, replies: 2 });
    expect(await row("guest:*")).toMatchObject({ cents: FA + 1 });
  });

  it("the 31st guest reply of a day is person_cap with the exact message", async () => {
    for (let i = 0; i < GUEST_DAILY_REPLIES; i++) expect(await charge(db, G1, "tap_map", DAY)).toEqual({ ok: true });
    expect(await charge(db, G1, "tap_map", DAY)).toEqual({ ok: false, reason: "person_cap", message: PERSON_CAP });
    expect((await row(`guest:${G1.id}`))?.replies).toBe(30);
    expect((await row("guest:*"))?.cents).toBe(30); // the refused reply charged nothing anywhere
  });

  it("a user is stopped at 150 with the same message", async () => {
    await seed(`user:${U1.id}`, 0, USER_DAILY_REPLIES - 1);
    expect(await charge(db, U1, "panel", DAY)).toEqual({ ok: true });
    expect(await charge(db, U1, "panel", DAY)).toEqual({ ok: false, reason: "person_cap", message: PERSON_CAP });
    expect((await row(`user:${U1.id}`))?.replies).toBe(150);
  });

  it("a repair costs cents but is not a new reply, so it still works at the reply cap", async () => {
    await seed(`guest:${G1.id}`, 0, GUEST_DAILY_REPLIES);
    expect(await charge(db, G1, "repair", DAY)).toEqual({ ok: true });
    expect(await row(`guest:${G1.id}`)).toMatchObject({ replies: 30, cents: 2 });
  });

  it("a new day starts every count again", async () => {
    await seed(`guest:${G1.id}`, 0, GUEST_DAILY_REPLIES);
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    expect((await charge(db, G1, "tap_map", DAY)).ok).toBe(false);
    expect(await charge(db, G1, "tap_map", NEXT)).toEqual({ ok: true });
    expect(await charge(db, G2, "first_answer", NEXT)).toEqual({ ok: true });
    expect(await row(`guest:${G1.id}`, NEXT)).toMatchObject({ replies: 1, cents: 1 });
  });

  it("defaults today to the Eastern day", async () => {
    await charge(db, G1, "tap_map");
    expect(await row(`guest:${G1.id}`, easternDay())).toMatchObject({ replies: 1 });
  });

  it("40 concurrent charges for a guest at 25 replies end at exactly 30", async () => {
    // PGlite runs one statement at a time, so this checks the final count; the no-overshoot guarantee under real
    // parallel connections comes from the SQL itself (one INSERT ... ON CONFLICT DO UPDATE ... WHERE, no read first).
    await seed(`guest:${G1.id}`, 0, 25);
    const results = await Promise.all(Array.from({ length: 40 }, () => charge(db, G1, "tap_map", DAY)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(results.filter((r) => !r.ok && r.reason === "person_cap")).toHaveLength(35);
    expect((await row(`guest:${G1.id}`))?.replies).toBe(30);
    expect((await row("guest:*"))?.cents).toBe(5);
  });

  it("refuses a guest id that would address the overall row, or an empty id", async () => {
    await expect(charge(db, { kind: "guest", id: "*" }, "tap_map", DAY)).rejects.toThrow(/id/);
    await expect(charge(db, { kind: "user", id: "" }, "tap_map", DAY)).rejects.toThrow(/id/);
  });
});

describe("charge: overall guest ceiling", () => {
  it("a fresh guest is stopped once the overall row cannot take the cost, with the exact message", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    expect(await charge(db, G2, "tap_map", DAY)).toEqual({ ok: false, reason: "overall_ceiling", message: OVERALL });
  });

  it("the ceiling is exact: it takes a charge that lands on 2500 and refuses the next that would pass it", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS - FA, 0);
    expect(await charge(db, G2, "first_answer", DAY)).toEqual({ ok: true });
    expect((await row("guest:*"))?.cents).toBe(2500);
    expect(await charge(db, G1, "tap_map", DAY)).toMatchObject({ ok: false, reason: "overall_ceiling" });
  });

  it("the guest:* row takes first answers up to the ceiling and refuses the first one that would pass it", async () => {
    const fits = Math.floor(GUEST_OVERALL_DAILY_CENTS / FA);
    for (let i = 0; i < fits; i++) expect(await charge(db, { kind: "guest", id: `fill-${i}` }, "first_answer", DAY)).toEqual({ ok: true });
    expect((await row("guest:*"))?.cents).toBe(fits * FA);
    expect(await charge(db, G2, "first_answer", DAY)).toEqual({ ok: false, reason: "overall_ceiling", message: OVERALL });
    expect((await row("guest:*"))?.cents).toBe(fits * FA);
  });

  it("rolls back the person's row when the overall ceiling refuses: nothing is charged", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS - (FA - 1), 0); // one cent short of a first answer
    expect(await charge(db, G2, "first_answer", DAY)).toMatchObject({ ok: false, reason: "overall_ceiling" });
    expect(await row(`guest:${G2.id}`)).toBeUndefined(); // the person row was not left behind
    expect((await row("guest:*"))?.cents).toBe(GUEST_OVERALL_DAILY_CENTS - (FA - 1));
    // an existing guest's counts also survive intact
    await seed(`guest:${G1.id}`, 10, 3);
    expect(await charge(db, G1, "first_answer", DAY)).toMatchObject({ ok: false, reason: "overall_ceiling" });
    expect(await row(`guest:${G1.id}`)).toMatchObject({ cents: 10, replies: 3 });
  });

  it("when both would refuse, the message is person_cap", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    await seed(`guest:${G1.id}`, 0, GUEST_DAILY_REPLIES);
    expect(await charge(db, G1, "tap_map", DAY)).toEqual({ ok: false, reason: "person_cap", message: PERSON_CAP });
  });

  it("a user is never stopped by the guest ceiling and never touches guest:*", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    expect(await charge(db, U1, "first_answer", DAY)).toEqual({ ok: true });
    expect((await row("guest:*"))?.cents).toBe(2500);
    expect(await row(`user:${U1.id}`)).toMatchObject({ cents: FA, replies: 1 });
  });

  it("a new day resets the ceiling", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    expect(await charge(db, G2, "tap_map", NEXT)).toEqual({ ok: true });
  });
});

// Final review, Important 1: a request with no cookie gets a fresh guest id, so the 30-reply cap was per request for a script.
// One network (the client's IP, hashed) now has its own daily row beside the cookie's.
describe("charge: one network's guests", () => {
  const NET = "net:0123456789abcdef";
  const fresh = (i: number) => ({ kind: "guest", id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, network: NET }) as const;

  it("fresh cookies from one network stop at the network's cents cap; the next network is untouched", async () => {
    const most = Math.floor(GUEST_NETWORK_DAILY_CENTS / FA);
    for (let i = 0; i < most; i++) expect(await charge(db, fresh(i), "first_answer", DAY)).toEqual({ ok: true });
    expect(await charge(db, fresh(999), "first_answer", DAY)).toEqual({ ok: false, reason: "network_cap", message: NETWORK_CAP_MESSAGE });
    expect((await row("guest:*"))?.cents).toBe(most * FA); // the refused one charged nothing anywhere
    expect(await row(`guest:${fresh(999).id}`)).toBeUndefined();
    expect(await charge(db, { ...fresh(1000), network: "net:fedcba9876543210" }, "first_answer", DAY)).toEqual({ ok: true });
  });

  it("free tool calls from one network stop at the network's reply cap", async () => {
    for (let i = 0; i < GUEST_NETWORK_DAILY_REPLIES; i++) expect((await charge(db, fresh(i), "tool", DAY)).ok).toBe(true);
    expect(await charge(db, fresh(5000), "tool", DAY)).toMatchObject({ ok: false, reason: "network_cap" });
  });

  it("the network cap is a fifth of the day's guest ceiling at most, so one network cannot end the day for everyone", () => {
    expect(GUEST_NETWORK_DAILY_CENTS * 5).toBeLessThanOrEqual(GUEST_OVERALL_DAILY_CENTS);
  });
});

// Security review minor 6: Monid had no spend cap in code. Every web call, from anyone, adds its cents to web:*.
describe("charge: the daily web (Monid) cap", () => {
  it("counts every web call on web:*, and refuses one past the cap, charging nothing", async () => {
    await charge(db, G1, "web", DAY);
    await charge(db, U1, "web", DAY);
    expect(await row("web:*")).toMatchObject({ cents: 2 * COST_CENTS.web });
    await charge(db, G1, "panel", DAY);
    expect(await row("web:*")).toMatchObject({ cents: 2 * COST_CENTS.web });
    await seed("web:*", WEB_DAILY_CENTS, 0, NEXT);
    expect(await charge(db, G2, "web", NEXT)).toEqual({ ok: false, reason: "web_cap", message: WEB_CAP_MESSAGE });
    expect(await row(`guest:${G2.id}`, NEXT)).toBeUndefined();
    expect(await charge(db, G2, "panel", NEXT)).toEqual({ ok: true });
  });
});


// Security review C1 (fix wave 1): a first answer reserves the session's whole cap, so a burst cannot start more than the caps can pay.
describe("reserveCents: what a call takes up front", () => {
  it("a first answer reserves the agent session's cap; every other call its estimate", () => {
    expect(reserveCents("first_answer")).toBe(Math.round(SESSION_CAP.costUsd * 100));
    expect(SESSION_CAP.costUsd).toBe(1); // the owner's number
    for (const k of ["panel", "tap_map", "repair", "tool", "web"] as const) expect(reserveCents(k)).toBe(COST_CENTS[k]);
  });

  it("one network can hold only as many first answers open as its cents cap pays for", async () => {
    const NET = "net:0123456789abcdef";
    const ok = [];
    for (let i = 0; i < 20; i++) ok.push((await charge(db, { kind: "guest", id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, network: NET }, "first_answer", DAY)).ok);
    expect(ok.filter(Boolean)).toHaveLength(Math.floor(GUEST_NETWORK_DAILY_CENTS / FA));
    expect((await row(NET))?.cents).toBeLessThanOrEqual(GUEST_NETWORK_DAILY_CENTS);
  });
});

describe("topUp: spend past the reserve while a session runs", () => {
  const NET = "net:0123456789abcdef";
  const G = { ...G1, network: NET } as const;

  it("adds cents (no reply) to the person's, the network's and the overall row while they stay within their caps", async () => {
    await charge(db, G, "first_answer", DAY);
    expect(await topUp(db, G, 7, DAY)).toBe(true);
    expect(await row(`guest:${G1.id}`)).toMatchObject({ cents: FA + 7, replies: 1 });
    expect(await row(NET)).toMatchObject({ cents: FA + 7, replies: 1 });
    expect(await row("guest:*")).toMatchObject({ cents: FA + 7 });
  });

  it("refuses, adding nothing anywhere, when the network or the overall row would pass its cap", async () => {
    await seed(NET, GUEST_NETWORK_DAILY_CENTS - 5, 1);
    expect(await topUp(db, G, 6, DAY)).toBe(false);
    expect(await row(`guest:${G1.id}`)).toBeUndefined();
    expect((await row(NET))?.cents).toBe(GUEST_NETWORK_DAILY_CENTS - 5);
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0, NEXT);
    expect(await topUp(db, G2, 1, NEXT)).toBe(false);
  });
});

// Fix wave 1 (C1, I1): one settlement replaces refund() and chargeActual(). The call ends at the cost it really had.
describe("settle: a call ends at what it really cost", () => {
  const NET = "net:0123456789abcdef";
  const G = { ...G1, network: NET } as const;

  it("gives back the reserve above the measured cost on every row, keeping the reply", async () => {
    await charge(db, G, "first_answer", DAY);
    await settle(db, G, "first_answer", DAY, { reserved: FA, cents: 27, refundReply: false });
    for (const who of [`guest:${G1.id}`, NET]) expect(await row(who)).toMatchObject({ cents: 27, replies: 1 });
    expect(await row("guest:*")).toMatchObject({ cents: 27, replies: 0 });
  });

  it("adds a cost past the reserve with no cap check: it has already been spent", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS - FA, 0);
    await charge(db, G, "first_answer", DAY);
    await settle(db, G, "first_answer", DAY, { reserved: FA, cents: FA + 3, refundReply: false });
    expect((await row("guest:*"))?.cents).toBe(GUEST_OVERALL_DAILY_CENTS + 3);
  });

  it("a refused or failed call gives back its reply and every cent past what it measured", async () => {
    await charge(db, G, "first_answer", DAY);
    await charge(db, G, "tap_map", DAY);
    await settle(db, G, "first_answer", DAY, { reserved: FA, cents: 0, refundReply: true });
    expect(await row(`guest:${G1.id}`)).toMatchObject({ cents: 1, replies: 1 });
    expect(await row(NET)).toMatchObject({ cents: 1, replies: 1 });
    expect(await row("guest:*")).toMatchObject({ cents: 1, replies: 0 });
  });

  it("a user's settlement touches only the user's row; a repair gives back no reply; nothing goes below zero", async () => {
    await charge(db, U1, "panel", DAY);
    await settle(db, U1, "panel", DAY, { reserved: COST_CENTS.panel, cents: 0, refundReply: true });
    expect(await row(`user:${U1.id}`)).toMatchObject({ cents: 0, replies: 0 });
    expect(await row("guest:*")).toBeUndefined();
    await charge(db, G1, "first_answer", DAY);
    await settle(db, G1, "repair", DAY, { reserved: COST_CENTS.repair, cents: 0, refundReply: true });
    expect(await row(`guest:${G1.id}`)).toMatchObject({ cents: FA - COST_CENTS.repair, replies: 1 });
    await settle(db, U1, "panel", DAY, { reserved: COST_CENTS.panel, cents: 0, refundReply: true });
    expect(await row(`user:${U1.id}`)).toMatchObject({ cents: 0, replies: 0 });
  });

  it("settles on the day it was charged, not today", async () => {
    await charge(db, G1, "first_answer", DAY);
    await settle(db, G1, "first_answer", DAY, { reserved: FA, cents: 0, refundReply: true });
    expect(await row(`guest:${G1.id}`, DAY)).toMatchObject({ cents: 0, replies: 0 });
  });
});

// Security review I3: the presenter's browser is charged on its own row, never on the shared guest rows.
describe("charge: the presenter's own row", () => {
  const P = { ...G1, presenter: true } as const;

  it("is not stopped by a full overall ceiling, a full web row or any network, and touches none of them", async () => {
    await seed("guest:*", GUEST_OVERALL_DAILY_CENTS, 0);
    await seed("web:*", WEB_DAILY_CENTS, 0);
    expect(await charge(db, P, "first_answer", DAY)).toEqual({ ok: true });
    expect(await charge(db, P, "web", DAY)).toEqual({ ok: true });
    expect((await row("guest:*"))?.cents).toBe(GUEST_OVERALL_DAILY_CENTS);
    expect((await row("web:*"))?.cents).toBe(WEB_DAILY_CENTS);
    expect(await row("presenter:*")).toMatchObject({ cents: FA + COST_CENTS.web });
  });

  it("stops at its own daily cap with its own message, and keeps the person cap", async () => {
    await seed("presenter:*", PRESENTER_DAILY_CENTS - 1, 0);
    expect(await charge(db, P, "panel", DAY)).toEqual({ ok: false, reason: "presenter_cap", message: PRESENTER_CAP_MESSAGE });
    await seed(`guest:${G2.id}`, 0, GUEST_DAILY_REPLIES, NEXT);
    expect(await charge(db, { ...G2, presenter: true }, "tap_map", NEXT)).toMatchObject({ ok: false, reason: "person_cap" });
  });

  it("settles and tops up on its own row", async () => {
    await charge(db, P, "first_answer", DAY);
    expect(await topUp(db, P, 5, DAY)).toBe(true);
    await settle(db, P, "first_answer", DAY, { reserved: FA + 5, cents: 30, refundReply: false });
    expect(await row("presenter:*")).toMatchObject({ cents: 30 });
    expect(await row("guest:*")).toBeUndefined();
  });
});

// Final review Minor: boards cost nothing against the guest ceiling, so nothing app-wide bounded board builds served from the
// cache (each recorded build writes 36-165 KB to the log). "board:*" counts every board reply, guests' and users', up to 3,000 a day.
describe("the app-wide board row", () => {
  it("counts each board on board:*, refuses the board that would pass 3,000 with its own message, and charges nothing then", async () => {
    expect(BOARD_DAILY_REPLIES).toBe(3000);
    expect(await charge(db, G1, "board", DAY)).toEqual({ ok: true });
    expect((await row("board:*"))?.replies).toBe(1);
    await db.update(spendDaily).set({ replies: BOARD_DAILY_REPLIES }).where(and(eq(spendDaily.day, DAY), eq(spendDaily.who, "board:*")));
    expect(await charge(db, G2, "board", DAY)).toEqual({ ok: false, reason: "board_cap", message: BOARD_CAP_MESSAGE });
    expect(await charge(db, U1, "board", DAY)).toMatchObject({ ok: false, reason: "board_cap" });
    expect(await row(`guest:${G2.id}`)).toBeUndefined(); // rolled back
    expect(await charge(db, G2, "first_answer", DAY)).toEqual({ ok: true }); // only boards count here
    expect(await charge(db, G2, "board", NEXT)).toEqual({ ok: true }); // a new day
  });

  it("a refunded board gives its reply back on board:* too", async () => {
    await charge(db, G1, "board", DAY);
    await settle(db, G1, "board", DAY, { reserved: 0, cents: 0, refundReply: true });
    expect((await row("board:*"))?.replies).toBe(0);
  });

  it("the presenter is never stopped by it", async () => {
    await seed("board:*", 0, BOARD_DAILY_REPLIES);
    expect(await charge(db, { ...G1, presenter: true }, "board", DAY)).toEqual({ ok: true });
  });
});
