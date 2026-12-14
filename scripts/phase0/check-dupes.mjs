// Are repeated filings on the same page (one row per matching activity) or across pages (paging drift)?
import { lda } from './lib.mjs';
const base = 'filings/?filing_year=2026&filing_specific_lobbying_issues=%22artificial+intelligence%22&page_size=25&ordering=dt_posted';
const firstPage = new Map(); let rows = 0, samePage = 0, crossPage = 0;
for (let p = 1; p <= 12; p++) {
  const r = await lda(`${base}&page=${p}`);
  const onPage = new Set();
  for (const f of r.json.results) {
    rows++;
    if (onPage.has(f.filing_uuid)) samePage++;
    else if (firstPage.has(f.filing_uuid)) crossPage++;
    onPage.add(f.filing_uuid); if (!firstPage.has(f.filing_uuid)) firstPage.set(f.filing_uuid, p);
  }
  await new Promise((s) => setTimeout(s, 520));
}
// For one repeated filing, how many of its activities mention the phrase?
console.log({ rows, unique: firstPage.size, repeatsOnSamePage: samePage, repeatsOnLaterPage: crossPage });
