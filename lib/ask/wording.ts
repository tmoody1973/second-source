// Rule 4 in what the model writes: records and dates only. A heading once said "Organizations that lobbied for themselves" for
// in-house filers; "lobbied for" is the wording the rule rules out, so it is written "in-house" before it reaches the screen.
// ponytail: only this phrase is rewritten; "lobbied for <a bill>" is left to the prompt, since "a firm lobbying for its client"
// is a plain fact and a blind swap would change what it says.
const SELF = /\b(lobbied|lobbying|lobbies|lobby) (?:for|on behalf of) (?:themselves|itself|himself|herself)\b/gi;

export const recordsOnly = (text: string): string => text.replace(SELF, "$1 in-house");
