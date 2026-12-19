// Reads one GovInfo BILLSTATUS XML document (the Library of Congress's bill status record, as Congress.gov holds it) into the
// rows the bills and bill_titles tables keep. Streaming (saxes, the strict XML parser jsdom uses; a devDependency here): only
// the paths below are kept, so a 300 KB record with every action and amendment costs one pass and little memory.
// Nothing is inferred: every value is the record's own text.
import { SaxesParser } from "saxes";

const BILL = "billStatus/bill";
const TYPES = new Set(["hr", "s", "hjres", "sjres", "hres", "sres", "hconres", "sconres"]);

/** Which kept title a duplicate keeps: a popular title first, then the display title, short titles, official titles, the rest. */
const rank = (titleType) =>
  /popular/i.test(titleType) ? 0 : /display/i.test(titleType) ? 1 : /short/i.test(titleType) ? 2 : /official/i.test(titleType) ? 3 : 4;

/** Every distinct title (case and spacing ignored) once, with the best type it was given, popular if any copy was. */
export function distinctTitles(items) {
  const byKey = new Map();
  for (const it of items) {
    const title = it.title.replace(/\s+/g, " ").trim();
    if (title === "") continue;
    const key = title.toLowerCase();
    const was = byKey.get(key);
    const popular = /popular/i.test(it.titleType);
    if (!was) byKey.set(key, { title, titleType: it.titleType, isPopular: popular });
    else byKey.set(key, { ...(rank(it.titleType) < rank(was.titleType) ? { title, titleType: it.titleType } : { title: was.title, titleType: was.titleType }), isPopular: was.isPopular || popular });
  }
  return [...byKey.values()];
}

/**
 * One BILLSTATUS document as `{ bill, titles }`, or null when it is not a bill of a known type.
 * bill: { congress, type, number, title, policyArea, subjects, latestActionDate, latestActionText, lawNumber, lawType, sponsor, related, updateDate }
 */
export function parseBillStatus(xml) {
  const parser = new SaxesParser();
  const path = [];
  let text = "";
  const b = { subjects: [], related: [], titleItems: [], laws: [], sponsors: [] };
  let item = null; // the titles/relatedBills/laws item being read
  let rel = null; // a related bill's relationship types

  parser.on("opentag", (node) => {
    path.push(node.name);
    text = "";
    const p = path.join("/");
    if (p === `${BILL}/titles/item`) item = { titleType: "", title: "" };
    else if (p === `${BILL}/relatedBills/item`) {
      item = { congress: 0, type: "", number: 0 };
      rel = [];
    } else if (p === `${BILL}/laws/item`) item = { type: "", number: "" };
  });
  parser.on("text", (t) => (text += t));
  parser.on("closetag", () => {
    const p = path.join("/");
    const v = text.trim();
    switch (p) {
      case `${BILL}/number`:
      case `${BILL}/billNumber`: b.number = Number(v); break; // billNumber/billType: the older schema a few records still use
      case `${BILL}/type`:
      case `${BILL}/billType`: b.type = v.toLowerCase(); break;
      case `${BILL}/congress`: b.congress = Number(v); break;
      case `${BILL}/title`: b.title = v; break;
      case `${BILL}/updateDate`: b.updateDate = v || null; break;
      case `${BILL}/policyArea/name`: b.policyArea = v || null; break;
      case `${BILL}/subjects/legislativeSubjects/item/name`: if (v) b.subjects.push(v); break;
      case `${BILL}/latestAction/actionDate`: b.latestActionDate = v || null; break;
      case `${BILL}/latestAction/text`: b.latestActionText = v || null; break;
      case `${BILL}/sponsors/item/fullName`: if (v) b.sponsors.push(v); break;
      case `${BILL}/titles/item/titleType`: item.titleType = v; break;
      case `${BILL}/titles/item/title`: item.title = v; break;
      case `${BILL}/titles/item`: b.titleItems.push(item); item = null; break;
      case `${BILL}/laws/item/type`: item.type = v; break;
      case `${BILL}/laws/item/number`: item.number = v; break;
      case `${BILL}/laws/item`: if (item.number) b.laws.push(item); item = null; break;
      case `${BILL}/relatedBills/item/congress`: item.congress = Number(v); break;
      case `${BILL}/relatedBills/item/type`: item.type = v.toLowerCase(); break;
      case `${BILL}/relatedBills/item/number`: item.number = Number(v); break;
      case `${BILL}/relatedBills/item/relationshipDetails/item/type`: if (v) rel.push(v); break;
      case `${BILL}/relatedBills/item`:
        if (TYPES.has(item.type) && item.congress > 0 && item.number > 0) b.related.push({ ...item, relationships: [...new Set(rel)] });
        item = null;
        rel = null;
        break;
    }
    path.pop();
    text = "";
  });
  parser.write(xml).close();

  if (!TYPES.has(b.type) || !(b.congress > 0) || !(b.number > 0) || !b.title) return null;
  const law = b.laws[0];
  const bill = {
    congress: b.congress,
    type: b.type,
    number: b.number,
    title: b.title,
    policyArea: b.policyArea ?? null,
    subjects: [...new Set(b.subjects)],
    latestActionDate: b.latestActionDate ?? null,
    latestActionText: b.latestActionText ?? null,
    lawNumber: law ? law.number : null,
    lawType: law ? law.type : null,
    sponsor: b.sponsors[0] ?? null,
    related: b.related.filter((r) => !(r.congress === b.congress && r.type === b.type && r.number === b.number)),
    updateDate: b.updateDate ?? null,
  };
  const titles = distinctTitles([{ titleType: "Display Title", title: b.title }, ...b.titleItems]);
  return { bill, titles };
}

/**
 * `unzip -p` writes a zip's files one after another: this splits that stream back into documents, each starting at its XML
 * declaration. Feed chunks; each whole document goes to `onDoc`; call `end()` for the last one.
 */
export function documentSplitter(onDoc) {
  const MARK = "<?xml ";
  let buf = "";
  return {
    push(chunk) {
      buf += chunk;
      let next = buf.indexOf(MARK, 1);
      while (next !== -1) {
        onDoc(buf.slice(0, next));
        buf = buf.slice(next);
        next = buf.indexOf(MARK, 1);
      }
    },
    end() {
      if (buf.trim() !== "") onDoc(buf);
      buf = "";
    },
  };
}
