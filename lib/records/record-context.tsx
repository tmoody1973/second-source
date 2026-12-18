"use client";
// What the workspace (Task 19) hands the evidence components: the stored record behind a ref, and what Retry does.
// recordFor reads the record cache (filled by get_filing). Components never build a URL from a ref.
import { createContext, useContext, type ReactNode } from "react";

export type RecordLookup = { url: string };

export type RecordContextValue = {
  recordFor: (sourceRef: string) => RecordLookup | null;
  onRetry: (source: string) => void;
  /** False on a shared link (shares wave): it replays saved records, so nothing can be fetched again. */
  canRetry?: boolean;
};

const RecordContext = createContext<RecordContextValue>({ recordFor: () => null, onRetry: () => {} });

export function RecordProvider({ value, children }: { value: RecordContextValue; children: ReactNode }) {
  return <RecordContext.Provider value={value}>{children}</RecordContext.Provider>;
}

export const useRecordContext = (): RecordContextValue => useContext(RecordContext);
