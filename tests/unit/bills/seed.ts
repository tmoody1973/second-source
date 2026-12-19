// Real BILLSTATUS records (tests/fixtures/billstatus, trimmed GovInfo files) parsed by the loader's own parser into a test db.
import { readdirSync, readFileSync } from "node:fs";
import type { Db } from "@/lib/db/client";
import { bills, billTitles } from "@/lib/db/schema";
import { parseBillStatus } from "../../../scripts/bills/parse-billstatus.mjs";

type Parsed = {
  bill: { congress: number; type: string; number: number; title: string; policyArea: string | null; subjects: string[]; latestActionDate: string | null; latestActionText: string | null; lawNumber: string | null; lawType: string | null; sponsor: string | null; related: { congress: number; type: string; number: number; relationships: string[] }[]; updateDate: string | null };
  titles: { title: string; titleType: string; isPopular: boolean }[];
};

export const DIR = "tests/fixtures/billstatus";

export async function seedBills(db: Db): Promise<void> {
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".xml"))) {
    const r = parseBillStatus(readFileSync(`${DIR}/${f}`, "utf8")) as Parsed | null;
    if (!r) continue;
    const { updateDate, ...b } = r.bill;
    await db.insert(bills).values({ ...b, updateDate: updateDate ? new Date(updateDate) : null });
    await db.insert(billTitles).values(r.titles.map((t) => ({ congress: b.congress, type: b.type, number: b.number, ...t })));
  }
}
