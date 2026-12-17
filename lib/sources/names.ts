// What each source is called on screen (T30a, plain-language errors): the people's words first, the site after it, so
// "The Senate's lobbying database (lda.gov) didn't answer." A name the app does not know (one the model wrote) is shown as given.
const WORDS: Readonly<Record<string, string>> = {
  lda: "the Senate's lobbying database (lda.gov)",
  fec: "the FEC's campaign finance records (fec.gov)",
  congress: "Congress.gov",
  senate: "the Senate's vote records (senate.gov)",
  legislators: "the congress-legislators list of members",
};

export const sourceWords = (source: string): string => WORDS[source] ?? source;

/** The same, starting a sentence. */
export const SourceWords = (source: string): string => {
  const w = WORDS[source];
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : source; // a site name such as lda.gov keeps its own case
};
