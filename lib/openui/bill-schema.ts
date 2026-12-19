// The bill card's props (BillTimeline). Every value is written by the server from the bill's Congress.gov record and the
// lobbying filings that name it (lib/bill/card.ts); the component is never offered to the model, and a BillTimeline the model writes
// is dropped (lib/ask/leads.ts). A missing value is absent, never invented.
import { z } from "zod";
import { recordRef } from "./evidence-schema";

const CHAMBER = z.enum(["House", "Senate"]);
const dated = z.object({ date: z.string(), text: z.string() });

export const billMember = z.object({
  name: z.string(),
  party: z.string(),
  state: z.string(),
  district: z.number().int().optional(),
  /** The member's Biographical Directory id; the photo is looked up by it, never by name. */
  bioguideId: z.string().regex(/^[A-Z]\d{6}$/),
});

export const billCosponsor = billMember.extend({
  /** sponsorshipDate: the day they signed on. */
  date: z.string().optional(),
  original: z.boolean().optional(),
  /** sponsorshipWithdrawnDate. */
  withdrawn: z.string().optional(),
});

export const trackStep = z.object({
  key: z.enum(["introduced", "committee", "first", "second", "president", "law"]),
  chamber: CHAMBER.optional(),
  state: z.enum(["done", "here", "failed", "skipped", "ahead"]),
  date: z.string().optional(),
  action: z.string().optional(),
  latest: dated.optional(),
  reported: z.boolean().optional(),
  amended: z.boolean().optional(),
});

export const billTrackProps = z.object({
  kind: z.enum(["bill", "joint", "amendment", "concurrent", "simple"]),
  origin: CHAMBER,
  steps: z.array(trackStep).min(1),
  outcome: z.enum(["active", "law", "adopted", "vetoed", "failed", "ended"]),
  outcomeAction: dated.optional(),
  overrides: z.array(dated).optional(),
  law: z.string().optional(),
  privateLaw: z.boolean().optional(),
  endedOn: z.string().optional(),
});

export const billTimelineProps = z.object({
  bill: z.object({
    /** "S. 2455" */
    label: z.string(),
    congress: z.number().int(),
    title: z.string().optional(),
    /** The bill's page on Congress.gov. */
    url: z.string().url(),
    sourceRef: recordRef.optional(),
    /** When the app read the record. */
    fetchedAt: z.string().optional(),
  }),
  /** Congress.gov answered with the bill (ok), had no such bill (none), or did not answer (could_not_check). */
  status: z.enum(["ok", "none", "could_not_check"]),
  /** The latest CRS summary's first sentence or two, as plain text, with the version and date it describes. */
  summary: z.object({ text: z.string(), version: z.string(), date: z.string(), cut: z.boolean().optional() }).optional(),
  /** Why there is no summary: none published yet, or the summaries could not be read. */
  noSummary: z.enum(["none_yet", "not_read"]).optional(),
  sponsor: billMember.optional(),
  cosponsors: z.array(billCosponsor).optional(),
  track: billTrackProps.optional(),
  /**
   * Every lobbying form on record that names the bill in its Congress, counted by the quarter each covers; or, when the whole
   * set could not be read, why there are no bars. A page-capped list is never charted; one lda.gov was too busy to finish is
   * charted from what was read, with `busy` saying how much was not.
   */
  lobbying: z
    .union([
      z.object({
        quarters: z.array(z.object({ label: z.string(), count: z.number().int().min(0) })),
        /** Forms that name no quarter (registrations). */
        noQuarter: z.number().int().min(0),
        /** Every form counted: all that name the bill in its Congress. */
        counted: z.number().int().min(0),
        /** The phrases lda.gov was searched for: its search is by words, so the card says how the forms were found. */
        searched: z.array(z.string()),
        /** Of those, the forms the app already held from other searches, which the bill search did not return. */
        alsoHeld: z.number().int().min(1).optional(),
        /** lda.gov was too busy to answer every page: the bars count what was read, and say how much was not. */
        busy: z
          .object({
            read: z.number().int().min(0).optional(),
            of: z.number().int().min(0).optional(),
            /** How many searches read and of add up: the ones lda.gov stopped answering partway. */
            searches: z.number().int().min(1).optional(),
            unanswered: z.number().int().min(1).optional(),
            unchecked: z.number().int().min(1).optional(),
            /** Which of the bill's searches were read (Job C): every one in full, part, or none. */
            numbers: z.enum(["whole", "part", "none"]).optional(),
            title: z.enum(["whole", "part", "none"]).optional(),
            /** The first and last day the filings read were posted, as filed. */
            posted: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).optional(),
            /** The list was kept from an earlier read (lda.gov was busy, decision 036): when that read was, so the card says how long ago. */
            readAt: z.iso.datetime({ offset: true }).optional(),
            ceiling: z.literal(true).optional(), // read to the bill's ceiling of results, newest first (fix 4d)
          })
          .optional(),
      }),
      z.object({
        /** lda.gov did not answer, asked us to wait, had more than one search reads, the count ran past the card's wait, or it is running now (a first answer streams the card before the count lands). */
        notCounted: z.enum(["could_not_check", "bill_record", "no_bill", "rate_limited", "partial", "late", "counting"]),
        retryAfterSec: z.number().int().min(0).optional(),
      }),
    ])
    .optional(),
  /**
   * The member cards: one MemberProfile(...) per sponsor and co-sponsor (lib/openui/member-schema.ts), written by the server.
   * Typed loosely here because each is a component element; the card parses each against memberProfile before drawing it.
   */
  members: z.array(z.unknown()).optional(),
});

export type BillTimelineProps = z.infer<typeof billTimelineProps>;
export type BillMemberProps = z.infer<typeof billMember>;
export type BillCosponsorProps = z.infer<typeof billCosponsor>;
export type TrackProps = z.infer<typeof billTrackProps>;
export type TrackStepProps = z.infer<typeof trackStep>;
