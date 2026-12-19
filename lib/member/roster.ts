// The bundled congress-legislators snapshot (CC0 1.0, github.com/unitedstates/congress-legislators), trimmed by
// scripts/legislators-roster.mjs to what the member card shows. Looked up by bioguide id only, never by name.
// Server-only: imported by the panel session and the web tools, never by a client component.
import data from "./roster.json";

export type RosterEntry = {
  readonly chamber: "sen" | "rep" | string;
  readonly website?: string;
  /** Handles as the snapshot holds them: twitter, bluesky, facebook, instagram, youtube, youtube_id, mastodon. */
  readonly social: Readonly<Record<string, string>>;
  /** [thomas code, title?] in the snapshot's order. */
  readonly committees: readonly (readonly [string, string?])[];
};
export type Roster = (bioguideId: string) => RosterEntry | null;

type Data = { readonly asOf: string; readonly committees: Readonly<Record<string, string>>; readonly members: Readonly<Record<string, RosterEntry>> };
const DATA = data as unknown as Data;

export const ROSTER_AS_OF = DATA.asOf;
export const rosterEntry: Roster = (id) => (Object.hasOwn(DATA.members, id) ? DATA.members[id]! : null);
export const committeeName = (code: string): string | null => (Object.hasOwn(DATA.committees, code) ? DATA.committees[code]! : null);
/** Every committee code the snapshot names (thomas codes, "SSBK"). */
export const committeeCodes = (): string[] => Object.keys(DATA.committees);

/** The members the snapshot lists on one committee (thomas code, "SSBK"), each with the title the snapshot gives, if any. Seats
 *  as of ROSTER_AS_OF: not a record of who attended or spoke at any hearing. */
export const committeeMembers = (code: string): { bioguide: string; title: string | null }[] =>
  Object.entries(DATA.members).flatMap(([bioguide, m]) => {
    const seat = m.committees.find(([c]) => c === code);
    return seat ? [{ bioguide, title: seat[1] ?? null }] : [];
  });
