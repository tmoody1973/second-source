"use client";
// Whether the committee board on screen belongs to a live session (Task 8, decision 063). The Renderer draws the board from the
// server's statement, so the workspace hands the board its PAC answer handler here, as it hands tools to NearMatch. A saved copy
// sets `saved`: no buttons, and the PAC answer in words true for a reader who did not give it. With neither (a test render), the
// board shows the builder's own words and no buttons.
import { createContext, useContext } from "react";
import type { OnPacAnswer } from "./PacQuestion";

export type BoardSession = { onPacAnswer?: OnPacAnswer; saved?: boolean };

const BoardSessionContext = createContext<BoardSession>({});
export const BoardSessionProvider = BoardSessionContext.Provider;
export const useBoardSession = (): BoardSession => useContext(BoardSessionContext);
