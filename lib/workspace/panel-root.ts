// Where "Outside the filings" is drawn (Workspace): as a tab of a Panel root, or below any other root. The last `root = X(...)`
// wins in OpenUI Lang. A Panel that failed to draw (Task 23 review M4) cannot hold the tab, so the section goes below.
export function outsideInPanel(program: string, failed: readonly string[]): boolean {
  const root = [...program.matchAll(/^root\s*=\s*(\w+)\(/gm)].at(-1)?.[1];
  return root === "Panel" && !failed.includes("Panel");
}
