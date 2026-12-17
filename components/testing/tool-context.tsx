"use client";
// How a testing component calls a typed tool such as run_check or resolve_near_match. The value has the shape of OpenUI's
// toolProvider function map ({ tool_name: async (args) => result }), so the workspace (Tasks 17/19) hands the same map
// to the Renderer and to this context. A missing tool or a thrown error reaches the component as a rejection.
import { createContext, useContext, type ReactNode } from "react";

export type ToolMap = Record<string, (args: Record<string, unknown>) => Promise<unknown>>;

const ToolContext = createContext<ToolMap>({});

export function ToolProvider({ tools, children }: { tools: ToolMap; children: ReactNode }) {
  return <ToolContext.Provider value={tools}>{children}</ToolContext.Provider>;
}

/** Calls the named tool; rejects (never silently does nothing) when it is not provided. */
export function useCallTool(): (name: string, args: Record<string, unknown>) => Promise<unknown> {
  const tools = useContext(ToolContext);
  return async (name, args) => {
    const fn = tools[name];
    if (!fn) throw new Error(`The tool "${name}" is not available`);
    return fn(args);
  };
}

/** Whether the named tool is in the map: a component hides a control the server cannot run (the web tools, Task 26). */
export function useHasTool(name: string): boolean {
  return Object.hasOwn(useContext(ToolContext), name);
}
