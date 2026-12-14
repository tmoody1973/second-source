// B1: who started lobbying on AI this year? New registrations (RR) with the quoted phrase, de-duplicated.
import { lda, ldaAll, save, callSummary, calls } from './lib.mjs';
const q = 'filing_year=2026&filing_specific_lobbying_issues=%22artificial+intelligence%22&page_size=25&ordering=dt_posted';
const unfiltered = await lda(`filings/?${q}`);           // count check: filter must change the count
const first = await lda(`filings/?${q}&filing_type=RR`);
const { rows, pages, truncated } = await ldaAll(`filings/?${q}&filing_type=RR`);
const nonRR = rows.filter((r) => r.filing_type !== 'RR').length;
const list = rows.map((r) => ({
  filing_uuid: r.filing_uuid, filing_type: r.filing_type, dt_posted: r.dt_posted,
  client: r.client?.name, client_id: r.client?.id, registrant: r.registrant?.name, registrant_id: r.registrant?.id,
  effective_date: r.client?.effective_date, filing_document_url: r.filing_document_url,
}));
const uniqClients = new Set(list.map((x) => x.client_id));
const selfFiled = list.filter((x) => x.client?.toUpperCase() === x.registrant?.toUpperCase()).length;
save('rep-b1-rr-filings.json', rows);
save('rep-b1-list.json', list);
const summary = {
  apiCountUnfiltered: unfiltered.json.count, apiCountRR: first.json.count, rowsFetched: pages * 25, pages, truncated,
  uniqueFilings: rows.length, uniqueClients: uniqClients.size, nonRRRows: nonRR, selfFiledRegistrations: selfFiled,
  calls: callSummary(), slowest: calls.reduce((a, c) => (c.ms > a.ms ? c : a), { ms: 0 }),
};
save('rep-b1-summary.json', summary);
console.log(JSON.stringify(summary, null, 1));
console.log(list.slice(0, 3));
