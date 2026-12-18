"use client";
// "Has this been reported?" (Task 26, mockup 11's CoverageList): prior news coverage of a box or a lead, found with Exa.
// Web results, never filings: each sits in a dashed box (tentative), none becomes a line on the map, a count or a lead
// status, and no model summarises them. One click is one search; the server builds the query from the box's own filings.
import { useState, type ReactNode } from "react";
import { openableUrl } from "@/components/evidence/SourceChip";
import { LABEL, NOTE } from "@/components/evidence/style";
import { useEvidenceSize } from "@/components/evidence/size";
import { useCallTool, useHasTool } from "@/components/testing/tool-context";
import { BTN } from "@/components/testing/style";
import type { CoverageReply } from "@/lib/web/tools";
import { ArticleCheck, type WebBox } from "./ArticleCheck";
import { capturedAt, searchFooter, webLabel } from "./footer";

type Hit = CoverageReply["results"][number];
type State = { s: "idle" } | { s: "busy" } | { s: "done"; reply: CoverageReply } | { s: "error"; message: string };

function Item({ hit, box, canCheck, via }: { hit: Hit; box: WebBox; canCheck: boolean; via: boolean }) {
  const url = openableUrl(hit.url);
  return (
    <li className="flex flex-col gap-2 border border-dashed border-bone px-2.5 py-2">
      <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.06em] text-bone">{hit.domain}</p>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-[13px] font-semibold leading-snug text-bone underline underline-offset-2">
          {hit.title}
          <span className="sr-only"> (opens the article on {hit.domain} in a new tab)</span>
        </a>
      ) : (
        <p className="m-0 text-[13px] font-semibold text-bone">{hit.title}</p>
      )}
      <p className={`m-0 ${NOTE}`}>{webLabel(hit.date ?? "no date", via)}</p>
      {canCheck && hit.id ? <ArticleCheck box={box} resultId={hit.id} title={hit.title} /> : null}
    </li>
  );
}

function Done({ reply, box, canCheck, retry }: { reply: CoverageReply; box: WebBox; canCheck: boolean; retry: () => void }) {
  const footer = reply.ran ? <p className={NOTE}>{searchFooter(reply.ran)}{reply.savedAt ? ` · searched ${capturedAt(reply.savedAt)}, a saved search, no new call` : ""}</p> : null;
  if (reply.status === "could_not_check") return <Failed message="The news search did not answer." retry={retry} footer={footer} />;
  if (reply.status === "no_name") return <p className={NOTE}>The filings held here give no name to search the news for.</p>;
  if (reply.status === "none") {
    return (
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[13px] font-semibold text-bone">No news results found</p>
        <p className={NOTE}>Searched: {reply.query}</p>
        {footer}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className={`m-0 ${LABEL} font-bold`}>Web results</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {reply.results.map((h) => <Item key={h.url} hit={h} box={box} canCheck={canCheck} via={reply.ran?.viaMonid === true} />)}
      </ul>
      <p className={NOTE}>Searched: {reply.query}</p>
      {footer}
    </div>
  );
}

function Failed({ message, retry, footer }: { message: string; retry: () => void; footer?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[13px] font-semibold text-bone">Could not check</p>
      <p className={NOTE}>{message}</p>
      <p className={NOTE}>Nothing is known yet: this is not the same as no news.</p>
      <button type="button" className={`${BTN} self-start`} onClick={retry}>Try again</button>
      {footer}
    </div>
  );
}

export function CoverageList({ nodeId, leadId }: WebBox) {
  const callTool = useCallTool();
  const canSearch = useHasTool("web_coverage");
  const canCheck = useHasTool("check_article");
  const [state, setState] = useState<State>({ s: "idle" });
  // Broadcast's large panel is read on air: no buttons, so no web search there (Task 28).
  const onAir = useEvidenceSize() === "large";
  if (!canSearch || onAir) return null;
  const box: WebBox = nodeId !== undefined ? { nodeId } : { leadId };
  const search = () => {
    setState({ s: "busy" });
    callTool("web_coverage", { ...box })
      .then((reply) => setState({ s: "done", reply: reply as CoverageReply }))
      .catch((e: unknown) => setState({ s: "error", message: e instanceof Error ? e.message : "The request could not be completed." }));
  };
  return (
    <div className="flex flex-col gap-2 text-bone" data-testid="coverage-list">
      {state.s === "idle" || state.s === "busy" ? (
        <>
          <button type="button" className={`${BTN} self-start`} disabled={state.s === "busy"} onClick={search}>
            {state.s === "busy" ? "Searching the news…" : "Has this been reported?"}
          </button>
          <p className={NOTE} role={state.s === "busy" ? "status" : undefined}>Searches news with Exa. Web results are not filings and never become lines on the map.</p>
        </>
      ) : state.s === "error" ? (
        <Failed message={state.message} retry={search} />
      ) : (
        <Done reply={state.reply} box={box} canCheck={canCheck} retry={search} />
      )}
      <p className={NOTE}>Answers one question: has this already been reported?</p>
    </div>
  );
}
