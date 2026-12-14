// Probe: what does an lda.gov client record and an LD-203 report look like?
import { mkdirSync, writeFileSync } from 'node:fs';
import { lda, redact, callSummary } from '../lib.mjs';

const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const out = {};
for (const id of [192569, 132779]) out[`client_${id}`] = (await lda(`clients/${id}/`)).json;
const ms = out.client_132779?.registrant?.id;
if (ms) out.ld203_ms = (await lda(`contributions/?registrant_id=${ms}&filing_year=2026&lobbyist_exclude=true&page_size=5`)).json;
writeFileSync(OUT + 'probe.json', redact(JSON.stringify(out, null, 2)));
console.log(JSON.stringify(callSummary()));
