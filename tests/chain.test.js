import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReport } from '../site/lib/report.js';
import { runChecks } from '../site/lib/checks.js';
import { linesPrompt } from '../site/lib/ai-prompt.js';
import { fillRows, parseReply } from '../site/lib/ai-reply.js';
import { addRow, canCreateCard, cardRows, confirmRow, editRow, excludeRow, statusOf } from '../site/lib/review-state.js';
import { buildBundle } from '../site/lib/fhir.js';
import { loadDict } from './helpers.js';

const dict = await loadDict();

const HEADER = [
  [[10, 'Patient: DOE, JANE'], [300, 'DOB: 02/03/1985']],
  [[10, 'Collected: 01/20/2026 / 08:15 EST']],
  [[40, 'Test'], [200, 'In Range'], [260, 'Out Of Range'], [330, 'Reference Range'], [480, 'Lab']],
];
const PAGES = [
  [
    [[30, 'COMPREHENSIVE METABOLIC PANEL']],
    [[40, 'CREATININE'], [200, '0.83'], [330, '0.50-1.10 mg/dL'], [480, 'IG']],
    [[40, 'SODIUM'], [260, '161 L'], [330, '135-146 mmol/L'], [480, 'IG']],
    [[40, 'POTASSIUM'], [200, 'SEE NOTE:'], [330, '3.5-5.3 mmol/L'], [480, 'IG']],
    [[40, 'HS CRP'], [200, '<0.2'], [330, '<1.0 mg/L'], [480, 'IG']],
    [[40, 'HEPATITIS C ANTIBODY'], [200, 'NON-REACTIVE'], [330, 'NON-REACTIVE'], [480, 'IG']],
    [[40, 'FERRITIN'], [200, '48'], [330, '16-232 mmol/L'], [480, 'IG']],
    [[40, 'ZORBLAX INDEX'], [200, '6.1'], [330, '5.0-9.0 %'], [480, 'IG']],
    [[40, 'CHOL, TOT'], [200, '187'], [330, '<200 mg/dL'], [480, 'IG']],
    [[30, 'URINALYSIS, COMPLETE']],
    [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW'], [480, 'IG']],
  ],
  [
    [[40, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE'], [480, 'IG']],
    [[40, 'BACTERIA'], [200, 'FEW'], [330, 'NONE SEEN /HPF'], [480, 'IG']],
    [[30, 'THYROID PANEL Collected: 01/23/2026 / 09:40 EST']],
    [[40, 'TSH'], [260, '5.21 H'], [330, '0.40-4.50 mIU/L'], [480, 'IG']],
  ],
];
const item = (page, y, [x, str]) => ({ page, x, y, w: 5 * str.length, h: 8, str });
const items = PAGES.flatMap((lines, i) => [
  ...[...HEADER, ...lines].flatMap((cells, n) => cells.map((cell) => item(i + 1, 100 + 12 * n, cell))),
  item(i + 1, 740, [10, `Page ${i + 1} of 2`]),
]);

test('from the text of a PDF to the card', () => {
  const report = readReport(items, dict);
  const { patient, collected } = report;
  let rows = runChecks(report);
  assert.deepEqual(rows.filter((r) => statusOf(r) !== 'ok').map((r) => [r.name, statusOf(r), ...r.issues]), [
    ['SODIUM', 'attention', 'flag-vs-range'],
    ['POTASSIUM', 'skipped'],
    ['FERRITIN', 'attention', 'unit-unexpected'],
    ['ZORBLAX INDEX', 'unrecognized'],
    ['CHOL, TOT', 'unrecognized'],
  ]);

  const isReady = () => canCreateCard({ rows, patient, collected }).ok;
  const change = (name, by) => { rows = rows.map((r) => (r.name === name ? by(r) : r)); };
  for (const [name, by] of [['SODIUM', (r) => editRow(r, { value: '131 L' })], ['FERRITIN', confirmRow], ['ZORBLAX INDEX', excludeRow], ['CHOL, TOT', excludeRow]]) {
    assert.equal(isReady(), false, name);
    change(name, by);
  }
  assert.equal(isReady(), true);
  rows = addRow(rows, { entry: dict.entries.find((e) => e.id === 'potassium'), value: '6.7', unit: 'mmol/L', range: '3.5-5.3' });
  assert.equal(isReady(), true);

  const [person, ...results] = buildBundle({ patient, collected, rows: cardRows(rows) }).entry.map((e) => e.resource);
  assert.deepEqual(person, { resourceType: 'Patient', name: [{ family: 'DOE', given: ['JANE'] }], birthDate: '1985-02-03' });
  const [first, later] = ['2026-01-20T08:15:00-05:00', '2026-01-23T09:40:00-05:00'];
  assert.deepEqual(results.map(({ code, valueString, valueQuantity: q, effectiveDateTime }) =>
    [code.coding?.[0].code ?? code.text, valueString ?? `${q.comparator ?? ''}${q.value}`, q?.unit ?? '', effectiveDateTime]), [
    ['2160-0', '0.83', 'mg/dL', first],
    ['2951-2', '131', 'mmol/L', first],
    ['30522-7', '<0.2', 'mg/L', first],
    ['13955-0', 'NON-REACTIVE', '', first],
    ['FERRITIN', '48', 'mmol/L', first],
    ['5778-6', 'YELLOW', '', first],
    ['25428-4', 'NEGATIVE', '', first],
    ['5769-5', 'FEW', '', first],
    ['3016-3', '5.21', 'm[IU]/L', later],
    ['2823-3', '6.7', 'mmol/L', first],
  ]);
});

test("from lines that weren't read to the card", () => {
  const report = readReport(items, dict);
  const { patient, collected } = report;
  let rows = runChecks(report);
  const id = (name) => rows.find((r) => r.name === name).id;
  const prompt = linesPrompt(rows, dict);
  assert.match(prompt, /\[[^\]]+\] .*CHOL, TOT/);
  assert.match(prompt, /\[[^\]]+\] .*ZORBLAX INDEX/);

  const reply = `Here you go:\n\`\`\`json\n${JSON.stringify([
    { row: id('CHOL, TOT'), test: 'Cholesterol, total', value: '187', unit: 'mg/dL', range: '<200', flag: null },
    { row: id('ZORBLAX INDEX'), test: 'Zorblax index', value: '6.1', unit: '%', range: '5.0-9.0', flag: null },
  ])}\n\`\`\``;
  const { rows: filled, filled: ids } = fillRows(report, rows, parseReply(reply), dict);
  rows = filled;
  assert.deepEqual(ids, [id('CHOL, TOT')]);
  assert.equal(rows.find((r) => r.id === ids[0]).origin, 'ai');

  // The AI's answer for a test the page doesn't know settles nothing: the card waits.
  const isReady = () => canCreateCard({ rows, patient, collected }).ok;
  const change = (name, by) => { rows = rows.map((r) => (r.name === name ? by(r) : r)); };
  for (const [name, by] of [['SODIUM', (r) => editRow(r, { value: '131 L' })], ['FERRITIN', confirmRow], ['ZORBLAX INDEX', excludeRow]]) {
    assert.equal(isReady(), false, name);
    change(name, by);
  }
  assert.equal(isReady(), true);

  const results = buildBundle({ patient, collected, rows: cardRows(rows) }).entry.map((e) => e.resource).slice(1);
  assert.deepEqual(results.map(({ code, valueString, valueQuantity: q }) => [code.coding?.[0].code ?? code.text, valueString ?? `${q.comparator ?? ''}${q.value}`, q?.unit ?? '']), [
    ['2160-0', '0.83', 'mg/dL'],
    ['2951-2', '131', 'mmol/L'],
    ['30522-7', '<0.2', 'mg/L'],
    ['13955-0', 'NON-REACTIVE', ''],
    ['FERRITIN', '48', 'mmol/L'],
    ['2093-3', '187', 'mg/dL'],
    ['5778-6', 'YELLOW', ''],
    ['25428-4', 'NEGATIVE', ''],
    ['5769-5', 'FEW', ''],
    ['3016-3', '5.21', 'm[IU]/L'],
  ]);
});
