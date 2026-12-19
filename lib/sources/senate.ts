import type { GetJsonOpts } from "./http";
import type { SourceResult } from "./result";

export type SenateMemberVote = {
  lisId: string;
  name: string;
  party: string;
  state: string;
  position: string; // "Yea" | "Nay" | "Not Voting" | "Present"
};

export type SenateVote = {
  congress: number;
  session: number;
  voteNumber: number;
  date: string;
  question: string;
  result: string;
  yeas: number;
  nays: number;
  members: readonly SenateMemberVote[];
  url: string;
};

// senate.gov can refuse non-browser user agents; Phase 0 fetched it with this header.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const TIMEOUT_MS = 20_000;

const tag = (xml: string, name: string): string => {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  return m ? decode(m[1]).trim() : "";
};
/** A required numeric tag: absent or non-numeric throws, so the caller reports could_not_check instead of a 0. */
const num = (xml: string, name: string): number => {
  const v = tag(xml, name);
  if (v === "" || !Number.isFinite(Number(v))) throw new Error(`missing <${name}>`);
  return Number(v);
};
const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export const voteUrl = (congress: number, session: number, vote: number): string =>
  `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${congress}${session}/vote_${congress}_${session}_${String(vote).padStart(5, "0")}.xml`;

/** Parses a senate.gov roll-call XML document. The format is flat, so a regex per tag is enough. Throws on a document that is not one. */
export function parseVote(xml: string): SenateVote {
  if (!xml.includes("<roll_call_vote>")) throw new Error("not a roll_call_vote document");
  const members = [...xml.matchAll(/<member>([\s\S]*?)<\/member>/g)].map((m) => ({
    lisId: tag(m[1], "lis_member_id"),
    name: tag(m[1], "member_full"),
    party: tag(m[1], "party"),
    state: tag(m[1], "state"),
    position: tag(m[1], "vote_cast"),
  }));
  const at = xml.indexOf("<count>");
  if (at < 0) throw new Error("missing <count>");
  const count = xml.slice(at);
  return {
    congress: num(xml, "congress"),
    session: num(xml, "session"),
    voteNumber: num(xml, "vote_number"),
    date: tag(xml, "vote_date"),
    question: tag(xml, "question"),
    result: tag(xml, "vote_result"),
    yeas: num(count, "yeas"),
    nays: num(count, "nays"),
    members,
    url: "",
  };
}

export async function getVote(
  congress: number, session: number, vote: number,
  opts: Pick<GetJsonOpts, "fetchImpl" | "timeoutMs"> = {},
): Promise<SourceResult<SenateVote>> {
  for (const n of [congress, session, vote]) if (!Number.isInteger(n) || n < 1) throw new RangeError("congress, session and vote must be positive integers");
  const url = voteUrl(congress, session, vote);
  const { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = opts;
  const fail = (reason: "timeout" | "server_error" | "bad_request", httpStatus?: number) =>
    ({ status: "could_not_check", source: "senate", reason, ...(httpStatus ? { httpStatus } : {}) }) as const;
  let res: Response;
  try {
    res = await fetchImpl(url, { headers: { "User-Agent": UA, Accept: "application/xml" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    return fail(e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "timeout" : "server_error");
  }
  const fetchedAt = new Date().toISOString();
  if (res.status === 404) return { status: "none", fetchedAt };
  if (res.status === 429) return { status: "could_not_check", source: "senate", reason: "rate_limited", httpStatus: 429 };
  if (res.status >= 500) return fail("server_error", res.status);
  if (!res.ok) return fail("bad_request", res.status);
  try {
    const v = { ...parseVote(await res.text()), url };
    if (v.members.length === 0) return fail("server_error", res.status);
    return { status: "ok", rows: [v], fetchedAt };
  } catch {
    return fail("server_error", res.status);
  }
}
