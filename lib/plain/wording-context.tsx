"use client";
// Task 31: whether the components draw Everyone's plain words. Off by default, so the reporter's screen and every component
// outside a provider draw the text they were given, unchanged. `bill`: the panel is a bill's, so amount notes say "this bill".
import { createContext, useCallback, useContext } from "react";
import { plainText } from "./words";

export type Wording = { readonly plain: boolean; readonly bill: boolean };

const WordingContext = createContext<Wording>({ plain: false, bill: false });

export const WordingProvider = WordingContext.Provider;

export const usePlain = (): boolean => useContext(WordingContext).plain;

/** The text as the screen should say it: plain words in Everyone, the official text otherwise. */
export function useWords(): (text: string) => string {
  const { plain, bill } = useContext(WordingContext);
  return useCallback((text: string) => (plain ? plainText(text, { bill }) : text), [plain, bill]);
}
