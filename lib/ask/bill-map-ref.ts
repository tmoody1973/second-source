// The bill a request asks to map, checked: a real reference inside the Congresses the app loads, or null.
import { LOADED_FROM } from "@/lib/bills/detect";
import { currentCongress } from "@/lib/learn/walk";
import { parseBillId, type BillRef } from "@/lib/sources/lda";
import type { AskBody } from "./body";

export function billMapRef(body: AskBody, today: string): BillRef | null {
  const ref = body.bill === undefined ? null : parseBillId(body.bill);
  return ref && Number.isSafeInteger(ref.number) && ref.number > 0 && ref.congress >= LOADED_FROM && ref.congress <= currentCongress(today) ? ref : null;
}
