"use client";
// The broadcast "large" variant: nothing under 28px at 1080p, figures up to 88px. Explicit Tailwind classes, so the sizes are testable.
// The frame forces 28px on everything inside it except a figure (marked data-figure), which the component sizes itself.
import { createContext, useContext, type ReactNode } from "react";

export type EvidenceSize = "normal" | "large";

export const LARGE_TEXT = "text-[28px]";
export const LARGE_FIGURE = "text-[88px] leading-none";
const LARGE_FRAME = `${LARGE_TEXT} leading-[1.3] [&_*:not([data-figure])]:text-[28px]! [&_*:not([data-figure])]:leading-[1.3]!`;

const SizeContext = createContext<EvidenceSize>("normal");

export const useEvidenceSize = (): EvidenceSize => useContext(SizeContext);

export function LargeFrame({ children }: { children: ReactNode }) {
  return (
    <SizeContext.Provider value="large">
      <div data-size="large" className={LARGE_FRAME}>{children}</div>
    </SizeContext.Provider>
  );
}
