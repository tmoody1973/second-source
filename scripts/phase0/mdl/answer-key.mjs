// Throwaway Phase 0 (mdl), decision 002: run the real Latent Trace Python (unchanged) as the answer key.
// Run: node --env-file=../../../.env.local answer-key.mjs   (LDA_API_KEY reaches Python through the environment only)
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { redact } from '../lib.mjs';

const TOOLKIT = '/private/tmp/claude-502/s/303447057403/scratchpad/repos/toolkit';
const OUT = new URL('../out/answer-key/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const JOB = OUT + 'filings_2026_quoted_ai';
// python3 -I: isolated mode (no cwd or PYTHON* env on sys.path); the toolkit is put on sys.path explicitly.
const py = (mod, args) => ['-I', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(TOOLKIT)}); from ${mod} import main; sys.exit(main(${JSON.stringify(args)}))`];
const steps = [
  ['run_lda', py('wt.sources.lda.run_lda', ['--filings', '--f', 'filing_year=2026', '--f', 'filing_specific_lobbying_issues="artificial intelligence"',
    '--page-size', '25', '--max-pages', '200', '--outdir', OUT, '--job', 'filings_2026_quoted_ai'])],
  ['lda_hunts', py('wt.sources.lda.lda_hunts', ['--filings', `${JOB}/filings.csv`, '--activities', `${JOB}/activities.csv`,
    '--foreign', `${JOB}/foreign_and_affiliated.csv`, '--out', `${OUT}hunts_2026_quoted_ai`])],
];
const log = [];
for (const [name, args] of steps) {
  const t0 = Date.now();
  const r = spawnSync('python3', args, { cwd: OUT, env: process.env, encoding: 'utf8', maxBuffer: 1 << 26 });
  const entry = { step: name, command: `python3 ${args.map((a) => (/\s|"/.test(a) ? `'${a}'` : a)).join(' ')}`, exit: r.status, seconds: (Date.now() - t0) / 1000, stdout: redact(r.stdout), stderr: redact(r.stderr).slice(-3000) };
  log.push(entry);
  console.log(name, 'exit', r.status, entry.seconds + 's\n' + entry.stdout + entry.stderr.slice(-1500));
  if (r.status !== 0) break;
}
writeFileSync(OUT + 'run-log.json', JSON.stringify(log, null, 2));
