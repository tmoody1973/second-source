"use client";
// The ask box's first step: a question that names an act or a topic (lib/bills/detect.ts) is resolved to real bills before
// anything is asked, and the person picks one (components/workspace/ActPicker.tsx). Any other question goes straight to `ask`.
import { useCallback, useRef, useState } from "react";
import type { ActPick } from "@/components/workspace/ActPicker";
import { actQuery, pickQuestion } from "@/lib/bills/detect";
import type { BillCandidate, BillSearch } from "@/lib/bills/search";

const NO_ANSWER = "Could not check. The bill list did not answer just now. Try again in a moment.";

export function useActPick(ask: (question: string) => void) {
  const [pick, setPick] = useState<ActPick | null>(null);
  const latest = useRef(0); // a slower, older search never replaces a newer one

  const resolve = useCallback(async (question: string, phrase: string) => {
    const n = ++latest.current;
    setPick({ kind: "searching", question, phrase });
    let next: ActPick;
    try {
      const res = await fetch("/api/bills/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phrase }) });
      const data = (await res.json().catch(() => null)) as (BillSearch & { error?: string }) | null;
      next = res.ok && data !== null && (data.status === "ok" || data.status === "none") ? { kind: "found", question, phrase, result: data } : { kind: "failed", question, phrase, message: data?.error ?? NO_ANSWER };
    } catch {
      next = { kind: "failed", question, phrase, message: "Could not check. The connection failed. Try again in a moment." };
    }
    if (n === latest.current) setPick(next);
  }, []);

  const onAsk = useCallback(
    (question: string) => {
      const act = actQuery(question);
      if (act === null) {
        latest.current++;
        setPick(null);
        ask(question);
        return;
      }
      void resolve(question, act.phrase);
    },
    [ask, resolve],
  );

  const close = useCallback(() => {
    latest.current++;
    setPick(null);
  }, []);
  const choose = useCallback((c: BillCandidate) => {
    close();
    ask(pickQuestion(c));
  }, [ask, close]);
  const asIs = useCallback(() => {
    if (pick === null) return;
    close();
    ask(pick.question);
  }, [ask, close, pick]);
  const retry = useCallback(() => {
    if (pick !== null) void resolve(pick.question, pick.phrase);
  }, [pick, resolve]);

  return { pick, onAsk, choose, asIs, cancel: close, retry };
}
