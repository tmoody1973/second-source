"use client";
// "Check against the filings" for one news result (Task 26 part 2). The browser sends back the id the server gave the
// result, never a URL. The rows are the server's code comparison: no model wrote them, and none says the story is right or wrong.
import { useState } from "react";
import { SourceChip } from "@/components/evidence/SourceChip";
import { CELL, HEAD, LABEL, NOTE, TABLE } from "@/components/evidence/style";
import { useEvidenceSize } from "@/components/evidence/size";
import { useCallTool } from "@/components/testing/tool-context";
import { BTN } from "@/components/testing/style";
import type { CheckState } from "@/lib/web/compare";
import type { CheckReply } from "@/lib/web/tools";
import { capturedAt, readFooter } from "./footer";

export type WebBox = { nodeId?: string; leadId?: string };

const STATE_WORDS: Record<CheckState, string> = { matches: "Matches", in_filing: "In filing", not_in_records: "Not in these records", unlinked: "Not tied to this subject" };
const STATE_CLASS: Record<CheckState, string> = {
  matches: "border-bone text-bone",
  in_filing: "border-bone text-bone",
  not_in_records: "border-dashed border-rule text-mute",
  unlinked: "border-dashed border-rule text-mute",
};

function Rows({ reply }: { reply: CheckReply }) {
  return (
    <table className={TABLE}>
      <caption className="sr-only">This article compared with the filings held here</caption>
      <thead>
        <tr>
          <th scope="col" className={HEAD}>The article says</th>
          <th scope="col" className={HEAD}>The filings say</th>
          <th scope="col" className={HEAD}><span className="sr-only">Result</span></th>
        </tr>
      </thead>
      <tbody>
        {reply.rows.map((r, i) => (
          <tr key={i}>
            <td className={`${CELL} w-[38%]`}>&ldquo;{r.article}&rdquo;</td>
            <td className={CELL}>
              <p className="m-0">{r.filings}</p>
              {r.refs.length > 0 ? (
                <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
                  {r.refs.map((ref) => <li key={ref}><SourceChip sourceRef={ref} label={ref} /></li>)}
                </ul>
              ) : null}
            </td>
            <td className={`${CELL} w-[22%]`}>
              <span className={`inline-block border px-1 font-mono text-xs uppercase leading-5 tracking-[0.04em] ${STATE_CLASS[r.state]}`}>{STATE_WORDS[r.state]}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Result({ reply }: { reply: CheckReply }) {
  const footer = <p className={NOTE}>{readFooter(reply.ran, reply.ms, reply.status === "ok")}</p>;
  const saved = reply.savedAt ? <p className={NOTE}>{`Read ${capturedAt(reply.savedAt)}. This is that saved reading, not a new one.`}</p> : null;
  if (reply.status === "unreadable") {
    return (
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[13px] font-semibold text-bone">Could not open this article</p>
        <p className={NOTE}>The page did not load for the readers, or was not the article. Open the link to read it yourself.</p>
        {footer}
        {saved}
      </div>
    );
  }
  const c = reply.checked;
  const checked = c ? `Compared with the ${c.filings} filings held here for ${c.subject}, amendments applied (${c.reports} reports with amounts). A sum is computed here, not filed.` : null;
  return (
    <div className="flex flex-col gap-2">
      {reply.rows.length === 0 ? (
        <p className="m-0 text-[13px] text-bone">Nothing in this article could be compared with these filings: it gives no dollar figure and names no lobbyist on them in full.</p>
      ) : (
        <Rows reply={reply} />
      )}
      {checked ? <p className={NOTE}>{checked}</p> : null}
      <p className={NOTE}>Not in these records means only that the filings held here do not show it.</p>
      {footer}
      {saved}
    </div>
  );
}

export function ArticleCheck({ box, resultId, title }: { box: WebBox; resultId: string; title: string }) {
  const callTool = useCallTool();
  const [state, setState] = useState<{ s: "idle" } | { s: "busy" } | { s: "done"; reply: CheckReply } | { s: "error"; message: string }>({ s: "idle" });
  const onAir = useEvidenceSize() === "large"; // broadcast: read on air, no Check against the filings (Task 28)
  const run = () => {
    setState({ s: "busy" });
    callTool("check_article", { ...box, resultId })
      .then((reply) => setState({ s: "done", reply: reply as CheckReply }))
      .catch((e: unknown) => setState({ s: "error", message: e instanceof Error ? e.message : "The request could not be completed." }));
  };
  if (onAir) return null;
  if (state.s === "done") return <Result reply={state.reply} />;
  return (
    <div className="flex flex-col gap-1">
      <button type="button" className={`${BTN} self-start`} disabled={state.s === "busy"} onClick={run} aria-label={`Check against the filings: ${title}`}>
        {state.s === "busy" ? "Reading the article…" : state.s === "error" ? "Try the check again" : "Check against the filings"}
      </button>
      {state.s === "busy" ? <p className={NOTE} role="status">Reading can take up to 30 seconds.</p> : null}
      {state.s === "error" ? <p className={`${NOTE} text-bone`} role="alert"><span className={LABEL}>Could not check</span> {state.message}</p> : null}
    </div>
  );
}
