// The member card's props (MemberProfile): a sponsor or co-sponsor of the bill on the card, as the bill's Congress.gov record
// names them, with what github.com/unitedstates/congress-legislators holds for that bioguide id (lib/member/card.ts). The
// server writes every value; the model never writes a MemberProfile (lib/ask/leads.ts drops one). A value the snapshot does
// not hold is absent, never guessed; `roster` is absent when the snapshot has no member with that id.
import { z } from "zod";
import { BILL_TYPES } from "@/lib/sources/lda";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const SERVICES = ["x", "bluesky", "facebook", "instagram", "youtube", "mastodon"] as const;

const committeeSeat = z.object({
  /** The committee's thomas id (SSJU), or a subcommittee's (SSJU22). */
  code: z.string().regex(/^[A-Z]{4}\d{0,2}$/),
  name: z.string(),
  /** As the snapshot gives it: Chair, Ranking Member, Ex Officio, ... */
  title: z.string().optional(),
  /** The day the bill's Congress.gov record says it was referred to this committee. */
  referred: day.optional(),
});

export const memberProfile = z.object({
  /** The join key: the member's Biographical Directory id, from the bill record. Never a name. */
  bioguideId: z.string().regex(/^[A-Z]\d{6}$/),
  /** "Sen. Christopher A. Coons", as the bill record files it. */
  name: z.string(),
  lastName: z.string().optional(),
  party: z.string(),
  state: z.string(),
  district: z.number().int().optional(),
  chamber: z.enum(["Senate", "House"]).optional(),
  /** What this member did on the bill, from its Congress.gov record. */
  role: z.object({ kind: z.enum(["sponsor", "cosponsor"]), date: day.optional(), original: z.boolean().optional(), withdrawn: day.optional() }),
  /** The bill this card was opened from; `node` is its box on the map (bill:s1367-119), what the web search is asked about. */
  bill: z.object({ label: z.string(), congress: z.number().int(), node: z.string().regex(new RegExp(`^bill:(${BILL_TYPES.join("|")})\\d+-\\d+$`)) }),
  roster: z
    .object({
      /** The day the snapshot was taken. */
      asOf: day,
      website: z.string().url().optional(),
      accounts: z.array(z.object({ service: z.enum(SERVICES), handle: z.string(), url: z.string().url() })),
      committees: z.array(committeeSeat.extend({ subcommittees: z.array(committeeSeat) })),
    })
    .optional(),
  /** The chamber the snapshot has the member in today, only when it is not the record's. Last, so saved cards still read. */
  chamberNow: z.enum(["Senate", "House"]).optional(),
});

export type MemberProfileProps = z.infer<typeof memberProfile>;
export type CommitteeSeat = z.infer<typeof committeeSeat>;
