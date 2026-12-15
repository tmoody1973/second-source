// Where a filed record opens. Only LDA filings have a page we can name today; every other source is null (never an invented URL).
import { ldaPrintUrl } from "@/lib/hunts/common";

export function recordUrl(recordRef: string): string | null {
  const m = /^lda:(.+)$/.exec(recordRef);
  return m && m[1] ? ldaPrintUrl(m[1]) : null;
}
