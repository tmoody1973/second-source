/** A value written the way OpenUI Lang reads it: strings JSON-quoted, objects with bare keys. Pure, so the browser can write one. */
export function literal(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(literal).join(", ")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.entries(v).flatMap(([k, x]) => (x === undefined ? [] : [`${k}: ${literal(x)}`])).join(", ")}}`;
  }
  return JSON.stringify(v) ?? "null";
}
