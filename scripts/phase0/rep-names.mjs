// Shared name cleaning for rep scripts. ponytail: crude rules, enough to measure how often a name join is ambiguous.
export function underlyingClient(raw) {
  const s = raw.toUpperCase();
  const m = s.match(/(?:\*?ON BEHALF OF|\bO\.?B\.?O\.?)\s+(.+)$/);
  return (m ? m[1] : s).replace(/\)$/, '').trim();
}
const SUFFIX = /\b(INC|LLC|L L C|LTD|LIMITED|CORPORATION|CORP|CO|COMPANY|PBC|LP|L P|PLLC|PLC|LLP|L3C)\b/g;
export function clean(raw) {
  let s = underlyingClient(raw);
  s = s.replace(/\(.*?\)/g, ' ').replace(/\bD\/B\/A\b.*$/, ' ');
  s = s.replace(/[.,*]/g, ' ').replace(/^THE\s+/, '').replace(SUFFIX, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
export const norm = (s) => String(s || '').toUpperCase().replace(/[.,*()'"]/g, ' ').replace(/\s+/g, ' ').trim();
export const containsPhrase = (hay, needle) => (` ${norm(hay)} `).includes(` ${norm(needle)} `);
