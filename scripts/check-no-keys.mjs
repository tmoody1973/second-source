#!/usr/bin/env node
// Scans staged files for the values held in .env.local. Prints only file paths
// and line numbers, never a value. Exits 1 on a hit, prints nothing when clean.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Values shorter than this are too likely to match ordinary text ("true", "1").
const MIN_SECRET_LENGTH = 8;

/**
 * @param {{ path: string, text: string }[]} files
 * @param {string[]} secrets
 * @returns {{ path: string, line: number }[]}
 */
export function findKeyValues(files, secrets) {
  const needles = secrets.filter((s) => s.length >= MIN_SECRET_LENGTH);
  const hits = [];
  for (const { path, text } of files) {
    text.split("\n").forEach((lineText, i) => {
      if (needles.some((n) => lineText.includes(n))) hits.push({ path, line: i + 1 });
    });
  }
  return hits;
}

/** Value of one dotenv line, or null. Handles `export`, quotes and inline comments. */
function lineValue(raw) {
  const line = raw.trim().replace(/^export\s+/, "");
  if (!line || line.startsWith("#") || !line.includes("=")) return null;
  let v = line.slice(line.indexOf("=") + 1).trim();
  const q = v[0];
  if (q === '"' || q === "'") {
    const end = v.indexOf(q, 1);
    // Inside quotes, # is part of the value.
    return end > 0 ? v.slice(1, end) : v.slice(1);
  }
  v = v.replace(/(^|\s)#.*$/, "").trim();
  return v || null;
}

/** Pulls the values out of dotenv text. Keys and comments are dropped. */
export function parseEnvValues(text) {
  return text.split("\n").map(lineValue).filter(Boolean);
}

/** Pure scan. envText is null when .env.local is absent. */
export function scan({ envText, files, allowMissing = false }) {
  if (envText === null) {
    if (allowMissing) return { code: 0, hits: [] };
    return { code: 2, hits: [], message: "no .env.local found; nothing to scan against" };
  }
  const hits = findKeyValues(files, parseEnvValues(envText));
  return { code: hits.length > 0 ? 1 : 0, hits };
}

function stagedFiles() {
  const names = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACM", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
  return names.map((path) => {
    // Read the staged blob, not the working tree, so what is scanned is what is committed.
    const buf = execFileSync("git", ["show", `:${path}`], { maxBuffer: 64 * 1024 * 1024 });
    return { path, text: buf.includes(0) ? "" : buf.toString("utf8") };
  });
}

function main() {
  const envText = existsSync(".env.local") ? readFileSync(".env.local", "utf8") : null;
  const allowMissing = process.argv.includes("--allow-missing");
  const { code, hits, message } = scan({
    envText,
    files: envText === null && !allowMissing ? [] : stagedFiles(),
    allowMissing,
  });
  if (message) console.error(`check-no-keys: ${message}`);
  for (const { path, line } of hits) console.log(`${path}:${line}`);
  return code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
