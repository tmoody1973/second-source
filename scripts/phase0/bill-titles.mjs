import { congress } from './lib.mjs';
for (const [t, n] of JSON.parse(process.argv[2])) {
  const b = await congress(`bill/119/${t}/${n}`);
  const c = await congress(`bill/119/${t}/${n}/committees`);
  const bill = b.json?.bill;
  const comms = (c.json?.committees ?? []).map((x) => `${x.chamber}: ${x.name}`).join('; ');
  console.log(`${t.toUpperCase()} ${n} [${b.status}] ${bill?.title ?? '—'} | introduced ${bill?.introducedDate ?? '—'} | latest: ${bill?.latestAction?.text?.slice(0, 80) ?? '—'} | committees: ${comms || 'none'}`);
}
