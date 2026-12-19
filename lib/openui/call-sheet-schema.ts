// CallSheet props (the way evidence-schema.ts does for evidence). A phone number is valid only with the record behind it.
import { z } from "zod";
import { recordRef } from "./evidence-schema";

export const callFact = z.object({ text: z.string().describe("A fact the record shows, in records-and-dates wording"), sourceRef: recordRef });
export const callContact = z.object({
  name: z.string(),
  role: z.string().describe("The role the filing gives this contact, such as registrant or client"),
  facts: z.array(callFact).describe("What the records show about them. A contact with no fact is not shown"),
  phone: z.string().optional(),
  phoneSourceRef: recordRef.optional().describe("The record that carries the phone number; without it the number is not shown"),
});
export const callSheetProps = z.object({ contacts: z.array(callContact) });
export type CallSheetProps = z.infer<typeof callSheetProps>;
