// Shared by the evidence tests: real recorded refs and URLs from tests/fixtures, a stub record lookup, and the axe check.
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect } from "vitest";
import { axe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { RecordProvider } from "@/lib/records/record-context";
import type { LedgerRowData } from "@/lib/openui/evidence-schema";

expect.extend(axeMatchers);

export const LDA_REF = "lda:0200656a-c22b-464c-a506-6fe1932e4dde" as const;
export const LDA_URL = "https://lda.gov/filings/public/filing/0200656a-c22b-464c-a506-6fe1932e4dde/print/";
export const LDA_REF_2 = "lda:00378105-c9a7-4056-9518-092b71a301a1" as const;
export const LDA_URL_2 = "https://lda.gov/filings/public/filing/00378105-c9a7-4056-9518-092b71a301a1/print/";
export const FEC_REF = "fec:4011020231666600007" as const;
export const FEC_URL = "https://docquery.fec.gov/pdf/968/202301109574639968/202301109574639968.pdf";
export const FEC_REF_2 = "fec:4011020231666600008" as const;
export const FEC_URL_2 = "https://docquery.fec.gov/cgi-bin/fecimg/?202601319795585462";
export const CONGRESS_REF = "congress:s1367-119" as const;

export const CONGRESS_URL = "https://www.congress.gov/bill/119th-congress/senate-bill/1367";
export const URLS: Record<string, string> = { [CONGRESS_REF]: CONGRESS_URL, [LDA_REF]: LDA_URL, [LDA_REF_2]: LDA_URL_2, [FEC_REF]: FEC_URL, [FEC_REF_2]: FEC_URL_2 };

export const row = (over: Partial<LedgerRowData> = {}): LedgerRowData => ({
  date: "2025-03-04",
  from: "FANUC AMERICA CORPORATION",
  to: "DLA PIPER LLP (US)",
  amountUsd: 120000,
  amountLabel: "whole filing, all issues",
  sourceRef: LDA_REF,
  ...over,
});

/** Renders with a stub record lookup; `urls` maps a ref to the url its stored record carries. */
export function renderWith(ui: ReactElement, urls: Record<string, string> = URLS, onRetry: (s: string) => void = () => {}) {
  const recordFor = (ref: string) => (urls[ref] !== undefined ? { url: urls[ref] } : null);
  return render(<RecordProvider value={{ recordFor, onRetry }}>{ui}</RecordProvider>);
}

// color-contrast cannot run in jsdom (axe-core docs), so contrast is tested from the tokens in evidence-contrast.test.tsx.
export async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const results = await axe(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  expect(results).toHaveNoViolations();
}
