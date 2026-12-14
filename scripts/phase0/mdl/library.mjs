// Throwaway Phase 0 (mdl): a small OpenUI library approximating docs/COMPONENTS.md,
// a fixed record cache of real lda.gov filings, and the prompts built by OpenUI's own generator.
import { readFileSync } from 'node:fs';
import { createLibrary, defineComponent, generateSystemPrompt, createParser } from '@openuidev/lang-core';
import { z } from 'zod/v4';

process.env.DO_NOT_TRACK = '1';
const OUT = new URL('../out/', import.meta.url).pathname;

// ponytail: component: null, these are prompt/parse definitions only; no React renderers needed for the test.
const c = (name, description, props) => defineComponent({ name, description, props: z.object(props), component: null });

const MapNode = c('MapNode', 'One node on the map: an organization, lobbying firm, lobbyist, member, committee, bill or lead. recordId is the filing_uuid of a record in the cache that shows this entity.', {
  id: z.string(), kind: z.enum(['organization', 'lobbying_firm', 'lobbyist', 'member', 'committee', 'bill', 'lead']), label: z.string(), recordId: z.string().optional(),
});
const MapLink = c('MapLink', 'One connection between two nodes. recordId must be the filing_uuid of the cached filing that shows this connection. solid=true only for a filed record; anything inferred is solid=false.', {
  from: z.string(), to: z.string(), recordId: z.string(), solid: z.boolean(), relationship: z.string().optional(),
});
const MapCanvas = c('MapCanvas', 'The investigation map. At most 12 new nodes per reply.', { nodes: z.array(MapNode.ref), links: z.array(MapLink.ref) });
const LeadCard = c('LeadCard', 'One lead in plain words. It opens with what could rule it out (pair it with CheckSteps). Never states motive.', {
  leadId: z.string(), headline: z.string(), patternName: z.string(), status: z.enum(['open', 'holds', 'dropped']), evidenceRefs: z.array(z.string()),
});
const CheckStep = c('CheckStep', 'One ordinary explanation that could rule a lead out.', {
  id: z.string(), question: z.string(), state: z.enum(['not_run', 'rules_it_out', 'does_not_rule_it_out', 'needs_you']),
});
const CheckSteps = c('CheckSteps', 'The kill checks for a lead, in order.', { leadId: z.string(), steps: z.array(CheckStep.ref) });
const FilingPart = c('FilingPart', 'One labelled part of a filing.', { label: z.string(), value: z.string(), explain: z.string().optional() });
const FilingCard = c('FilingCard', 'One filing broken into labelled parts. recordId is its filing_uuid.', { recordId: z.string(), title: z.string(), parts: z.array(FilingPart.ref) });
const Explainer = c('Explainer', 'A plain-language note on a term or step (student mode).', { term: z.string(), text: z.string() });
const WatchForm = c('WatchForm', 'Sets up a recurring alert for new filings, already filled in from the request.', {
  subject: z.string(), recordKind: z.enum(['lobbying_filings', 'fec_receipts', 'bill_actions']), cadence: z.enum(['daily', 'weekly']), clientId: z.number().optional(),
});
const NoRecords = c('NoRecords', 'Says "no records found" for a subject and source. Use it instead of drawing anything when the records have nothing.', { subject: z.string(), source: z.string() });
const TextBlock = c('TextBlock', 'A short plain sentence of records-and-dates text.', { text: z.string() });
const PanelChild = z.union([LeadCard.ref, CheckSteps.ref, FilingCard.ref, Explainer.ref, WatchForm.ref, NoRecords.ref, TextBlock.ref]);
const Panel = c('Panel', 'The side panel, composed for the person and what was tapped.', { title: z.string(), children: z.array(PanelChild) });
const Stack = c('Stack', 'Root: the map and the side panel.', { children: z.array(z.union([MapCanvas.ref, Panel.ref])) });

export const library = createLibrary({
  root: 'Stack',
  components: [Stack, MapCanvas, MapNode, MapLink, Panel, LeadCard, CheckSteps, CheckStep, FilingCard, FilingPart, Explainer, WatchForm, NoRecords, TextBlock],
  componentGroups: [
    { name: 'Map', components: ['MapCanvas', 'MapNode', 'MapLink'], notes: ['- Every MapLink names the filing_uuid of a cached record. Never write a recordId that is not in the records given.'] },
    { name: 'Panel', components: ['Panel', 'LeadCard', 'CheckSteps', 'CheckStep', 'FilingCard', 'FilingPart', 'Explainer', 'WatchForm', 'NoRecords', 'TextBlock'] },
  ],
});
export const spec = { ...library.toSpec(), schema: library.toJSONSchema() }; // what `openui generate --spec` writes

const rules = [
  'You are Second Source, a map of public money-in-politics records. Output only OpenUI Lang, no prose.',
  'A solid MapLink is exactly one filed record: its recordId must be a filing_uuid from the records in the user message.',
  'Never invent a record, name, amount, date or ID. If the records hold nothing for the subject, use NoRecords and draw no links.',
  'Records and dates only: say "lobbied on", never "for" or "against", and never state or imply motive, intent or wrongdoing.',
  'Names never merge on a name match alone; only a shared identifier (client id, registrant id) makes two records one node.',
  'Every LeadCard is paired with CheckSteps listing what could rule it out; new leads start as status "open".',
  'Compose the Panel for the person named in the request (reporter: leads, checks, filing cards; student: explainers and labelled filing cards).',
];
export const promptFor = (editMode = false) => generateSystemPrompt({ library: spec, promptOptions: { preamble: rules[0], additionalRules: rules.slice(1), editMode } });

// The fixed record cache: 15 real 2026 filings from the saved lda.gov pull.
const all = JSON.parse(readFileSync(OUT + 'ai-filings-2026-ordered.json', 'utf8'));
const pick = (pred, n) => all.filter(pred).slice(0, n);
const rr = (reg) => (x) => x.filing_type === 'RR' && x.registrant.name.startsWith(reg);
const chosen = [
  ...pick(rr('DLA PIPER'), 4), ...pick(rr('INVARIANT'), 4), ...pick(rr('BGR GOVERNMENT'), 3),
  ...pick((x) => x.client.name === 'CHARACTER.AI', 4),
];
const ai = (s) => /artificial intelligence/i.test(s ?? '');
export const cache = chosen.map((x) => ({
  filing_uuid: x.filing_uuid, filing_type: x.filing_type_display, period: x.filing_period_display, year: x.filing_year, posted: x.dt_posted,
  income: x.income, expenses: x.expenses, client: { id: x.client.id, name: x.client.name }, registrant: { id: x.registrant.id, name: x.registrant.name },
  activities: x.lobbying_activities.filter((a) => ai(a.description)).slice(0, 2).map((a) => ({
    issue: a.general_issue_code, description: a.description.slice(0, 300), entities: a.government_entities.map((g) => g.name),
    lobbyists: a.lobbyists.map((l) => `${l.lobbyist.first_name} ${l.lobbyist.last_name}${l.covered_position ? ` (covered position: ${l.covered_position})` : ''}`),
  })),
  url: x.filing_document_url,
}));
export const cacheIds = new Set(cache.map((r) => r.filing_uuid));

// isValid, exactly the rule in OpenUI's autofix.mdx ("Call the API directly").
export const parser = () => createParser(spec.schema, spec.root);
export const isValid = ({ root, meta }) => !meta.incomplete && meta.errors.length === 0 && meta.unresolved.length === 0 && meta.orphaned.length === 0 && root !== null;

if (import.meta.url === `file://${process.argv[1]}`) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(OUT + 'mdl-record-cache.json', JSON.stringify(cache, null, 2));
  writeFileSync(OUT + 'mdl-openui.spec.json', JSON.stringify(spec, null, 2));
  writeFileSync(OUT + 'mdl-system-prompt.txt', promptFor(false));
  writeFileSync(OUT + 'mdl-system-prompt-edit.txt', promptFor(true));
  console.log('cache', cache.length, [...new Set(cache.map((r) => r.registrant.name))]);
  // self-check: a hand-written program parses, and a cut-off one is not valid
  const good = 'root = Stack([m])\nm = MapCanvas([a], [])\na = MapNode("n1", "organization", "X")';
  assertOk(isValid(parser().parse(good)), 'good program valid');
  assertOk(!isValid(parser().parse(good.slice(0, -8))), 'truncated program invalid');
  console.log('self-check ok; prompt chars', promptFor(false).length, promptFor(true).length);
}
function assertOk(v, m) { if (!v) throw new Error('self-check failed: ' + m); }
