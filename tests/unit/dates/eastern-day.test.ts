// Job C (2026-12-17): the bill card said "Read from Congress.gov on Dec 18" on an Eastern evening of Dec 17, because the day was
// the UTC one. Every "read on" day and every "today" is the day in Washington.
import { describe, expect, it } from "vitest";
import { easternDay } from "@/lib/eastern-day";

describe("easternDay", () => {
  it("23:30 Eastern on Dec 17 is Dec 17, though it is already Dec 18 in UTC", () => {
    expect(easternDay(new Date("2026-12-18T04:30:00.000Z"))).toBe("2026-12-17");
    expect(easternDay("2026-12-18T04:30:00.000Z")).toBe("2026-12-17");
  });
  it("summer time too: 23:30 EDT on Jul 24 is Jul 24", () => {
    expect(easternDay("2025-07-25T03:30:00Z")).toBe("2025-07-24");
  });
  it("a day already written as a day stays that day; a string that is not a date is left as written", () => {
    expect(easternDay("2026-12-17")).toBe("2026-12-17");
    expect(easternDay("not a date")).toBe("not a date");
  });
});
