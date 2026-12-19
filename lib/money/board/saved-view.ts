// A saved copy's board (decision 063): the PAC answer in the builder's words for a reader who did not give it, never "you".
// Pure, and the same on the server (a saved board shown when a live one is refused, decision 065) and in the browser (a shared
// link). Applying it twice changes nothing.
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";

export function savedView(p: CommitteeBoardProps): CommitteeBoardProps {
  const caveat = (key: string) => (key === "pac_unconfirmed" || key === "pac_declined") && p.saved.pacCaveat !== null;
  return {
    ...p,
    pacQuestion: p.pacQuestion === null ? null : { ...p.pacQuestion, answerText: p.saved.answerText },
    labels: { ...p.labels, waiting: p.saved.waiting, notConfirmed: p.saved.notConfirmed },
    caveats: p.caveats.map((c) => (caveat(c.key) ? { ...c, text: p.saved.pacCaveat as string } : c)),
  };
}
