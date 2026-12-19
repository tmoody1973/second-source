"use client";
// "How this was counted": closed by default. The rules as the builder wrote them, every employer spelling found, lobbying clients
// and last-name matches that were not counted, rows with no filing link, unread lobbyists, the count of lobbyists' gifts that
// matched no member, and the PAC cross-check (only once a person confirmed the PAC). Nothing here is added to a column.
import type { ReactNode } from "react";
import type { CommitteeBoardProps } from "@/lib/openui/committee-board-schema";
import { SourceChip } from "../SourceChip";
import { H3, MONO, NOTE, formatUsd } from "../style";
import { unchecked } from "./Cell";

type P = CommitteeBoardProps;
type D = P["details"];

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h4 className="m-0 font-sans text-[13px] font-semibold normal-case text-bone first-letter:uppercase">{title}</h4>
      {children}
    </div>
  );
}
const List = ({ items }: { items: readonly ReactNode[] }) => (
  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-bone">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
);

function Near({ near }: { near: D["near"] }) {
  if (near.length === 0) return null;
  return (
    <Part title="Matched only on a last name, not counted">
      <List items={near.map((n) => (
        <span key={n.ref} className="flex flex-col">
          <span>{`${n.name} · ${n.lobbyist} · `}<span className={MONO}>{formatUsd(n.amountUsd)}</span>{n.date ? ` · ${n.date}` : ""}</span>
          {n.why ? <span className={NOTE}>{n.why}</span> : null}
          <SourceChip sourceRef={n.ref} label={n.ref} />
        </span>
      ))} />
    </Part>
  );
}

function NoMember({ g, labels }: { g: D["giftsMatchingNoMember"]; labels: P["labels"] }) {
  return (
    <Part title="Lobbyists' gifts that matched no member of this committee">
      {g.kind === "checked" ? (
        <p className="m-0 text-[13px] text-bone"><span className={MONO}>{g.count}</span>{g.partial ? <span className={`ml-2 ${NOTE}`}>{labels.partial}</span> : null}{g.waiting ? <span className={`ml-2 ${NOTE}`}>{g.waiting}</span> : null}</p>
      ) : <p className="m-0 text-[13px] font-semibold text-bone">{unchecked(g.note, labels)}</p>}
    </Part>
  );
}

/** One member's receiving side, in the builder's state: a sum (marked partial when cut short), none, or could not check. */
function CrossCheckLine({ r, labels }: { r: NonNullable<D["pacCrossCheck"]>["rows"][number]; labels: P["labels"] }) {
  const x = r.result;
  if (x.kind === "could_not_check") return <span>{`${r.name}: ${unchecked(x.note, labels)}`}</span>;
  if (x.kind === "none") return <span>{`${r.name}: ${x.partial ? labels.partialNone : labels.none}`}</span>;
  return (
    <span>
      {`${r.name}: `}<span className={MONO}>{formatUsd(x.amountUsd)}</span>
      {x.partial ? <span className={`ml-2 ${NOTE}`}>{labels.partial}</span> : null}
    </span>
  );
}

function CrossCheck({ c, labels }: { c: D["pacCrossCheck"]; labels: P["labels"] }) {
  if (c === null) return null;
  return (
    <Part title={c.label}>
      <List items={c.rows.map((r) => <CrossCheckLine key={r.bioguideId} r={r} labels={labels} />)} />
    </Part>
  );
}

export function HowCounted({ p }: { p: P }) {
  const d = p.details;
  const column = (c: D["unlinked"][number]["column"]) => (c === "viaJoint" ? p.labels.viaJoint : c === "shared" ? p.shared.label : p.columns.find((x) => x.key === c)?.heading ?? c);
  return (
    <details className="border-t border-rule pt-4">
      <summary className={`${H3} min-h-11 cursor-pointer py-2`}>How this was counted</summary>
      <div className="flex flex-col gap-3 pt-1">
        <List items={d.howCounted} />
        <Part title="Employer as filed, with its row count">
          <List items={d.employersAsFiled.map((e) => <span key={e.employer}>{`${e.employer}: `}<span className={MONO}>{e.rows}</span></span>)} />
          {d.employersPartial ? <p>Partial: some employer reads failed or stopped early, so these counts leave rows out.</p> : null}
        </Part>
        {d.nearClients.length > 0 ? (
          <Part title="Lobbying clients with a similar name, not counted">
            <List items={d.nearClients.map((c) => `${c.name} (${c.id})`)} />
          </Part>
        ) : null}
        <Near near={d.near} />
        {d.unlinked.length > 0 ? (
          <Part title={p.labels.unlinked}>
            <List items={d.unlinked.map((u) => `${u.name} · ${column(u.column)}: ${u.count}`)} />
          </Part>
        ) : null}
        {d.unreadLobbyists.length > 0 ? (
          <Part title="Lobbyists whose reports could not be read">
            <List items={d.unreadLobbyists.map((u) => `${u.name} (${u.id})`)} />
          </Part>
        ) : null}
        <NoMember g={d.giftsMatchingNoMember} labels={p.labels} />
        <CrossCheck c={d.pacCrossCheck} labels={p.labels} />
      </div>
    </details>
  );
}
