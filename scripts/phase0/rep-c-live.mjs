// C1 gap check: Q3 2026 filings naming S. 1367 from a live search, not limited to the "artificial intelligence" phrase.
import { readFileSync } from 'node:fs';
import { lda, ldaAll, save, callSummary, OUT } from './lib.mjs';
const q = 'filing_year=2026&filing_period=third_quarter&filing_specific_lobbying_issues=%221367%22&page_size=25&ordering=dt_posted';
const first = await lda(`filings/?${q}`);
const { rows, pages } = await ldaAll(`filings/?${q}`);
const RE = /\bS\.?\s?1367\b/i;
const named = rows.filter((f) => f.lobbying_activities.some((a) => RE.test(a.description || '')));
const ai = new Set(JSON.parse(readFileSync(OUT + 'ai-filings-2026-ordered.json')).map((f) => f.filing_uuid));
const notInAi = named.filter((f) => !ai.has(f.filing_uuid));
const amt = (f) => Number(f.expenses ?? f.income ?? 0);
const s = { apiCount: first.json?.count, unique: rows.length, pages, namingS1367: named.length, namingS1367NotInAiSet: notInAi.length,
  topNotInAi: notInAi.sort((a, b) => amt(b) - amt(a)).slice(0, 8).map((f) => ({ client: f.client.name, registrant: f.registrant.name, type: f.filing_type, amount: amt(f), field: f.expenses != null ? 'expenses' : 'income', filing_uuid: f.filing_uuid })),
  calls: callSummary() };
save('rep-c-live-1367-q3.json', { summary: s, rows });
console.log(JSON.stringify(s, null, 1));
