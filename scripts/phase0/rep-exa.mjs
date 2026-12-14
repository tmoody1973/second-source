// Exa web search (web results only: never a solid line). Usage: node rep-exa.mjs <outName> "<query>" ["<query>" ...]
import { getJson, save, callSummary, env } from './lib.mjs';
const [outName, ...queries] = process.argv.slice(2);
const results = [];
for (const query of queries) {
  const r = await getJson('https://api.exa.ai/search', { method: 'POST', label: 'exa', headers: { 'x-api-key': env.EXA_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ query, numResults: 8, type: 'auto', category: 'news', startPublishedDate: '2026-01-01T00:00:00.000Z', contents: { text: { maxCharacters: 1500 } } }) });
  results.push({ query, status: r.status, ms: r.ms, results: (r.json?.results || []).map((x) => ({ title: x.title, url: x.url, publishedDate: x.publishedDate, author: x.author, text: x.text })) });
  if (!r.ok) console.log('error', r.status, r.text);
}
save(`${outName}.json`, { kind: 'web results (Exa), not records', results, calls: callSummary() });
for (const q of results) { console.log(`\n## ${q.query} (${q.status}, ${q.ms} ms)`); for (const x of q.results) console.log(`- ${x.publishedDate?.slice(0, 10)} ${x.title} ${x.url}`); }
