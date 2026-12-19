"use client";
// Decision 039 (ruling 6): a person's answers on a bill map's similar-name lines, saved through resolve_near_match with
// displayOnly, so the decision row is this investigation's and no app-wide same_as edge is written. The line's own record ref
// is the filing behind the answer. Kept for this view; a reload draws the lines again (the saved row keeps the answer final).
import { useCallback, useMemo, useState } from "react";
import type { ToolMap } from "@/components/testing/tool-context";
import { similarKey, type SimilarAnswer } from "@/components/map/SimilarDecision";
import type { LinkView } from "@/lib/map/display";

type Answers = { investigationId: string | null; decided: ReadonlyMap<string, "confirm" | "reject"> };

export function useSimilarAnswers(investigationId: string | null, tools: ToolMap) {
  const [answers, setAnswers] = useState<Answers>({ investigationId, decided: new Map() });
  // A new investigation starts with no answers (state adjusted while rendering, not in an effect).
  if (answers.investigationId !== investigationId) setAnswers({ investigationId, decided: new Map() });
  const decide = useCallback(async (link: LinkView, decision: SimilarAnswer) => {
    const call = tools.resolve_near_match;
    if (!investigationId || !call) throw new Error("This map cannot save an answer yet");
    await call({ investigationId, a: link.from, b: link.to, decision, evidenceRefs: [link.recordRef], displayOnly: true });
    if (decision === "open") return;
    setAnswers((s) => (s.investigationId === investigationId ? { ...s, decided: new Map([...s.decided, [similarKey(link), decision]]) } : s));
  }, [investigationId, tools]);
  return useMemo(() => (investigationId ? { decided: answers.decided, decide } : null), [investigationId, answers.decided, decide]);
}
