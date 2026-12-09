// Hand-made cards for checking that Apple Health accepts a one-time-key signature.
// Usage: node tools/make-test-card.mjs [--name "Last, First"] [--dob YYYY-MM-DD]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { buildBundle } from '../site/lib/fhir.js';
import { signCard, cardFileText } from '../site/lib/shc.js';

const { values: opts } = parseArgs({ options: { name: { type: 'string', default: 'Patient, Test' }, dob: { type: 'string', default: '1980-01-01' } } });
const [family, ...given] = opts.name.split(',').map(s => s.trim());
const patient = { family, given, birthDate: opts.dob };

const q = (number, text = String(number)) => ({ kind: 'quantity', number, text });
const lt = (comparator, number, text) => ({ kind: 'censored', comparator, number, text });
const entry = (name, unit, code) => ({ id: code, name, codes: { [unit]: code }, aliases: [] });
const row = (name, e, value, unit, range, flag = null) =>
  ({ name, entry: e, value, unit, range, flag, collected: null });

const { tests } = JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url), 'utf8'));
const known = (id, value, unit, range, flag) => {
  const e = tests.find((t) => t.id === id);
  return row(e.name, e, value, unit, range, flag);
};

const glucose = entry('Glucose [Mass/volume] in Serum or Plasma', 'mg/dL', '2345-7');
const glucoseRange = { text: '65-99', low: 65, high: 99 };

const cards = {
  a: ['2026-01-15T08:10:00-06:00', [
    row('Glucose', glucose, q(95), 'mg/dL', glucoseRange),
    row('Lipoprotein (a)', entry('Lipoprotein a [Moles/volume] in Serum or Plasma', 'nmol/L', '43583-4'),
      lt('<', 7, '<7'), 'nmol/L', { text: '<75', high: 75 }),
    row('Glucose, urine', entry('Glucose [Presence] in Urine by Test strip', '', '25428-4'),
      { kind: 'text', text: 'NEGATIVE' }, '', { text: 'NEGATIVE' }),
    row('eGFR', entry('Glomerular filtration rate [Volume Rate/Area] in Serum, Plasma or Blood by Creatinine-based formula (CKD-EPI 2021)/1.73 sq M', 'mL/min/{1.73_m2}', '98979-8'),
      q(104), 'mL/min/{1.73_m2}', { text: '> OR = 60', low: 60 }),
    row('Ferritin', entry('Ferritin [Mass/volume] in Serum or Plasma', 'ng/mL', '2276-4'),
      q(120), 'ng/mL', { text: '38-380', low: 38, high: 380 }),
    row('Specific gravity, urine', entry('Specific gravity of Urine by Test strip', '', '5811-5'),
      q(1.022), '', { text: '1.001-1.035', low: 1.001, high: 1.035 }),
    row('C-reactive protein, high sensitivity', entry('C reactive protein [Mass/volume] in Serum or Plasma by High sensitivity method', 'mg/L', '30522-7'),
      lt('<=', 0.3, '< OR = 0.3'), 'mg/L', { text: '<1.0', high: 1.0 }),
  ]],
  b: ['2026-06-15T08:05:00-05:00', [row('Glucose', glucose, q(101), 'mg/dL', glucoseRange, 'H')]],
  c: ['2026-01-15T08:10:00-06:00', [row('Omega-3 Index', null, q(6.1), '%', null)]],
  // The kinds of result that a to c don't have.
  d: ['2026-01-15T08:10:00-06:00', [
    { ...row('Glucose', glucose, q(92), 'mg/dL', glucoseRange), collected: '2026-01-12' },
    row('Biological age', null, q(41.5), 'years', null),
    row('Microbiome diversity', null, { kind: 'text', text: 'TYPICAL' }, '', null),
    known('urine-protein', { kind: 'text', text: '1+' }, '', { text: 'NEGATIVE' }, 'A'),
    known('ss-a-antibody', lt('<', 1, '<1.0'), '{AI}', { text: '<1.0', high: 1 }),
    known('lyme-igg', q(0.35), '{index}', { text: '<0.90', high: 0.9 }),
    known('babesia-microti-igg-titer', q(128), '{titer}', { text: '<64', high: 64 }, 'H'),
    known('cmv-igm', lt('<', 30, '<30.00'), "[arb'U]/mL", { text: '<30.00', high: 30 }),
    known('almond-ige', lt('<', 0.1, '<0.10'), 'kU/L', { text: '<0.10', high: 0.1 }),
  ]],
};

mkdirSync('out', { recursive: true });
for (const [id, [collected, rows]] of Object.entries(cards)) {
  const { jws } = await signCard({ bundle: buildBundle({ patient, collected, rows }), iss: 'https://jakewarren.github.io/lab-results-card', nbf: Math.floor(Date.now() / 1000) });
  writeFileSync(`out/test-card-${id}.smart-health-card`, cardFileText(jws));
}
