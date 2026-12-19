// A saved copy's board (decision 063): the PAC answer in the builder's words for a reader who did not give it, never "you".
// Pure, and the same on the server (a saved board shown when a live one is refused, decision 065) and in the browser (a shared
// link). Applying it twice changes nothing.
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";

export function savedView(p: CommitteeBoardProps): CommitteeBoardProps {
  const line = p.saved.spellingsLine; // a resolved company's ticked spellings, said once (decision 066)
  const caveat = (key: string) => (key === "pac_unconfirmed" || key === "pac_declined") && p.saved.pacCaveat !== null;
  return {
    ...p,
    pacQuestion: p.pacQuestion === null ? null : { ...p.pacQuestion, answerText: p.saved.answerText },
    labels: { ...p.labels, waiting: p.saved.waiting, notConfirmed: p.saved.notConfirmed },
    caveats: p.caveats.map((c) => (caveat(c.key) ? { ...c, text: p.saved.pacCaveat as string } : c)),
    // Decision 067: an unanswered client question has no buttons in a saved copy, so it says where things stood.
    clientQuestion: p.clientQuestion === null ? null : { ...p.clientQuestion, answerText: p.clientQuestion.answer === null ? p.clientQuestion.savedText : p.clientQuestion.answerText },
    footer: line === null || p.footer.lines.includes(line) ? p.footer : { ...p.footer, lines: [...p.footer.lines, line] },
  };
}
