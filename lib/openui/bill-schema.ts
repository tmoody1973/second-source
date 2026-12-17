// The bill card's props (BillTimeline). Every value is written by the server from the bill's Congress.gov record and the
// panel's lobbying rows (lib/bill/card.ts); the component is never offered to the model, and a BillTimeline the model writes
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
});

export const billTrackProps = z.object({
  kind: z.enum(["bill", "joint", "amendment", "concurrent", "simple"]),
  origin: CHAMBER,
  steps: z.array(trackStep).min(1),
  outcome: z.enum(["active", "law", "adopted", "vetoed", "failed", "ended"]),
  outcomeAction: dated.optional(),
  override: dated.optional(),
  law: z.string().optional(),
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
  /** Lobbying forms in this panel that name the bill, counted by the quarter each covers. */
  lobbying: z
    .object({
      quarters: z.array(z.object({ label: z.string(), count: z.number().int().min(0) })),
      /** Forms that name no quarter (registrations). */
      noQuarter: z.number().int().min(0),
      /** Forms counted: the panel's rows. */
      counted: z.number().int().min(0),
      /** Forms on record, when only the most recent were read. */
      total: z.number().int().optional(),
    })
    .optional(),
});

export type BillTimelineProps = z.infer<typeof billTimelineProps>;
export type BillMemberProps = z.infer<typeof billMember>;
export type BillCosponsorProps = z.infer<typeof billCosponsor>;
export type TrackProps = z.infer<typeof billTrackProps>;
export type TrackStepProps = z.infer<typeof trackStep>;
