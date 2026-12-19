"use client";
// The workspace's one hook: asks, taps, switches the person, retries a source. Each request streams NDJSON events
// (lib/stream/events.ts) into the pure state in ./investigation.ts. There is no transcript: only the map and the panel.
import { useCallback, useEffect, useRef, useState } from "react";
import { BRANCH_NODE_ID, TYPED_NODE_ID } from "@/lib/ask/body";
import type { PacAnswerEvent } from "@/components/evidence/committee-board/PacQuestion";
import type { ClientAnswerEvent } from "@/components/evidence/committee-board/ClientQuestion";
import { DEFAULT_PERSON, type Person } from "@/lib/openui/persons-core";
import { decodeEvents, type StreamEvent } from "@/lib/stream/events";
import { replay, type Segment } from "@/lib/share/replay";
import { startWork, workEvent } from "./work-log";
import { applyEvent, channelOf, clickBox, drawingEnded, drawingEvent, drawingStarted, initialState, noDrawing, startPanel, withRetry, type Drawing, type InvestigationState, type Notice } from "./investigation";

type Kind = "first" | "tap" | "panel";
type Spec = { kind: Kind; url: "/api/ask" | "/api/tap"; body: Record<string, unknown> };

/** An error's Try again key: one per request, so each error resends its own request (sources use their own names). */
const errorKey = (spec: Spec): string => `error:${spec.kind}:${JSON.stringify(spec.body)}`;
const UNREACHABLE = "Could not reach Second Source. Check the connection and try again.";
const REFUSED = "The request could not be completed. Try again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address names the investigation on screen, so a reload opens it again (shares wave). Only its owner can read it. */
const showInAddress = (investigationId: string | null) => {
  const url = new URL(window.location.href);
  if (investigationId === null) url.searchParams.delete("i");
  else url.searchParams.set("i", investigationId);
  url.searchParams.delete("q");
  url.searchParams.delete("bill");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
};
/** A /?bill= arrival is spent the moment its run is sent: a reload or a second mount never sends it again, even if refused. */
const dropBillFromAddress = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete("bill");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
};

const writesPanel = (e: StreamEvent) => (e.type === "statements" ? e.target === "panel" : channelOf(e) === "panel");
const bump = (s: InvestigationState, kind: Kind, by: 1 | -1): InvestigationState => ({
  ...s,
  pending: { tap: s.pending.tap + (kind === "panel" ? 0 : by), panel: s.pending.panel + (kind === "tap" ? 0 : by) },
});
const fail = (message: string): StreamEvent => ({ type: "error", message });

async function errorText(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : REFUSED;
  } catch {
    return REFUSED;
  }
}

/** `restore`: on mount, draw the investigation the address names (`?i=`) again from what the server saved, if this guest owns it. */
export function useInvestigation({ restore = true }: { restore?: boolean } = {}) {
  const [state, setState] = useState<InvestigationState>(() => initialState());
  const [question, setQuestion] = useState(""); // the investigation's question, for the ask box after a reload
  // What actions read between renders. Updated where it changes, never during render.
  const live = useRef({ investigationId: null as string | null, person: DEFAULT_PERSON as Person, selectedNodeId: null as string | null, question: "" });
  const epoch = useRef(0); // a new question starts a new investigation; streams from the old one are ignored
  const panelGen = useRef(0); // only the newest panel request may write the panel
  const controllers = useRef(new Set<AbortController>());
  const panelAbort = useRef<AbortController | null>(null);
  const retries = useRef(new Map<string, Spec>());
  const drawing = useRef<Drawing>(noDrawing); // boxes unfinished streams drew, and a click waiting on one (Task 20b fix round 1)
  const streamSeq = useRef(0);
  const sendHeld = useRef<(nodeId: string) => void>(() => undefined);
  const pacAnswers = useRef<InvestigationState["pacAnswers"]>({}); // the board's PAC answers, sent with each committee box press
  useEffect(() => {
    pacAnswers.current = { ...pacAnswers.current, ...state.pacAnswers };
  }, [state.pacAnswers]);

  const run = useCallback(async (spec: Spec, controller = new AbortController()) => {
    const mine = epoch.current;
    const gen = panelGen.current;
    const current = () => epoch.current === mine && !controller.signal.aborted;
    const draws = spec.kind !== "panel" ? `${spec.kind}-${++streamSeq.current}` : null; // a first answer or a tap draws boxes
    if (draws) drawing.current = drawingStarted(drawing.current, draws);
    let sawDone = false;
    let sawError = false;
    const drew = (events: readonly StreamEvent[]) => {
      if (events.some((e) => e.type === "done")) sawDone = true;
      if (events.some((e) => e.type === "error")) sawError = true;
      if (draws) drawing.current = events.reduce((d, e) => drawingEvent(d, draws, e), drawing.current);
    };
    let limited = false; // after a limit, nothing more from this stream is drawn
    const accept = (e: StreamEvent) => {
      if (e.type === "statements" && limited) return false;
      if (e.type === "limit") limited = true;
      return !writesPanel(e) || gen === panelGen.current;
    };
    const apply = (events: readonly StreamEvent[]) => {
      drew(events);
      const kept = events.filter(accept);
      if (kept.length === 0 || !current()) return;
      // Only for events that are shown: a Try again must resend the request behind the notice on screen (fix round 1).
      for (const e of kept) {
        if (e.type === "could_not_check") retries.current.set(e.source, spec);
        if (e.type === "error") retries.current.set(errorKey(spec), spec); // this error's Try again sends this request again
      }
      const step = (acc: InvestigationState, e: StreamEvent) => (e.type === "error" ? withRetry(applyEvent(acc, e), errorKey(spec)) : applyEvent(acc, e));
      // Only the first answer writes the working view; its times count from the question being sent.
      const at = performance.now();
      const work = (s: InvestigationState) => (spec.kind === "first" && s.work ? kept.reduce((w, e) => workEvent(w, e, at - w.t0), s.work) : s.work);
      // A panel's wait ends with its own request, not with a tap's or a first answer's done or error (review M1).
      const ends = spec.kind === "panel" && kept.some((e) => e.type === "done" || e.type === "error");
      setState((s) => ({ ...kept.reduce(step, s), work: work(s), ...(ends ? { panelWait: null } : {}) }));
    };
    controllers.current.add(controller);
    setState((s) => bump(s, spec.kind, 1));
    try {
      const res = await fetch(spec.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(spec.body), signal: controller.signal });
      if (!res.ok || res.body === null) return apply([fail(res.ok ? REFUSED : await errorText(res))]);
      const id = res.headers.get("x-investigation-id");
      if (spec.kind === "first" && id !== null && current()) {
        live.current.investigationId = id;
        setState((s) => ({ ...s, investigationId: id }));
        showInAddress(id);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let carry = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done || !current()) break;
        const decoded = decodeEvents(decoder.decode(value, { stream: true }), carry);
        carry = decoded.carry;
        apply(decoded.events);
      }
    } catch {
      if (current()) apply([fail(UNREACHABLE)]);
    } finally {
      controllers.current.delete(controller);
      if (epoch.current === mine) setState((s) => ({ ...bump(s, spec.kind, -1), ...(spec.kind === "panel" && gen === panelGen.current ? { panelWait: null } : {}) }));
      if (spec.kind === "first" && !sawDone && !sawError && current()) apply([fail(REFUSED)]); // ended with no done: say so, never "working" forever
      if (draws && epoch.current === mine) {
        if (!sawDone) drew([fail(REFUSED)]); // no done (refused, unreachable, left): its boxes may not be saved
        const ended = drawingEnded(drawing.current, draws);
        drawing.current = ended.drawing;
        if (ended.send !== null) sendHeld.current(ended.send); // that stream has saved its boxes now
      }
    }
  }, []);

  /** A new panel for a node: the previous panel request is aborted, and its events no longer count. */
  const requestPanel = useCallback(
    (nodeId: string, investigationId: string, person: Person, clients?: readonly number[]) => {
      panelAbort.current?.abort();
      panelGen.current += 1;
      setState((s) => startPanel(s, person));
      const controller = new AbortController();
      panelAbort.current = controller;
      // A committee box's board is built with the PAC answer already given, so the person is never asked twice (decision 063).
      const pacAnswer = nodeId.startsWith("committee:") ? pacAnswers.current[nodeId.slice("committee:".length)] : undefined;
      const body = { kind: "panel", person, investigationId, nodeId, ...(pacAnswer ? { pacAnswer } : {}), ...(clients ? { clients: [...clients] } : {}) };
      void run({ kind: "panel", url: "/api/ask", body }, controller);
    },
    [run],
  );

  /** `bill` ("hr2698-119", "Show on the map"): the server draws that bill's map from its filings, with no model call. */
  const ask = useCallback(
    (question: string, bill?: string) => {
      epoch.current += 1;
      panelGen.current += 1;
      controllers.current.forEach((c) => c.abort());
      retries.current.clear();
      drawing.current = noDrawing; // the old investigation's streams and any held click go with it
      pacAnswers.current = {}; // answers belong to the investigation they were given in
      const person = live.current.person;
      live.current = { investigationId: null, person, selectedNodeId: null, question };
      setQuestion(question);
      setState({ ...initialState(person), work: startWork(question, performance.now()) });
      if (bill !== undefined) dropBillFromAddress();
      void run({ kind: "first", url: "/api/ask", body: { kind: "first_answer", person, question, ...(bill !== undefined ? { bill } : {}) } });
    },
    [run],
  );

  /** The person's pick of employer spellings for a company not set up (decision 066): the board is built from exactly these,
   *  in the same investigation, with no model call. The picker stays on screen while it builds; the answer replaces the rest. */
  const chooseEmployers = useCallback(
    (employers: readonly string[]) => {
      const { investigationId, person, question } = live.current;
      if (investigationId === null) return;
      epoch.current += 1;
      panelGen.current += 1;
      controllers.current.forEach((c) => c.abort());
      retries.current.clear();
      drawing.current = noDrawing;
      live.current = { investigationId, person, selectedNodeId: null, question };
      setState((s) => ({ ...initialState(person), investigationId, employers: s.employers, work: startWork(question, performance.now()) }));
      void run({ kind: "first", url: "/api/ask", body: { kind: "first_answer", person, question, investigationId, employers } });
    },
    [run],
  );

  const select = useCallback((nodeId: string) => {
    live.current.selectedNodeId = nodeId;
    setState((s) => ({ ...s, selectedNodeId: nodeId, panelWait: null }));
  }, []);

  /** Selects a box the server has saved and asks for its panel and its branch. */
  const send = useCallback(
    (nodeId: string) => {
      const { investigationId, person } = live.current;
      if (investigationId === null) return;
      select(nodeId);
      requestPanel(nodeId, investigationId, person);
      // A committee box opens its board and a member box its panel: neither draws a branch, so neither calls the model (/api/tap).
      if (BRANCH_NODE_ID.test(nodeId)) void run({ kind: "tap", url: "/api/tap", body: { person, investigationId, nodeId } });
    },
    [requestPanel, run, select],
  );
  useEffect(() => {
    sendHeld.current = send;
  }, [send]);

  const tap = useCallback(
    (nodeId: string) => {
      if (live.current.investigationId === null) return;
      // ponytail: only filed entities can be tapped (the routes take client, registrant, lobbyist or bill ids); a lead box is selected, nothing more
      if (!TYPED_NODE_ID.test(nodeId)) {
        drawing.current = { ...drawing.current, held: null }; // a newer click replaces a held one
        return select(nodeId);
      }
      // A box an unfinished stream drew is not saved yet: the click waits for that stream's done (Task 20b fix round 1).
      const c = clickBox(drawing.current, nodeId);
      drawing.current = c.drawing;
      if (c.send) send(nodeId);
    },
    [select, send],
  );

  const setPerson = useCallback(
    (person: Person) => {
      live.current.person = person;
      setState((s) => ({ ...s, person }));
      const { investigationId, selectedNodeId } = live.current;
      if (investigationId !== null && selectedNodeId !== null && TYPED_NODE_ID.test(selectedNodeId)) requestPanel(selectedNodeId, investigationId, person);
    },
    [requestPanel],
  );

  const retry = useCallback(
    (source: string) => {
      const spec = retries.current.get(source);
      if (spec === undefined) return;
      retries.current.delete(source);
      // Try again clears that request's errors; a source's retry clears that source's notices.
      const cleared = (n: Notice) => n.retry === source || (n.event.type === "could_not_check" && n.event.source === source);
      setState((s) => ({ ...s, notices: s.notices.filter((n) => !cleared(n)) }));
      const { employers: picked, bill } = spec.body as { employers?: readonly string[]; bill?: string };
      // A bill map's Try again draws that bill again with no model call; it never sends the question down the model path.
      if (spec.kind === "first") return picked ? chooseEmployers(picked) : ask(live.current.question, bill);
      const { investigationId, nodeId, person, clients } = spec.body as { investigationId: string; nodeId: string; person: Person; clients?: number[] };
      if (spec.kind === "panel") return requestPanel(nodeId, investigationId, person, clients); // a client answer is resent with it
      void run(spec);
    },
    [ask, chooseEmployers, requestPanel, run],
  );

  /** The person's yes or no to a committee board's PAC question: the board is built again with it, from records, no model. */
  const answerPac = useCallback(
    (e: PacAnswerEvent) => {
      const { investigationId, person } = live.current;
      if (investigationId === null) return;
      const nodeId = `committee:${e.committeeCode}`;
      pacAnswers.current = { ...pacAnswers.current, [e.committeeCode]: e.answer };
      select(nodeId);
      requestPanel(nodeId, investigationId, person);
    },
    [requestPanel, select],
  );

  /** The person's answer to a board's lobbying client question (decision 067): the board is built again with those lda.gov client
   *  ids, from records, no model. The server keeps the first answer on the board, so it is sent once, not remembered here. */
  const answerClients = useCallback(
    (e: ClientAnswerEvent) => {
      const { investigationId, person } = live.current;
      if (investigationId === null) return;
      const nodeId = `committee:${e.committeeCode}`;
      select(nodeId);
      requestPanel(nodeId, investigationId, person, e.clients);
    },
    [requestPanel, select],
  );

  /** A bill card read again (its Try again, when lda.gov was too busy): the new card statement replaces the old under the same
   * name, written in code by /api/bills/card; no model call. Resolves to null when drawn, else what to say. A panel opened
   * meanwhile keeps its own card. */
  const refetchCard = useCallback(async (nodeId: string): Promise<string | null> => {
    const gen = panelGen.current;
    try {
      const res = await fetch("/api/bills/card", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nodeId }) });
      const data = (await res.json().catch(() => null)) as { statement?: string; kept?: string; error?: string } | null;
      if (res.ok && typeof data?.kept === "string") return data.kept; // the new read had no rows: the card and its bars stay (fix 4c)
      if (!res.ok || typeof data?.statement !== "string") return data?.error ?? "Could not check. The server did not answer just now. Try again in a moment.";
      const text = data.statement;
      if (gen === panelGen.current) setState((s) => applyEvent(s, { type: "statements", target: "panel", text, by: "app" }));
      return null;
    } catch {
      return "Could not check. The connection failed. Try again in a moment.";
    }
  }, []);

  /** Draws a saved investigation again, live: taps and panels go on from it (a reload, shares wave). No request is sent. */
  const resume = useCallback((investigationId: string, question: string, segments: readonly Segment[]) => {
    epoch.current += 1;
    controllers.current.forEach((c) => c.abort());
    retries.current.clear();
    drawing.current = noDrawing;
    const s = replay(segments);
    pacAnswers.current = s.pacAnswers; // the answers kept in the saved log
    live.current = { investigationId, person: s.person, selectedNodeId: s.selectedNodeId, question };
    setQuestion(question);
    setState({ ...s, investigationId });
  }, []);

  useEffect(() => {
    if (!restore) return;
    const id = new URLSearchParams(window.location.search).get("i");
    if (id === null) return;
    if (!UUID.test(id)) return showInAddress(null);
    let gone = false;
    const at = epoch.current; // a question asked meanwhile wins
    void (async () => {
      try {
        const res = await fetch(`/api/investigations/${id}`);
        if (gone) return;
        if (!res.ok) return showInAddress(null); // not this guest's, or not saved: start fresh
        const saved = (await res.json()) as { question: string; segments: Segment[] };
        if (!gone && epoch.current === at && saved.segments.length > 0) resume(id, saved.question, saved.segments);
      } catch {
        // offline: the empty workspace stays, and the address keeps the id for the next reload
      }
    })();
    return () => {
      gone = true;
    };
  }, [restore, resume]);

  return { ...state, question, ask, tap, setPerson, retry, refetchCard, answerPac, answerClients, chooseEmployers };
}
