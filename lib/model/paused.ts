// Fix 6c (2026-12-17): when AI Gateway will not take a live answer (no credit, or a key it refuses), the screen says live
// answers are paused and offers the saved examples, instead of the generic "could not be completed". A content refusal, a
// rate limit or a server error is not a pause: those keep their own wording.

/** The model was refused by the gateway itself; carries no key and no body. */
export class ModelPaused extends Error {
  constructor() {
    super("AI Gateway will not take a live answer just now (credit or key)");
    this.name = "ModelPaused";
  }
}

const PAUSED = /credit|insufficient|funds|billing|payment|quota|free tier|api key|unauthori[sz]ed|authenticat|forbidden|\b40[123]\b/i;

/** True when a gateway or eve error text says the gateway refused the call for credit or the key. */
export const refusesLive = (text: string): boolean => PAUSED.test(text);
