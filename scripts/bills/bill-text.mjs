// The text one bill's meaning vector is made from (scripts/bills/embed-bills.mjs): its distinct titles, best first, then its
// number and Congress. Only the record's own titles: no summary, no subjects, nothing written by a model (decision 052).
import { createHash } from "node:crypto";

/** About 500 tokens. 99 in 100 bills' titles fit in 513 characters; the cap keeps an omnibus bill's 70 titles from burying the
 * name people use, and bounds the spend. */
export const MAX_TEXT_CHARS = 2000;

const LABEL = { s: "S.", hr: "H.R.", sjres: "S.J.Res.", hjres: "H.J.Res.", sres: "S.Res.", hres: "H.Res.", sconres: "S.Con.Res.", hconres: "H.Con.Res." };
const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : { 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;

/** Popular titles first (the name people use), then the display title, short titles, official titles, the rest. */
const rank = (t) => (t.isPopular || /popular/i.test(t.titleType) ? 0 : /display/i.test(t.titleType) ? 1 : /short/i.test(t.titleType) ? 2 : /official/i.test(t.titleType) ? 3 : 4);

/** "CHIPS and Science Act. Chips and Science Act. ... H.R. 4346, 117th Congress." at most MAX_TEXT_CHARS long. */
export function billText(bill, titles) {
  const tail = ` ${LABEL[bill.type] ?? bill.type} ${bill.number}, ${ordinal(bill.congress)} Congress.`;
  const room = MAX_TEXT_CHARS - tail.length;
  const seen = new Set();
  const parts = [];
  let used = 0;
  const sorted = titles.map((t, i) => ({ ...t, i })).sort((a, b) => rank(a) - rank(b) || a.i - b.i);
  for (const t of sorted) {
    const title = t.title.replace(/\s+/g, " ").trim().replace(/\.$/, "");
    const key = title.toLowerCase();
    if (title === "" || seen.has(key)) continue;
    seen.add(key);
    const part = `${title}.`;
    const add = part.length + (parts.length > 0 ? 1 : 0);
    if (used + add > room) {
      // ponytail: only the first title is ever cut; later titles that do not fit are left out whole.
      if (parts.length === 0) parts.push(`${title.slice(0, room - 3).replace(/\s+\S*$/, "")}...`);
      break;
    }
    parts.push(part);
    used += add;
  }
  return `${parts.join(" ")}${tail}`;
}

/** sha256 of the model tag and the text: a bill is embedded again when either changes. */
export const textHash = (text, model) => createHash("sha256").update(`${model}\n${text}`).digest("hex");
