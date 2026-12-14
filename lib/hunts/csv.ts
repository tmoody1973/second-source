/*
 * Copyright 2026 Latent Trace contributors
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
 * Path:     wt/sources/lda/lda_parse.py  (and the csv writing in wt/sources/lda/run_lda.py)
 * Commit:   622899bf3c22ae4e3961e939b617001694156d44
 * Changed: ported from Python to TypeScript by Second Source.
 */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

/**
 * Python csv.DictWriter(lineterminator="\n") with the default QUOTE_MINIMAL: a field is quoted
 * only when it holds the delimiter, a quote, or a line break; quotes are doubled. None -> "".
 * Every value the flattener writes is already a string (lda_parse._s), so no float repr is needed.
 */
export function toCsvValue(v: string | null | undefined): string {
  const s = v ?? "";
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Header line then one line per row, columns in the given order, "\n" line endings. */
export function toCsv<C extends string>(
  rows: readonly Readonly<Record<C, string>>[],
  columns: readonly C[],
): string {
  const lines = [columns.map(toCsvValue).join(",")];
  for (const r of rows) lines.push(columns.map((c) => toCsvValue(r[c])).join(","));
  return lines.join("\n") + "\n";
}

/** RFC 4180 parse with quoted fields (embedded commas, quotes, newlines). */
export function parseCsv(text: string): readonly (readonly string[])[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Read a gzipped CSV into one record per data row, keyed by the header. */
export async function readCsv(gzPath: string): Promise<readonly Record<string, string>[]> {
  const [header, ...body] = parseCsv(gunzipSync(readFileSync(gzPath)).toString("utf8"));
  if (!header) return [];
  return body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""])));
}
