// Where a filed record opens. Never an invented URL: an lda.gov filing has a print page we can name; an FEC row opens its own
// filing image only when the stored record carries one; every other source is null.
import { ldaPrintUrl } from "@/lib/hunts/common";
import type { SourceRecord } from "@/lib/records/cache";

const FEC_IMAGE = /^https:\/\/docquery\.fec\.gov\//;

export function recordUrl(recordRef: string, record?: Pick<SourceRecord, "payload"> | null): string | null {
  const m = /^lda:(.+)$/.exec(recordRef);
  if (m && m[1]) return ldaPrintUrl(m[1]);
  if (/^fec:\S+$/.test(recordRef)) {
    const pdf = (record?.payload as { pdf_url?: unknown } | null | undefined)?.pdf_url;
    return typeof pdf === "string" && FEC_IMAGE.test(pdf) ? pdf : null;
  }
  return null;
}
