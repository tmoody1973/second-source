"use client";
// The first screen (mockup 01): one sentence in, a map on the left (two-thirds) and a purpose-built panel on the right (480px).
// No transcript. The map Renderer gets the map library; the panel Renderer gets the person's library and no toolProvider, so a
// model-written Query or Mutation runs nothing (I2: each /api/tools call spends a guest reply). The panel's own components
// (CheckSteps, NearMatch) reach the tools through the ToolProvider context instead.
import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Legend } from "@/components/map/Legend";
import { MapProvider } from "@/components/map/map-context";
import { useSimilarAnswers } from "./use-similar-answers";
import { ToolProvider } from "@/components/testing/tool-context";
import { mapUiLibrary } from "@/lib/openui/library";
import { libraryFor, PERSON_LABELS } from "@/lib/openui/persons";
import { plainFor } from "@/lib/openui/persons-core";
import { WordingProvider } from "@/lib/plain/wording-context";
import { recordUrl } from "@/lib/map/record-url";
import { RecordProvider, type RecordLookup } from "@/lib/records/record-context";
import { BILL_ID, BRANCH_NODE_ID, MAX_BILL_ID_CHARS } from "@/lib/ask/body";
import { billQuestion } from "@/lib/learn/words";
import { currentCongress } from "@/lib/learn/walk";
import { mapCounts, mapStreaming, nodeLabel, type InvestigationState, type PanelWait } from "@/lib/workspace/investigation";
import { toolsFor, type WebCaps } from "@/lib/workspace/tool-provider";
import { outsideFilingsLang } from "@/lib/web/lang";
import { useInvestigation } from "@/lib/workspace/use-investigation";
import { useReplay } from "@/lib/share/use-replay";
import { savedWeb, type Segment } from "@/lib/share/replay";
import type { ToolMap } from "@/components/testing/tool-context";
import { ShareControl } from "./ShareControl";
import { WalkDialog } from "@/components/learn/WalkDialog";
import { savedOn } from "@/lib/share/saved-on";
import { outsideInPanel as outsideInPanelFor } from "@/lib/workspace/panel-root";
import { dialOverrides, OPEN_DIALS, type Dials } from "@/lib/panel/dials";
import type { PanelRows } from "@/lib/stream/events";
import { CODE_DRAWER_ID, CodeDrawer } from "./CodeDrawer";
import { HeldProvider, heldPieces } from "@/lib/workspace/held";
import { BoardSessionProvider } from "@/components/evidence/CommitteeBoard";
import { liveStatus } from "@/lib/workspace/live-status";
import { BillScopeLine, FamilyLine, MapStatus, PanelNotices } from "./Notices";
import { PanelChromeProvider } from "./panel-chrome";
import { PanelDials } from "./PanelDials";
import { useExpand } from "./use-expand";
import { TopBar } from "./TopBar";
import { ASK_LIMIT } from "@/components/controls/AskBox";
import { Working } from "./Working";
import { SavedExamples } from "./SavedExamples";
import { EmployerPicker } from "@/components/controls/EmployerPicker";
import { congressOf } from "@/lib/sources/lda";
import { useActPick } from "@/lib/workspace/use-act-pick";
import { ActPicker } from "./ActPicker";
import { FigureProvider } from "@/components/evidence/figure-context";
import { easternDay } from "@/lib/eastern-day";
import { useFigureFocus } from "@/lib/workspace/use-figure-focus";
import { usePhoneLayout } from "@/lib/workspace/use-phone-sheet";
import { SHEET_PEEK_CSS } from "@/lib/workspace/sheet-snap";
import { PanelSlot } from "./PanelSlot";

const recordFor = (ref: string): RecordLookup | null => {
  const url = recordUrl(ref);
  return url === null ? null : { url };
};

/** Components React could not draw: named in the panel, never a blank space (ruling 5e). */
function useRenderFailures() {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const onError = useCallback((errors: OpenUIError[]) => {
    const names = errors.filter((e) => e.code === "render-error").map((e) => e.component ?? "item");
    setFailed((prev) => (prev.join("|") === names.join("|") ? prev : names));
  }, []);
  return { failed, onError };
}

type EmptyPhase = { kind: "intro" } | { kind: "working" } | { kind: "panel"; subject: string; wait: PanelWait | null } | { kind: "finished"; boxes: number; shown: number | null } | { kind: "failed" } | { kind: "unpicked" };

/** What the side panel says when it holds no panel: it depends on the stream, never "on its way" for ever (Task 29). */
export function emptyPhase(inv: InvestigationState, subject: string, shown: number | null): EmptyPhase {
  // Decision 066: a saved investigation that stopped at the employer picker (live, the picker itself is shown instead)
  if (inv.employers?.found.status === "found" && inv.panel === "" && inv.map === "") return { kind: "unpicked" };
  if (inv.work === null && inv.investigationId === null) return { kind: "intro" };
  if (inv.work?.phase === "running") return { kind: "working" }; // the Working view above says what is happening
  if (inv.pending.panel > 0) return { kind: "panel", subject, wait: inv.panelWait };
  // the error and its Try again, or the spending limit's notice, show below
  if (inv.work?.phase === "failed" || inv.work?.phase === "refused" || inv.work?.phase === "paused" || inv.notices.some((n) => n.channel === "panel" && (n.event.type === "error" || n.event.type === "model_paused"))) return { kind: "failed" };
  return { kind: "finished", boxes: mapCounts(inv.map).nodes, shown };
}

const EMPTY_TEXT = "m-0 text-sm text-bone";

/** The panel's shape while it is built (T30a): a heading, four figure tiles and a few lines, so the column is never blank. */
function PanelSkeleton() {
  return (
    <div data-testid="panel-skeleton" aria-hidden="true" className="mt-4 flex flex-col gap-4 motion-safe:animate-pulse">
      <div className="h-8 w-2/3 bg-rule" />
      <div className="grid grid-cols-2 gap-2">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 border border-rule" />)}
      </div>
      {[90, 75, 82].map((w) => <div key={w} className="h-3 bg-rule" style={{ width: `${w}%` }} />)}
    </div>
  );
}

export function PanelEmpty({ phase }: { phase: EmptyPhase }) {
  if (phase.kind === "working" || phase.kind === "failed") return null;
  return (
    <div className="flex flex-col gap-2 p-6">
      <p className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-mute">Side panel</p>
      {phase.kind === "intro" ? <p className={EMPTY_TEXT}>Ask a question above. The map draws what the filings show, and this panel explains the box you pick.</p> : null}
      {phase.kind === "panel" ? <p role="status" className={EMPTY_TEXT}>Building the panel for {phase.subject}.</p> : null}
      {phase.kind === "panel" && phase.wait !== null ? (
        <p role="status" className={EMPTY_TEXT}>{phase.wait.asked ? `lda.gov asked us to wait ${phase.wait.waitSec} s. The panel fills in when it answers.` : "lda.gov is limiting requests. Trying again shortly."}</p>
      ) : null}
      {phase.kind === "panel" ? <PanelSkeleton /> : null}
      {phase.kind === "unpicked" ? <p className={EMPTY_TEXT}>No employer spellings were picked when this was saved, so no board was built.</p> : null}
      {phase.kind === "finished" ? (
        <p className={EMPTY_TEXT}>{phase.boxes > 0 ? `The map shows ${phase.shown !== null && phase.shown < phase.boxes ? `${phase.shown} of ${phase.boxes} boxes` : phase.boxes === 1 ? "1 box" : `${phase.boxes} boxes`} from the filings. Select a box to see its filings.` : "Nothing was drawn on the map for this question."}</p>
      ) : null}
    </div>
  );
}

const NO_WEB: WebCaps = { search: false, check: false };

/** A shared link (shares wave): the saved copy, drawn read-only. `savedAt`: when the link was made (ISO). */
export type SavedView = { question: string; savedAt: string; segments: readonly Segment[] };


/** A shared link runs no tool: a check's button says so instead of sending anything. */
const SAVED_COPY = "This is a saved copy. Open Second Source and ask the question to run checks.";
const SAVED_TOOLS: ToolMap = Object.fromEntries(["get_filing", "get_lead", "get_links", "run_check", "resolve_near_match"].map((n) => [n, async () => Promise.reject(new Error(SAVED_COPY))]));


/** The dials (Task 23) belong to the rows they were set on: a new panel's rows start them open again, with no effect. */
function useDials(rows: PanelRows | null) {
  const [state, setState] = useState<{ rows: PanelRows | null; dials: Dials }>({ rows: null, dials: OPEN_DIALS });
  const dials = state.rows === rows ? state.dials : OPEN_DIALS;
  const setDials = useCallback((d: Dials) => setState({ rows, dials: d }), [rows]);
  return { dials, setDials };
}

const OFFICIAL_NOTE_ID = "official-wording-note";

const TOGGLE =
  "min-h-11 rounded-none border-2 border-bone bg-panel px-3 text-[13px] font-semibold text-bone aria-pressed:bg-bone aria-pressed:text-on-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral";

/** `/?q=…` puts a question in the box without asking it (Task 32a): a live answer costs money, so the person presses Submit. */
const noSubscribe = () => () => {};
const useQuestionParam = (): string =>
  useSyncExternalStore(noSubscribe, () => new URLSearchParams(window.location.search).get("q")?.slice(0, ASK_LIMIT) ?? "", () => "");

/** `/?bill=<id>` ("Show on the map", spec 2026-12-19): the bill to draw on arrival, or "". A saved investigation (`?i=`) wins;
 *  a bill of the wrong shape is ignored. The person already pressed a button, so this one does run (no model, one reply). */
const billParam = (search: string): string => {
  const p = new URLSearchParams(search);
  const bill = p.get("bill") ?? "";
  return p.has("i") || bill.length > MAX_BILL_ID_CHARS || !BILL_ID.test(bill) ? "" : bill;
};
const useBillParam = (): string => useSyncExternalStore(noSubscribe, () => billParam(window.location.search), () => "");

/** Starts the arrival's one run. Twice-run effects (StrictMode) and re-renders meet the ref; a second mount finds `bill` gone
 *  from the address, which `ask` drops as it sends. */
function useBillArrival(bill: string, ask: (question: string, bill: string) => void, off: boolean) {
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (off || bill === "" || started.current === bill) return;
    started.current = bill;
    ask(billQuestion(bill, currentCongress(easternDay())), bill);
  }, [bill, ask, off]);
}

/** The way in for someone new (Task 32a), on the empty map before anything is asked. */
function NewToThis() {
  return (
    // Scrolls inside the map area when taller than it (my-auto centres it only when it fits): centred with items-center, a tall
    // box overflowed both ends and painted over the top bar's ask box.
    <div className="absolute inset-0 flex justify-center overflow-y-auto p-6">
      <div className="my-auto flex max-w-[560px] flex-col items-start gap-4 border-2 border-bone bg-panel p-8">
        <p className="m-0 font-display text-[40px] leading-none uppercase">New to this?</p>
        <p className="m-0 text-[15px] leading-relaxed text-bone">Five short screens, on one real bill and its government forms: who lobbied on it, the firm one of them hired, what the firm reported, and what the forms cannot tell you.</p>
        <a href="/learn" className="flex min-h-12 items-center border-2 border-bone bg-bone px-5 text-sm font-semibold uppercase tracking-[0.06em] text-on-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">
          Show me how lobbying works
        </a>
        {/* Task 32c: a plain form, so it works before the page's script loads; /learn finds real bills and the person picks one. */}
        <form action="/learn" method="get" role="search" className="flex w-full flex-col gap-2">
          <label htmlFor="home-topic" className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-bone">Or type any topic</label>
          <div className="flex flex-wrap gap-3">
            <input id="home-topic" name="topic" type="search" required minLength={2} maxLength={120} placeholder="insulin prices" className="min-h-11 min-w-0 flex-1 rounded-none border-2 border-bone bg-ground px-3 [&::-webkit-search-cancel-button]:appearance-none text-[15px] max-md:text-base text-bone placeholder:text-mute focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral" />
            <button type="submit" className="min-h-11 rounded-none border-2 border-bone bg-panel px-5 text-sm font-semibold uppercase tracking-[0.06em] text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral">Find bills</button>
          </div>
        </form>
        <p className="m-0 text-[13px] text-mute">Or ask a question in the box above.</p>
        {/* Task 27: saved copies of real runs, so a click replays them and makes no new search. */}
        <p id="home-examples" className="m-0 font-mono text-xs font-bold uppercase tracking-[0.08em] text-bone">Or open a saved example</p>
<SavedExamples labelledBy="home-examples" />
      </div>
    </div>
  );
}

/**
 * `web`: which web tools the server has keys for (app/page.tsx). Without them the "Outside the filings" section is not drawn.
 * `saved`: a shared link's copy (app/s/[id]): no ask box, no person switch, no Go deeper, no Try again, no tool calls.
 */
export function Workspace({ web: webCaps = NO_WEB, saved }: { web?: WebCaps; saved?: SavedView } = {}) {
  const live = useInvestigation({ restore: saved === undefined });
  const replayed = useReplay(saved?.segments ?? null);
  const inv = saved ? replayed : live;
  const isHome = inv.map === "" && inv.work === null && inv.investigationId === null; // before any question: no map, no key
  // A shared link answers only the web presses it saved (Task 27), from the copy: no request.
  const savedWebTools = useMemo(() => (saved ? savedWeb(saved.segments) : null), [saved]);
  const web = savedWebTools ? savedWebTools.caps : webCaps;
  const param = useQuestionParam();
  useBillArrival(useBillParam(), live.ask, saved !== undefined);
  const question = live.question || param;
  const { failed, onError } = useRenderFailures();
  const records = useMemo(() => ({ recordFor, onRetry: inv.retry, canRetry: !saved, ...(saved ? {} : { onRefetchCard: live.refetchCard }) }), [inv.retry, saved, live.refetchCard]);
  const liveTools = useMemo(() => toolsFor(inv.investigationId, web), [inv.investigationId, web]);
  const tools = useMemo(() => (savedWebTools ? { ...SAVED_TOOLS, ...savedWebTools.tools } : liveTools), [savedWebTools, liveTools]);
  const drawing = mapStreaming(inv);
  const phone = usePhoneLayout(inv, isHome); // a phone after a question: the panel is a bottom sheet (phone plan Task 2)
  const mapAreaRef = useRef<HTMLDivElement>(null); // a half sheet leaves this area's top strip in view
  const [codeOpen, setCodeOpen] = useState(false); // "Show the code" (Task 24b): above the side panel, beside the map
  const [shown, setShown] = useState<number | null>(null); // nodes the canvas draws: the header and the panel count from it
  // A bill question's rank order travels in its client boxes' own statements (decision 039), so the map reads it from them.
  const similar = useSimilarAnswers(saved ? null : inv.investigationId, liveTools);
  const busy = inv.pending.tap + inv.pending.panel > 0;
  const box = nodeLabel(inv.map, inv.selectedNodeId);
  const subject = box ?? "this question";
  const canGoDeeper = !saved && inv.selectedNodeId !== null && BRANCH_NODE_ID.test(inv.selectedNodeId);
  const notSaved = saved ? nodeLabel(inv.map, replayed.notSaved) ?? replayed.notSaved : null;
  // Code-written Lang, drawn by the same Renderer and library as the panel; broadcast has no buttons, so no web section.
  // Everyone (Task 31): plain words on the map and in a panel built for Everyone; "Show official wording" turns them off.
  const [official, setOfficial] = useState(false);
  const offersPlain = plainFor(inv.person) || plainFor(inv.panelPerson);
  const mapWords = useMemo(() => ({ plain: plainFor(inv.person) && !official, bill: false }), [inv.person, official]);
  const now = inv.work ? liveStatus(inv.work, mapWords.plain) : null;
  const panelWords = useMemo(() => ({ plain: plainFor(inv.panelPerson) && !official, bill: inv.selectedNodeId?.startsWith("bill:") === true }), [inv.panelPerson, inv.selectedNodeId, official]);
  const webBox = savedWebTools ? inv.selectedNodeId !== null && savedWebTools.nodes.has(inv.selectedNodeId) : canGoDeeper && inv.investigationId !== null;
  const outside = web.search && webBox && inv.panelPerson !== "broadcast" && inv.pending.panel === 0 ? outsideFilingsLang(inv.selectedNodeId!) : null;
  const outsideView = useMemo(() => (outside ? <Renderer key={inv.selectedNodeId} response={outside} library={libraryFor(inv.panelPerson)} /> : null), [outside, inv.selectedNodeId, inv.panelPerson]);
  const outsideInPanel = outsideInPanelFor(inv.panel, failed);
  // The dials (Task 23): the server's figure statements written again from the rows the dials keep, after the panel's own, so
  // the later statement under each name is the one drawn. No request, no model call. Broadcast's large panel has none.
  const rows = inv.panelPerson === "broadcast" ? null : inv.panelRows;
  const { dials, setDials } = useDials(rows);
  const overrides = useMemo(() => (rows ? dialOverrides(rows.nodeId, rows.rows, rows.cut, rows.plain, dials) : null), [rows, dials]);
  const response = overrides ? `${inv.panel}\n${overrides}\n` : inv.panel;
  const held = useMemo(() => heldPieces(response, inv.pending.panel > 0), [response, inv.pending.panel]);
  // Task 30b: a pressed figure's filings on the map; a citation's day is today's, or the saved copy's for a shared link.
  const figures = useFigureFocus(inv.selectedNodeId, response, saved ? easternDay(saved.savedAt) : null);
  const mapCtx = useMemo(
    () => ({ onSelectNode: inv.tap, selectedNodeId: inv.selectedNodeId, streaming: drawing, onShown: setShown, figure: figures.focus, onClearFigure: figures.clear, ...(similar ? { similar } : {}), ...(phone.phone ? { sheet: { cover: phone.cover } } : {}) }),
    [inv.tap, inv.selectedNodeId, drawing, similar, figures.focus, figures.clear, phone.phone, phone.cover],
  );
  const chrome = useMemo(() => ({ dials: rows ? <PanelDials data={rows} dials={dials} onChange={setDials} /> : null, outside: outsideInPanel ? outsideView : null }), [rows, dials, setDials, outsideInPanel, outsideView]);
  const { expanded, toggle: toggleExpand, dialogRef, buttonRef, scrollRef } = useExpand(inv.panel !== "");
  // Task 32b: once nothing is drawing or loading, the five screens can be built from what the map holds. Not after an answer
  // that failed with nothing drawn: there is nothing honest to walk through, and the error already says so.
  const [walking, setWalking] = useState(false);
  const walkRef = useRef<HTMLButtonElement>(null);
  const failedEmpty = inv.map === "" && (inv.work?.phase === "failed" || inv.work?.phase === "refused" || inv.work?.phase === "paused");
  const unpicked = inv.employers !== null && inv.panel === ""; // decision 066: no board yet, so nothing to walk through
  const canWalk = !drawing && !busy && inv.work?.phase !== "running" && (inv.map !== "" || inv.work !== null || saved !== undefined) && !failedEmpty && !unpicked;
  const closeWalk = useCallback(() => {
    setWalking(false);
    requestAnimationFrame(() => walkRef.current?.focus());
  }, []);
  const away = expanded || walking;
  const walk = canWalk ? (
    <button ref={walkRef} type="button" aria-haspopup="dialog" onClick={() => setWalking(true)} className={`${TOGGLE} ml-auto`}>
      Walk me through this
    </button>
  ) : null;
  // A question that names an act or a topic is resolved to real bills first, and the person picks one (no model call).
  const acts = useActPick(inv.ask);
  // The committee board's PAC question (decision 063): answered live; a saved copy shows the answer in words for its reader.
  const board = useMemo(() => (saved ? { saved: true } : { onPacAnswer: live.answerPac, onClientAnswer: live.answerClients }), [saved, live.answerPac, live.answerClients]);

  return (
    <RecordProvider value={records}>
      <div className="flex h-dvh min-h-0 flex-col bg-panel text-bone">
        <div inert={away} className="contents">
          <TopBar
            initialQuestion={question}
            onAsk={acts.onAsk}
            person={inv.person}
            onPerson={inv.setPerson}
            codeOpen={codeOpen}
            onCode={() => {
              setCodeOpen((v) => !v);
              if (!codeOpen) phone.raise();
            }}
            codeFor={CODE_DRAWER_ID}
            saved={saved ? { question: saved.question, savedOn: savedOn(saved.savedAt) } : undefined}
            share={!saved && inv.investigationId !== null ? <ShareControl key={inv.investigationId} investigationId={inv.investigationId} busy={busy} /> : undefined}
          />
        </div>
        {/* Home only, below md: the panel stacks under the map. Side by side, the 400px panel left the map 0px wide at 390 px. */}
        <main className={`flex min-h-0 flex-1 ${isHome ? "max-md:flex-col" : ""}${phone.phone ? " relative overflow-hidden" : ""}`}>
          <WordingProvider value={mapWords}>
          <section aria-label="Map" aria-busy={inv.pending.tap > 0} inert={away} className="flex min-w-0 flex-1 flex-col bg-ground">
            {/* Above the canvas, not over it (T30a): the first box can never sit under the "N of M nodes shown" line. */}
            {inv.map !== "" || inv.work !== null ? (
              // A phone keeps the padding tight so the map has its room (phone plan Task 3); desktop as before.
              <div className={phone.phone ? "flex shrink-0 flex-col gap-1 px-6 pt-2" : "flex shrink-0 flex-col gap-1 px-6 pt-4 pb-1"}>
                {now !== null ? (
                  // Streaming wave, item 3: what is happening now, from the working list's own steps (lib/workspace/live-status.ts)
                  <p data-testid="live-status" role="status" className="m-0 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-bone">
                    <span aria-hidden="true" className="inline-block size-2 shrink-0 bg-coral motion-safe:animate-pulse" />
                    {now}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {/* A phone sets Walk me through this beside Details, on one row (phone plan Task 3); desktop as before. */}
                  <MapStatus map={inv.map} notices={inv.notices} shown={inv.map === "" ? null : shown} fold={phone.phone} action={phone.phone ? walk : null} />
                  {phone.phone ? null : walk}
                </div>
              </div>
            ) : null}
            <div ref={mapAreaRef} className="relative min-h-0 flex-1">
            {isHome ? <NewToThis /> : null}
            {acts.pick && !saved ? (
              <ActPicker clearSheet={phone.phone} pick={acts.pick} plain={mapWords.plain} current={congressOf(Number(easternDay().slice(0, 4)))} onPick={acts.choose} onAsIs={acts.asIs} onCancel={acts.cancel} onRetry={acts.retry} />
            ) : null}
            {inv.map === "" ? (
              // the key explains a map's lines; on the home screen there is no map yet, and the key sat on top of the example cards
              isHome ? null : <div className="absolute bottom-5 left-6" style={phone.phone ? { bottom: `calc(1.25rem + ${SHEET_PEEK_CSS})` } : undefined}><Legend /></div>
            ) : (
              // react-lang 1.3.0 wraps its output in three unsized divs; the canvas needs the section's full height through them
              <div className="absolute inset-0 [&>div]:h-full [&>div>div]:h-full [&>div>div>div]:h-full">
                <MapProvider value={mapCtx}>
                  <Renderer response={inv.map} library={mapUiLibrary} isStreaming={inv.pending.tap > 0} />
                </MapProvider>
              </div>
            )}
            </div>
          </section>
          </WordingProvider>
          <PanelSlot
            walking={walking}
            expanded={expanded}
            isHome={isHome}
            sheet={phone.phone ? { snap: phone.snap, onSnap: phone.setSnap, peekLabel: box ?? "Side panel", landscape: phone.landscape, onHeights: phone.setHeights, keepClear: mapAreaRef } : undefined}
          >
          <aside
            ref={dialogRef}
            aria-label="Side panel"
            aria-busy={inv.pending.panel > 0}
            role={expanded ? "dialog" : undefined}
            aria-modal={expanded ? true : undefined}
            className={expanded ? "panel-expand-in fixed top-6 right-[max(1.5rem,env(safe-area-inset-right))] bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-[max(1.5rem,env(safe-area-inset-left))] z-40 mx-auto flex max-w-[1200px] flex-col border-2 border-bone bg-panel" : phone.phone ? "relative flex min-h-0 flex-1 flex-col bg-panel" : "relative flex w-full flex-col border-l border-rule bg-panel"}
          >
            {codeOpen ? <CodeDrawer code={inv.code} onClose={() => setCodeOpen(false)} /> : null}
            {offersPlain || inv.panel !== "" ? (
              <div className="flex justify-end gap-2 border-b border-rule px-6 py-2">
                {inv.panel !== "" ? (
                  // Not offered on narrow screens, where the panel already takes the width (Task 23).
                  <button ref={buttonRef} type="button" aria-haspopup="dialog" onClick={toggleExpand} className={`${TOGGLE} mr-auto hidden items-center lg:inline-flex`}>
                    {expanded ? "Back to map" : "Expand"}
                  </button>
                ) : null}
                {offersPlain ? (
                  <button type="button" aria-pressed={official} aria-describedby={official ? OFFICIAL_NOTE_ID : undefined} onClick={() => setOfficial((v) => !v)} className={TOGGLE}>
                    Show official wording
                  </button>
                ) : null}
              </div>
            ) : null}
            {offersPlain && official ? (
              // The code-written summary is Everyone's sentence (lib/plain/summary.ts); it has no official form, so the toggle says so.
              <p id={OFFICIAL_NOTE_ID} className="m-0 border-b border-rule px-6 py-2 text-[13px] text-mute">Labels and figures now use the forms&apos; own terms. The summary sentence stays in plain words.</p>
            ) : null}
            <div ref={scrollRef} data-testid="panel-scroll" className={`min-h-0 flex-1 overflow-y-auto${phone.phone ? " overscroll-contain" : ""}`}>
              {notSaved !== null ? <p role="status" className="m-0 border-b border-rule px-6 py-3 text-[13px] text-bone">This saved link holds no panel for {notSaved}. The panel below is the one last shown.</p> : null}
              <BillScopeLine notices={inv.notices} />
              {/* A company not set up (decision 066): its employer spellings to tick, above the board they build. Live only. */}
              {inv.employers && !saved ? <EmployerPicker key={inv.investigationId} choice={inv.employers} onBuild={live.chooseEmployers} onRetry={() => live.ask(live.question)} busy={live.work?.phase === "running"} /> : null}
              {inv.work ? <Working log={inv.work} /> : null}
              <WordingProvider value={panelWords}>
              <ToolProvider tools={tools}>
              <FigureProvider value={figures}>
                {inv.panel === "" ? (
                  // The employer picker above says what is next; "nothing was drawn" would read as no records (rule 5).
                  inv.employers && !saved ? null : <PanelEmpty phase={emptyPhase(inv, subject, shown)} />
                ) : (
                  <>
                    <FamilyLine map={inv.map} nodeId={inv.selectedNodeId} />
                    {inv.panelPerson !== inv.person ? (
                      <p className="m-0 px-6 pt-4 text-[13px] text-mute">
                        This panel was built for {PERSON_LABELS[inv.panelPerson]}. {PERSON_LABELS[inv.person]} applies to the next box you pick.
                      </p>
                    ) : null}
                    <PanelChromeProvider value={chrome}>
                      <HeldProvider value={held}>
                        <BoardSessionProvider value={board}>
                          <Renderer key={inv.panelPerson} response={response} library={libraryFor(inv.panelPerson)} isStreaming={inv.pending.panel > 0} onError={onError} />
                        </BoardSessionProvider>
                      </HeldProvider>
                    </PanelChromeProvider>
                    {outsideView && !outsideInPanel ? <div className="border-t border-rule px-6 py-6">{outsideView}</div> : null}
                  </>
                )}
                <PanelNotices notices={inv.notices} subject={subject} failed={failed} box={box} />
              </FigureProvider>
              </ToolProvider>
              </WordingProvider>
            </div>
            {canGoDeeper ? (
              <div className="flex gap-2 p-6 pt-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => inv.selectedNodeId && inv.tap(inv.selectedNodeId)}
                  className="h-11 flex-1 rounded-none border-2 border-bone bg-bone text-sm font-semibold uppercase tracking-[0.06em] text-on-light disabled:bg-panel disabled:text-mute"
                >
                  Go deeper
                </button>
              </div>
            ) : null}
          </aside>
          </PanelSlot>
        </main>
        {walking ? <WalkDialog inv={inv} question={saved?.question ?? (live.question || null)} onClose={closeWalk} savedCopy={saved !== undefined} /> : null}
      </div>
    </RecordProvider>
  );
}
