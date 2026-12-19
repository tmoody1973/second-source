// The member cards behind a bill card: the sponsor and every co-sponsor, as the bill's Congress.gov record names them, each
// joined to the congress-legislators snapshot on bioguide id alone (rule 3). Pure. A seat on a committee the bill was
// referred to carries the referral day from the bill record: two records and a date, never a reason.
import type { CommitteeSeat, MemberProfileProps } from "@/lib/openui/member-schema";
import { billNumberLabel } from "@/lib/plain/summary";
import type { BillMember, CongressBill } from "@/lib/sources/congress";
import { committeeName, ROSTER_AS_OF, type Roster, type RosterEntry } from "./roster";

const BIOGUIDE = /^[A-Z]\d{6}$/;
const NAME = /^(\S+)\s+([^,]+),\s*([^[]+?)\s*\[/; // "Sen. Coons, Christopher A. [D-DE]"

/** "Sen. Christopher A. Coons", and "Coons": the record's own name, in reading order. */
function names(m: BillMember): { name: string; last?: string } {
  const f = NAME.exec(m.fullName);
  if (f) return { name: `${f[1]} ${f[3]} ${f[2]}`, last: m.lastName ?? f[2] };
  const name = [m.firstName, m.middleName, m.lastName].filter(Boolean).join(" ") || m.fullName;
  return { name, ...(m.lastName ? { last: m.lastName } : {}) };
}

// The chamber as of the bill comes from the record's own title (review I6): a 118th Congress House bill's sponsor who
// is a senator now is "Rep." on that record. The snapshot's chamber is today's, and shows only as "now" when it differs.
const recordChamber = (m: BillMember): MemberProfileProps["chamber"] =>
  /^Sen\./.test(m.fullName) ? "Senate" : /^(Rep|Del|Resident)\b/.test(m.fullName) ? "House" : undefined;
const rosterChamber = (r: RosterEntry | null): MemberProfileProps["chamber"] => (r?.chamber === "sen" ? "Senate" : r?.chamber === "rep" ? "House" : undefined);

// Each handle must fit its service's pattern before it becomes a link; anything else is left off, never repaired.
const HANDLE: Readonly<Record<string, RegExp>> = {
  twitter: /^[A-Za-z0-9_]{1,15}$/,
  bluesky: /^[A-Za-z0-9.-]{3,253}$/,
  facebook: /^[A-Za-z0-9.-]{1,100}$/,
  instagram: /^[A-Za-z0-9._]{1,30}$/,
  youtube_id: /^UC[A-Za-z0-9_-]{22}$/,
  youtube: /^[A-Za-z0-9._-]{1,100}$/,
  mastodon: /^@[A-Za-z0-9_]{1,30}@[A-Za-z0-9.-]{3,253}$/,
};

function accounts(social: RosterEntry["social"]): NonNullable<MemberProfileProps["roster"]>["accounts"] {
  const ok = (k: string) => (typeof social[k] === "string" && HANDLE[k]!.test(social[k]!) ? social[k]! : null);
  const out: NonNullable<MemberProfileProps["roster"]>["accounts"] = [];
  const x = ok("twitter");
  if (x) out.push({ service: "x", handle: x, url: `https://x.com/${x}` });
  const bs = ok("bluesky");
  if (bs) out.push({ service: "bluesky", handle: bs, url: `https://bsky.app/profile/${bs}` });
  const fb = ok("facebook");
  if (fb) out.push({ service: "facebook", handle: fb, url: `https://www.facebook.com/${fb}` });
  const ig = ok("instagram");
  if (ig) out.push({ service: "instagram", handle: ig, url: `https://www.instagram.com/${ig}` });
  const yid = ok("youtube_id");
  const yu = ok("youtube");
  if (yid || yu) out.push({ service: "youtube", handle: yu ?? yid!, url: yid ? `https://www.youtube.com/channel/${yid}` : `https://www.youtube.com/user/${yu}` });
  const md = ok("mastodon");
  if (md) {
    const [, user, host] = md.split("@");
    out.push({ service: "mastodon", handle: md, url: `https://${host}/@${user}` });
  }
  return out;
}

/** Congress.gov's systemCode (ssju00, ssju22) as the snapshot's thomas code (SSJU, SSJU22). */
const thomas = (systemCode: string): string => systemCode.toUpperCase().replace(/^([A-Z]{4})00$/, "$1");

/** Each committee code the bill was referred to, with the first referral day. */
function referrals(b: CongressBill): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const c of b.committees) {
    const day = c.activities
      .filter((a) => /^referred to$/i.test(a.name))
      .map((a) => a.date.slice(0, 10))
      .sort()[0];
    if (day) out.set(thomas(c.systemCode), day);
  }
  return out;
}

const subName = (n: string): string => (/subcommittee|task force/i.test(n) ? n : `Subcommittee on ${n}`);

function committees(r: RosterEntry, referred: ReadonlyMap<string, string>): NonNullable<MemberProfileProps["roster"]>["committees"] {
  const seat = (code: string, title: string | undefined, name: string): CommitteeSeat => ({ code, name, ...(title ? { title } : {}), ...(referred.has(code) ? { referred: referred.get(code)! } : {}) });
  const full: (CommitteeSeat & { subcommittees: CommitteeSeat[] })[] = [];
  for (const [code, title] of r.committees) {
    const name = committeeName(code);
    if (name && code.length === 4) full.push({ ...seat(code, title, name), subcommittees: [] });
  }
  for (const [code, title] of r.committees) {
    const name = committeeName(code);
    if (!name || code.length === 4) continue;
    const parent = full.find((c) => c.code === code.slice(0, 4));
    if (parent) parent.subcommittees.push(seat(code, title, subName(name)));
    else full.push({ ...seat(code, title, `${committeeName(code.slice(0, 4)) ?? code.slice(0, 4)}, ${subName(name)}`), subcommittees: [] });
  }
  const hit = (c: (typeof full)[number]) => Boolean(c.referred) || c.subcommittees.some((s) => s.referred);
  return [...full.filter(hit), ...full.filter((c) => !hit(c))];
}

function profile(m: BillMember, role: MemberProfileProps["role"], b: CongressBill, roster: Roster, referred: ReadonlyMap<string, string>): MemberProfileProps | null {
  if (!BIOGUIDE.test(m.bioguideId ?? "")) return null;
  const r = roster(m.bioguideId);
  const n = names(m);
  const now = rosterChamber(r);
  const chamber = recordChamber(m) ?? now;
  return {
    bioguideId: m.bioguideId,
    name: n.name,
    ...(n.last ? { lastName: n.last } : {}),
    party: m.party,
    state: m.state,
    ...(typeof m.district === "number" && m.district > 0 ? { district: m.district } : {}),
    ...(chamber ? { chamber } : {}),
    ...(now && chamber && now !== chamber ? { chamberNow: now } : {}),
    role,
    bill: { label: billNumberLabel(b.type, String(b.number)), congress: b.congress, node: `bill:${b.type.toLowerCase()}${b.number}-${b.congress}` },
    ...(r ? { roster: { asOf: ROSTER_AS_OF, ...(r.website ? { website: r.website } : {}), accounts: accounts(r.social), committees: committees(r, referred) } } : {}),
  };
}

const day = (s: string | undefined): string | undefined => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined);

/** The sponsor first, then each co-sponsor in the record's order. A member with no valid bioguide id gets no card. */
export function memberProfiles(b: CongressBill, roster: Roster): MemberProfileProps[] {
  const referred = referrals(b);
  const sponsor = b.sponsors[0];
  const introduced = day(b.introducedDate);
  const lead = sponsor ? profile(sponsor, { kind: "sponsor", ...(introduced ? { date: introduced } : {}) }, b, roster, referred) : null;
  const rest = b.cosponsors.flatMap((c) => {
    const date = day(c.sponsorshipDate);
    const withdrawn = day(c.sponsorshipWithdrawnDate);
    const role = { kind: "cosponsor" as const, ...(date ? { date } : {}), ...(typeof c.isOriginalCosponsor === "boolean" ? { original: c.isOriginalCosponsor } : {}), ...(withdrawn ? { withdrawn } : {}) };
    const p = profile(c, role, b, roster, referred);
    return p ? [p] : [];
  });
  return [...(lead ? [lead] : []), ...rest];
}
