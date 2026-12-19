"use client";
// Task 23: what the workspace hands the panel's OpenUI Panel besides its Lang: the dials, and the "Outside the filings" section
// (code-written, drawn by its own Renderer). Empty outside the workspace, so a Panel drawn elsewhere has neither.
import { createContext, useContext, type ReactNode } from "react";

export type PanelChrome = { readonly dials: ReactNode | null; readonly outside: ReactNode | null };

const PanelChromeContext = createContext<PanelChrome>({ dials: null, outside: null });

export const PanelChromeProvider = PanelChromeContext.Provider;
export const usePanelChrome = (): PanelChrome => useContext(PanelChromeContext);
