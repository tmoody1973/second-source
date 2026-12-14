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

/** Pulls the values out of dotenv text. Keys and comments are dropped. */
export function parseEnvValues(text) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => l.slice(l.indexOf("=") + 1).trim().replace(/^(["'])(.*)\1$/, "$2"))
    .filter(Boolean);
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
  if (!existsSync(".env.local")) {
    console.error("check-no-keys: no .env.local here, nothing to scan against");
    return 0;
  }
  const secrets = parseEnvValues(readFileSync(".env.local", "utf8"));
  const hits = findKeyValues(stagedFiles(), secrets);
  for (const { path, line } of hits) console.log(`${path}:${line}`);
  return hits.length > 0 ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
