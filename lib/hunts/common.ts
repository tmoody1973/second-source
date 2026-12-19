/*
 * Copyright 2026 Latent Trace
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * Upstream: https://github.com/latentrace/toolkit
 * Path:     wt/sources/lda/lda_hunts.py  (helpers, lines 83-119)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

/**
 * Helpers shared by the hunts, plus the Python number and string formatting the hunts' output
 * depends on. JS and Python disagree on float text (exponent form, ".0", round-half-even in
 * "%.2f", "%g"), so each format the toolkit uses is reproduced here from the exact binary value.
 */

// lda.senate.gov stopped resolving in December 2026; the same path is served on lda.gov.
export const PRINT_URL = "https://lda.gov/filings/public/filing/%s/print/";

export type Row = Readonly<Record<string, unknown>>;

// ------------------------------------------------------------------ Python text formatting

/** Exact decimal expansion of a finite positive double: value = digits x 10^-frac. */
function exactDecimal(x: number): { digits: string; frac: number } {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const expBits = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << BigInt(32)) | BigInt(view.getUint32(4));
  let e = -1074;
  if (expBits !== 0) {
    m |= BigInt(1) << BigInt(52);
    e = expBits - 1075;
  }
  if (e >= 0) return { digits: (m << BigInt(e)).toString(), frac: 0 };
  return { digits: (m * BigInt(5) ** BigInt(-e)).toString(), frac: -e };
}

/** Compare a dropped digit string against one half unit of the last kept place. */
function vsHalf(rest: string): -1 | 0 | 1 {
  if (rest[0] > "5") return 1;
  if (rest[0] < "5") return -1;
  return /[1-9]/.test(rest.slice(1)) ? 1 : 0;
}

/** Round to n significant digits, ties to even (what C and Python do on the exact value). */
function roundSig(x: number, n: number): { digits: string; exp10: number } {
  const { digits, frac } = exactDecimal(x);
  let exp10 = digits.length - 1 - frac;
  if (digits.length <= n) return { digits: digits.padEnd(n, "0"), exp10 };
  const kept = BigInt(digits.slice(0, n));
  const cmp = vsHalf(digits.slice(n));
  let s = (cmp > 0 || (cmp === 0 && kept % BigInt(2) === BigInt(1)) ? kept + BigInt(1) : kept).toString();
  if (s.length > n) {
    s = s.slice(0, n);
    exp10 += 1;
  }
  return { digits: s, exp10 };
}

const signOf = (x: number): string => (x < 0 || Object.is(x, -0) ? "-" : "");

function nonFinite(x: number, plus: boolean): string | null {
  if (Number.isNaN(x)) return plus ? "+nan" : "nan";
  if (x === Infinity) return plus ? "+inf" : "inf";
  if (x === -Infinity) return "-inf";
  return null;
}

/** Python repr(float) / str(float): shortest round-trip, exponent form below 1e-4 and from 1e16. */
export function pyFloat(x: number): string {
  const nf = nonFinite(x, false);
  if (nf) return nf;
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [mant, ex] = Math.abs(x).toExponential().split("e");
  const digits = mant.replace(".", "");
  const exp = Number(ex);
  let body: string;
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    body = `${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  } else if (exp >= 0) {
    const whole = digits.padEnd(exp + 1, "0");
    body = `${whole.slice(0, exp + 1)}.${whole.slice(exp + 1) || "0"}`;
  } else {
    body = `0.${"0".repeat(-exp - 1)}${digits}`;
  }
  return signOf(x) + body;
}

/** Python "%.<d>f" (or "%+.<d>f" with plus): round-half-even on the exact binary value. */
export function pyFixed(x: number, d: number, plus = false): string {
  const nf = nonFinite(x, plus);
  if (nf) return nf;
  const sign = signOf(x) || (plus ? "+" : "");
  let scaled: string;
  if (x === 0) {
    scaled = "0";
  } else {
    const { digits, frac } = exactDecimal(Math.abs(x));
    if (d >= frac) {
      scaled = digits + "0".repeat(d - frac);
    } else {
      const k = frac - d;
      const padded = digits.padStart(k, "0");
      const kept = BigInt(padded.slice(0, padded.length - k) || "0");
      const cmp = vsHalf(padded.slice(padded.length - k));
      scaled = (cmp > 0 || (cmp === 0 && kept % BigInt(2) === BigInt(1)) ? kept + BigInt(1) : kept).toString();
    }
  }
  scaled = scaled.padStart(d + 1, "0");
  return sign + (d > 0 ? `${scaled.slice(0, scaled.length - d)}.${scaled.slice(scaled.length - d)}` : scaled);
}

/** Python "%g" (precision 6): six significant digits, trailing zeros dropped. */
export function pyG(x: number): string {
  const nf = nonFinite(x, false);
  if (nf) return nf;
  const sign = signOf(x);
  if (x === 0) return `${sign}0`;
  const P = 6;
  const { digits, exp10 } = roundSig(Math.abs(x), P);
  if (exp10 < -4 || exp10 >= P) {
    const rest = digits.slice(1).replace(/0+$/, "");
    const mant = rest ? `${digits[0]}.${rest}` : digits[0];
    return `${sign}${mant}e${exp10 < 0 ? "-" : "+"}${String(Math.abs(exp10)).padStart(2, "0")}`;
  }
  const whole = exp10 >= 0 ? digits.slice(0, exp10 + 1) : "0";
  const frac = (exp10 >= 0 ? digits.slice(exp10 + 1) : "0".repeat(-exp10 - 1) + digits).replace(/0+$/, "");
  return sign + (frac ? `${whole}.${frac}` : whole);
}

/** Python "%d" of an int (the hunts only format counts). */
export const pyInt = (n: number): string => String(Math.trunc(n));

const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;

/** Python repr(str): quote choice, backslash escapes, \x \u \U for non-printable characters. */
export function pyStrRepr(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (ch === quote || ch === "\\") out += "\\" + ch;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch !== " " && NOT_PRINTABLE.test(ch)) {
      const hex = cp.toString(16);
      out += cp < 0x100 ? `\\x${hex.padStart(2, "0")}` : cp < 0x10000 ? `\\u${hex.padStart(4, "0")}` : `\\U${hex.padStart(8, "0")}`;
    } else out += ch;
  }
  return out + quote;
}

/** Marks a query parameter that Python holds as a float, so json.dumps writes "2.0" not "2". */
export class PyFloat {
  constructor(readonly value: number) {}
}
export type JsonValue = string | number | boolean | null | PyFloat;

function jsonString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const ch = s[i];
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (c < 0x20 || c > 0x7e) out += `\\u${c.toString(16).padStart(4, "0")}`;
    else out += ch;
  }
  return out + '"';
}

/** json.dumps(params, sort_keys=True): ", " and ": " separators, ensure_ascii. Keys sort by code point. */
export function q(params: Readonly<Record<string, JsonValue>>): string {
  const keys = Object.keys(params).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const body = keys.map((k) => {
    const v = params[k];
    const text =
      v === null ? "null"
      : typeof v === "string" ? jsonString(v)
      : typeof v === "boolean" ? String(v)
      : v instanceof PyFloat ? pyFloat(v.value)
      : String(v);
    return `${jsonString(k)}: ${text}`;
  });
  return `{${body.join(", ")}}`;
}

// ------------------------------------------------------------------ lda_hunts.py helpers

// Python str.strip() whitespace; differs from JS trim().
const PY_WS = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const STRIP = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, "g");
export const pyStrip = (s: string): string => s.replace(STRIP, "");

const WS_RUN = new RegExp(`[${PY_WS}]+`);
/** " ".join(s.split()): Python whitespace runs collapse to one space, ends dropped. */
export const pyCollapse = (s: string): string => s.split(WS_RUN).filter((p) => p !== "").join(" ");

/** len(s) and s[:n] count code points in Python; JS counts UTF-16 units. */
export const pyLen = (s: string): number => [...s].length;
export const pyHead = (s: string, n: number): string => [...s].slice(0, n).join("");

/** Python str ordering: by code point (JS "<" goes by UTF-16 unit, which differs for astral characters). */
export function cmpStr(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = x[i].codePointAt(0)! - y[i].codePointAt(0)!;
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return x.length - y.length < 0 ? -1 : x.length === y.length ? 0 : 1;
}

/** Python truthiness then str(): None, "", 0 and False become "". */
export function text(v: unknown): string {
  return v === null || v === undefined || v === "" || v === 0 || v === false ? "" : String(v);
}

const FLOAT_RE = /^[+-]?(?:\d+(?:_\d+)*(?:\.(?:\d+(?:_\d+)*)?)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+(?:_\d+)*)?$/;
const SPECIAL_RE = /^([+-]?)(inf|infinity|nan)$/i;

/** _num: float(str(v).replace(",", "").strip()) or null when Python would raise. */
export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  const s = pyStrip(String(v).replaceAll(",", ""));
  const sp = SPECIAL_RE.exec(s);
  if (sp) return /nan/i.test(sp[2]) ? NaN : sp[1] === "-" ? -Infinity : Infinity;
  return FLOAT_RE.test(s) ? Number(s.replaceAll("_", "")) : null;
}

/** _url: the row's custodian URL, or the LDA print page for its uuid. */
export function url(row: Row, urlKey = "filing_document_url", fallback: (id: string) => string = ldaPrintUrl, idKey = "filing_uuid"): string {
  return pyStrip(text(row[urlKey])) || fallback(text(row[idKey]));
}
export const ldaPrintUrl = (uuid: string): string => PRINT_URL.replace("%s", uuid);

/**
 * Non-LDA use (idKey or urlKey customised): drop rows whose id or citation URL is empty or null,
 * before any grouping, so an uncitable record can neither become a lead nor count as a peer.
 * LDA defaults pass through untouched (a missing LDA url falls back to the print page).
 */
export function citable<T extends Row>(rows: readonly T[], idKey: string, urlKey: string): readonly T[] {
  if (idKey === "filing_uuid" && urlKey === "filing_document_url") return rows;
  return rows.filter((r) => text(r[idKey]) !== "" && pyStrip(text(r[urlKey])) !== "");
}

/** _urls: filing_uuid -> URL for every row that has a uuid. */
export function urls(filings: readonly Row[] | null | undefined): Record<string, string> {
  // No prototype, so an id like "constructor" or "__proto__" is an ordinary key, never an inherited member.
  const out: Record<string, string> = Object.create(null);
  for (const f of filings ?? []) {
    const id = f.filing_uuid;
    if (typeof id === "string" && id !== "") out[id] = url(f);
  }
  return out;
}

/** _tokens: lowercase runs of [a-z0-9]. */
export function tokens(s: unknown): string[] {
  return text(s).toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

/** _percentile: linear interpolation between the two nearest ranks of an ascending list. */
export function percentile(sorted: readonly number[], pct: number): number {
  if (sorted.length === 0) return 0;
  const k = (sorted.length - 1) * (pct / 100);
  const lo = Math.floor(k);
  const hi = Math.ceil(k);
  if (lo === hi) return sorted[Math.trunc(k)];
  return sorted[lo] * (hi - k) + sorted[hi] * (k - lo);
}

/** _fold: the size of a ratio's change in either direction (always >= 1). */
export function fold(ratio: number): number {
  return ratio <= 0 ? Infinity : Math.max(ratio, 1 / ratio);
}

// ------------------------------------------------------------------ Python statistics / math

const ascending = (a: number, b: number): number => (a < b ? -1 : a > b ? 1 : 0);

/** statistics.median: middle value, or the mean of the two middle values. */
export function median(values: readonly number[]): number {
  const s = [...values].sort(ascending);
  const n = s.length;
  if (n === 0) throw new RangeError("no median for empty data");
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** math.fsum: exactly rounded sum (Shewchuk). */
export function fsum(values: readonly number[]): number {
  const partials: number[] = [];
  for (let x of values) {
    let i = 0;
    for (let y of partials) {
      if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x];
      const hi = x + y;
      const lo = y - (hi - x);
      if (lo !== 0) partials[i++] = lo;
      x = hi;
    }
    partials.length = i;
    partials.push(x);
  }
  let total = 0;
  for (let i = partials.length - 1; i >= 0; i--) total += partials[i];
  return total;
}

/** statistics.fmean: fsum(data) / len(data). */
export const fmean = (values: readonly number[]): number => fsum(values) / values.length;

/** Built-in sum() over floats; assumes Python 3.12+ (Neumaier compensated, then the correction added). */
export function pySum(values: readonly number[]): number {
  let result = 0;
  let c = 0;
  for (const x of values) {
    const t = result + x;
    if (Number.isFinite(t)) c += Math.abs(result) >= Math.abs(x) ? result - t + x : x - t + result;
    result = t;
  }
  return Number.isFinite(c) ? result + c : result;
}

/** bisect.bisect_left on an ascending list. */
export function bisectLeft(sorted: readonly number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** list.sort(key, reverse=True): descending, ties keep their input order (stable). */
export function sortDesc<T>(items: readonly T[], key: (t: T) => number): T[] {
  return [...items].sort((a, b) => ascending(key(b), key(a)));
}
export { ascending };
