// Does a fixed sort order make lda.gov paging return every filing exactly once?
import { ldaAll, save, callSummary } from './lib.mjs';
const { rows, pages, truncated } = await ldaAll('filings/?filing_year=2026&filing_specific_lobbying_issues=%22artificial+intelligence%22&page_size=25&ordering=dt_posted');
save('ai-filings-2026-ordered.json', rows);
console.log(`ordered: ${rows.length} unique over ${pages} pages${truncated ? ' (TRUNCATED)' : ''}`);
console.log(JSON.stringify(callSummary()));
