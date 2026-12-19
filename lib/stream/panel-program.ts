// The panel statements as the browser renders them: the Panel statement becomes the root, the rest keep their names.
// Shared by the server's validation (lib/ask/validate.ts) and the workspace, so both read the same program.
export const PANEL_HEAD = /^\s*[A-Za-z_$][\w$]*(\s*=\s*Panel\s*\()/;

export const hasPanelHead = (statements: readonly string[]): boolean => statements.some((s) => PANEL_HEAD.test(s));

export const panelProgram = (statements: readonly string[]): string =>
  statements.map((s) => s.replace(PANEL_HEAD, "root$1").trimEnd()).join("\n");
