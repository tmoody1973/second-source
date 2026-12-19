import { describe, expect, it } from "vitest";
import type { RecordRef } from "@/lib/domain";
import { recordUrl } from "@/lib/map/record-url";
import type { SourceRecord } from "@/lib/records/cache";

// Payloads are real recorded rows (tests/fixtures/fec/schedule-b-C00946111-2026-page1.json); the second is the first with its pdf_url removed (IN-MEMORY).
const withUrl = { sub_id: "4111420261681246265", pdf_url: "https://docquery.fec.gov/cgi-bin/fecimg/?202610199916236513" };
const rec = (payload: unknown): SourceRecord => ({ ref: "fec:4111420261681246265" as RecordRef, source: "fec", nativeId: "4111420261681246265", url: "https://api.open.fec.gov/v1/", fetchedAt: "2026-12-18T00:00:00.000Z", payload });

describe("recordUrl for fec records", () => {
  it("returns the row's own filing image address", () => {
    expect(recordUrl("fec:4111420261681246265", rec(withUrl))).toBe(withUrl.pdf_url);
  });
  it("is null when the row carries none, when no record is given, or when the address is not an FEC image", () => {
    expect(recordUrl("fec:4111420261681246265", rec({ ...withUrl, pdf_url: null }))).toBeNull();
    expect(recordUrl("fec:4111420261681246265")).toBeNull();
    expect(recordUrl("fec:4111420261681246265", rec({ pdf_url: "https://example.com/x.pdf" }))).toBeNull();
  });
  it("keeps lda behaviour and returns null for other sources", () => {
    expect(recordUrl("lda:abc")).toMatch(/abc/);
    expect(recordUrl("congress:x")).toBeNull();
  });
});
