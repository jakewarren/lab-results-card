import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDictionary } from '../site/lib/dictionary.js';
import { codeFor } from '../site/lib/fhir.js';
import { findResults } from '../site/lib/results.js';
import { L, loadDict } from './helpers.js';

const e = (id, name, unit, aliases = [], context) => ({ id, name, codes: { [unit]: '0-0' }, aliases, ...(context && { context }) });
const dict = createDictionary({ tests: [
  e('glucose', 'Glucose', 'mg/dL'),
  e('urine-glucose', 'Urine glucose', '', ['GLUCOSE'], 'URIN'),
  e('creatinine', 'Creatinine', 'mg/dL'),
  e('cholesterol-total', 'Cholesterol, total', 'mg/dL'),
  e('hdl-cholesterol', 'HDL cholesterol', 'mg/dL'),
  e('ldl-cholesterol', 'LDL cholesterol', 'mg/dL'),
  e('globulin', 'Globulin', 'g/dL'),
  e('shbg', 'Sex hormone binding globulin', 'nmol/L'),
  e('egfr', 'eGFR', 'mL/min/{1.73_m2}'),
  e('rheumatoid-factor', 'Rheumatoid factor', '[IU]/mL', ['RHEUMATOID FACTOR, QUANT']),
  e('crp', 'C-reactive protein', 'mg/dL'),
  e('bun-creatinine-ratio', 'BUN/creatinine ratio', ''),
  e('vitamin-d', 'Vitamin D, 25-hydroxy, total', 'ng/mL'),
  e('cortisol-total', 'Cortisol, total', 'ug/dL'),
  e('wbc', 'White blood cell count', '10*3/uL', ['WBC']),
  e('urine-wbc', 'Urine white blood cells', '/[HPF]', ['WBC'], 'URIN'),
  e('ana-titer', 'ANA titer', ''),
  e('ana-screen', 'ANA screen', ''),
  e('thyroid-peroxidase-antibodies', 'Thyroid peroxidase antibodies', '[IU]/mL'),
  e('testosterone-free', 'Testosterone, free', 'pg/mL'),
  e('testosterone-total', 'Testosterone, total', 'ng/dL'),
  e('albumin-urine', 'Albumin, urine', 'mg/dL'),
  e('arachidonic-acid-epa-ratio', 'Arachidonic acid/EPA ratio', ''),
  e('ldl-pattern', 'LDL pattern', ''),
  e('triglycerides', 'Triglycerides', 'mg/dL'),
  e('ferritin', 'Ferritin', 'ng/mL'),
  e('prolactin', 'Prolactin', 'ng/mL'),
  e('calcium', 'Calcium', 'mg/dL'),
  e('tsh', 'TSH', 'm[IU]/L'),
  e('rbc', 'Red blood cell count', '10*6/uL', ['RBC']),
  e('urine-rbc', 'Urine red blood cells', '/[HPF]', ['RBC'], 'URIN'),
  e('sodium', 'Sodium', 'mmol/L'),
  e('urine-sodium', 'Sodium, urine', 'mmol/L', ['SODIUM'], 'URIN'),
  e('alkaline-phosphatase', 'Alkaline phosphatase', 'U/L'),
  e('urine-appearance', 'Urine appearance', '', ['APPEARANCE'], 'URIN'),
] });

const HEADER = [[40, 'Test'], [200, 'In Range'], [260, 'Out Of Range'], [330, 'Reference Range'], [480, 'Previous Result'], [600, 'Date'], [700, 'Lab']];
/** Each argument is one line's cells; lines sit 12 pt apart. */
const find = (...lines) => findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), dict);
const ids = (rows) => rows.map((r) => r.entry?.id ?? null);

test('single result row', () => {
  const rows = find(HEADER, [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL'], [480, '90.0'], [530, '03/03/2025'], [700, 'IG']]);
  assert.deepEqual(rows, [{
    id: '0:0', name: 'GLUCOSE', entry: dict.match('GLUCOSE'), value: { kind: 'quantity', number: 88, text: '88' },
    unit: 'mg/dL', range: { text: '65-99', low: 65, high: 99 }, flag: null, collected: null, copy: 0,
    rawText: 'GLUCOSE  88  65-99 mg/dL  90.0  03/03/2025  IG',
    issues: [], origin: 'parser', confirmed: false, excluded: false,
  }]);
});

test('the copy number goes into the row and its id', () => {
  const lines = [L(100, [[40, 'GLUCOSE'], [200, '88']]), L(112, [[40, 'CREATININE'], [200, '0.8']])];
  assert.deepEqual(findResults(lines, dict, { copy: 1 }).map((r) => [r.id, r.copy]), [['1:0', 1], ['1:1', 1]]);
});

test('flag cell and out-of-range column', () => {
  const rows = find(HEADER,
    [[40, 'LDL CHOLESTEROL'], [260, '131 H'], [330, '<100 mg/dL']],
    [[40, 'ANA SCREEN'], [260, 'POSITIVE'], [330, 'NEGATIVE']]);
  assert.deepEqual(rows.map((r) => [r.value.text, r.flag]), [['131', 'H'], ['POSITIVE', 'A']]);
});

test('name wraps below', () => {
  const rows = find([[40, 'CHOLESTEROL,'], [200, '175'], [330, '<200 mg/dL']], [[40, 'TOTAL']]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'CHOLESTEROL, TOTAL');
  assert.equal(rows[0].entry.id, 'cholesterol-total');
  assert.equal(rows[0].value.number, 175);
  assert.equal(rows[0].range.high, 200);
});

test('name wraps above the values', () => {
  const rows = find([[40, 'SEX HORMONE BINDING']], [[40, 'GLOBULIN'], [200, '29'], [330, '10-50 nmol/L']]);
  assert.deepEqual(ids(rows), ['shbg']);
  assert.equal(rows[0].value.number, 29);
  assert.equal(rows[0].unit, 'nmol/L');
});

test('range continues below', () => {
  const rows = find([[40, 'EGFR'], [200, '97'], [330, '> OR = 60 mL/min']], [[330, '/1.73m2']]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].unit, 'mL/min/{1.73_m2}');
  assert.equal(rows[0].range.low, 60);
});

test('name above values', () => {
  const rows = find([[10, '! RHEUMATOID FACTOR, QUANT']], [[150, '<12 IU/ML'], [330, '<14']]);
  assert.deepEqual(ids(rows), ['rheumatoid-factor']);
  assert.deepEqual(rows[0].value, { kind: 'censored', comparator: '<', number: 12, text: '<12' });
  assert.equal(rows[0].unit, '[IU]/mL');
  assert.equal(rows[0].range.high, 14);
});

test('flag before value', () => {
  const [row] = find([[10, '! C-REACTIVE PROTEIN'], [120, '[H] 1.2 MG/DL'], [330, '<0.5']]);
  assert.equal(row.flag, 'H');
  assert.equal(row.unit, 'mg/dL');
  assert.equal(row.range.high, 0.5);
});

test('skipped', () => {
  const rows = find([[40, 'BUN/CREATININE'], [120, 'SEE NOTE:'], [330, '6-22 (calc)']], [[40, 'RATIO']]);
  assert.deepEqual(ids(rows), ['bun-creatinine-ratio']);
  assert.equal(rows[0].value, null);
});

const LDL = [[[40, 'LDL CHOLESTEROL'], [200, '131 H'], [330, 'mg/dL (calc)']], [[60, 'Reference range: <100']]];

test('reference range from comment', () => {
  const rows = find(...LDL);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].range, { text: '<100', high: 100 });
  assert.equal(rows[0].unit, 'mg/dL');
});

test('comment tables make no rows', () => {
  const rows = find(
    [[40, 'VITAMIN D, 25-HYDROXY, TOTAL'], [200, '42'], [330, '30-100 ng/mL']],
    [[90, 'Deficiency:'], [250, '<20 ng/mL']],
    [[90, 'Optimal'], [250, '<75']],
    [[90, 'Normal to Mildly increased'], [300, '<30']]);
  assert.deepEqual(ids(rows), ['vitamin-d']);
});

test('a note that restates results makes no rows', () => {
  const rows = find(
    [[72, '! RHEUMATOID FACTOR'], [240, '<12 IU/ML'], [408, '<14']],
    [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']],
    [[84, 'RHEUMATOID FACTOR, <12 IU/ML, (N)']],
    [[84, 'GLUCOSE, 88 MG/DL, (N)']]);
  assert.deepEqual(ids(rows), ['rheumatoid-factor', 'glucose']);
});

const URINALYSIS = 'URINALYSIS, COMPLETE Collected: 02/03/2026 04:05 PM UTC';

test('panel context', () => {
  const rows = find(
    [[40, URINALYSIS]],
    [[42, 'GLUCOSE'], [150, 'NEGATIVE'], [330, 'NEGATIVE']],
    [[40, 'COMPREHENSIVE METABOLIC PANEL']],
    [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(ids(rows), ['urine-glucose', 'glucose']);
  assert.deepEqual(rows.map((r) => r.collected), ['2026-02-03T16:05:00+00:00', null]);
});

test('a standalone test ends an indented panel', () => {
  const rows = find(
    [[43, URINALYSIS]],
    [[53.5, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']],
    [[43, 'CORTISOL, TOTAL'], [200, '9.9'], [330, 'mcg/dL']]);
  assert.deepEqual(ids(rows), ['urine-glucose', 'cortisol-total']);
  assert.equal(rows[1].collected, null);
  assert.equal(rows[1].unit, 'ug/dL');
});

test('unrecognized', () => {
  const rows = find(HEADER, [[40, 'MADE UP TEST'], [200, '5.5'], [330, '1.0-9.0 mg/dL']]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entry, null);
  assert.equal(rows[0].name, 'MADE UP TEST');
  assert.equal(rows[0].value.number, 5.5);
  assert.equal(rows[0].rawText, 'MADE UP TEST  5.5  1.0-9.0 mg/dL');
});

test('header lines are not rows', () => {
  const rows = find(
    [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']],
    [[10, 'DOB: 01/01/1970'], [200, 'AGE: 52']],
    [[10, 'Patient ID: 123']],
    [[10, 'Gender:'], [25, 'F']]);
  assert.deepEqual(ids(rows), ['glucose']);
});

test('a Reference range comment is not a column header', () => {
  const rows = find(HEADER, ...LDL, [[40, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL'], [480, '51.0'], [530, '03/03/2025']]);
  assert.deepEqual(rows.map((r) => r.value.number), [131, 55]);
  assert.deepEqual(rows[1].range, { text: '> OR = 40', low: 40 });
});

test('value stays in its column', () => {
  const rows = find(HEADER,
    [[40, 'GLUCOSE'], [330, '65-99 mg/dL'], [700, 'IG']],
    [[40, 'ANA TITER'], [260, '1:80 H'], [330, 'NEGATIVE']],
    [[40, 'URINALYSIS, COMPLETE']],
    [[40, 'WBC'], [200, '0-5'], [330, '< OR = 5 /HPF']]);
  assert.deepEqual(ids(rows), ['glucose', 'ana-titer', 'urine-wbc']);
  assert.equal(rows[0].value, null);
  assert.deepEqual(rows[1].value, { kind: 'text', text: '1:80' });
  assert.equal(rows[1].flag, 'H');
  assert.deepEqual(rows[1].range, { text: 'NEGATIVE' });
  assert.deepEqual(rows[2].value, { kind: 'text', text: '0-5' });
  assert.equal(rows[2].unit, '/[HPF]');
  assert.equal(rows[2].range.high, 5);
});

test('every token in its own cell', () => {
  const [crp, glucose] = find(
    [[10, '! C-REACTIVE PROTEIN'], [100, '[H]'], [118, '1.2'], [140, 'MG/DL'], [330, '<0.5']],
    [[40, 'GLUCOSE'], [200, '115'], [222, 'H'], [330, '65-99 mg/dL']]);
  assert.deepEqual([crp.value.number, crp.flag, crp.unit, crp.range.high], [1.2, 'H', 'mg/dL', 0.5]);
  assert.deepEqual([glucose.value.number, glucose.flag, glucose.unit], [115, 'H', 'mg/dL']);
});

// Layouts seen in real reports, with made-up values.

test('a name wraps over three lines', () => {
  const rows = find([[46, 'THYROID'], [211, '<3'], [330, '<9 IU/mL']], [[46, 'PEROXIDASE']], [[46, 'ANTIBODIES']]);
  assert.deepEqual(ids(rows), ['thyroid-peroxidase-antibodies']);
  assert.equal(rows[0].value.text, '<3');
});

test('a name split into two cells', () => {
  const rows = find(HEADER, [[40, 'ARACHIDONIC ACID/EPA'], [165, 'RATIO'], [200, '12.5'], [330, '3.0-40.0']]);
  assert.deepEqual(ids(rows), ['arachidonic-acid-epa-ratio']);
  assert.equal(rows[0].value.number, 12.5);
});

test('an unfinished name never matches by itself', () => {
  const rows = find(HEADER, [[40, 'CREATININE,'], [200, '120'], [330, 'mg/dL']], [[40, 'RANDOM URINE']], [[40, 'GLUCOSE'], [200, '88']]);
  assert.deepEqual(ids(rows), [null, 'glucose']);
  assert.equal(rows[0].name, 'CREATININE, RANDOM URINE');
});

test('a dated heading named like its test is not a row', () => {
  const rows = find(HEADER,
    [[42, 'GLUCOSE'], [92, 'Collected: 02/03/2026 04:05 PM UTC'], [266, 'Received: 02/04/2026 01:00 AM UTC']],
    [[46, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value?.number, r.collected]), [['glucose', 88, '2026-02-03T16:05:00+00:00']]);
});

test('a dated heading that wraps keeps its name and date', () => {
  const rows = find(HEADER,
    [[42, 'URINALYSIS, COMPLETE'], [172, 'Collected: 02/03/2026 04:05']], [[42, 'PM UTC']],
    [[46, 'GLUCOSE'], [173, 'NEGATIVE'], [330, 'NEGATIVE']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.collected]), [['urine-glucose', '2026-02-03T16:05:00+00:00']]);
});

test('an undated heading named like a test is not a row', () => {
  const rows = find(HEADER,
    [[43, 'TESTOSTERONE, FREE'], [700, 'IG']], [[54, '(DIALYSIS) AND TOTAL']],
    [[53.5, 'TESTOSTERONE, TOTAL'], [200, '500'], [330, '250-1100 ng/dL']],
    [[53.5, 'TESTOSTERONE, FREE'], [200, '60.0'], [330, '35.0-155.0 pg/mL']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value?.number]), [['testosterone-total', 500], ['testosterone-free', 60]]);
});

test('a test with no value before another panel stays a skipped row', () => {
  const rows = find(HEADER, [[43, 'GLUCOSE']], [[43, 'LIPID PANEL']], [[53.5, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value?.number]), [['glucose', undefined], ['hdl-cholesterol', 55]]);
});

test('a heading that wraps stays one heading', () => {
  const rows = find(HEADER,
    [[43, 'LIPID PANEL']], [[53.5, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']],
    [[43, 'ALBUMIN, RANDOM URINE']], [[53.5, 'W/CREATININE']],
    [[53.5, 'CREATININE'], [200, '120'], [330, '20-320 mg/dL']]);
  assert.deepEqual(ids(rows), ['hdl-cholesterol', null]);
});

test('a line inside an indented panel does not replace its heading', () => {
  const rows = find(HEADER,
    [[43, URINALYSIS]],
    [[53.5, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']],
    [[53.5, 'MICROSCOPIC']],
    [[53.5, 'WBC'], [200, '0-5'], [330, '< OR = 5 /HPF']],
    [[43, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(ids(rows), ['urine-glucose', 'urine-wbc', 'glucose']);
  assert.deepEqual(rows.map((r) => r.collected !== null), [true, true, false]);
});

test('an indented row that is not recognized still marks its panel', () => {
  const rows = find([[43, 'Test'], ...HEADER.slice(1)],
    [[43, 'CULTURE, URINE']], [[53.5, 'MADE UP TEST'], [200, '5'], [330, '1-9']], [[43, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(ids(rows), [null, 'glucose']);
});

test('a "!" marker left of the name does not end a panel', () => {
  const rows = find(
    [[72, 'Panel: (2) URINALYSIS']],
    [[84, 'WBC'], [240, 'NONE SEEN'], [408, 'NONE SEEN']],
    [[72, '! GLUCOSE'], [240, 'NEGATIVE'], [408, 'NEGATIVE']]);
  assert.deepEqual(ids(rows), ['urine-wbc', 'urine-glucose']);
});

test('prose at the name column is not a heading', () => {
  const rows = find(HEADER,
    [[40, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']],
    [[40, 'This made-up comment is long enough to be a sentence and it mentions values measured during a fast and in urine too']],
    [[40, 'or during exercise.']],
    [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(ids(rows), ['hdl-cholesterol', 'glucose']);
});

test('risk and trend tables are not results', () => {
  const rows = find(HEADER,
    [[40, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']],
    [[40, 'Test Name'], [195, 'Result & Risk'], [508, 'Result & Trend']],
    [[40, 'LDL CHOLESTEROL'], [200, '<100'], [330, '100-129'], [394, '>129'], [444, 'mg/dL']],
    [[40, 'Test Name'], [235, '02/03/2026'], [298, '03/03/2025']],
    [[40, 'GLUCOSE'], [248, '88'], [311, '90']],
    [[39, 'Analyte Name'], [227, 'In Range'], [294, 'Out Range'], [404, 'Reference Range'], [553, 'Lab']],
    [[39, 'LDL CHOLESTEROL'], [306, '131'], [353, '<100 mg/dL'], [553, 'Z4M']]);
  // Glucose is only in the trend table: listed, but without a value.
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value?.number, r.flag]),
    [['hdl-cholesterol', 55, null], ['ldl-cholesterol', 131, 'A'], ['glucose', undefined, null]]);
});

const HDL = [[40, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']];
const RISK = [
  [[40, 'Test Name'], [195, 'Result & Risk']],
  [[40, 'HDL CHOLESTEROL'], [200, '>60'], [330, '40-60'], [394, '<40'], [444, 'mg/dL']],
  [[40, 'LDL CHOLESTEROL'], [200, '<100'], [330, '100-129'], [394, '>129'], [444, 'mg/dL']],
];

test('a test that is only in a risk table is listed as not read', () => {
  for (const rows of [find(HEADER, HDL, ...RISK), find(...RISK, HEADER, HDL), find(HEADER, HDL, ...RISK, ...RISK)]) {
    assert.deepEqual(ids(rows), ['hdl-cholesterol', 'ldl-cholesterol']);
    assert.equal(rows[0].value.number, 55);
    assert.deepEqual(rows[1], {
      id: '0:1', name: 'LDL CHOLESTEROL', entry: dict.match('LDL CHOLESTEROL'), value: null, unit: '', range: null,
      flag: null, collected: null, copy: 0, rawText: 'LDL CHOLESTEROL  <100  100-129  >129  mg/dL',
      issues: ['not-read'], origin: 'parser', confirmed: false, excluded: false,
    });
  }
});

test('a name that wraps around its numbers in a skipped table is one test', () => {
  const rows = find(RISK[0], [[37, 'SEX HORMONE BINDING']], [[187, '29'], [340, '10-50']], [[37, 'GLOBULIN']], [[37, 'CREATININE,']], [[37, 'RANDOM URINE']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value]), [['shbg', null]]);
});

test('results after a risk table with no new column header are listed as skipped', () => {
  const rows = find(...RISK, [[72, '! RHEUMATOID FACTOR'], [240, '<12 IU/ML'], [408, '<14']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value]), [['hdl-cholesterol', null], ['ldl-cholesterol', null], ['rheumatoid-factor', null]]);
});

test('an unknown name above its values is not recognized, but listed', () => {
  const known = [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']];
  const name = [[84, '! MYSTERY MARKER, QUANT']];
  const rows = find(name, [[240, '31 IU/ML'], [408, '<40']]);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].entry, rows[0].name, rows[0].value.number, rows[0].unit, rows[0].range.high, rows[0].flag],
    [null, 'MYSTERY MARKER, QUANT', 31, '[IU]/mL', 40, null]);
  assert.equal(rows[0].rawText, '! MYSTERY MARKER, QUANT\n31 IU/ML  <40');
  for (const [cells, text, flag] of [
    [[[210, '[H]'], [240, '31 IU/ML'], [408, '<20']], '31', 'H'],
    [[[240, '[H] 31'], [408, '<20']], '31', 'H'],
    [[[240, '<5 U/G']], '<5', null],
    [[[240, '<5 IU/ML'], [408, 'Not established']], '<5', null],
    [[[240, '31 IU/ML'], [408, 'IG']], '31', null],
  ]) {
    const [, row, last] = find(known, name, cells, known);
    assert.deepEqual([row.entry, row.value.text, row.flag, last.entry.id], [null, text, flag, 'glucose']);
  }
});

test('a heading above a comment makes no row', () => {
  for (const first of [[[40, 'LIPID PANEL']], [[40, 'This made-up sentence ends here.']]]) {
    for (const note of [
      [[90, '2 of 3 specimens were received']], [[90, '12 hours']], [[90, 'Optimal'], [250, '<75']],
      [[90, '<20 ng/mL'], [250, 'Deficiency']], [[90, 'Deficiency:'], [250, '<20 ng/mL']],
    ]) {
      assert.deepEqual(ids(find(HDL, first, note)), ['hdl-cholesterol']);
      assert.equal(find(first, note).length, 0);
    }
  }
  // Under a column header a value is in the value column.
  assert.equal(find(HEADER, [[40, 'LIPID PANEL']], [[90, '<20 ng/mL']]).length, 0);
});

test('a range printed left of its label is not a missing value', () => {
  const rows = find(
    [[39, 'Analyte Name'], [227, 'In Range'], [294, 'Out Range'], [404, 'Reference Range'], [553, 'Lab']],
    [[39, 'LDL CHOLESTEROL'], [306, '131'], [353, '<100 mg/dL'], [553, 'Z4M']],
    [[39, 'HDL CHOLESTEROL'], [353, '>40 mg/dL'], [553, 'Z4M']]);
  assert.deepEqual(rows.map((r) => r.value?.number), [131, undefined]);
  assert.equal(rows[1].range.low, 40);
});

test('lab addresses and comment labels make no unrecognized rows', () => {
  const rows = find(HEADER,
    [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']],
    [[45, 'EZ'], [90, 'Made Up Diagnostics-Springfield.'], [410, 'Dir: A Person MD']],
    [[47, 'Vitamin D Status'], [178, '25-OH Vitamin D:']],
    [[36, 'DOB: 01/01/1970'], [123, 'AGE: 52']]);
  assert.deepEqual(ids(rows), ['glucose']);
});

test('the letter A can be the value', () => {
  const rows = find(HEADER, [[40, 'LDL PATTERN'], [216, 'A'], [330, 'A Pattern']]);
  assert.deepEqual([rows[0].value, rows[0].flag, rows[0].range], [{ kind: 'text', text: 'A' }, null, { text: 'A Pattern' }]);
  const [noHeader] = find([[40, 'LDL PATTERN'], [216, 'A'], [330, 'A Pattern']]);
  assert.equal(noHeader.value.text, 'A');
});

test('a flag after a text value', () => {
  const [row] = find(HEADER, [[40, 'WBC'], [260, '10-20 H'], [330, '< OR = 5 /HPF']]);
  assert.deepEqual([row.value, row.flag], [{ kind: 'text', text: '10-20' }, 'H']);
});

test('a note in front of the unit', () => {
  const [row] = find(HEADER, [[40, 'ALBUMIN, URINE'], [200, '0.7'], [330, 'See Note: mg/dL']]);
  assert.equal(row.unit, 'mg/dL');
});

test('without a column header, nothing after the range is the value', () => {
  const [row] = find([[40, 'GLUCOSE'], [330, '65-99 mg/dL'], [700, 'IG']]);
  assert.equal(row.value, null);
  assert.equal(row.range.high, 99);
});

test('a comment below is never read as a missing value', () => {
  const missing = [[40, 'GLUCOSE'], [330, '65-99 mg/dL']];
  const note = [[144, 'Fasting reference interval']];
  const bare = [[40, 'GLUCOSE']];
  for (const rows of [find(HEADER, missing, note), find(missing, note), find(HEADER, bare, note), find(bare, note)]) {
    assert.deepEqual(rows.map((r) => [r.entry.id, r.value]), [['glucose', null]]);
  }
});

test('the top of the next page is never read as a missing value', () => {
  const rows = findResults([L(700, [[84, 'GLUCOSE']]), L(36, [[240, '12345'], [409, 'Account']], 2)], dict);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value]), [['glucose', null]]);
});

test('only a range or a unit continues a range', () => {
  const footer = [[334, 'Page 1 of 16']];
  const [row] = find([[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], footer);
  assert.deepEqual([row.unit, row.range], ['mg/dL', { text: '65-99', low: 65, high: 99 }]);
  const [split] = find(HEADER, [[40, 'WBC'], [200, '5.5'], [330, '3.8-']], [[330, '10.8 Thousand/uL']]);
  assert.deepEqual([split.unit, split.range.low, split.range.high], ['10*3/uL', 3.8, 10.8]);
});

// Layouts of other labs, from the first review.

const short = (rows) => rows.map((r) => [r.entry?.id ?? null, r.value?.text ?? null]);
const GLUCOSE = [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']];
const LDL_ROW = [[40, 'LDL CHOLESTEROL'], [260, '131 H'], [330, '<100 mg/dL']];

test('a table with a date left of its range column is skipped', () => {
  for (const first of ['Test Name', 'Component', 'Analyte', 'Lab Test']) {
    for (const range of ['Reference Range', 'Reference Interval', 'Ref. Range', 'Ref. Interval', 'Ref Range']) {
      const rows = find(
        [[40, first], [200, '03/03/2025'], [260, '02/03/2026'], [330, range]],
        [[40, 'LDL CHOLESTEROL'], [200, '160'], [260, '95'], [330, '<100 mg/dL']]);
      assert.deepEqual(short(rows), [['ldl-cholesterol', null]], `${first}, ${range}`);
      assert.equal(rows[0].range, null);
    }
  }
  for (const first of ['Component', 'Analyte']) {
    const rows = find([[40, first], [200, '02/03/2026'], [260, '03/03/2025']], [[40, 'LDL CHOLESTEROL'], [200, '95'], [260, '160']]);
    assert.deepEqual(short(rows), [['ldl-cholesterol', null]], first);
  }
});

test('a collection date right of the range column is an ordinary header', () => {
  for (const range of ['Reference Range', 'Reference Interval', 'Ref. Range', 'Ref. Interval', 'Ref Range']) {
    const rows = find(
      [[40, 'Test'], [200, 'Result'], [260, 'Units'], [330, range], [480, 'Collected 02/03/2026']],
      [[40, 'GLUCOSE'], [200, '88'], [260, 'mg/dL'], [330, '65-99']],
      [[40, 'ANTI-CCP'], [200, '88'], [260, 'U'], [330, '<20']]);
    assert.deepEqual(short(rows), [['glucose', '88'], [null, '88']], range);
    assert.deepEqual([rows[0].unit, rows[0].range.high], ['mg/dL', 99]);
  }
});

test('a comment that names a test is not its result', () => {
  // Tests named only there are listed without a value, like those in a skipped table. So is an unknown name with a number and its range.
  const listed = [['triglycerides', null], ['hdl-cholesterol', null], [null, null]];
  for (const x of [60, 90]) {
    const notes = [
      [[x, 'Treatment goals']],
      [[x, 'Triglycerides'], [200, '<150 mg/dL']],
      [[x, 'Ferritin'], [x + 50, 'below'], [x + 90, '30 ng/mL'], [x + 150, 'is low']],
      [[x, 'HDL cholesterol'], [200, '50'], [290, '<60']],
    ];
    for (const header of [[HEADER], []]) {
      const rows = find(...header, LDL_ROW, ...notes, LDL_ROW, [[60, 'MADE UP'], [200, '7'], [330, '1-9']], GLUCOSE);
      assert.deepEqual(short(rows), [['ldl-cholesterol', '131'], ['ldl-cholesterol', '131'], ['glucose', '88'], ...listed]);
    }
    // Nor does it end or change the panel it sits in, where these aren't urine tests.
    const panel = find(HEADER, [[40, URINALYSIS]], [[40, 'WBC'], [200, '0-5'], [330, '< OR = 5 /HPF']], ...notes,
      [[40, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']]);
    assert.deepEqual(short(panel), [['urine-wbc', '0-5'], ['urine-glucose', 'NEGATIVE'], [null, null], [null, null]]);
  }
});

test('a heading explains an indent', () => {
  const rows = find([[43, 'Test'], ...HEADER.slice(1)],
    [[43, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']],
    [[43, 'LIPID PANEL']], [[54, 'CHOLESTEROL']], [[64, 'HDL CHOLESTEROL'], [200, '55'], [330, '> OR = 40 mg/dL']],
    [[53.5, 'TRIGLYCERIDES'], [200, '120'], [330, '<150 mg/dL']],
    [[74, 'Ferritin'], [200, '<30 ng/mL']]);
  assert.deepEqual(short(rows), [['glucose', '88'], ['hdl-cholesterol', '55'], ['triglycerides', '120'], ['ferritin', null]]);
});

test('a table with another layout has its own name column', () => {
  const rows = find(HEADER, GLUCOSE,
    [[70, 'Test Name'], [289, 'Result'], [359, 'Reference Range']], [[70, 'TSH'], [289, '2.5'], [359, '0.40-4.50 mIU/L']]);
  assert.deepEqual(short(rows), [['glucose', '88'], ['tsh', '2.5']]);
});

test('an order title over its component is not a result', () => {
  for (const [x, inner] of [[36, 72], [40, 64], [40, 72]]) {
    for (const before of [[], [[[x, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']]]]) {
      const rows = find(...before, [[x, 'FERRITIN']], [[inner, 'FERRITIN'], [240, '50'], [300, 'ng/mL'], [360, '38-380']]).slice(before.length);
      assert.deepEqual(short(rows), [['ferritin', '50']]);
      assert.deepEqual([rows[0].unit, rows[0].range.low], ['ng/mL', 38]);
    }
  }
  // Nor if it names another test.
  const rows = find([[40, 'PROLACTIN']], [[64, 'FERRITIN'], [240, '50 ng/mL'], [408, '38-380']]);
  assert.deepEqual(short(rows), [['ferritin', '50']]);
});

test('a known name takes only a plain result from the line below', () => {
  for (const below of [
    [[110, '12 hours fasting is recommended']], [[110, '12 hours fasting'], [300, 'see comments below']], [[110, 'Fasting'], [240, '12 hours']],
  ]) assert.deepEqual(short(find([[84, 'GLUCOSE']], below)), [['glucose', null]], below[0][1]);
  // An unknown test below it is listed too.
  assert.deepEqual(short(find([[84, 'GLUCOSE']], [[110, 'KETONES'], [240, 'NEGATIVE'], [408, 'NEGATIVE']])), [['glucose', null], [null, null]]);
  // Another test's name is not a value either.
  assert.deepEqual(short(find([[84, 'GLUCOSE']], [[150, 'FERRITIN'], [408, '38-380']])), [['glucose', null], ['ferritin', null]]);
  for (const below of [[[240, 'NEGATIVE'], [408, 'NEGATIVE']], [[210, '[A]'], [240, 'POSITIVE'], [408, 'NEGATIVE']], [[240, 'NON-REACTIVE'], [408, 'NON-REACTIVE'], [500, 'IG']]]) {
    const [row] = find([[84, '! ANA SCREEN']], below);
    assert.equal(row.value.text, below.at(below[0][1] === '[A]' ? 1 : 0)[1]);
    assert.ok(row.range);
  }
});

test('a Microscopic subheading stays in its urinalysis', () => {
  for (const x of [50, 40]) {
    const rows = find(
      [[40, 'Urinalysis, Routine']], [[x, 'Glucose'], [200, 'Negative'], [330, 'Negative']],
      [[40, 'Microscopic Examination']],
      [[x, 'WBC'], [200, 'None seen'], [330, '0-5 /hpf']], [[x, 'RBC'], [200, '3'], [330, '0-2 /hpf']]);
    assert.deepEqual(ids(rows), ['urine-glucose', 'urine-wbc', 'urine-rbc']);
  }
  const after = find(
    [[40, 'Urinalysis, Routine']], [[50, 'Glucose'], [200, 'Negative'], [330, 'Negative']], [[40, 'Microscopic Examination']],
    [[50, 'WBC'], [200, 'None seen'], [330, '0-5 /hpf']], GLUCOSE);
  assert.deepEqual(ids(after), ['urine-glucose', 'urine-wbc', 'glucose']);
});

test('a sentence at the name column is not a heading', () => {
  const row = [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']];
  for (const note of [
    'Sodium may change in specimens collected during heavy', 'Results obtained from urine specimens left standing overnight',
    'Elevated Sodium is seen when Urine output falls', 'or when urine output falls too low',
    'urine specimens left standing overnight, uncovered',
  ]) {
    assert.deepEqual(ids(find([[72, 'Panel: (2) METABOLIC']], row, [[84, note]], row)), ['glucose', 'glucose'], note);
    assert.deepEqual(ids(find([[84, URINALYSIS]], [[84, 'WBC'], [240, 'NONE SEEN'], [408, 'NONE SEEN']], [[84, note]], [[84, 'GLUCOSE'], [240, 'NEGATIVE'], [408, 'NEGATIVE']])),
      ['urine-wbc', 'urine-glucose'], note);
  }
});

test('panel names are headings in any case', () => {
  for (const name of ['Urinalysis, Complete w/ reflex to culture', 'URINALYSIS, COMPLETE, WITH REFLEX TO CULTURE IF INDICATED', 'Urinalysis, Complete',
    'Urinalysis, Complete, with microscopic examination and reflex to culture', 'Urinalysis with microscopic examination and reflex to culture',
    'Urinalysis with microscopic examination if indicated']) {
    const rows = find(GLUCOSE, [[40, name]], [[40, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']], [[40, 'Lipid Panel with reflex to direct LDL']], GLUCOSE);
    assert.deepEqual(ids(rows), ['glucose', 'urine-glucose', 'glucose'], name);
  }
});

test('a long text result is a result, not a heading', () => {
  const rows = find(HEADER, GLUCOSE,
    [[40, 'CHLAMYDIA, URINE'], [200, 'NOT DETECTED BY AMPLIFICATION TEST'], [330, 'NOT DETECTED']], GLUCOSE,
    [[40, 'HEPATITIS C ANTIBODY'], [200, 'REACTIVE, CONFIRMATION TO FOLLOW'], [330, 'NON-REACTIVE']]);
  assert.deepEqual(short(rows), [['glucose', '88'], [null, 'NOT DETECTED BY AMPLIFICATION TEST'], ['glucose', '88'], [null, 'REACTIVE, CONFIRMATION TO FOLLOW']]);
  assert.deepEqual(rows[3].range, { text: 'NON-REACTIVE' });
  // Without a range it can't be told from a comment, so it isn't read, but it still isn't a heading.
  assert.deepEqual(short(find(HEADER, [[40, 'CULTURE, URINE'], [200, 'No growth after 48 hours of incubation']], GLUCOSE)), [['glucose', '88'], [null, null]]);
});

test('an unknown test is listed whatever its result looks like', () => {
  const known = [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']];
  const rows = find(known,
    [[84, 'HEPATITIS C ANTIBODY'], [240, 'NON-REACTIVE'], [408, 'NON-REACTIVE']],
    [[84, 'RPR'], [240, 'NON-REACTIVE'], [408, 'NON-REACTIVE']],
    [[84, 'EPITHELIAL CELLS'], [240, '5-10 /HPF'], [408, '0-5']],
    [[84, 'MADE UP CULTURE'], [240, 'MIXED FLORA, PROBABLE CONTAMINATION'], [408, 'NO GROWTH']]);
  assert.deepEqual(short(rows), [['glucose', '88'], [null, 'NON-REACTIVE'], [null, 'NON-REACTIVE'], [null, '5-10'], [null, 'MIXED FLORA, PROBABLE CONTAMINATION']]);
  assert.deepEqual([rows[3].unit, rows[3].range], ['/[HPF]', { text: '0-5', low: 0, high: 5 }]);
});

test('a result that looks like a range, with its range after it', () => {
  const [row] = find([[84, URINALYSIS]], [[84, 'RBC'], [240, '10-20 /HPF'], [408, '0-2']]).slice(-1);
  assert.deepEqual([row.entry.id, row.value, row.unit, row.range], ['urine-rbc', { kind: 'text', text: '10-20' }, '/[HPF]', { text: '0-2', low: 0, high: 2 }]);
});

test('the first test of a report with no column header may be unknown', () => {
  const patient = [[[10, 'DOB: 01/01/1970'], [200, 'AGE: 52']], [[10, 'Patient ID: 123']], [[10, 'Gender:'], [25, 'F']], [[10, 'Account'], [200, '12345'], [300, 'Final']]];
  const rows = find(...patient, [[84, '! ANTI-CCP'], [240, '88 U/ML'], [408, '<20']], [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']]);
  assert.deepEqual(short(rows), [[null, '88'], ['glucose', '88']]);
  assert.equal(rows[0].name, 'ANTI-CCP');
});

test('only the value column holds the value', () => {
  const status = find([[40, 'Test'], [150, 'Status'], [220, 'Result'], [330, 'Reference Range']], [[40, 'GLUCOSE'], [150, 'Final'], [220, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(short(status), [['glucose', '88']]);
  const near = find([[40, 'Test'], [185, 'Status'], [210, 'Result'], [330, 'Reference Range']], [[40, 'GLUCOSE'], [185, 'Final'], [212, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(short(near), [['glucose', '88']]);
  const lab = find([[40, 'Test'], [150, 'Lab'], [220, 'Result'], [330, 'Reference Range']], [[40, 'GLUCOSE'], [150, 'EZ'], [220, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(short(lab), [['glucose', '88']]);
  for (const header of [[HEADER], []]) {
    assert.deepEqual(short(find(...header, [[40, 'GLUCOSE'], [95, '01'], [200, '88'], [330, '65-99 mg/dL']])), [['glucose', '88']]);
    const rows = find(...header, GLUCOSE, [[40, 'CALCIUM'], [95, 'IONIZED'], [200, '5.1'], [330, '4.8-5.6 mg/dL']]);
    assert.deepEqual(short(rows), [['glucose', '88'], [null, '5.1']]);
    assert.equal(rows[1].name, 'CALCIUM IONIZED');
  }
  // A unit isn't part of the name. The number after it is an older result.
  const older = find([[40, 'FERRITIN'], [330, 'ng/mL'], [480, '50'], [530, '02/03/2025']]);
  assert.deepEqual([...short(older), older[0]?.unit], [['ferritin', null], 'ng/mL']);
});

test('a comment table does not move the range column', () => {
  for (const name of ['A1', 'Triglycerides']) {
    const rows = find(HEADER, GLUCOSE, [[name === 'A1' ? 47 : 60, name], [120, 'Normal to Mildly increased'], [200, '20'], [250, '<30']],
      LDL_ROW, [[40, 'TSH'], [260, '9.1'], [330, '0.40-4.50 mIU/L']]).filter((r) => r.entry);
    assert.deepEqual(short(rows), [['glucose', '88'], ['ldl-cholesterol', '131'], ['tsh', '9.1']]);
  }
  // Nor does a range among the out-of-range values, or one beside a name in a comment.
  const inside = find(HEADER, [[40, 'TRIGLYCERIDES'], [200, '120'], [250, '<150']], [[40, 'LDL CHOLESTEROL'], [260, '131 H'], [330, 'mg/dL']]);
  assert.deepEqual(short(inside), [['triglycerides', '120'], ['ldl-cholesterol', '131']]);
  const beside = find(HEADER, [[40, 'LDL CHOLESTEROL'], [272, '131 H'], [330, '<100 mg/dL']], [[60, 'LDL cholesterol'], [200, '20'], [275, '<30']]);
  assert.deepEqual(short(beside), [['ldl-cholesterol', '131']]);
});

test('a range left of its label is not the value of the first row either', () => {
  const header = [[39, 'Analyte Name'], [227, 'In Range'], [294, 'Out Range'], [404, 'Reference Range'], [553, 'Lab']];
  const first = [[39, 'LDL CHOLESTEROL'], [353, '<100 mg/dL']];
  for (const rows of [find(header, first), find(header, first, [[39, 'HDL CHOLESTEROL'], [306, '35'], [353, '>40 mg/dL']])]) {
    assert.deepEqual([rows[0].entry.id, rows[0].value, rows[0].flag, rows[0].range.high], ['ldl-cholesterol', null, null, 100]);
  }
  const noUnit = find(header, [[39, 'BUN/CREATININE RATIO'], [353, '6-22']], [[39, 'HDL CHOLESTEROL'], [306, '35'], [353, '>40 mg/dL']]);
  assert.deepEqual(short(noUnit), [['bun-creatinine-ratio', null], ['hdl-cholesterol', '35']]);
});

// Rows that can be read more than one way are flagged, from the second review.

/** id, value and whether the member has to check the layout. */
const checks = (rows) => rows.map((r) => [...short([r])[0], r.issues.includes('unclear-layout')]);
const TRIGLYCERIDES_GOAL = [[60, 'Triglycerides'], [200, '<150 mg/dL']];

test('more than one possible value before the range is unclear', () => {
  for (const marker of ['(1)', '1)', 'A, 01']) {
    for (const header of [[HEADER], []]) {
      const rows = find(...header, [[40, 'GLUCOSE'], [95, marker], [200, '88'], [330, '65-99 mg/dL']]);
      assert.deepEqual(checks(rows), [['glucose', '88', true]], marker);
      assert.deepEqual([rows[0].unit, rows[0].range.high], ['mg/dL', 99], marker);
    }
  }
  // Two dated results, where the dates aren't on the header line.
  const dated = [[40, 'LDL CHOLESTEROL'], [200, '160'], [260, '95'], [330, '<100 mg/dL']];
  for (const rows of [find(dated), find([[200, '03/03/2025'], [260, '02/03/2026']], [[40, 'Component'], [330, 'Reference Range']], dated)]) {
    assert.deepEqual(checks(rows), [['ldl-cholesterol', '160', true]]);
  }
  const stray = find(GLUCOSE, [[40, 'TSH'], [200, '2.5'], [260, 'repeated twice'], [330, '0.40-4.50 mIU/L']]);
  assert.deepEqual(checks(stray), [['glucose', '88', false], ['tsh', '2.5', true]]);
  assert.equal(stray[1].range.high, 4.5);
  assert.deepEqual(checks(find(HEADER, [[40, 'GLUCOSE'], [180, 'xx'], [200, '88']])), [['glucose', '88', true]]);
  // A flag beside a numeric range, or with no header, may not be the value.
  for (const header of [[HEADER], []]) {
    assert.deepEqual(checks(find(...header, [[40, 'GLUCOSE'], [200, 'HIGH'], [330, '65-99 mg/dL']])), [['glucose', 'HIGH', true]]);
    assert.deepEqual(checks(find(...header, [[40, 'LDL PATTERN'], [200, 'A'], [330, 'A']])), [['ldl-pattern', 'A', !header.length]]);
  }
});

test('lab codes, flags, units and labelled cells are not possible values', () => {
  assert.deepEqual(checks(find(HEADER, [[40, 'ALKALINE PHOSPHATASE'], [172, '01'], [205, '88'], [330, '35-144 U/L']])), [['alkaline-phosphatase', '88', false]]);
  assert.deepEqual(checks(find([[40, 'URINALYSIS']], [[40, 'GLUCOSE'], [95, '01'], [200, 'NEGATIVE'], [330, 'NEGATIVE']])), [['urine-glucose', 'NEGATIVE', false]]);
  assert.deepEqual(checks(find([[40, 'CRP'], [150, '01']], [[40, 'C-REACTIVE PROTEIN'], [150, '01'], [200, '<1.0'], [330, '<8.0 mg/dL']])).at(-1), ['crp', '<1.0', false]);
  for (const [printed, unit] of [['mg/dL', 'mg/dL'], ['K/uL', '10*3/uL'], ['x10E3/uL', '10*3/uL'], ['x10^9/L', 'x10^9/L']]) {
    const [row] = find([[40, 'GLUCOSE'], [200, '115'], [222, 'H'], [260, printed], [330, '65-99']]);
    assert.deepEqual([...checks([row])[0], row.unit, row.flag, row.range.high], ['glucose', '115', false, unit, 'H', 99]);
  }
  const labelled = find(
    [[40, 'Tests'], [150, 'Order'], [200, 'Result'], [240, 'Flag'], [270, 'Units'], [300, 'Status'], [350, 'Reference Interval'], [480, 'Lab']],
    [[40, 'GLUCOSE'], [150, 'X7'], [200, '115'], [240, 'High'], [270, 'mg/dL'], [300, 'Final'], [350, '65-99'], [480, '01']],
    [[40, 'ANTI-CCP'], [150, 'X7'], [200, '88'], [270, 'U'], [300, 'Final'], [350, '<20'], [480, '01']]);
  assert.deepEqual(checks(labelled), [['glucose', '115', false], [null, '88', false]]);
  assert.deepEqual(labelled.map((r) => [r.unit, r.range.high, r.flag]), [['mg/dL', 99, 'H'], ["[arb'U]", 20, null]]);
  assert.deepEqual(checks(find(HEADER, [[40, 'GLUCOSE'], [180, '*'], [200, '88'], [330, '65-99 mg/dL']])), [['glucose', '88', false]]);
  // With nothing else to read, the code may be all that was printed.
  assert.deepEqual(checks(find(HEADER, [[40, 'GLUCOSE'], [200, '01'], [330, '65-99 mg/dL']])), [['glucose', '01', true]]);
});

test('a comparator value with no numeric range beside it is unclear', () => {
  const panel = [[[43, 'LIPID PANEL Collected: 02/03/2026 04:05 PM UTC']], [[53.5, 'LDL CHOLESTEROL'], [260, '131 H'], [330, '<100 mg/dL']]];
  assert.deepEqual(checks(find(HEADER, ...panel, [[60, 'Treatment goals']], TRIGLYCERIDES_GOAL)),
    [['ldl-cholesterol', '131', false], ['triglycerides', '<150', true]]);
  assert.deepEqual(checks(find(HEADER, ...panel, TRIGLYCERIDES_GOAL))[1], ['triglycerides', '<150', true]);
  // Under a title at the name column, for every goal. None of them moves the name column.
  const goals = find(HEADER, LDL_ROW, [[40, 'Treatment goals']], TRIGLYCERIDES_GOAL, [[60, 'HDL cholesterol'], [200, '>40 mg/dL']], [[72, 'MADE UP'], [200, '7']]);
  assert.deepEqual(checks(goals), [['ldl-cholesterol', '131', false], ['triglycerides', '<150', true], ['hdl-cholesterol', '>40', true], [null, null, false]]);
  const marked = find([[72, '! LDL CHOLESTEROL'], [240, '131 MG/DL'], [408, '<100']], [[102, 'Treatment goals']], [[102, 'Triglycerides'], [240, '<150 mg/dL']]);
  assert.deepEqual(checks(marked)[1], ['triglycerides', '<150', true]);
  // A word is no range either. A real range is enough, also when it continues below.
  assert.equal(find([[40, 'FERRITIN'], [200, '<5 ng/mL'], [330, 'Deficiency']])[0].issues.length, 1);
  assert.equal(find(HEADER, [[40, 'FERRITIN'], [200, '<5'], [330, '38-']], [[330, '380 ng/mL']])[0].issues.length, 0);
});

test('a word with a numeric range on the line below a name is unclear', () => {
  const below = (...cells) => checks(find([[40, 'VITAMIN D, 25-HYDROXY, TOTAL']], cells));
  assert.deepEqual(below([120, 'Deficiency'], [240, '<20 ng/mL']), [['vitamin-d', 'Deficiency', true]]);
  assert.deepEqual(below([120, '35'], [240, '30-100 ng/mL']), [['vitamin-d', '35', false]]);
  assert.deepEqual(checks(find([[40, 'ANA SCREEN']], [[120, 'POSITIVE'], [240, 'NEGATIVE']])), [['ana-screen', 'POSITIVE', false]]);
});

test('an unclear line below a name is not its result', () => {
  assert.deepEqual(short(find([[84, 'GLUCOSE']], [[150, 'FERRITIN'], [240, '50 ng/mL'], [408, '38-380']])), [['glucose', null], ['ferritin', null]]);
  for (const x of [40, 55]) assert.deepEqual(short(find([[40, 'FERRITIN']], [[x, '15 ng/mL'], [200, 'Deficiency']]))[0], ['ferritin', null]);
});

test('a line that names urine and gives no row makes the context urine', () => {
  const sodium = [[40, 'SODIUM'], [200, '80'], [330, '28-272 mmol/L']];
  for (const heading of [
    [[40, 'ELECTROLYTES, RANDOM URINE'], [330, 'FINAL']], [[40, 'ELECTROLYTES, RANDOM URINE'], [200, 'Status: Final']],
    [[40, 'ELECTROLYTES, RANDOM URINE'], [200, 'FINAL']], [[40, 'ELECTROLYTES, RANDOM URINE:']],
    [[40, 'Electrolytes in a random urine specimen']], [[40, 'Microalbumin/creatinine ratio in random urine']],
    [[40, 'Protein and creatinine ratio, random urine, with the reflex']],
  ]) {
    for (const x of [40, 50]) {
      assert.deepEqual(checks(find(HEADER, GLUCOSE, heading, [[x, 'SODIUM'], ...sodium.slice(1)])), [['glucose', '88', false], ['urine-sodium', '80', true]], heading[0][1]);
    }
  }
  // A sentence may be a note: the blood test stays, but has to be checked.
  for (const note of ['Results obtained from urine specimens left standing overnight', 'or when urine output falls too low']) {
    assert.deepEqual(checks(find(HEADER, GLUCOSE, [[40, note]], sodium, [[40, 'LIPID PANEL']], LDL_ROW)),
      [['glucose', '88', false], ['sodium', '80', true], ['ldl-cholesterol', '131', false]], note);
  }
  const note = [[40, 'Results obtained from urine specimens left standing overnight']];
  assert.deepEqual(checks(find(HEADER, note, [[40, 'ELECTROLYTES']], sodium, [[40, 'ALBUMIN, URINE'], [200, '7'], [330, '1-9 mg/dL']])),
    [['sodium', '80', true], ['albumin-urine', '7', false]]);
  // So may a line that replaces a urine heading, unless it names a panel.
  const urine = [[[40, 'ELECTROLYTES, RANDOM URINE']], [[40, 'MADE UP'], [200, '7'], [330, '1-9 mmol/L']]];
  for (const note of ['RESULT CONFIRMED BY REPEAT ANALYSIS', 'Result confirmed by repeat analysis']) {
    assert.deepEqual(checks(find(HEADER, ...urine, [[40, note]], sodium)), [[null, '7', false], ['sodium', '80', true]], note);
  }
  assert.deepEqual(checks(find(HEADER, ...urine, [[40, 'METABOLIC PANEL']], sodium)), [[null, '7', false], ['sodium', '80', false]]);
  // In line with the panel's tests.
  const inside = find(HEADER, [[40, 'METABOLIC PANEL']], [[50, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], [[50, 'RANDOM URINE']], [[50, 'SODIUM'], ...sodium.slice(1)]);
  assert.deepEqual(checks(inside), [['glucose', '88', false], ['urine-sodium', '80', true]]);
  const culture = find(HEADER, [[40, 'CULTURE, URINE'], [200, 'No growth']], sodium);
  assert.deepEqual(checks(culture), [[null, 'No growth', false], ['sodium', '80', false]]);
});

test('a line below a blood test that names urine makes it unclear', () => {
  const row = [[40, 'SODIUM'], [200, '80'], [330, '28-272 mmol/L']];
  for (const header of [[HEADER], []]) {
    assert.deepEqual(checks(find(...header, row, [[40, 'RANDOM URINE']])), [['sodium', '80', true]]);
    // A urinalysis heading is no part of a name.
    assert.deepEqual(checks(find(...header, row, [[40, 'URINALYSIS, COMPLETE']], [[40, 'WBC'], [200, '0-5'], [330, '< OR = 5 /HPF']])),
      [['sodium', '80', false], ['urine-wbc', '0-5', false]]);
  }
});

test('a table with dates in any format is skipped', () => {
  for (const [older, newer] of [['Mar 3, 2025', 'Feb 3, 2026'], ['2025-03-03', '2026-02-03'], ['March 3, 2025', 'February 3, 2026']]) {
    const both = [[40, 'LDL CHOLESTEROL'], [200, '160'], [260, '95'], [330, '<100 mg/dL']];
    for (const first of ['Test Name', 'Component']) {
      assert.deepEqual(checks(find([[40, first], [200, older], [260, newer], [330, 'Reference Range']], both)), [['ldl-cholesterol', null, false]], older);
    }
    // Newest first, with a blank current cell.
    const blank = find([[40, 'Test Name'], [200, newer], [260, older], [330, 'Reference Range']], [both[0], both[2], both[3]]);
    assert.deepEqual(checks(blank), [['ldl-cholesterol', null, false]], newer);
  }
});

test('a word left of the value column is the value if nothing else is', () => {
  const split = find(HEADER, [[40, 'HEPATITIS B'], [110, 'SURFACE AB'], [200, 'REACTIVE'], [330, 'NON-REACTIVE']]);
  assert.deepEqual([split[0].name, ...checks(split)[0]], ['HEPATITIS B SURFACE AB', null, 'REACTIVE', false]);
  const rows = find(HEADER, [[40, 'URINALYSIS, COMPLETE']], [[50, 'APPEARANCE'], [158, 'SLIGHTLY CLOUDY'], [330, 'CLEAR']]);
  assert.deepEqual(short(rows), [['urine-appearance', 'SLIGHTLY CLOUDY']]);
  assert.deepEqual(rows[0].range, { text: 'CLEAR' });
  const [cloudy] = find(HEADER, [[40, 'URINALYSIS, COMPLETE']], [[50, 'APPEARANCE'], [158, 'SLIGHTLY CLOUDY'], [260, 'A'], [330, 'CLEAR']]);
  assert.deepEqual([cloudy.entry?.id, cloudy.value.text, cloudy.flag], ['urine-appearance', 'SLIGHTLY CLOUDY', 'A']);
  // It could also be the rest of a name whose result is blank.
  assert.deepEqual(checks(find(HEADER, [[40, 'CALCIUM'], [95, 'IONIZED'], [330, '4.8-5.6 mg/dL']])), [['calcium', 'IONIZED', true]]);
  const centred = find([[40, 'Test'], [235, 'Result'], [330, 'Reference Range']], GLUCOSE, [[40, 'TSH'], [200, '2.5'], [330, '0.40-4.50 mIU/L']]);
  assert.deepEqual(checks(centred), [['glucose', '88', false], ['tsh', '2.5', false]]);
  const [flagged] = find(HEADER, [[40, 'GLUCOSE'], [160, 'H'], [200, '115'], [330, '65-99 mg/dL']]);
  assert.deepEqual([...checks([flagged])[0], flagged.flag], ['glucose', '115', false, 'H']);
});

test('lines with cells of their own are not one name', () => {
  const titer = [[40, 'TITER'], [200, '7'], [330, '1-9']];
  for (const header of [[HEADER], []]) {
    assert.deepEqual(ids(find(...header, GLUCOSE, [[40, 'ANA'], [200, '5'], [330, '1-9']], titer)), ['glucose', null, null]);
    assert.ok(!ids(find(...header, GLUCOSE, [[40, 'ANA'], [330, '1-9']], titer)).includes('ana-titer'));
  }
});

test('comments are neither values nor tests', () => {
  assert.deepEqual(short(find(HEADER, [[40, 'GLUCOSE'], [200, 'See comment below.']])), [['glucose', null]]);
  assert.deepEqual(short(find(HEADER, GLUCOSE, [[60, 'Ferritin']])), [['glucose', '88']]);
});

test('units and ranges right of the previous result are kept', () => {
  const header = [[40, 'Test'], [220, 'Current Result and Flag'], [330, 'Previous Result and Date'], [430, 'Units'], [490, 'Reference Interval']];
  for (const code of [[], [[95, '01']]]) {
    const rows = find(header,
      [[40, 'Glucose'], ...code, [220, '88'], [430, 'mg/dL'], [490, '70-99']],
      [[40, 'TSH'], ...code, [220, '2.5'], [330, '2.1'], [370, '03/03/2025'], [430, 'mIU/L'], [490, '0.450-4.500']],
      [[40, 'Ferritin'], ...code, [220, '<5'], [250, 'Low'], [430, 'ng/mL'], [490, '38-380']],
      // Only an older result.
      [[40, 'Sodium'], ...code, [330, '150'], [370, '03/03/2025'], [430, 'mmol/L'], [490, '134-144']]);
    assert.deepEqual(short(rows).slice(0, 3), [['glucose', '88'], ['tsh', '2.5'], ['ferritin', '<5']]);
    assert.deepEqual(rows.slice(0, 3).map((r) => [r.unit, r.range.high, r.flag, r.issues.length]), [['mg/dL', 99, null, 0], ['m[IU]/L', 4.5, null, 0], ['ng/mL', 380, 'L', 0]]);
    assert.ok(rows[3].value === null || rows[3].issues.length, 'never the older result');
    assert.notEqual(rows[3].value?.text, '150');
    // The flag of an older result isn't this one's.
    assert.equal(find(header, [[40, 'TSH'], ...code, [220, '2.5'], [330, '5.1'], [360, 'H'], [430, 'mIU/L'], [490, '0.450-4.500']])[0].flag, null);
  }
});

test('a comment with a range label never starts a skipped table', () => {
  const unknown = [[40, 'ANTI-CCP'], [200, '88'], [330, '<20 U']];
  for (const note of [
    [[60, 'As of 01/06/2025'], [200, 'Reference range: <4.0']], [[60, 'As of'], [120, '01/06/2025'], [200, 'Reference range: <4.0']],
    [[60, 'Effective 01/06/2025'], [200, 'Reference range has changed']],
  ]) assert.deepEqual(short(find(HEADER, GLUCOSE, note, unknown, LDL_ROW)), [['glucose', '88'], [null, '88'], ['ldl-cholesterol', '131']], note.at(-1)[1]);
  const titled = find([[40, 'Lipid Panel 02/03/2026'], [200, 'Result'], [330, 'Reference Range']], [[40, 'LDL CHOLESTEROL'], [200, '95'], [330, '<100 mg/dL']], unknown);
  assert.deepEqual(checks(titled), [['ldl-cholesterol', '95', false], [null, '88', false]]);
});

test('unknown tests under a heading may be indented as far as known ones', () => {
  const rows = find([[36, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']], [[36, 'HEPATITIS PANEL']],
    [[60, 'HEPATITIS A IGM'], [240, 'NON-REACTIVE'], [408, 'NON-REACTIVE']], [[60, 'HEPATITIS B SURFACE AG'], [240, 'REACTIVE'], [408, 'NON-REACTIVE']],
    [[60, 'HEPATITIS C AB'], [240, '0.2 S/CO'], [408, '<1.0']], [[60, 'Optimal'], [240, '<75']], [[36, 'TSH'], [240, '2.5 MIU/L'], [408, '0.40-4.50']]);
  assert.deepEqual(checks(rows), [['glucose', '88', false], [null, 'NON-REACTIVE', false], [null, 'REACTIVE', false], [null, '0.2', false], ['tsh', '2.5', false]]);
  const numbers = find([[36, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']], [[36, 'HEPATIC PANEL']],
    [[60, 'ANION GAP'], [240, '5'], [408, '1-9']], [[60, 'SODIUM'], [240, '140 MMOL/L'], [408, '135-146']]);
  assert.deepEqual(checks(numbers), [['glucose', '88', false], [null, '5', false], ['sodium', '140', false]]);
  const component = find([[40, 'PROLACTIN']], [[64, 'MACROPROLACTIN'], [240, '50 ng/mL'], [408, '38-380']]);
  assert.deepEqual(short(component), [[null, '50']]);
  assert.deepEqual(short(find(GLUCOSE, [[40, 'MADE UP'], [200, 'TNP']])), [['glucose', '88'], [null, null]]);
});

// From the third review, with the real dictionary: it says which blood tests are also measured in urine.
const realDict = await loadDict();
const checkReal = (...lines) => checks(findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict));
const GLUCOSE_43 = [[43, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']];
const SODIUM = [[43, 'SODIUM'], [200, '80'], [330, '28-272 mmol/L']];
const POTASSIUM = [[43, 'POTASSIUM'], [200, '40'], [330, '12-129 mmol/L']];

test('a urine heading sets the context whatever is printed beside it', () => {
  for (const text of ['Corrected', 'Complete', 'Reported', 'Amended', 'Edited Result - FINAL', 'FINAL', 'IG', '01']) {
    assert.deepEqual(checkReal(HEADER, GLUCOSE_43, [[43, 'ELECTROLYTES, RANDOM URINE'], [330, text]], SODIUM), [['glucose', '88', true], ['urine-sodium', '80', true]], text);
  }
  // A test's own name can be the heading.
  for (const title of [[[43, 'SODIUM, RANDOM URINE']], [[43, 'SODIUM, RANDOM URINE:']], [[43, 'CREATININE, RANDOM']]]) {
    const rest = title[0][1].endsWith('RANDOM') ? [[[43, 'URINE']]] : [];
    assert.deepEqual(checkReal(HEADER, GLUCOSE_43, title, ...rest, SODIUM).slice(0, 2), [['glucose', '88', !rest.length], ['urine-sodium', '80', true]], title[0][1]);
  }
  assert.deepEqual(checkReal(HEADER, [[43, 'SODIUM, RANDOM URINE'], [330, 'Corrected']], SODIUM), [['urine-sodium', null, false], ['sodium', '80', true]]);
});

test('a test name can be a title or have its values on the next line', () => {
  const below = checkReal([[72, 'SODIUM, RANDOM URINE']], [[240, '80 MMOL/L'], [408, '28-272']]);
  assert.deepEqual(below, [['urine-sodium', '80', false]]);
  const title = [[43, 'CORTISOL, TOTAL'], [172, 'Collected: 02/03/2026 04:05 PM UTC']];
  for (const x of [43, 53.5]) {
    const cortisol = [[x, 'CORTISOL, TOTAL'], [200, '9.9'], [330, 'mcg/dL']];
    for (const header of [[HEADER], []]) assert.deepEqual(checkReal(...header, title, cortisol), [['cortisol-total', '9.9', false]]);
  }
  assert.deepEqual(checkReal(HEADER, [...GLUCOSE_43, [480, 'Collected: 02/03/2026']], SODIUM), [['glucose', '88', false], ['sodium', '80', false]]);
});

test("a title's specimen holds for all its tests, and one in a page header for none", () => {
  const tests = [[[50, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], [[50, 'APPEARANCE']], [[50, 'ALBUMIN'], [200, '4.1'], [330, '3.6-5.1 g/dL']]];
  const found = (...headings) => findResults([HEADER, ...headings.map((h) => [[40, h]]), ...tests].map((cells, i) => L(100 + 12 * i, cells)), realDict)
    .filter((r) => r.value).map((r) => r.entry?.id ?? null);
  for (const title of ['CHEMISTRY, PLEURAL FLUID', 'CHEMISTRY, PLEURAL FLUID Collected: 02/03/2026 04:05 PM UTC']) assert.deepEqual(found(title), [null, null], title);
  for (const note of ['Patient Name: Fluid Street Clinic', 'Fasting: drink fluids as needed']) assert.deepEqual(found(note), ['glucose', 'albumin'], note);
});

test('a level that may be free or total is listed without a code', () => {
  for (const [title, name, value, range] of [['PHENYTOIN, FREE', 'PHENYTOIN', '1.2', '1.0-2.0 mcg/mL'], ['LITHIUM, RBCS', 'LITHIUM', '0.3', 'mmol/L'], ['VALPROIC ACID, TOTAL AND FREE', 'VALPROIC ACID', '80', '50-100 mcg/mL']]) {
    for (const x of [50, 60]) {
      const rows = findResults([HEADER, [[40, title]], [[x, name], [200, value], [330, range]]].map((cells, i) => L(100 + 12 * i, cells)), realDict);
      assert.deepEqual(rows.map((r) => [r.entry, r.name, r.rawText.includes(value)]), [[null, name, true]], `${title} ${x}`);
    }
  }
});

test('a lone "U" is the unit of an antibody, and makes no other result sure', () => {
  const read = (name, ...cells) => {
    const [row] = findResults([HEADER, [[40, name], ...cells]].map((c, i) => L(100 + 12 * i, c)), realDict);
    return [row.value?.text, row.unit, codeFor(row.entry, row.unit, row.value)];
  };
  const name = 'ACTIN (SMOOTH MUSCLE) ANTIBODY (IGG)';
  for (const cells of [[[200, '<20'], [330, '<20 U']], [[200, '<20 U'], [330, '<20']], [[200, '<20'], [260, 'U'], [330, '<20']]]) assert.deepEqual(read(name, ...cells), ['<20', "[arb'U]", '44706-0']);
  for (const cells of [[[200, '88 U'], [330, '65-99 mg/dL']], [[200, '88'], [260, 'U'], [330, '65-99 mg/dL']]]) assert.deepEqual(read('GLUCOSE', ...cells), ['88', "[arb'U]", undefined]);
});

test('antibiotics tested on a germ are no blood levels, also when the germ has a line of its own', () => {
  const found = (...rows) => findResults([HEADER, ...rows].map((cells, i) => L(100 + 12 * i, cells)), realDict).filter((r) => r.value).map((r) => r.entry?.id ?? null);
  const culture = [[[40, 'CULTURE, BLOOD']], [[50, 'TEST STATUS: FINAL']], [[50, 'SPECIMEN SOURCE: BLOOD']]];
  const drugs = (x) => [[[x, 'GENTAMICIN'], [200, '<=1'], [330, 'mcg/mL']], [[x, 'VANCOMYCIN'], [200, '2'], [330, 'mcg/mL']]];
  const LITHIUM = [[40, 'LITHIUM'], [200, '0.8'], [330, '0.6-1.2 mmol/L']];
  for (const [germ, drug] of [[40, 40], [40, 50], [50, 50]]) {
    assert.deepEqual(found(...culture, [[germ, 'STAPHYLOCOCCUS AUREUS']], ...drugs(drug)), [null, null], `${germ} ${drug}`);
    assert.deepEqual(found([[40, 'CULTURE, BLOOD Collected: 02/03/2026']], [[germ, 'ESCHERICHIA COLI']], ...drugs(drug), [[germ, 'KLEBSIELLA PNEUMONIAE']], ...drugs(drug)), [null, null, null, null], `${germ} ${drug}`);
  }
  // A culture that is a row itself.
  assert.deepEqual(found([[40, 'CULTURE, BLOOD'], [200, 'MIXED FLORA']], [[40, 'ESCHERICHIA COLI']], ...drugs(50)), [null, null, null]);
  // Any other title or test ends it, and so does a test left of the culture's lines.
  for (const title of ['LITHIUM', 'THERAPEUTIC DRUG PANEL', 'DRUG LEVELS Collected: 02/03/2026', 'THERAPEUTIC DRUG MONITORING', 'DRUG LEVELS', 'TOXICOLOGY']) {
    assert.deepEqual(found(...culture, [[40, 'STAPHYLOCOCCUS AUREUS']], ...drugs(50), [[40, title]], [[50, 'LITHIUM'], ...LITHIUM.slice(1)]), [null, null, 'lithium'], title);
  }
  assert.deepEqual(found(...culture, [[40, 'TSH'], [200, '2.1'], [330, '0.40-4.50 mIU/L']], [[40, 'DRUG LEVELS']], ...drugs(50)), ['tsh', 'gentamicin', 'vancomycin']);
  assert.deepEqual(found(...culture, [[70, 'SPECIAL STAIN']], LITHIUM), ['lithium']);
  for (const title of ['THERAPEUTIC DRUG MONITORING', 'DRUG LEVELS', 'TOXICOLOGY']) {
    for (const x of [40, 50]) assert.deepEqual(found(...culture, [[40, 'STAPHYLOCOCCUS AUREUS']], ...drugs(50), [[40, title]], ...drugs(x)), [null, null, 'gentamicin', 'vancomycin'], title);
  }
  // A germ's line may name drugs too.
  for (const germ of ['MULTI-DRUG RESISTANT ESCHERICHIA COLI', 'LOW LEVEL GROWTH OF YEAST']) assert.deepEqual(found(...culture, [[40, germ]], ...drugs(50)), [null, null], germ);
  // A level at the antibiotics' own x has no title to end the culture, but no germ is tested for it.
  const TROUGH = [[40, 'VANCOMYCIN, TROUGH'], [200, '12.0'], [330, '10.0-20.0 mcg/mL']];
  assert.deepEqual(found(...culture, [[40, 'STAPHYLOCOCCUS AUREUS']], ...drugs(40), LITHIUM, TROUGH), [null, null, 'lithium', 'vancomycin-trough']);
});

test("a culture's specimen ends with its block", () => {
  const found = (...lines) => findResults([HEADER, ...lines].map((cells, i) => L(100 + 12 * i, cells)), realDict).filter((r) => r.value).map((r) => [r.entry?.id ?? null, ...r.issues]);
  const tests = { tsh: ['2.1', '0.40-4.50 mIU/L'], glucose: ['88', '65-99 mg/dL'], lithium: ['0.7', '0.6-1.2 mmol/L'] };
  const row = (x, id) => [[x, id.toUpperCase()], [200, tests[id][0]], [330, tests[id][1]]];
  for (const [title, source] of [
    ['SALMONELLA AND SHIGELLA, CULTURE', 'STOOL'], ['CULTURE, AEROBIC AND ANAEROBIC', 'ABDOMINAL FLUID'], ['CULTURE, URINE, ROUTINE', 'URINE'], ['CULTURE, BLOOD', 'BLOOD'], ['CULTURE, STOOL', 'STOOL'],
  ]) {
    const details = { 'MICRO NUMBER': '12345678', 'TEST STATUS': 'FINAL', 'SPECIMEN SOURCE': source, 'SPECIMEN QUALITY': 'ADEQUATE' };
    for (const x of [50, 60]) {
      // The last line may be the one that names the specimen.
      for (const labels of [Object.keys(details), ['TEST STATUS', 'SPECIMEN SOURCE']]) {
        for (const line of [(label) => [[x, `${label}: ${details[label]}`]], (label) => [[x, `${label}:`], [160, details[label]]]]) {
          const block = [[[40, title]], ...labels.map(line)];
          assert.deepEqual(found(...block, row(40, 'tsh'), row(40, 'lithium')), [['tsh'], ['lithium']], `${title} ${x}`);
          assert.equal(found(...block, row(40, 'glucose'))[0][0], 'glucose', `${title} ${x}`);
        }
      }
    }
  }
  // Tests indented under such lines are from that specimen.
  for (const note of ['Fasting: NO', 'SPECIMEN SOURCE: PLEURAL FLUID', 'TEST STATUS: FINAL']) {
    for (const x of [50, 60]) assert.deepEqual(found([[40, 'CHEMISTRY, PLEURAL FLUID']], [[50, note]], row(x, 'glucose'), row(x, 'tsh')), [[null], [null]], `${note} ${x}`);
  }
  assert.deepEqual(found([[40, 'CHEMISTRY']], [[60, 'SPECIMEN SOURCE: PLEURAL FLUID']], row(60, 'glucose')), [[null]]);
  // So may be those at the title's own x, if nothing says that it is a culture.
  for (const note of ['Fasting: NO', 'SPECIMEN SOURCE: PLEURAL FLUID']) assert.deepEqual(found([[40, 'CHEMISTRY, PLEURAL FLUID']], [[50, note]], row(40, 'glucose')), [[null]], note);
  const urine = (...lines) => found([[40, 'URINALYSIS']], ...lines, [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']], [[40, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']]);
  for (const note of ['Fasting: NO', 'Comment: first morning', 'SPECIMEN SOURCE: URINE']) assert.deepEqual(urine([[50, note]]), [['urine-color'], ['urine-glucose']], note);
});

test('blood alcohol is printed in mg/dL and in g/dL(%), and both are read', () => {
  for (const unit of ['g/dL(%)', 'g/dL (%)']) {
    for (const second of [[[200, '0.080'], [330, `<0.010 ${unit}`]], [[200, `0.080 ${unit}`], [330, '<0.010']], [[200, '0.080'], [260, unit], [330, '<0.010']]]) {
      const lines = [HEADER, [[40, 'ALCOHOL, ETHYL'], [200, '80'], [330, '<10 mg/dL']], [[40, 'ALCOHOL, ETHYL'], ...second]];
      const rows = findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict);
      assert.deepEqual(rows.map((r) => [r.entry?.id, r.value?.text, r.unit, r.issues]), [['ethyl-alcohol-blood', '80', 'mg/dL', []], ['ethyl-alcohol-blood', '0.080', 'g/dL', []]], JSON.stringify(second));
    }
  }
});

const VIRAL_LOADS = [
  ['HEPATITIS C VIRAL RNA, QUANTITATIVE, REAL-TIME PCR', 'IU/mL', '11011-4', '38180-6'],
  ['HEPATITIS B VIRUS DNA, QUANTITATIVE, REAL-TIME PCR', 'IU/mL', '42595-9', '48398-2'],
  ['HIV-1 RNA, QUANTITATIVE, REAL-TIME PCR', 'copies/mL', '20447-9', '29541-0'],
  ['CYTOMEGALOVIRUS DNA, QUANTITATIVE, REAL-TIME PCR', 'IU/mL', '72493-0', '72494-8'],
  ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE, REAL-TIME PCR', 'IU/mL', '43730-1', '108213-0'],
];
/** Value and code of each row. */
const coded = (...lines) => findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict)
  .map((r) => [r.value?.text ?? null, r.entry ? codeFor(r.entry, r.unit, r.value) ?? null : null]);

test('a viral load and its logarithm have codes of their own, also with their unit behind a range in words', () => {
  for (const [name, unit, amount, log] of VIRAL_LOADS) {
    const load = (value, ...range) => [[[40, name], [200, value], [330, range[0]]], ...range.slice(1).map((text) => [[330, text]])];
    for (const words of ['NOT DETECTED', 'None Detected', 'Negative']) {
      assert.deepEqual(coded(HEADER, ...load('1250000', `${words} ${unit}`), ...load('6.10', `${words} Log ${unit}`)), [['1250000', amount], ['6.10', log]], `${name} ${words}`);
      assert.deepEqual(coded(HEADER, ...load('6.10', words, `Log ${unit}`)), [['6.10', log]], `${name} ${words}, unit below`);
      assert.deepEqual(coded(HEADER, ...load('6.10', `${words} Log`, unit)), [['6.10', log]], `${name} ${words} Log, unit below`);
      const myQuest = [[57, name], [356, '6.10'], [420, `Reference Range: ${words} Log ${unit}`]];
      assert.deepEqual(coded([[57, 'Analyte'], [356, 'Value']], myQuest), [['6.10', log]], `${name} ${words}, MyQuest`);
    }
    assert.deepEqual(coded(HEADER, ...load('NOT DETECTED', `NOT DETECTED ${unit}`), ...load('NOT DETECTED', `NOT DETECTED Log ${unit}`)), [['NOT DETECTED', amount], ['NOT DETECTED', log]], name);
    assert.deepEqual(coded(HEADER, ...load('NOT DETECTED', 'NOT DETECTED')), [['NOT DETECTED', amount]], name);
    // "<20" alone would be detected below the limit.
    for (const text of ['NOT DETECTED', 'DETECTED']) {
      assert.deepEqual(coded(HEADER, ...load(`<20 ${text}`, `NOT DETECTED ${unit}`), ...load(`<1.30 ${text}`, `NOT DETECTED Log ${unit}`)), [[`<20 ${text}`, amount], [`<1.30 ${text}`, log]], name);
    }
    assert.deepEqual(coded(HEADER, ...load('<1.30 NOT DETECTED', 'NOT DETECTED')), [['<1.30 NOT DETECTED', null]], name);
    // Without a unit, or with one that isn't known, a number may be either.
    for (const range of ['NOT DETECTED', 'NOT DETECTED Log kcps/mL']) assert.deepEqual(coded(HEADER, ...load('6.10', range)), [['6.10', null]], `${name} ${range}`);
    assert.deepEqual(coded(HEADER, [[40, name], [200, '6.10']]), [['6.10', null]], name);
  }
  assert.deepEqual(coded(HEADER, [[40, VIRAL_LOADS[0][0]], [200, '6.10'], [330, '<1.18 LogIU/mL']]), [['6.10', '38180-6']]);
});

test('a unit behind a range in words gives a dipstick in words none, and a number its own', () => {
  const urine = (name, value) => coded(HEADER, [[43, 'URINALYSIS Collected: 02/03/2026 04:05 PM UTC']], [[53.5, name], [200, value], [330, 'NEGATIVE mg/dL']]);
  for (const [name, code] of [['GLUCOSE', '25428-4'], ['KETONES', realDict.match('KETONES', 'URINALYSIS').codes['']], ['PROTEIN', realDict.match('PROTEIN', 'URINALYSIS').codes['']]]) {
    assert.deepEqual(urine(name, 'NEGATIVE'), [['NEGATIVE', code]], name);
  }
  assert.deepEqual(urine('GLUCOSE', '500'), [['500', '5792-7']]);
});

test('a status read as the result of a urine heading leaves urine nearby', () => {
  for (const text of ['IG', 'Corrected', '01']) {
    for (const header of [[HEADER], []]) {
      const rows = checkReal(...header, GLUCOSE_43, [[43, 'ELECTROLYTES, RANDOM URINE'], [200, text]], SODIUM);
      assert.deepEqual(rows.at(-1), ['sodium', '80', true], text);
    }
  }
  assert.deepEqual(checkReal(HEADER, GLUCOSE_43, [[43, 'ZORB, URINE'], [200, 'A POSITIVE']], SODIUM).at(-1), ['sodium', '80', true]);
  for (const result of [[[200, 'No growth']], [[200, 'NEGATIVE'], [330, 'NEGATIVE']], [[200, '7']]]) {
    assert.deepEqual(checkReal(HEADER, GLUCOSE_43, [[43, 'MADE UP, URINE'], ...result], SODIUM).at(-1), ['sodium', '80', false], result[0][1]);
  }
});

test('a urine heading that another line ends is still nearby', () => {
  assert.deepEqual(checkReal([[72, 'URINE ELECTROLYTES']], [[84, 'SODIUM'], [240, '80 MMOL/L'], [408, '28-272']], [[72, 'CONFIRMED BY REPEAT']],
    [[84, 'POTASSIUM'], [240, '40 MMOL/L'], [408, '12-129']]), [['urine-sodium', '80', true], ['potassium', '40', true]]);
  const urine = [HEADER, [[43, 'URINE ELECTROLYTES']], SODIUM];
  for (const note of ['CONFIRMED BY REPEAT', 'COMPARE WITH SERUM VALUES', 'SEE BLOOD RESULTS']) {
    assert.deepEqual(checkReal(...urine, [[43, note]], POTASSIUM), [['urine-sodium', '80', true], ['potassium', '40', true]], note);
  }
  // A dated heading or one that names a panel ends it. Two headings in a row count as one.
  for (const headings of [['ELECTROLYTES Collected: 02/03/2026 04:05 PM UTC'], ['METABOLIC PANEL'], ['CHEMISTRY'], ['CONFIRMED BY REPEAT', 'ELECTROLYTES']]) {
    assert.deepEqual(checkReal(...urine, ...headings.map((h) => [[43, h]]), POTASSIUM), [['urine-sodium', '80', true], ['potassium', '40', headings.length > 1]], headings[0]);
  }
  assert.deepEqual(checkReal(HEADER, [[43, 'URINE ELECTROLYTES']], [[43, 'CONFIRMED BY REPEAT']], SODIUM, [[43, 'ELECTROLYTES']], POTASSIUM),
    [['sodium', '80', true], ['potassium', '40', false]]);
  for (const centred of [[[280, 'URINE CHEMISTRY']], [[60, 'Measured in urine:']]]) {
    assert.deepEqual(checkReal(HEADER, GLUCOSE_43, centred, SODIUM), [['glucose', '88', true], ['sodium', '80', true]]);
  }
});

test('blood tests after a urinalysis are only unclear if urine has the same test and unit', () => {
  const row = (name, value, range) => [[40, name], [200, value], [330, range]];
  const blood = (heading) => checkReal(HEADER, [[40, 'URINALYSIS']], row('PH', '9.5', '5.0-8.0'), row('COLOR', 'YELLOW', 'YELLOW'),
    [[40, heading]], row('GLUCOSE', '88', '65-99 mg/dL'), row('SODIUM', '150', '135-146 mmol/L'), row('POTASSIUM', '6.5', '3.5-5.3 mmol/L'), row('CALCIUM', '11.5', '8.6-10.3 mg/dL'),
    [[40, 'HEMATOLOGY']], row('WBC', '15.5', '3.8-10.8 Thousand/uL'), row('HEMOGLOBIN', '19.5', '13.2-17.1 g/dL'), [[40, 'THYROID']], row('TSH', '9.1', '0.40-4.50 mIU/L')).slice(2);
  for (const heading of ['CHEMISTRY', 'METABOLIC PANEL']) {
    assert.deepEqual(blood(heading), [['glucose', '88', false], ['sodium', '150', false], ['potassium', '6.5', false], ['calcium', '11.5', false],
      ['wbc', '15.5', false], ['hemoglobin', '19.5', false], ['tsh', '9.1', false]], heading);
  }
  assert.deepEqual(blood('SERUM TESTS').filter(([, , isUnclear]) => isUnclear).map(([id]) => id), ['glucose', 'sodium', 'potassium', 'calcium']);
});

test('a urine test that shares its name and unit with a blood test is only certain if urine is', () => {
  // A note that names urine, inside a blood panel.
  const creatinine = (x) => [[x, 'CREATININE'], [240, '2.9 MG/DL'], [408, '0.6-1.3']];
  for (const panel of ['Panel: (2) METABOLIC', 'METABOLIC PANEL Collected: 02/03/2026 04:05 PM UTC']) {
    for (const note of ['Confirm with random urine', 'SODIUM MAY CHANGE WHEN URINE OUTPUT IS LOW']) {
      const rows = checkReal([[72, panel]], [[84, 'GLUCOSE'], [240, '88 MG/DL'], [408, '65-99']], [[84, note]], creatinine(84));
      assert.ok(rows[1][1] === '2.9' && rows[1][2], note);
    }
  }
  const dated = (text) => [[43, `${text} Collected: 02/03/2026 04:05 PM UTC`]];
  const indented = [[53.5, 'SODIUM'], ...SODIUM.slice(1)];
  assert.deepEqual(checkReal(HEADER, dated('ELECTROLYTES, RANDOM URINE'), indented), [['urine-sodium', '80', false]]);
  // An unclear first row doesn't keep the next panel from being read.
  assert.deepEqual(checkReal(HEADER, [[43, 'URINE ELECTROLYTES']], SODIUM, [[43, 'METABOLIC PANEL']], POTASSIUM, GLUCOSE_43),
    [['urine-sodium', '80', true], ['potassium', '40', false], ['glucose', '88', false]]);
  // Not indented, it may be the next test.
  assert.deepEqual(checkReal(HEADER, dated('URINALYSIS'), SODIUM), [['urine-sodium', '80', true]]);
  assert.deepEqual(checkReal(HEADER, [[43, 'URINALYSIS']], [[43, 'SODIUM, URINE'], ...SODIUM.slice(1)]), [['urine-sodium', '80', false]]);
  // A panel's name is never the second line of a dated heading.
  assert.deepEqual(checkReal(HEADER, dated('URINALYSIS'), [[43, 'COMPREHENSIVE METABOLIC PANEL']], SODIUM, GLUCOSE_43), [['sodium', '80', false], ['glucose', '88', false]]);
});

test('the rest of a name below its value', () => {
  // "RANDOM URINE" could also be the next heading.
  const creatinine = [[43, 'CREATININE'], [200, '110'], [330, '20-320 mg/dL']];
  for (const header of [[HEADER], []]) {
    assert.deepEqual(checkReal(...header, creatinine, [[43, 'RANDOM URINE']]), [['urine-creatinine', '110', true]]);
    assert.deepEqual(checkReal(...header, [[43, 'CREATININE, RANDOM'], ...creatinine.slice(1)], [[43, 'URINE']]), [['urine-creatinine', '110', false]]);
    assert.deepEqual(checkReal(...header, [[43, 'CREATININE,'], ...creatinine.slice(1)], [[43, 'RANDOM URINE']]), [['urine-creatinine', '110', false]]);
    assert.deepEqual(checkReal(...header, [[43, 'CALCIUM'], [200, '7.1'], [330, '4.8-5.6 mg/dL']], [[43, 'IONIZED']]), [['calcium-ionized', '7.1', false]]);
    // A rest that the page doesn't know may still make it another test.
    assert.deepEqual(checkReal(...header, [[43, 'CALCIUM'], [200, '4.9'], [330, '4.8-5.6 mg/dL']], [[43, 'IONIZED, WB']], SODIUM), [['calcium', '4.9', true], ['sodium', '80', false]]);
    // So may a word that the dictionary has no test for.
    for (const rest of ['CORRECTED', '(CORRECTED)', 'ADJUSTED, WB', 'CORRECTED FOR ALBUMIN']) {
      assert.deepEqual(checkReal(...header, [[43, 'CALCIUM'], [200, '9.9'], [330, '8.6-10.3 mg/dL']], [[43, rest]], SODIUM), [['calcium', '9.9', true], ['sodium', '80', false]], rest);
    }
    assert.deepEqual(checkReal(...header, [[43, 'GAMMA']], [[43, 'GLOBULIN'], [200, '2.9'], [330, '0.8-1.7 g/dL']]), [['gamma-globulin', '2.9', false]]);
  }
  // The member sees that line with the row.
  const [calcium] = findResults([[[43, 'CALCIUM'], [200, '4.9'], [330, '4.8-5.6 mg/dL']], [[43, 'IONIZED, WB']]].map((cells, i) => L(100 + 12 * i, cells)), realDict);
  assert.equal(calcium.rawText, 'CALCIUM  4.9  4.8-5.6 mg/dL\nIONIZED, WB');
  // At any x, as long as it has no result of its own and no date.
  assert.deepEqual(checkReal(HEADER, creatinine, [[280, 'URINE CHEMISTRY']]), [['creatinine', '110', true]]);
  assert.deepEqual(checkReal(HEADER, creatinine, [[43, 'ALBUMIN, URINE'], [200, '7'], [330, '1-9 mg/dL']]), [['creatinine', '110', false], ['urine-albumin', '7', false]]);
  assert.deepEqual(checkReal(HEADER, creatinine, [[43, 'ALBUMIN, RANDOM URINE Collected: 02/03/2026 04:05 PM UTC']]), [['creatinine', '110', false]]);
});

test('rows are unclear if the header has no single value column', () => {
  const old = [[40, 'LDL CHOLESTEROL'], [260, '160'], [330, '<100 mg/dL']];
  const range = [330, 'Reference Range'];
  for (const [newer, older] of [['03-Feb-2026', '03-Mar-2025'], ['3 Feb 2026', '3 Mar 2025'], ['Feb 3 2026', 'Mar 3 2025'], ['02-03-2026', '03-03-2025'], ['Feb 2026', 'Mar 2025'],
    ['Feb 3, 2026', 'Mar 3, 2025'], ['02/03/2026 08:15', '03/03/2025 09:30'], ['02/03/26', '03/03/25'], ['2026-02-03', '2025-03-03'], ['Current', 'Older']]) {
    const rows = checkReal([[40, 'Test Name'], [200, newer], [260, older], range], old);
    assert.ok(rows[0][1] === null || rows[0][2], newer);
    if (newer === 'Current') continue;
    const dates = [[200, newer], [260, older]];
    const header = [[40, 'Test Name'], [200, 'Result'], range];
    for (const table of [[dates, header], [header, dates], [[[40, 'Date'], ...dates], header]]) assert.deepEqual(checkReal(...table, old), [['ldl-cholesterol', '160', true]], newer);
  }
  assert.deepEqual(checkReal([[40, 'Test Name'], [200, 'Result'], [260, 'Result'], range], old), [['ldl-cholesterol', '160', true]]);
  const current = [[40, 'LDL CHOLESTEROL'], [200, '95'], [330, '<100 mg/dL']];
  for (const label of ['Result', 'Results', 'Your Result', 'Your Value', 'Value', 'Test Result', 'Current Result', 'Current Result and Flag', 'In Range']) {
    assert.deepEqual(checkReal([[40, 'Test Name'], [200, label], range], current), [['ldl-cholesterol', '95', false]], label);
    assert.deepEqual(checkReal([[40, 'Patient'], [100, '01/01/1970'], [200, 'Collected'], [260, '02/03/2026']], [[40, 'Test Name'], [200, label], range], current).at(-1), ['ldl-cholesterol', '95', false], label);
  }
});

test('a span with no numeric range beside it is unclear', () => {
  const a1c = [[43, 'HEMOGLOBIN A1c'], [200, '9.4'], [330, '<5.7 % of total Hgb']];
  assert.deepEqual(checkReal(HEADER, a1c, [[43, 'Treatment goals']], [[53.5, 'Glucose'], [200, '80-130 mg/dL']]), [['hemoglobin-a1c', '9.4', false], ['glucose', '80-130', true]]);
  assert.deepEqual(checkReal(HEADER, a1c, [[53.5, 'Treatment goals']], [[60, 'HDL cholesterol'], [200, '40-60 mg/dL']]).slice(1).filter(([, value, isUnclear]) => value && !isUnclear), []);
  assert.deepEqual(checkReal(HEADER, [[40, 'URINALYSIS']], [[40, 'WBC'], [200, '0-5'], [330, '< OR = 5 /HPF']]), [['urine-wbc', '0-5', false]]);
});

// From the fourth review.

test('urine glucose in mg/dL is never certain blood glucose', () => {
  const units = [[40, 'Test'], [200, 'Result'], [250, 'Flag'], [290, 'Units'], [360, 'Reference Range']];
  const sodium = [[40, 'SODIUM'], [200, '150'], [290, 'mmol/L'], [360, '135-146']];
  assert.deepEqual(checkReal(units, sodium, [[280, 'URINALYSIS']], [[40, 'GLUCOSE'], [200, '500'], [290, 'mg/dL'], [360, 'Negative']]),
    [['sodium', '150', false], ['glucose', '500', true]]);
  for (const x of [72, 84]) {
    for (const note of ['CONFIRMED BY REPEAT', 'CHEMICAL EXAMINATION']) {
      assert.deepEqual(checkReal([[x, 'URINALYSIS']], [[84, 'PH'], [240, '6.0'], [408, '5.0-8.0']], [[x, note]], [[84, 'GLUCOSE'], [240, '500 MG/DL'], [408, 'NEGATIVE']]),
        [['urine-ph', '6.0', false], ['glucose', '500', true]], note);
    }
  }
  assert.deepEqual(checkReal(HEADER, [[40, 'GLUCOSE'], [200, '12'], [330, '0-15 mg/dL']], [[40, 'RANDOM URINE']]), [['glucose', '12', true]]);
  // Blood glucose right after a urinalysis looks the same as urine glucose, unless the urinalysis is dated and its tests are indented.
  const ph = (x) => [[x, 'PH'], [200, '9.5'], [330, '5.0-8.0']];
  for (const heading of ['URINALYSIS', 'URINALYSIS Collected: 02/03/2026 04:05 PM UTC']) {
    assert.deepEqual(checkReal(HEADER, [[43, heading]], ph(43), GLUCOSE_43), [['urine-ph', '9.5', false], ['urine-glucose', '88', true]], heading);
    assert.deepEqual(checkReal(HEADER, [[43, heading]], ph(43), [[43, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']]), [['urine-ph', '9.5', false], ['urine-glucose', 'NEGATIVE', false]], heading);
  }
  assert.deepEqual(checkReal(HEADER, [[43, 'URINALYSIS Collected: 02/03/2026 04:05 PM UTC']], ph(53.5), [[53.5, 'GLUCOSE'], [200, '500 mg/dL'], [330, 'NEGATIVE']]),
    [['urine-ph', '9.5', false], ['urine-glucose', '500', false]]);
});

test('a note that urine was not collected does not make a blood panel certain urine', () => {
  const rows = [[[53.5, 'SODIUM'], [200, '150'], [330, '135-146 mmol/L']], [[53.5, 'CREATININE'], [200, '2.9'], [330, '0.60-1.30 mg/dL']]];
  for (const panel of ['COMPREHENSIVE METABOLIC PANEL', 'COMPREHENSIVE METABOLIC PANEL Collected: 02/03/2026 04:05 PM UTC']) {
    for (const before of [[], [[[53.5, 'TSH'], [200, '9.1'], [330, '0.40-4.50 mIU/L']]]]) {
      const read = checkReal(HEADER, [[43, panel]], ...before, [[53.5, 'Urine not collected']], ...rows).slice(before.length);
      assert.deepEqual(read.map(([, value, isUnclear]) => [value, isUnclear]), [['150', true], ['2.9', true]], panel);
    }
  }
});

test('a prior result is never the current one', () => {
  for (const label of ['Previous Result', 'Prior Result', 'Prev Result', 'Prev. Result', 'Last Result', 'PRIOR RESULT']) {
    const header = [[40, 'Test'], [200, 'Result'], [260, label], [330, 'Reference Range']];
    const ldl = (...cells) => checkReal(header, [[40, 'LDL CHOLESTEROL'], ...cells, [330, '<100 mg/dL']]);
    assert.deepEqual(ldl([260, '160']), [['ldl-cholesterol', null, false]], label);
    assert.deepEqual(ldl([260, '160 H']), [['ldl-cholesterol', null, false]], label);
    assert.deepEqual(ldl([200, '95'], [260, '160']), [['ldl-cholesterol', '95', false]], label);
    // The flag of an older result isn't this one's.
    assert.equal(find(header, [[40, 'LDL CHOLESTEROL'], [200, '95'], [260, '160'], [290, 'H'], [330, '<100 mg/dL']])[0].flag, null, label);
    // Alone, it isn't the value column either.
    assert.deepEqual(checkReal([[40, 'Test'], [200, label], [330, 'Reference Range']], [[40, 'LDL CHOLESTEROL'], [200, '160'], [330, '<100 mg/dL']]), [['ldl-cholesterol', null, false]], label);
  }
});

test('only dates between the name and range columns are result dates', () => {
  const header = [[40, 'Test Name'], [200, 'Result'], [330, 'Reference Range']];
  const ldl = [[40, 'LDL CHOLESTEROL'], [200, '95'], [330, '<100 mg/dL']];
  const isFlagged = (...xs) => {
    const line = (...texts) => texts.map((text, i) => [xs[i], text]);
    const dates = line('02/03/2026', '02/04/2026', '02/05/2026');
    const above = checkReal(line('COLLECTED', 'RECEIVED', 'REPORTED'), dates, header, ldl).at(-1);
    const below = checkReal(header, dates, ldl).at(-1);
    assert.deepEqual([above.slice(0, 2), below], [['ldl-cholesterol', '95'], above], xs.join());
    return above[2];
  };
  for (const xs of [[360, 430, 500], [40, 330, 430], [40, 200, 330], [50, 200, 326]]) assert.equal(isFlagged(...xs), false, xs.join());
  for (const xs of [[40, 200, 260], [200, 260, 430]]) assert.equal(isFlagged(...xs), true, xs.join());
  // With no name label, every date left of the range counts.
  assert.deepEqual(checkReal([[60, '02/03/2026'], [200, '03/03/2025']], header.slice(1), ldl).at(-1), ['ldl-cholesterol', '95', true]);
});

test('a page header inside a urine panel leaves urine nearby', () => {
  const read = (...pages) => checks(findResults(pages.flatMap((lines, p) => lines.map((cells, i) => L(100 + 12 * i, cells, p + 1))), realDict)).at(-1);
  const urine = [HEADER, [[43, 'URINALYSIS, COMPLETE']], [[53.5, 'PH'], [200, '9.5'], [330, '5.0-8.0']]];
  const glucose = [[53.5, 'GLUCOSE'], [200, '150'], [330, '<15 mg/dL']];
  const tsh = [[43, 'TSH'], [200, '9.1'], [330, '0.40-4.50 mIU/L']];
  const [name, birth, date] = [[[10, 'DOE, JANE']], [[10, 'DOB: 02/03/1985']], [[10, 'Collected: 02/03/2026']]];
  for (const head of [[name, birth], [name, birth, date], [date, name], [date], [name, date, birth, HEADER], [[...name, [200, '123']], birth, date]]) {
    assert.deepEqual(read(urine, [...head, glucose]), ['glucose', '150', true], head.flat(2).join());
  }
  // A panel's name still ends it, and so does a date below the page's first test or a second heading after a test.
  for (const panel of ['METABOLIC PANEL', 'METABOLIC PANEL Collected: 02/03/2026']) {
    assert.deepEqual(read(urine, [name, birth, date, [[43, panel]], GLUCOSE_43]), ['glucose', '88', false], panel);
  }
  for (const heading of ['ELECTROLYTES Collected: 02/03/2026', 'ELECTROLYTES']) {
    assert.deepEqual(read(urine, [name, birth, tsh, [[33, heading]], SODIUM]), ['sodium', '80', false], heading);
  }
  assert.deepEqual(read([...urine, date, glucose]), ['glucose', '150', false]);
  const metabolic = [[43, 'METABOLIC PANEL']];
  assert.deepEqual(read([metabolic, GLUCOSE_43, ...urine, metabolic, GLUCOSE_43]), ['glucose', '88', false], 'twice on one page');
  // A line that is on another page too may be a page header, whatever it says and however often it comes.
  for (const text of ['METABOLIC PANEL', 'METABOLIC PANEL Collected: 02/03/2026', 'SOME CLINIC', 'SOME CLINIC Collected: 02/03/2026']) {
    const header = (n) => [[10, text], [400, `Page ${n} of 4`]];
    assert.deepEqual(read([header(1), ...urine], [header(2), glucose]), ['glucose', '150', true], text);
    assert.deepEqual(read([header(1), ...urine], [header(2), tsh], [header(3), tsh], [header(4), glucose]), ['glucose', '150', true], text);
    assert.deepEqual(read([header(1), ...urine], [tsh, header(2), glucose]), ['glucose', '150', true], text);
    const pages = [2, 3].map((n) => [header(n), glucose]);
    const rows = checks(findResults([urine, ...pages].flatMap((lines, p) => lines.map((cells, i) => L(100 + 12 * i, cells, p + 1))), realDict));
    assert.deepEqual(rows.slice(1), [['glucose', '150', true], ['glucose', '150', true]], `${text} on pages 2 and 3`);
    assert.deepEqual(read([header(1), ...urine], [header(2), [[43, 'LIPID PANEL']], GLUCOSE_43]), ['glucose', '88', false], text);
  }
});

test('a report with several dates', () => {
  const dates = (...pages) => findResults(pages.flatMap((lines, p) => lines.map((cells, i) => L(100 + 12 * i, cells, p + 1))), realDict)
    .map((r) => [r.collected, ...r.issues].join(' '));
  const tsh = [[43, 'TSH'], [200, '9.1'], [330, '0.40-4.50 mIU/L']];
  const line = (text) => [[30, text]];
  const [A, B, panel] = ['Collected: 01/20/2026', 'Collected: 06/20/2025', 'METABOLIC PANEL'].map(line);
  const [own, unsure] = ['2025-06-20', '2025-06-20 unclear-layout'];
  // Under an undated heading or none, the last date above counts, whatever else is on its line.
  const first = [A, HEADER, GLUCOSE_43];
  const table = [[40, 'Test'], [200, 'Low Risk'], [260, 'High Risk']];
  for (const date of [B, line('JANE DOE Collected: 06/20/2025'), line('LIPID PANEL Collected: 06/20/2025'), line('Collection Date: 06/20/2025'),
    [[30, 'Gender: F'], [200, 'Collected: 06/20/2025']], [[30, 'Collected:'], [100, '06/20/2025']], [[236, 'Collected: 06/20/2025']],
    [...HEADER, [520, 'Collected: 06/20/2025']]]) {
    for (const before of [first, [...first, table]]) {
      assert.deepEqual(dates(before, [date, HEADER, panel, SODIUM, line('THYROID'), tsh]), ['2026-01-20', unsure, unsure], date.join());
    }
  }
  assert.deepEqual(dates(first, [B, HEADER, SODIUM], [HEADER, panel, tsh]), ['2026-01-20', own, unsure]);
  // There is nothing to check in a row without a value.
  assert.deepEqual(dates(first, [B, HEADER, panel, [[43, 'SODIUM'], [200, 'SEE NOTE:']]]), ['2026-01-20', own]);
  // A date that doesn't start a heading still counts more than an older heading's.
  for (const pages of [[first, [[[236, 'Collected: 06/20/2025']], SODIUM]], [[...first, table], [B, HEADER, SODIUM]]]) {
    assert.deepEqual(dates(...pages), ['2026-01-20', unsure]);
  }
  // A heading's own date is sure. After it, the last date counts again.
  assert.deepEqual(dates([A, HEADER, line('LIPID PANEL Collected: 06/20/2025'), GLUCOSE_43, line('THYROID Collected: 01/20/2026'), tsh, panel, SODIUM]), [own, '2026-01-20', '']);
  assert.deepEqual(dates([A, HEADER, line('THYROID'), B, tsh, panel, SODIUM]), [own, unsure]);
  assert.deepEqual(dates([A, HEADER, line('LIPID PANEL Collected: 06/20/2025 04:05'), [[35, 'PM UTC']], GLUCOSE_43, panel, SODIUM]),
    ['2025-06-20T16:05:00+00:00', '2025-06-20T16:05:00+00:00 unclear-layout']);
  // A page header may print the first date inside a panel from another day.
  const lipids = [A, HEADER, line('LIPID PANEL Collected: 06/20/2025'), GLUCOSE_43];
  assert.deepEqual(dates(lipids, [A, SODIUM]), [own, '2026-01-20 unclear-layout']);
  assert.deepEqual(dates(lipids, [[[236, 'Collected: 01/20/2026']], SODIUM]), [own, unsure]);
  // So nothing below it is sure, until a date with a panel's name.
  const [named, back] = [line('METABOLIC PANEL Collected: 01/20/2026'), '2026-01-20 unclear-layout'];
  assert.deepEqual(dates(lipids, [A, panel, SODIUM]), [own, ' unclear-layout']);
  assert.deepEqual(dates(lipids, [A, A, SODIUM], [A, tsh]), [own, back, back]);
  assert.deepEqual(dates(lipids, [A, SODIUM, named, tsh, line('THYROID'), POTASSIUM]), [own, back, '2026-01-20', '']);
  assert.deepEqual(dates(lipids, [named, SODIUM], [A, tsh]), [own, '2026-01-20', '2026-01-20']);
  // A line that is on another page too may be a page header, whatever panel it names.
  assert.deepEqual(dates([named, ...lipids], [named, SODIUM], [named, tsh]), [own, back, back]);
  assert.deepEqual(dates(lipids, [named, SODIUM], [named, tsh]), [own, back, back]);
});

test('the report date may not be in the lines', () => {
  const dates = (options, ...lines) => findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict, options).map((r) => [r.collected, ...r.issues]);
  const lines = [HEADER, [[30, 'LIPID PANEL Collected: 06/20/2025']], GLUCOSE_43, [[30, 'METABOLIC PANEL']], SODIUM];
  assert.deepEqual(dates({}, ...lines), [['2025-06-20'], [null]]);
  assert.deepEqual(dates({ collected: '2025-06-20' }, ...lines), [['2025-06-20'], [null]]);
  assert.deepEqual(dates({ collected: '2026-01-20' }, ...lines), [['2025-06-20'], ['2025-06-20', 'unclear-layout']]);
  // A date on two lines isn't found as the report's.
  const wrapped = [HEADER, [[30, 'LIPID PANEL Collected']], [[35, '06/20/2025']], GLUCOSE_43, [[30, 'METABOLIC PANEL']], SODIUM];
  for (const options of [{}, { collected: null }]) assert.deepEqual(dates(options, ...wrapped), [['2025-06-20'], ['2025-06-20', 'unclear-layout']]);
});

test('dates of one printed day or one moment are the same', () => {
  const dates = (...texts) => findResults(texts.flatMap((text, i) => [[[30, `LIPID PANEL Collected: ${text}`]], GLUCOSE_43, [[30, 'THYROID']], SODIUM]
    .map((cells, j) => L(100 + 48 * i + 12 * j, cells))), realDict).filter((r) => r.entry.id === 'sodium').map((r) => [r.collected?.slice(0, 16) ?? null, ...r.issues]);
  const [time, utc] = ['01/20/2026 09:41 AM', '01/20/2026 09:41 AM UTC'];
  for (const [a, b] of [[time, time], [time, utc], [utc, time], ['01/20/2026', utc], [utc, '01/20/2026'], [utc, '01/20/2026 04:41 AM EST']]) {
    assert.deepEqual(dates(a, b), [[null], [null]], `${a}, ${b}`);
  }
  const night = '01/20/2026 11:30 PM EST';
  assert.deepEqual(dates(utc, '01/20/2026 09:46 AM UTC'), [[null], [null]]);
  assert.deepEqual(dates(night, '01/21/2026 04:30 AM UTC'), [[null], [null]]);
  assert.deepEqual(dates(night, '01/21/2026 04:31 AM UTC'), [[null], ['2026-01-21T04:31', 'unclear-layout']]);
  assert.deepEqual(dates(utc, '01/21/2026'), [[null], ['2026-01-21', 'unclear-layout']]);
  // A heading's own time still counts for its rows.
  const line = (text) => [[30, text]];
  const rows = findResults([line('Collected: 01/20/2026'), HEADER, line('LIPID PANEL Collected: 06/20/2025 08:15 AM UTC'), GLUCOSE_43, [[236, 'Collected: 06/20/2025 08:20 AM UTC']], SODIUM]
    .map((cells, i) => L(100 + 12 * i, cells)), realDict);
  assert.deepEqual(rows.map((r) => [r.collected, ...r.issues]), [['2025-06-20T08:15:00+00:00'], ['2025-06-20T08:15:00+00:00']]);
});

// Layouts found with the sample reports, with made-up values.

test('a unit or a range broken after its decimal point', () => {
  const read = (...lines) => find(...lines).map((r) => [r.entry?.id, r.value.text, r.unit, r.range?.text]);
  for (const header of [[HEADER], []]) {
    assert.deepEqual(read(...header, [[40, 'EGFR'], [200, '75'], [330, '> OR = 60 mL/min/1.']], [[330, '73m2']]), [['egfr', '75', 'mL/min/{1.73_m2}', '> OR = 60']]);
  }
  assert.deepEqual(read(HEADER, [[40, 'TSH'], [200, '2.5'], [330, '0.40-4.']], [[330, '50 mIU/L']]), [['tsh', '2.5', 'm[IU]/L', '0.40-4.50']]);
});

test('a comparator in the value column with a unit in the range column is an ordinary row', () => {
  const hsCrp = (...cells) => [[40, 'HS CRP'], ...cells];
  for (const cells of [
    [[200, '<0.3'], [330, 'mg/L']], [[200, '<0.3'], [330, 'See Note: mg/L']], [[200, '<0.3 mg/L'], [330, 'NOT ESTABLISHED']],
    [[200, '<0.3'], [330, 'mg/L'], [480, '0.5'], [530, '03/03/2025'], [700, 'IG']],
  ]) assert.deepEqual(checkReal(HEADER, hsCrp(...cells)), [['hs-crp', '<0.3', false]], cells.join());
  const [high] = find(HEADER, [[40, 'FERRITIN'], [260, '>900'], [290, 'H'], [330, 'ng/mL']]);
  assert.deepEqual([high.value.text, high.flag, high.unit, high.issues], ['>900', 'H', 'ng/mL', []]);
  // Still unclear: no column header, no cell in the range column, or one that may be a band of a comment table.
  const unclear = [['hs-crp', '<0.3', true]];
  assert.deepEqual(checkReal(hsCrp([200, '<0.3'], [330, 'mg/L'])), unclear);
  for (const cells of [[[200, '<0.3 mg/L']], [[200, '<0.3'], [260, 'mg/L']], [[200, '<0.3 mg/L'], [330, 'Low risk']], [[200, '<0.3 mg/L'], [330, 'EZ']], [[120, '<0.3'], [330, 'mg/L']]]) {
    assert.deepEqual(checkReal(HEADER, hsCrp(...cells)), unclear, cells.join());
  }
  const units = [[40, 'Test'], [200, 'Result'], [330, 'Reference Range'], [430, 'Units']];
  assert.deepEqual(checkReal(units, hsCrp([200, '<0.3'], [430, 'mg/L'])), unclear);
  // The range of a blank result, printed left of its label.
  const left = [[39, 'Analyte Name'], [227, 'In Range'], [294, 'Out Range'], [404, 'Reference Range'], [553, 'Lab']];
  assert.deepEqual(checkReal(left, [[39, 'LDL CHOLESTEROL'], [353, '<100'], [404, 'mg/dL']]), [['ldl-cholesterol', '<100', true]]);
  // So are a span, an older value beside it, two value columns, and a test that may be from urine.
  assert.deepEqual(checkReal(HEADER, [[40, 'GLUCOSE'], [200, '80-130'], [330, 'mg/dL']]), [['glucose', '80-130', true]]);
  assert.deepEqual(checkReal(HEADER, hsCrp([200, '<0.3'], [260, '<0.5'], [330, 'mg/L'])), unclear);
  assert.deepEqual(checkReal([[40, 'Test'], [200, 'Result'], [260, 'Result'], [330, 'Reference Range']], hsCrp([200, '<0.3'], [330, 'mg/L'])), unclear);
  assert.deepEqual(checkReal(HEADER, [[40, 'Urine not collected']], [[40, 'CREATININE'], [200, '<0.2'], [330, 'mg/dL']]).map((r) => r.slice(1)), [['<0.2', true]]);
});

test('every blood type is read, and A is not a flag', () => {
  const read = (...lines) => findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict).map((r) => [r.entry?.id, r.value?.text, r.flag, r.unit, r.issues.length]);
  for (const header of [[HEADER], []]) {
    for (const group of ['A', 'B', 'AB', 'O']) {
      // With no header, a lone A may be a flag.
      const issues = group === 'A' && !header.length ? 1 : 0;
      for (const lab of [[], [[700, 'EZ']]]) assert.deepEqual(read(...header, [[40, 'ABO GROUP'], [200, group], ...lab]), [['abo-group', group, null, '', issues]]);
      assert.deepEqual(read(...header, [[40, 'ABO GROUP'], [200, `TYPE ${group}`]]), [['abo-group', `TYPE ${group}`, null, '', 0]]);
    }
    for (const rh of ['POSITIVE', 'NEGATIVE', 'RH POSITIVE', 'RH(D) POSITIVE', 'RH(D) NEGATIVE', 'Rh (D) Positive']) {
      assert.deepEqual(read(...header, [[40, 'RH TYPE'], [200, rh], [700, 'EZ']]), [['rh-type', rh, null, '', 0]], rh);
    }
  }
});

test('with no header, an A in front of words without a range is the result', () => {
  const read = (...lines) => find(...lines).map((r) => [r.value.text, r.flag, r.issues.length]);
  // Not the older result behind it.
  assert.deepEqual(read([[40, 'LDL PATTERN'], [216, 'A'], [480, 'B'], [530, '03/03/2025']]), [['A', null, 1]]);
  // In front of a number, of a value with its range, or of the value column, it is a flag.
  for (const value of ['115', '1:80', '1+']) assert.deepEqual(read([[40, 'ANA SCREEN'], [180, 'A'], [200, value]]), [[value, 'A', 0]], value);
  assert.deepEqual(read([[40, 'ANA SCREEN'], [180, 'A'], [200, 'POSITIVE'], [330, 'NEGATIVE']]), [['POSITIVE', 'A', 0]]);
  assert.deepEqual(read(HEADER, [[40, 'ANA SCREEN'], [180, 'A'], [200, 'POS']]), [['POS', 'A', 0]]);
});

// From the review of the sample tests.

test('a comparator with no range is unclear if a line since the last result may be the title of a table of goals', () => {
  const goal = [[40, 'TRIGLYCERIDES'], [200, '<150'], [330, 'mg/dL']];
  const isFlagged = (...lines) => {
    const [, value, isUnclear] = checkReal(HEADER, LDL_ROW, ...lines).findLast(([id]) => id === 'triglycerides');
    assert.equal(value, '<150');
    return isUnclear;
  };
  const dated = [[40, 'LIPID PANEL'], [120, 'Collected: 02/03/2026 04:05 PM UTC'], [300, 'Received: 02/04/2026 01:00 AM UTC']];
  const note = [[[60, 'Some made-up words about a goal that fill the line and']], [[60, 'go on (with 1 or 2 numbers) to the end of the next one as']], [[60, 'well.']]];
  const number = [[40, 'HDL CHOLESTEROL'], [200, '60'], [330, 'mg/dL']];
  // What real reports print there: a heading with its date in a cell of its own, and whole sentences indented under the last result.
  for (const lines of [[], [dated], note, [...note, dated], [number], [[[40, 'Treatment goals']], GLUCOSE]]) assert.equal(isFlagged(...lines, goal), false, lines.join(' / '));

  const title = [[40, 'Treatment goals']];
  const long = [[60, 'Treatment goals for adults with heart disease or diabetes']];
  const end = [[60, 'and other made-up words that end right here.']];
  for (const lines of [
    ...['Treatment goals', 'Treatment goals:', 'Goals:', 'Target values:', 'Desirable levels', 'Optimal ranges', 'Therapeutic range', 'LIPID PANEL',
      'Treatment goals are listed below.', 'Treatment goals for the specimen collected 02/03/2026'].map((text) => [[[40, text]]]),
    [title, [[40, 'Adults with diabetes']]], [title, dated], [title, ...note], [title, HEADER], [title, number], [title, goal],
    [[[200, 'Goal']]], [[[250, 'Treatment goals']]], [[[60, 'Treatment goals']]], [[[60, 'Treatment goals:']]], [[[60, 'Treatment goals']], [[60, 'For adults.']]],
    [long], [long, [[60, 'These are for adults.']]], [long, HEADER, end], [long, number, end], [long, [[40, '17-OH PROGESTERONE'], [150, 'Collected: 02/03/2026']]], [[[60, 'Goals.']]], [...note, [[60, 'Goals.']]], [...note, title], [...note, [[60, 'Treatment goals']]], note.slice(0, 2),
    [[[95, 'Some made-up words about a goal that end right here.']]], [[[60, 'Some made-up words that fill a first column'], [300, 'and a second.']]],
    // Only a result that is certain ends such a table.
    [title, [[40, 'GLUCOSE'], [95, '(1)'], [200, '88'], [330, '65-99 mg/dL']]], [title, [[40, 'HDL CHOLESTEROL'], [330, '40-60 mg/dL']]], [title, [[40, 'MADE UP'], [200, '7'], [330, '1-9 mg/dL']]], [[[40, 'Goal'], [200, 'Adults']]], [[[90, 'Ferritin'], [200, '<30 ng/mL']]],
  ]) assert.equal(isFlagged(...lines, goal), true, lines.join(' / '));
  for (const above of [[[40, 'Desirable levels']], dated]) assert.equal(isFlagged(above, [[60, 'Triglycerides'], ...goal.slice(1)]), true, 'indented');
  // A report starts with other lines, up to its first column header.
  assert.deepEqual(checkReal([[10, 'Patient details']], HEADER, goal), [['triglycerides', '<150', false]]);
  assert.deepEqual(checkReal(LDL_ROW, title, HEADER, goal).at(-1), ['triglycerides', '<150', true]);
  assert.deepEqual(checkReal(HEADER, title, HEADER, goal).at(-1), ['triglycerides', '<150', true]);
  // A skipped table may be one of goals.
  assert.deepEqual(checkReal(HEADER, LDL_ROW, RISK[0], title, HEADER, goal).at(-1), ['triglycerides', '<150', true]);
});

test('a comparator with no range is unclear if words stand behind its unit or it has another column', () => {
  const read = (header, ...behind) => checkReal(header, [[40, 'HS CRP'], [200, '<1.0'], [330, 'mg/L'], ...behind]);
  for (const behind of [[], [[700, 'EZ']], [[480, '0.5']], [[480, '<1.0'], [530, '03/03/2025'], [700, '01']]]) assert.deepEqual(read(HEADER, ...behind), [['hs-crp', '<1.0', false]], behind.join());
  for (const behind of [[380, 'Low risk'], [400, 'goal'], [380, '5'], [480, 'Low risk'], [530, 'Goal of 03/03/2025'], [700, 'goal']]) assert.deepEqual(read(HEADER, behind), [['hs-crp', '<1.0', true]], behind.join());
  const goals = [[40, 'Test'], [150, 'Result'], [200, 'Goal'], [330, 'Reference Range']];
  assert.deepEqual(read(goals), [['hs-crp', '<1.0', true]]);
  assert.deepEqual(checkReal(HEADER, [[40, 'MADE UP'], [200, '<1.0'], [330, 'mg/L']]), [[null, '<1.0', true]]);
});

test('the letter of a blood type is never a flag, and in front of another word it is unclear', () => {
  const read = (...lines) => findResults(lines.map((cells, i) => L(100 + 12 * i, cells)), realDict).map((r) => [r.value.text, r.flag, r.issues.length]);
  for (const header of [[HEADER], []]) {
    for (const name of ['ABO GROUP', 'RH TYPE']) {
      for (const type of ['A POSITIVE', 'A NEG', 'A POS', 'A RH POSITIVE', 'A RH(D) POSITIVE', 'O POSITIVE', 'AB NEGATIVE', 'Blood group A', 'ABO A', 'TYPE A']) {
        assert.deepEqual(read(...header, [[40, name], [200, type]]), [[type, null, 0]], `${name} ${type}`);
      }
    }
    for (const value of ['A POSITIVE', 'A NEG']) assert.deepEqual(read(...header, [[40, 'ANA SCREEN, IFA'], [200, value]]), [[value.slice(2), 'A', 1]], value);
    assert.deepEqual(read(...header, [[40, 'ANA SCREEN, IFA'], [200, 'A POSITIVE'], [330, 'NEGATIVE']]), [['POSITIVE', 'A', 1]]);
    // Surely a flag: in brackets, behind the result, or in front of a number.
    for (const [cell, value] of [['[A] POSITIVE', 'POSITIVE'], ['POSITIVE A', 'POSITIVE'], ['A 1:80', '1:80']]) assert.deepEqual(read(...header, [[40, 'ANA SCREEN, IFA'], [200, cell]]), [[value, 'A', 0]], cell);
  }
  assert.deepEqual(read(HEADER, [[40, 'ABO GROUP'], [260, 'A POSITIVE']]), [['A POSITIVE', null, 0]]);
  assert.deepEqual(read(HEADER, [[40, 'ABO/RH'], [200, 'A POSITIVE']]), [['A POSITIVE', null, 0]]);
  // A name the dictionary doesn't know keeps the letter too, and the member has to look at it.
  assert.deepEqual(read(HEADER, [[40, 'BLOOD TYPE'], [200, 'A NEGATIVE']]), [['A NEGATIVE', null, 0]]);
  assert.deepEqual(read(HEADER, [[40, 'SOME SCREEN'], [200, 'A 1:80']]), [['1:80', 'A', 0]]);
});

/** Lines of one panel as Quest and Function print them: with a column header, and without one. */
const layouts = (...lines) => [[HEADER, ...lines], lines].map((ls) => findResults(ls.map((cells, i) => L(100 + 12 * i, cells)), realDict));
const summary = (rows) => rows.map((r) => [r.entry?.id ?? r.name, r.value?.text, r.unit, r.range?.text, r.issues.join()].join(' | '));

test('the result of an allergy test is its kU/L number, never its class', () => {
  const beside = [[[40, 'ALLERGEN SPECIFIC IGE PANEL']],
    [[50, 'PEANUT (F13) IGE'], [200, '3.17'], [330, '<0.10 kU/L']], [[50, 'ALMOND'], [200, '0.62'], [330, '<0.10 kU/L']], [[50, 'OAK (T7) IGE'], [200, '1.46'], [330, '<0.10 kU/L']]];
  const expected = ['peanut-ige | 3.17 | kU/L | <0.10 | ', 'almond-ige | 0.62 | kU/L | <0.10 | ', 'oak-ige | 1.46 | kU/L | <0.10 | '];
  for (const rows of layouts(...beside)) assert.deepEqual(summary(rows), expected);
  for (const c of ['0', '0/1', '2']) {
    const below = beside.flatMap((l, i) => (i ? [l, [[50, 'CLASS'], [200, c], [700, 'IG']]] : [l]));
    for (const rows of layouts(...below)) assert.deepEqual(summary(rows), expected, c);
    const labelled = beside.map((l, i) => (i ? [l[0], l[1], [235, `Class ${c}`], l[2]] : l));
    for (const rows of layouts(...labelled)) assert.deepEqual(summary(rows), expected, c);
  }
  // A number without a label may be the class or the result.
  for (const rows of layouts([[40, 'PEANUT (F13) IGE'], [200, '3.17 kU/L'], [270, '2']])) assert.deepEqual(summary(rows), ['peanut-ige | 3.17 | kU/L |  | unclear-layout']);
  for (const rows of layouts([[40, 'PEANUT (F13) IGE'], [200, 'CLASS 2'], [330, 'kU/L']])) assert.deepEqual(rows.filter((r) => r.value), []);
});

test('class lines do not make the next allergy results unclear', () => {
  const rows = findResults([HEADER, [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], [[40, 'PEANUT (F13) IGE'], [200, '<0.10'], [330, 'kU/L']], [[40, 'CLASS'], [200, '0']],
    [[40, 'ALMOND (F20) IGE'], [200, '<0.10'], [330, 'kU/L']], [[40, 'CLASS'], [200, '0']]].map((cells, i) => L(100 + 12 * i, cells)), realDict);
  assert.deepEqual(summary(rows), ['glucose | 88 | mg/dL | 65-99 | ', 'peanut-ige | <0.10 | kU/L |  | ', 'almond-ige | <0.10 | kU/L |  | ']);
});

test('an antibody index with NEG or POS beside it', () => {
  for (const rows of layouts(
    [[40, "SJOGREN'S ANTIBODY (SS-A)"], [200, '<1.0 NEG'], [330, '<1.0 NEG AI']],
    [[40, 'SM ANTIBODY'], [260, '2.4 POS'], [330, '<1.0 NEG AI']],
  )) {
    assert.deepEqual(rows.map((r) => [r.entry?.id, r.value.text, r.unit, r.range, r.issues]), [
      ['ss-a-antibody', '<1.0', '{AI}', { text: '<1.0', high: 1 }, []], ['sm-antibody', '2.4', '{AI}', { text: '<1.0', high: 1 }, []],
    ]);
  }
});

test('titers, words and genotypes are read as printed', () => {
  for (const rows of layouts(
    [[40, 'BABESIA MICROTI AB (IGG), TITER'], [260, '1:128'], [330, '<1:64']],
    [[40, 'HERPESVIRUS 6 AB (IGM)'], [200, '<1:20'], [330, '<1:20']],
    [[40, 'ANA TITER'], [260, '1:160 H'], [330, 'titer']],
    [[40, 'CHLAMYDIA TRACHOMATIS RNA, TMA, UROGENITAL'], [200, 'NOT DETECTED'], [330, 'NOT DETECTED']],
    [[40, 'HEPATITIS C ANTIBODY'], [200, 'NON-REACTIVE'], [330, 'NON-REACTIVE']],
    [[40, 'LYME DISEASE AB(IGG),BLOT'], [260, 'POSITIVE'], [330, 'NEGATIVE']],
    [[40, 'APOE GENOTYPE'], [200, '3/4']],
    [[40, 'APOE GENOTYPE'], [200, 'E3/E4']],
    [[40, 'rs10757278'], [200, 'A/G']],
  )) {
    assert.deepEqual(summary(rows), [
      'babesia-microti-igg-titer | 1:128 |  | <1:64 | ', 'hhv-6-igm | <1:20 |  | <1:20 | ', 'ana-titer | 1:160 | {titer} |  | ',
      'chlamydia-rna | NOT DETECTED |  | NOT DETECTED | ', 'hepatitis-c-antibody | NON-REACTIVE |  | NON-REACTIVE | ',
      'lyme-igg-blot | POSITIVE |  | NEGATIVE | ', 'apoe-genotype | 3/4 |  |  | ', 'apoe-genotype | E3/E4 |  |  | ', '9p21-rs10757278 | A/G |  |  | ',
    ]);
  }
});

test('a titer with a comparator and no range may be the range', () => {
  for (const rows of layouts([[40, 'HERPESVIRUS 6 AB (IGG)'], [200, '<1:20']])) assert.deepEqual(summary(rows), ['hhv-6-igg | <1:20 |  |  | unclear-layout']);
});

test('the combined blood type keeps its whole text, and the heading of ABO and Rh stays a heading', () => {
  for (const rows of layouts([[40, 'ABO GROUP AND RH TYPE'], [200, 'A NEGATIVE']])) assert.deepEqual(summary(rows), ['abo-rh | A NEGATIVE |  |  | ']);
  for (const x of [40, 50]) {
    for (const rows of layouts([[40, 'ABO GROUP AND RH TYPE']], [[x, 'ABO GROUP'], [200, 'B']], [[x, 'RH TYPE'], [200, 'RH(D) POSITIVE']])) {
      assert.deepEqual(summary(rows), ['abo-group | B |  |  | ', 'rh-type | RH(D) POSITIVE |  |  | ']);
    }
  }
});

test('mouse urine proteins are not a urine test', () => {
  const rows = layouts([[40, 'RESPIRATORY ALLERGY PANEL IGE']], [[50, 'MOUSE URINE PROTEINS (E72) IGE'], [200, '0.52'], [330, '<0.10 kU/L']],
    [[40, 'SELENIUM'], [200, '96'], [330, '63-160 mcg/L']]);
  for (const r of rows) assert.deepEqual(summary(r), ['mouse-urine-ige | 0.52 | kU/L | <0.10 | ', 'selenium | 96 | ug/L | 63-160 | ']);
});

test('a test name above its own result is a heading, and not the rest of the name above it', () => {
  const egfr = (x, value) => [[x, 'eGFR'], [200, value], [330, '> OR = 60 mL/min/1.73m2']];
  const creatinine = (x) => [[x, 'CREATININE'], [200, '1.25'], [330, '0.6-1.3 mg/dL']];
  const own = ['cystatin-c | 0.85 | mg/L | 0.52-1.23 | ', 'egfr-cystatin-c | 101 | mL/min/{1.73_m2} | > OR = 60 | '];
  const above = ['creatinine | 1.25 | mg/dL | 0.6-1.3 | ', 'egfr | 72 | mL/min/{1.73_m2} | > OR = 60 | '];
  for (const title of [[[40, 'CYSTATIN C']], [[40, 'CYSTATIN C'], [120, 'Collected: 02/03/2026 04:05 PM UTC']]]) {
    for (const x of [40, 50]) {
      const panel = [[[x, 'CYSTATIN C'], [200, '0.85'], [330, '0.52-1.23 mg/L']], egfr(x, '101')];
      for (const rows of layouts(title, ...panel)) assert.deepEqual(summary(rows), own);
      for (const rows of layouts(creatinine(x), egfr(x, '72'), title, ...panel)) assert.deepEqual(summary(rows), [...above, ...own]);
      for (const rows of layouts(creatinine(x), egfr(x, '72'), title, ...panel.toReversed())) assert.deepEqual(summary(rows), [...above, ...own.toReversed()]);
    }
  }
});

test('an eGFR after a creatinine is not the one of the cystatin C panel above', () => {
  const egfr = (x, value) => [[x, 'eGFR'], [200, value], [330, '> OR = 60 mL/min/1.73m2']];
  for (const title of ['CYSTATIN C', 'CYSTATIN C WITH EGFR']) {
    for (const x of [40, 50]) {
      const panel = [[[40, title]], [[x, 'CYSTATIN C'], [200, '0.85'], [330, '0.52-1.23 mg/L']], egfr(x, '101')];
      const creatinine = [[[x, 'CREATININE'], [200, '1.25'], [330, '0.6-1.3 mg/dL']], egfr(x, '72')];
      for (const between of [[], [[[40, 'CREATININE']]], [[[40, 'COMPREHENSIVE METABOLIC PANEL']]]]) {
        for (const rows of layouts(...panel, ...between, ...creatinine)) {
          assert.deepEqual(rows.filter((r) => r.value).map((r) => [r.entry?.id, r.value.text]), [['cystatin-c', '0.85'], ['egfr-cystatin-c', '101'], ['creatinine', '1.25'], ['egfr', '72']]);
        }
      }
    }
  }
});

const bun = (x = 40) => [[x, 'UREA NITROGEN (BUN)'], [200, '19.7'], [330, '7-25 mg/dL']];
const crp = (x = 40) => [[x, 'HS CRP'], [200, '3.46'], [330, '<1.0 mg/L']];
const creatinine = (x = 40) => [[x, 'CREATININE'], [200, '1.25'], [330, '0.6-1.3 mg/dL']];
const cystatin = (x = 40) => [[x, 'CYSTATIN C'], [200, '1.117'], [330, '0.52-1.23 mg/L']];
const egfr = (x = 40, value = '88.3') => [[x, 'eGFR'], [200, value], [330, '> OR = 60 mL/min/1.73m2']];
const QUEST_CYSTATIN = 'CYSTATIN C WITH GLOMERULAR FILTRATION RATE, ESTIMATED (EGFR)';
const COLLECTED = 'Collected: 02/03/2026 04:05 PM UTC';
const DATES = [[[40, COLLECTED]], [[40, 'Received: 02/04/2026 05:06 AM UTC']], [[40, 'Reported: 02/05/2026 06:07 AM UTC']]];
/** The eGFRs of a report with and without a column header, "!" = flagged. */
const egfrs = (...lines) => layouts(...lines).map((rows) => rows.filter((r) => r.value && /^egfr/.test(r.entry?.id)).map((r) => r.entry.id + (r.issues.length ? '!' : '')).join(' '));
const both = (text) => [text, text];

test('an eGFR is from the nearest creatinine or cystatin C above it', () => {
  for (const x of [40, 50]) {
    for (const title of ['KIDNEY PANEL WITH CYSTATIN C', QUEST_CYSTATIN, 'KIDNEY PANEL']) {
      assert.deepEqual(egfrs([[40, title]], bun(x), cystatin(x), egfr(x)), both('egfr-cystatin-c'), title);
      assert.deepEqual(egfrs([[40, title]], cystatin(x), crp(x), egfr(x)), both('egfr-cystatin-c'), title);
    }
    assert.deepEqual(egfrs([[40, 'COMPREHENSIVE METABOLIC PANEL']], bun(x), creatinine(x), egfr(x)), both('egfr'));
    // Another panel's cystatin C says nothing about a CMP, unless its creatinine isn't above the eGFR.
    const before = [[[40, QUEST_CYSTATIN]], cystatin(x), egfr(x)];
    for (const title of ['COMPREHENSIVE METABOLIC PANEL', 'CREATININE WITH EGFR', 'METABOLIC HEALTH']) {
      assert.deepEqual(egfrs(...before, [[40, title]], bun(x), creatinine(x), egfr(x)), both('egfr-cystatin-c egfr'), title);
    }
    assert.deepEqual(egfrs(...before, [[40, 'COMPREHENSIVE METABOLIC PANEL']], bun(x), egfr(x), creatinine(x)), both('egfr-cystatin-c egfr-cystatin-c!'));
  }
  // Tests left of a panel's rows are not in it.
  assert.deepEqual(egfrs([[40, QUEST_CYSTATIN]], cystatin(50), egfr(50), creatinine(), egfr()), both('egfr-cystatin-c egfr'));
  assert.deepEqual(egfrs(egfr()), both('egfr'));
});

test('an eGFR is unclear if both creatinine and cystatin C are in its panel', () => {
  for (const x of [40, 50]) {
    for (const title of ['KIDNEY PANEL WITH CYSTATIN C', QUEST_CYSTATIN, 'KIDNEY PANEL', 'CREATININE WITH EGFR']) {
      assert.deepEqual(egfrs([[40, title]], creatinine(x), cystatin(x), egfr(x)), both('egfr-cystatin-c!'), title);
      assert.deepEqual(egfrs([[40, title]], cystatin(x), creatinine(x), egfr(x)), both('egfr!'), title);
    }
    assert.deepEqual(egfrs([[40, 'KIDNEY PANEL WITH CYSTATIN C']], creatinine(x), egfr(x)), both('egfr!'));
    assert.deepEqual(egfrs([[40, 'CREATININE WITH EGFR']], cystatin(x), egfr(x)), both('egfr-cystatin-c!'));
    assert.deepEqual(egfrs([[40, 'CREATININE AND CYSTATIN C WITH EGFR']], egfr(x)), both('egfr-cystatin-c!'));
  }
  // The panel may also print each name twice.
  const twice = (...tests) => tests.flatMap((cells) => [[cells[0]], cells]);
  assert.deepEqual(egfrs([[40, 'KIDNEY PANEL']], ...twice(creatinine(), cystatin(), egfr())), both('egfr-cystatin-c!'));
  assert.deepEqual(egfrs([[40, 'KIDNEY PANEL']], ...twice(cystatin(), creatinine(), egfr())), both('egfr!'));
  assert.deepEqual(egfrs([[40, 'KIDNEY PANEL WITH CYSTATIN C']], ...twice(creatinine(), egfr())), both('egfr!'));
  assert.deepEqual(egfrs(...twice(creatinine(), egfr(), cystatin(), egfr(40, '63.8'))), both('egfr egfr-cystatin-c'));
});

test('each kind of cystatin C title is read, also right below the eGFR of a CMP', () => {
  const below = ([name, ...values]) => [[name], values];
  for (const cmp of [[], [[[40, 'COMPREHENSIVE METABOLIC PANEL']], creatinine(), egfr(40, '63.8')]]) {
    const first = cmp.length ? 'egfr ' : '';
    for (const title of ['CYSTATIN C', QUEST_CYSTATIN]) {
      for (const titles of [[[[40, title]]], [[[40, title], [420, COLLECTED]]], [[[40, title]], DATES[0]], [[[40, title]], ...DATES]]) {
        for (const x of [40, 50]) {
          const message = `${title}, ${titles.length} lines, x ${x}`;
          assert.deepEqual(egfrs(...cmp, ...titles, cystatin(x), egfr(x)), both(`${first}egfr-cystatin-c`), message);
          assert.deepEqual(egfrs(...cmp, ...titles, egfr(x), cystatin(x)), both(`${first}egfr-cystatin-c`), message);
          assert.deepEqual(egfrs(...cmp, ...titles, ...below(cystatin(x)), ...below(egfr(x))), both(`${first}egfr-cystatin-c`), message);
        }
      }
    }
  }
});

test('an eGFR whose name goes on below is from the test it names', () => {
  for (const rest of ['(CYSTATIN C)', 'CYSTATIN C']) assert.deepEqual(egfrs(egfr(), [[40, rest]], bun()), both('egfr-cystatin-c'), rest);
  for (const after of [bun(), cystatin()]) assert.deepEqual(egfrs(creatinine(), egfr(), [[40, '(CYSTATIN C)']], after), both('egfr-cystatin-c'));
  // Without brackets it may be a title too.
  assert.deepEqual(egfrs(creatinine(), egfr(), [[40, 'CYSTATIN C']], bun(), egfr(40, '63.8')), both('egfr-cystatin-c! egfr-cystatin-c!'));
  assert.deepEqual(egfrs(egfr(), [[40, 'CYSTATIN C']], cystatin()), both('egfr!'));
  for (const rest of ['(CREATININE)', 'CREATININE']) assert.deepEqual(egfrs([[40, QUEST_CYSTATIN]], cystatin(), egfr(), [[40, rest]], bun()), both('egfr-cystatin-c!'), rest);
});

test('an eGFR that names what it is from', () => {
  const named = (rest, value = '88.3') => [[40, `eGFR ${rest}`], ...egfr(40, value).slice(1)];
  const all = [named('(CREATININE)'), named('(CREATININE, CYSTATIN C)', '63.8')];
  const ids = 'egfr egfr-creatinine-cystatin-c';
  for (const above of [[], [creatinine()], [cystatin()], [creatinine(), cystatin()], [[[40, QUEST_CYSTATIN]], cystatin()]]) assert.deepEqual(egfrs(...above, ...all), both(ids), above.join());
  // A plain one after it may be from either.
  assert.deepEqual(egfrs(creatinine(), all[1], egfr()), both('egfr-creatinine-cystatin-c egfr-cystatin-c!'));
  assert.deepEqual(egfrs(cystatin(), all[0], egfr()), both('egfr egfr!'));
  // The name may go on below.
  for (const lines of [[egfr(), [[40, '(CREATININE, CYSTATIN C)']]], [named('(CREATININE,'), [[40, 'CYSTATIN C)']]]]) assert.deepEqual(egfrs(creatinine(), ...lines, bun()), both('egfr-creatinine-cystatin-c'));
  // A title below is no part of it.
  for (const title of ['CYSTATIN C', 'CREATININE']) assert.deepEqual(egfrs(creatinine(), all[0], [[40, title]], bun()), both('egfr'), title);
  const ends = (...lines) => layouts(...lines).map((rows) => rows.map((r) => [r.entry?.id, r.value?.text ?? null]));
  assert.deepEqual(ends(all[0], [[40, 'CYSTATIN C']], cystatin(), egfr(40, '63.8')), both([['egfr', '88.3'], ['cystatin-c', '1.117'], ['egfr-cystatin-c', '63.8']]));
});

test('a creatinine below an eGFR in a table of results by date is still listed', () => {
  const table = [[[40, 'Test'], [200, '01/15/2026'], [260, '06/15/2025']], [[40, 'eGFR'], [200, '88'], [260, '91']], [[40, 'CREATININE'], [200, '1.25'], [260, '1.27']]];
  for (const rows of layouts(...table)) assert.deepEqual(rows.map((r) => [r.entry?.id, ...r.issues]), [['egfr', 'not-read'], ['creatinine', 'not-read']]);
});

test('a panel that repeats each name above its result keeps its heading', () => {
  const twice = (name, value, range) => [[[40, name]], [[40, name], [200, value], [330, range]]];
  for (const [title, tests, ids] of [
    ['FOOD ALLERGY PROFILE (IGE)', [['WHEAT', '0.21', '<0.35 kU/L'], ['PEANUT', '0.12', '<0.35 kU/L']], ['wheat-ige', 'peanut-ige']],
    ['PROTEIN ELECTROPHORESIS', [['GLOBULIN', '2.6', '1.9-3.7 g/dL'], ['ALBUMIN', '4.1', '3.8-4.8 g/dL']], ['globulin', 'albumin-electrophoresis']],
  ]) {
    for (const rows of layouts([[40, title]], ...tests.flatMap((t) => twice(...t)))) assert.deepEqual(rows.filter((r) => r.value).map((r) => r.entry?.id), ids);
  }
});

test('names that wrap onto a line that is also a test, and values below their name, are still read', () => {
  const shbg = [[40, 'SEX HORMONE BINDING'], [200, '31'], [330, '10-50 nmol/L']];
  const globulin = [[40, 'GLOBULIN'], [200, '2.6'], [330, '1.9-3.7 g/dL']];
  const cystatin = [[200, '0.85'], [330, '0.52-1.23 mg/L']];
  for (const rows of layouts(shbg, [[40, 'GLOBULIN']], globulin)) assert.deepEqual(rows.map((r) => [r.entry?.id, r.value?.text]), [['shbg', '31'], ['globulin', '2.6']]);
  for (const name of ['eGFR', 'eGFR,']) {
    for (const rows of layouts([[40, name], [200, '72'], [330, '> OR = 60 mL/min/1.73m2']], [[40, 'CYSTATIN C']], globulin)) {
      assert.deepEqual(rows.map((r) => [r.entry?.id, r.value?.text]), [['egfr-cystatin-c', '72'], ['globulin', '2.6']]);
    }
  }
  for (const rows of layouts([[40, 'CYSTATIN C']], cystatin, [[40, 'CYSTATIN C'], [200, '0.91'], [330, '0.52-1.23 mg/L']])) {
    assert.deepEqual(rows.map((r) => [r.entry?.id, r.value?.text]), [['cystatin-c', '0.85'], ['cystatin-c', '0.91']]);
  }
});

test('a genotype or titer below its name is unclear if only words stand beside it', () => {
  for (const [name, value, words] of [['APOE GENOTYPE', '2/3', 'Lower risk'], ['APOE GENOTYPE', 'E2/E3', 'Lower risk'], ['rs10757278', 'gg', 'Higher risk'], ['RPR TITER', '1:8', 'Reactive']]) {
    for (const rows of layouts([[40, name]], [[200, value], [330, words]])) assert.deepEqual(rows.map((r) => [r.value?.text, r.issues]), [[value, ['unclear-layout']]], value);
  }
  for (const rows of layouts([[40, 'BABESIA MICROTI AB (IGG), TITER']], [[200, '1:128'], [330, '<1:64']])) assert.deepEqual(rows.map((r) => [r.value?.text, r.issues]), [['1:128', []]]);
  for (const rows of layouts([[40, 'HEPATITIS C ANTIBODY']], [[200, 'NON-REACTIVE'], [330, 'NON-REACTIVE']])) assert.deepEqual(rows.map((r) => [r.value?.text, r.issues]), [['NON-REACTIVE', []]]);
  for (const rows of layouts([[40, 'URINALYSIS, COMPLETE']], [[50, 'PROTEIN']], [[200, '1+'], [330, 'NEGATIVE']])) assert.deepEqual(rows.map((r) => [r.value?.text, r.issues]), [['1+', []]]);
});

test('a combined blood type without its Rh factor is unclear', () => {
  for (const [cells, issues] of [[[[200, 'O'], [330, 'POSITIVE']], ['unclear-layout']], [[[200, 'AB']], ['unclear-layout']], [[[200, 'O POSITIVE']], []], [[[200, 'O NEG']], []]]) {
    for (const rows of layouts([[40, 'ABO GROUP AND RH TYPE'], ...cells])) assert.deepEqual(rows.map((r) => [r.value?.text, r.issues]), [[cells[0][1], issues]]);
  }
  assert.deepEqual(layouts([[40, 'ABO GROUP AND RH TYPE'], [200, 'O+']])[0].map((r) => [r.value?.text, r.issues]), [['O+', []]]);
});

test('a urine panel that repeats each name above its result stays urine', () => {
  const tests = [['SODIUM', '41', '20-110 mmol/L'], ['POTASSIUM', '33', '12-75 mmol/L'], ['CHLORIDE', '52', '15-115 mmol/L']];
  for (const heading of [[[40, 'ELECTROLYTES, RANDOM URINE']], [[40, 'ELECTROLYTES, RANDOM URINE'], [220, 'Collected: 02/03/2026 04:05 PM UTC']]]) {
    for (const x of [40, 50]) {
      for (const rows of layouts(heading, ...tests.flatMap(([name, value, range]) => [[[x, name]], [[x, name], [200, value], [330, range]]]))) {
        assert.deepEqual(rows.filter((r) => r.value).map((r) => r.entry.id), ['urine-sodium', 'urine-potassium', 'urine-chloride']);
      }
    }
  }
});

test('a name split over two indented lines above its row does not stop the parser', () => {
  const ends = (...lines) => layouts(...lines).map((rows) => rows.filter((r) => r.value).map((r) => [r.entry?.id, r.value.text]));
  assert.deepEqual(ends([[40, 'eGFR']], [[50, 'CYSTATIN C']], cystatin(50)), both([['cystatin-c', '1.117']]));
  assert.deepEqual(ends([[40, 'SEX HORMONE BINDING']], [[50, 'GLOBULIN']], [[60, 'SEX HORMONE BINDING GLOBULIN'], [200, '37.9'], [330, '10-50 nmol/L']]), both([['shbg', '37.9']]));
});

test('no name in the dictionary stops the parser, wherever it is split', () => {
  for (const name of realDict.entries.flatMap((e) => [e.name, ...e.aliases])) {
    for (const { index } of name.matchAll(/ /g)) {
      const split = [[[40, name.slice(0, index)]], [[50, name.slice(index + 1)]], [[60, name], [200, '7.31'], [330, '2.9-11.7 mg/dL']]];
      for (const rows of layouts(...split)) assert.ok(rows.some((r) => r.name === name), `${name} at ${index}`);
    }
  }
});

test('the eGFR of a cystatin C panel next to a urine panel is clear', () => {
  const urine = [[[40, 'URINALYSIS, COMPLETE']], [[50, 'SPECIFIC GRAVITY'], [200, '1.013'], [330, '1.001-1.035']], [[50, 'PROTEIN'], [200, 'NEGATIVE'], [330, 'NEGATIVE']]];
  for (const x of [40, 50]) assert.deepEqual(egfrs(...urine, [[40, QUEST_CYSTATIN]], cystatin(x), egfr(x)), both('egfr-cystatin-c'));
});

// Nothing is dropped silently.

/** Test or name, value and issues of each row, with and without a column header. */
const outcomes = (...lines) => layouts(...lines).map((rows) => rows.map((r) => [r.entry?.id ?? r.name, r.value?.text ?? null, ...r.issues]));
const tsh = [[40, 'TSH'], [200, '2.37'], [330, '0.40-4.50 mIU/L']];
const TSH = ['tsh', '2.37'];
const beside = (...texts) => texts.map((text, i) => [200 + 130 * i, text]);

test("a known test whose value can't be read", () => {
  const range = '38-380 ng/mL';
  for (const cells of [['***', range], ['3#.x7', range], ['31.O', range], ['3#.x7'], ['See the attached image.'], ['Text of more than thirty letters that is no value'], ['', range]]) {
    assert.deepEqual(outcomes(tsh, [[40, 'FERRITIN'], ...beside(...cells).filter(([, text]) => text)], bun()), both([TSH, ['ferritin', null, 'not-read'], ['bun', '19.7']]), cells.join());
  }
  // Below its name, or not there at all.
  for (const below of [[], [beside('3#.x7', range)], [beside('***', range)]]) {
    assert.deepEqual(outcomes(tsh, [[40, 'FERRITIN']], ...below, bun()), both([TSH, ['ferritin', null, 'not-read'], ['bun', '19.7']]), below.join());
  }
  const [row] = find(HEADER, [[40, 'FERRITIN'], ...beside('3#.x7', range)]);
  assert.deepEqual([row.name, row.rawText], ['FERRITIN', `FERRITIN  3#.x7  ${range}`]);
  // Words are a result, and so is any text beside a range of words.
  assert.deepEqual(outcomes([[40, 'URINALYSIS, COMPLETE']], [[50, 'COLOR'], ...beside('AMBER/HAZY', 'YELLOW')]), both([['urine-color', 'AMBER/HAZY']]));
});

test("a word that can't be the test's result", () => {
  for (const word of ['HEMOLYZED', 'Specimen clotted', 'LIPEMIC', 'HEMOLYZED PLEASE SEND ANOTHER']) {
    for (const [name, id, range] of [['FERRITIN', 'ferritin', '38-380 ng/mL'], ['FERRITIN', 'ferritin', 'ng/mL'], ['BUN/CREATININE RATIO', 'bun-creatinine-ratio', '6-22 (calc)']]) {
      assert.deepEqual(outcomes(tsh, [[40, name], ...beside(word, range)], bun()), both([TSH, [id, null, 'not-read'], ['bun', '19.7']]), [name, word, range].join());
    }
  }
  // What describes the specimen is no result of any test.
  for (const word of ['HEMOLYZED', 'Grossly hemolyzed', 'HEMOLYZED, PLEASE SEND ANOTHER', 'LIPEMIC', 'ICTERIC', 'CLOTTED', 'CONTAMINATED', 'LEAKED IN TRANSIT', 'Specimen too old', 'INSUFFICIENT SAMPLE', 'REJECTED', 'INVALID', 'ERROR', 'COMMENT',
    'GROSS HEMOLYSIS', 'LIPEMIA', 'ICTERUS', 'QUANTITY INSUFFICIENT', 'BROKEN TUBE', 'MISLABELED', 'UNLABELED', 'UNSUITABLE', 'UNACCEPTABLE', 'IMPROPERLY STORED', 'STABILITY EXCEEDED', 'EXPIRED', 'LOST IN TRANSIT', 'THAWED', 'TOO OLD TO TEST']) {
    for (const [name, id, range] of [['HEPATITIS C ANTIBODY', 'hepatitis-c-antibody', 'NON-REACTIVE'], ['ANA SCREEN, IFA', 'ana-screen', 'NEGATIVE'], ['LDL PATTERN', 'ldl-pattern', 'A'], ['RH TYPE', 'rh-type', 'POSITIVE']]) {
      assert.deepEqual(outcomes(tsh, [[40, name], ...beside(word, range)], bun()), both([TSH, [id, null, 'not-read'], ['bun', '19.7']]), [name, word].join());
    }
  }
  // Only urine tests give amounts, and only the one for blood says "hemolyzed".
  const urine = [[40, 'URINALYSIS, COMPLETE']];
  for (const [name, id, word, range] of [...['NONE', 'MANY'].map((w) => ['BUN/CREATININE RATIO', 'bun-creatinine-ratio', w, '6-22 (calc)']),
    ...['HEMOLYZED, MODERATE', 'HEMOLYZED 1+', 'HEMOLYSIS 2+'].map((w) => ['HEPATITIS C ANTIBODY', 'hepatitis-c-antibody', w, 'NON-REACTIVE'])]) {
    assert.deepEqual(outcomes(tsh, [[40, name], ...beside(word, range)]), both([TSH, [id, null, 'not-read']]), [name, word].join());
  }
  for (const word of ['HEMOLYZED', 'HEMOLYZED, PLEASE SEND ANOTHER', 'HEMOLYZED, SMALL SAMPLE', 'HEMOLYZED, LARGE CLOT', 'HEMOLYSIS 2+']) {
    assert.deepEqual(outcomes(urine, [[50, 'OCCULT BLOOD'], ...beside(word, 'NEGATIVE')]), both([['urine-blood', null, 'not-read']]), word);
  }
  // Words that are usual for the test stay its result.
  for (const [title, name, id, value, range] of [
    ...['NEGATIVE', 'UNDETECTED', 'Undetectable', 'NON REACTIVE', 'NOT PRESENT', 'NONE OBSERVED', 'REPEATEDLY REACTIVE', 'PRESUMPTIVE POSITIVE',
      'NO ANTIBODIES DETECTED', 'WITHIN NORMAL LIMITS', 'BELOW DETECTION LIMIT']
      .map((word) => [[[40, 'SOME PANEL']], 'RHEUMATOID FACTOR', 'rheumatoid-factor', word, '<14 IU/mL']),
    [[[40, 'SOME PANEL']], 'LDL PATTERN', 'ldl-pattern', 'B', 'A'], ...['+1', '2+'].map((word) => [urine, 'KETONES', 'urine-ketones', word, 'NEGATIVE']),
    [[[40, 'SOME PANEL']], 'RH TYPE', 'rh-type', 'RH(D) POSITIVE', ''], [[[40, 'SOME PANEL']], 'ANA PATTERN', 'ana-pattern', 'SPECKLED', ''],
    ...['HEMOLYZED TRACE', 'HEMOLYZED, TRACE', 'HEMOLYZED-TRACE', 'Hemolyzed (trace)', 'HEMOLYZED 1+', 'HEMOLYZED, LARGE', 'TRACE HEMOLYZED', 'NON-HEMOLYZED TRACE'].map((word) => [urine, 'OCCULT BLOOD', 'urine-blood', word, 'NEGATIVE']), [urine, 'APPEARANCE', 'urine-appearance', 'TURBID', 'CLEAR'],
    [[[40, 'SOME PANEL']], 'ABO GROUP', 'abo-group', 'AB', ''], [[[40, 'SOME PANEL']], 'MTHFR, DNA', 'mthfr', 'HETEROZYGOUS', ''], [[[40, 'SOME PANEL']], 'APO E GENOTYPE', 'apoe-genotype', 'E3/E4', ''],
    [urine, 'COLOR', 'urine-color', 'DARK YELLOW', 'YELLOW'], [urine, 'BACTERIA', 'urine-bacteria', 'MANY', 'NONE SEEN /HPF'],
    ...[['WBC', 'urine-wbc', '0-5 /HPF'], ['RBC', 'urine-rbc', '0-2 /HPF'], ['HYALINE CAST', 'urine-hyaline-casts', '0-2 /LPF'], ['SQUAMOUS EPITHELIAL CELLS', 'urine-squamous-epithelial-cells', '< OR = 7 /HPF']]
      .flatMap(([name, id, range]) => ['NONE', 'None', 'NONE /HPF', 'NONE SEEN', 'NONE SEEN /HPF', 'MANY', 'FEW /HPF', 'PACKED', 'PACKED /HPF', 'TNTC', 'TOO NUMEROUS TO COUNT', 'INNUMERABLE', 'LOADED',
        'SMALL', 'LARGE', 'OCC', 'SOME', 'SEVERAL', 'ABUNDANT', 'RARE TO FEW', 'PACKED FIELD'].map((word) => [urine, name, id, word, range])),
  ]) {
    assert.deepEqual(outcomes(title, [[50, name], ...beside(value, range).filter(([, text]) => text)]), both([[id, value]]), [name, value].join());
  }
  for (const sign of ['+', '++', '+/-']) {
    for (const rows of layouts(urine, [[50, 'KETONES'], ...beside(`${sign} A`, 'NEGATIVE')])) assert.deepEqual(rows.map((r) => [r.value?.text, r.flag, ...r.issues]), [[sign, 'A']], sign);
  }
  // "A/B" is only an LDL pattern, only urine has plus signs in front, and urine pH and specific gravity are numbers.
  for (const [title, name, id, value, range] of [[urine, 'PH', 'urine-ph', 'MODERATE', '5.0-8.0'], [urine, 'PH', 'urine-ph', 'MODERATE', ''],
    [urine, 'SPECIFIC GRAVITY', 'urine-specific-gravity', 'FEW', '1.001-1.035'], [urine, 'KETONES', 'urine-ketones', 'A/B', 'NEGATIVE'],
    ...['+1', '+/-'].map((sign) => [[[40, 'SOME PANEL']], 'HEPATITIS C ANTIBODY', 'hepatitis-c-antibody', sign, 'NON-REACTIVE'])]) {
    assert.deepEqual(outcomes(title, [[50, name], ...beside(value, range).filter(([, text]) => text)]), both([[id, null, 'not-read']]), [name, value].join());
  }
  for (const [name, id, value, range] of [['PROTEIN', 'urine-protein', '+1', 'NEGATIVE'], ['WBC', 'urine-wbc', 'FEW', '0-5 /HPF']]) {
    assert.deepEqual(outcomes(urine, [[50, name], ...beside(value, range)]), both([[id, value]]), name);
  }
  // Without a column header, "A/B" may be something else.
  assert.deepEqual(outcomes([[40, 'LDL PATTERN'], ...beside('A/B', 'A')]), [[['ldl-pattern', 'A/B']], [['ldl-pattern', null, 'not-read']]]);
});

test('a comparator in a cell of its own is unclear', () => {
  for (const [name, id] of [['HS CRP', 'hs-crp'], ['MYSTERY MARKER', 'MYSTERY MARKER']]) {
    for (const sign of ['<', '>', '<=', '≥']) {
      const cells = [[200, sign], [215, '0.2'], [330, '<1.0 mg/L']];
      for (const lines of [[[[40, name], ...cells]], [[[40, name]], cells]]) assert.deepEqual(outcomes(tsh, ...lines, bun()), both([TSH, [id, '0.2', 'unclear-layout'], ['bun', '19.7']]), name + sign);
    }
  }
});

test('a test without a result from the lab has no issue', () => {
  for (const word of ['SEE NOTE', 'SEE NOTE:', 'TNP', 'QNS', 'Cancelled', 'CANCELED', 'Pending', 'NOT REPORTED', 'TEST NOT PERFORMED', 'NOT CALCULATED', 'QUANTITY NOT SUFFICIENT', 'SEE COMMENT', 'DNR', 'NOT APPLICABLE', 'NOT RECEIVED', 'Will follow']) {
    for (const cells of [[word], [word, '38-380 ng/mL']]) {
      assert.deepEqual(outcomes(tsh, [[40, 'FERRITIN'], ...beside(...cells)], bun()), both([TSH, ['ferritin', null], ['bun', '19.7']]), cells.join());
      assert.deepEqual(outcomes(tsh, [[40, 'FERRITIN']], beside(...cells), bun()), both([TSH, ['ferritin', null], ['bun', '19.7']]), cells.join());
    }
  }
  assert.deepEqual(outcomes(tsh, [[40, 'BUN/CREATININE RATIO'], ...beside('NOT APPLICABLE', '6-22 (calc)')]), both([TSH, ['bun-creatinine-ratio', null]]));
  // Unless something else is printed there too.
  assert.deepEqual(outcomes([[40, 'FERRITIN'], [200, 'TNP'], [240, '3#.x7'], [330, '38-380 ng/mL']]), both([['ferritin', null, 'not-read']]));
});

test('an unknown test with its result on the line below', () => {
  const name = [[40, 'MYSTERY MARKER']];
  for (const cells of [['31.7', '11-43'], ['31.7 IU/ML', '<43'], ['<5.3 IU/ML', '<14'], ['1:128', '<1:64'], ['POSITIVE', 'NEGATIVE'], ['NOT DETECTED', 'NOT DETECTED'], ['Non-Reactive', 'Non-Reactive'], ['None seen', '0-5 /HPF']]) {
    for (const before of [[], [tsh]]) {
      for (const rows of layouts(...before, name, beside(...cells), bun())) {
        const found = rows.filter((r) => !r.entry);
        assert.deepEqual(found.map((r) => [r.name, r.rawText]), [['MYSTERY MARKER', `MYSTERY MARKER\n${cells.join('  ')}`]], cells.join());
        assert.ok(found[0].value ? cells[0].startsWith(found[0].value.text) : found[0].issues.includes('not-read'), cells.join());
        assert.equal(rows.length, before.length + 2);
      }
    }
  }
  // The flag may come first, be in the same cell, or not be there. The normal result has none, so only the others would be lost.
  for (const x of [84, 40]) {
    for (const [value, range] of [['POSITIVE', 'NEGATIVE'], ['1:160', '<1:40'], ['31.7', '11-29'], ['LOW POSITIVE', 'NEGATIVE'], ['BORDERLINE', 'NEGATIVE'], ['INCONCLUSIVE', 'NOT DETECTED'],
      ['WEAKLY REACTIVE', 'NON-REACTIVE'], ['ATYPICAL', 'NEGATIVE'], ['ABNORMAL', 'NORMAL'], ['MANY /HPF', 'NONE SEEN /HPF'], ['NONE SEEN /HPF', 'NONE SEEN /HPF']]) {
      for (const cells of [[[240, value]], [[210, '[A]'], [240, value]], [[210, 'A'], [240, value]], [[240, `[A] ${value}`]], [[240, `${value} A`]]]) {
        const last = [[x, 'TSH'], [240, '2.37'], [408, '0.40-4.50 mIU/L']];
        for (const lines of [[last], []]) {
          const rows = findResults([...lines, [[x, 'MYSTERY ANTIBODY SCREEN']], [...cells, [408, range]]].map((c, i) => L(100 + 12 * i, c)), realDict).filter((r) => !r.entry);
          assert.deepEqual(rows.map((r) => [r.name, r.rawText.split('\n').length]), [['MYSTERY ANTIBODY SCREEN', 2]], [x, ...cells, range].join());
        }
      }
    }
  }
  // With a number as its range, only the flag tells a result in words from a comment.
  for (const word of ['POSITIVE', 'INDETERMINATE', 'ABNORMAL']) {
    assert.deepEqual(outcomes(tsh, name, [[180, '[A]'], ...beside(word, '<0.90')], bun()).map((rows) => rows.filter(([id]) => id === 'MYSTERY MARKER').length), [1, 1], word);
  }
  // Beside an unknown name that isn't at the name column.
  for (const cells of [['LOW POSITIVE', 'NEGATIVE'], ['WEAKLY REACTIVE', 'NON-REACTIVE'], ['ATYPICAL', 'NEGATIVE'], ['ABNORMAL', 'NORMAL'], ['MANY /HPF', 'NONE SEEN /HPF'], ['10-20 /HPF', 'NONE SEEN /HPF']]) {
    assert.deepEqual(outcomes(tsh, [[75, 'MYSTERY MARKER'], ...beside(...cells)]), both([TSH, ['MYSTERY MARKER', null, 'not-read']]), cells.join());
  }
  // Its name may have a word that comment tables use too.
  for (const name of ['PREGNANCY SCREEN, SERUM', 'MYCOPLASMA DETECTION, PCR', 'HPV HIGH RISK', 'NEWBORN SCREEN']) {
    for (const cells of [['POSITIVE', 'NEGATIVE'], ['DETECTED', 'NOT DETECTED'], ['NEGATIVE', 'NEGATIVE'], ['LOW POSITIVE', 'NEGATIVE'], ['ABNORMAL', 'NORMAL'], ['ATYPICAL', 'NEGATIVE'], ['1+', 'NEGATIVE'], ['31.7', 'NEGATIVE']]) {
      assert.deepEqual(outcomes(tsh, [[75, name], ...beside(...cells)]), both([TSH, [name, null, 'not-read']]), [name, ...cells].join());
    }
  }
  // In the value column, a word or a number needs no range.
  for (const word of ['POSITIVE', 'No growth', '31.7']) {
    assert.deepEqual(outcomes(tsh, name, beside(word))[0], [TSH, ['MYSTERY MARKER', null, 'not-read']], word);
  }
});

test('a line that looks like a result is never lost', () => {
  const results = [
    [[200, '31.7'], [330, '11-43']], [[200, '31.7 ng/mL']], [[200, '31.7'], [260, 'ng/mL']], [[200, '31.7'], [222, 'H'], [260, 'ng/mL'], [330, '11-29']],
    [[200, '<5.3'], [330, '<14']], [[200, '<5.3 IU/ML']], [[200, '1:160'], [330, '<1:40']], [[200, 'REACTIVE'], [330, 'NON-REACTIVE']], [[200, 'Not Detected'], [330, 'Not Detected']],
    // The range in front of the value.
    [[200, '11-43 ng/mL'], [330, '31.7']],
  ];
  const last = [[40, 'SODIUM'], [200, '138.64'], [330, '135-146 mmol/L']];
  for (const cells of results) {
    for (const [name, id] of [['MYSTERY MARKER', null], ['FERRITIN', 'ferritin']]) {
      const line = (x) => [[x, name], ...cells];
      // Right of the name column, or in a table that isn't read.
      for (const lines of [[tsh, line(75), last], [tsh, line(130), last], [...RISK.slice(0, 1), line(40)], [...RISK.slice(0, 1), line(75)]]) {
        for (const rows of layouts(...lines)) {
          const row = rows.find((r) => r.name === name);
          assert.deepEqual([row?.entry?.id ?? null, row?.value, row?.issues, row?.rawText], [id, null, ['not-read'], L(0, line(0)).text], lines.join(' / '));
          assert.equal(rows.length, lines.filter((l) => l === tsh || l === last).length + 1);
        }
      }
    }
  }
  // A known name and its value on two lines, both right of the name column, or under a title with a date.
  for (const name of [[[75, 'FERRITIN']], [[40, 'FERRITIN'], [120, COLLECTED]]]) {
    assert.deepEqual(outcomes(tsh, name, beside('31.7', '38-380 ng/mL'), bun()), both([TSH, ['bun', '19.7'], ['ferritin', null, 'not-read']]), name.join());
  }
  // The value is of the known name next to it, not of a test the lab gave no result for.
  const none = [[40, 'BUN/CREATININE RATIO'], ...beside('SEE NOTE:', '6-22 (calc)')];
  for (const cells of [beside('31.7', '38-380 ng/mL'), beside('<5.3', 'ng/mL')]) {
    assert.deepEqual(outcomes(tsh, [[75, 'FERRITIN']], cells, none), both([TSH, ['bun-creatinine-ratio', null], ['ferritin', null, 'not-read']]), cells.join());
  }
  // An unknown name right above it goes first too, whatever the next test lacks.
  for (const next of [none, [[40, 'BUN/CREATININE RATIO'], ...beside('***', '6-22 (calc)')]]) {
    for (const cells of [[[180, '[A]'], ...beside('POSITIVE', 'NEGATIVE')], beside('POSITIVE', 'NEGATIVE'), beside('31.7', '11-43')]) {
      for (const rows of layouts(tsh, [[40, 'MYSTERY ANTIBODY SCREEN']], cells, next)) {
        const text = (...lines) => lines.map((l) => L(0, l).text).join('\n');
        assert.deepEqual(rows.slice(1).map((r) => r.rawText).sort(), [text(next), text([[40, 'MYSTERY ANTIBODY SCREEN']], cells)], cells.join());
      }
    }
  }
  // Without one, or if that test has its result already, it goes to the test that lacks one.
  const words = beside('POSITIVE', 'NEGATIVE');
  for (const lines of [[words], [beside('31.7', '6-22')], [tsh, [[75, 'TSH']], words], [tsh, [[75, 'TSH']], beside('31.7', '6-22')], [tsh, [[40, 'URINE ELECTROLYTES']], [[75, 'TSH']], words]]) {
    for (const rows of layouts(...lines, none)) {
      assert.deepEqual([rows.at(-1).rawText, ...rows.at(-1).issues], [[none, lines.at(-1)].map((l) => L(0, l).text).join('\n'), 'not-read'], lines.join(' / '));
    }
  }
  for (const rows of layouts(tsh, [[40, 'FERRITIN'], [120, COLLECTED]], beside('31.7', '38-380 ng/mL'), bun())) {
    assert.equal(rows.at(-1).rawText, `FERRITIN  ${COLLECTED}\n31.7  38-380 ng/mL`, 'the text has the number');
  }
  assert.deepEqual(outcomes(tsh, [[40, 'Ferritin:'], ...beside('31.7', '38-380 ng/mL')]), both([TSH, ['ferritin', null, 'not-read']]), 'a label');
  // A urine test isn't the blood test of the same name.
  assert.deepEqual(outcomes(GLUCOSE, [[40, 'URINALYSIS, COMPLETE']], [[50, 'COLOR'], ...beside('AMBER', 'YELLOW')], [[90, 'GLUCOSE'], ...beside('NEGATIVE', 'NEGATIVE')]),
    both([['glucose', '88'], ['urine-color', 'AMBER'], ['urine-glucose', null, 'not-read']]));
  // Text in one piece with spaces for columns, text that can't be read, and any word that is also the range.
  for (const cells of [[[75, 'MYSTERY MARKER     31.7   ng/mL    11-43']], [[75, 'MYSTERY MARKER'], ...beside('3#.x7', '11-43')], [[75, 'MYSTERY MARKER'], ...beside('3#.x7', 'ng/mL')], [[75, 'MYSTERY MARKER'], ...beside('YELLOW', 'Yellow')]]) {
    assert.deepEqual(outcomes(tsh, cells), both([TSH, ['MYSTERY MARKER', null, 'not-read']]), cells.join());
  }
  // With no name next to it.
  const [, unnamed] = find(HEADER, [[40, 'TSH'], ...tsh.slice(1)], [[150, '31.7'], [330, '11-43 ng/mL']], [[40, 'GLUCOSE'], ...GLUCOSE.slice(1)]).filter((r) => r.entry?.id !== 'glucose');
  assert.deepEqual([unnamed.name, unnamed.issues], ['31.7  11-43 ng/mL', ['not-read']]);
  // A page number or a date below it is no comment table.
  for (const next of [[[300, '2']], [[300, '02/03/2026'], [380, '10:15']]]) {
    assert.deepEqual(outcomes(tsh, [[75, 'MYSTERY MARKER']], beside('31.7', '11-43 ng/mL'), next), both([TSH, ['MYSTERY MARKER', null, 'not-read']]), next.join());
  }
});

test('an unknown test with its range and its last result in words', () => {
  const results = [['NEGATIVE', 'NEGATIVE', 'POSITIVE'], ['POSITIVE', 'NEGATIVE', 'NEGATIVE'], ['NEGATIVE', 'NEGATIVE', 'NEGATIVE'], ['POSITIVE', 'NEGATIVE', 'IMMUNE']];
  for (const names of [['MYSTERY ANTIBODY'], ['MYSTERY IGG', 'MYSTERY IGM'], ['MYSTERY IMMUNE STATUS', 'ENIGMA IMMUNE STATUS'], ['IMMUNITY TO MYSTERY', 'IMMUNITY TO ENIGMA'], ['IMMUNE COMPLEX, MYSTERY', 'IMMUNE COMPLEX, ENIGMA'],
    ['EXPOSURE TO MYSTERY', 'EXPOSURE TO ENIGMA'], ['IMMUNITY, MYSTERY', 'IMMUNITY, ENIGMA'], ['CARRIER (MYSTERY)', 'CARRIER (ENIGMA)'], ['RECENT INFECTION ASSAY', 'CHRONIC INFECTION INDEX'], ['MYSTERY ANTIBODY', 'Past infection']]) {
    for (const words of results) {
      for (const labels of [[], [[[75, 'Analysis'], ...beside('Current', 'Normal', 'Earlier')]]]) {
        for (const toCells of [(name) => [[75, name], ...beside(...words)], (name) => [[75, [name, ...words].join('    ')]]]) {
          const found = outcomes(tsh, ...labels, ...names.map(toCells), bun()).map((rows) => rows.filter(([name]) => names.includes(name)).map(([name]) => name));
          assert.deepEqual(found, both(names), [names, words].join());
        }
      }
    }
  }
});

test('an unknown test in two panels', () => {
  const line = (...cells) => [[75, 'MYSTERY SCREEN'], ...beside(...cells)];
  const [first, second] = [line('NON-REACTIVE', 'NON-REACTIVE'), line('REACTIVE', 'NON-REACTIVE')];
  for (const rows of layouts(tsh, first, [[40, 'SOME PANEL']], bun(), second, second)) {
    assert.deepEqual(rows.filter((r) => !r.entry).map((r) => r.rawText), [first, second].map((l) => L(0, l).text));
  }
  // A value above it may be its own, but that makes no second row.
  for (const rows of layouts(tsh, beside('31.7', '11-43 ng/mL'), second)) {
    assert.deepEqual(rows.filter((r) => !r.entry).map((r) => r.rawText), [`${L(0, second).text}\n31.7  11-43 ng/mL`]);
  }
});

test("a result that wasn't read keeps the date above it", () => {
  const [A, B] = ['01/20/2026', '06/20/2025'].map((date) => [[30, `SOME PANEL Collected: ${date}`]]);
  for (const line of [[[75, 'FERRITIN'], ...beside('31.7', '38-380 ng/mL')], [[40, 'FERRITIN'], ...beside('3#.x7', '38-380 ng/mL')], [[75, 'MYSTERY MARKER'], ...beside('31.7', '11-43')]]) {
    for (const rows of layouts(A, tsh, B, bun(), line)) assert.deepEqual(rows.map((r) => r.collected), ['2026-01-20', '2025-06-20', '2025-06-20'], line.join());
  }
});

test('lines that are no results make no rows', () => {
  for (const lines of [
    // The test has a value already.
    [[[75, 'TSH'], ...beside('2.9', '0.40-4.50 mIU/L')]], [[[75, 'TSH']], beside('2.9', '0.40-4.50 mIU/L')], [RISK[0], [[40, 'TSH'], ...beside('<4.50', '4.50-9.90', '>9.90'), [600, 'mIU/L']]],
    // Page headers, patients and addresses.
    [[[10, 'DOB: 01/01/1970'], [200, 'AGE: 52']], [[10, 'Gender:'], [25, 'F'], [200, 'Fasting: Y']]],
    [[[90, 'Account'], [140, '7731902']]], [[[90, 'MADE UP LABS, INC.'], [372, '4417 SOME ST NOWHERE, ZZ']]], [[[90, 'Phone'], [372, '555-0142']]], [[[300, 'Page 2 of 7']]],
    // Labels.
    [[[90, 'Reference Range:'], ...beside('11-43 ng/mL')]], [[[90, 'Optimal:'], [250, '31 ng/mL'], [330, '11-43']]],
    // Sentences.
    [[[90, 'Levels of'], [140, '31.7 ng/mL'], [200, 'or more are common when the diet has been changed.']]], [[[90, 'A negative result does not exclude']], [[90, 'infection.']]],
    [[[90, 'Mystery marker'], [180, 'below'], [210, '31 ng/mL'], [270, 'is low']]],
    // Comment tables.
    [[[90, 'Deficiency'], [250, '<20 ng/mL']], [[90, 'Insufficiency'], [250, '20-29 ng/mL']], [[90, 'Optimal'], [250, '> OR = 30 ng/mL']]],
    [[[90, 'Avg.Risk'], [200, '5.0'], [260, '4.4']], [[90, '2X Avg.Risk'], [200, '9.6'], [260, '7.1']]],
    [[[90, 'Low risk'], [250, '<5.0'], [330, '<4.4']], [[90, 'Desirable'], [250, '<100 mg/dL']], [[90, 'Moderate'], [250, '1.0-3.0 mg/L']]],
    [['CLASS', 'kU/L'], ['0', '<0.10'], ['0/1', '0.10-0.34'], ['1', '0.35-0.69'], ['2', '0.70-3.49'], ['6', '>100']].map(([a, b]) => [[90, a], [200, b]]),
    [[[90, 'Index'], [200, 'Interpretation']], [[90, '<0.90'], [200, 'Negative']], [[90, '0.90-1.09'], [200, 'Equivocal']], [[90, '>1.09'], [200, 'Positive']]],
    [[[90, 'Tanner stage 2'], [250, '25-432 ng/dL']], [[90, 'Age 20'], [250, '65-99']]], [[[90, 'Positive'], [250, '>1.09']], [[90, 'Negative'], [250, '<0.90']]],
    // Headings above comments.
    [[[40, 'SOME PANEL']], [[90, '12 hours']]], [[[40, 'SOME PANEL']], [[90, '<20 ng/mL'], [250, 'Deficiency']]],
  ]) assert.deepEqual(outcomes(tsh, ...lines), both([TSH]), lines.join(' / '));
});

test('the usual comment tables make no rows', () => {
  const tables = {
    'TSH|0.40-4.50 mIU/L': ['Reference Range', '> or = 20 Years|0.41-4.52', '1-19 Years|0.51-4.31', '<1 Month|1.7-9.2', 'Pregnancy Ranges', 'First trimester|0.27-2.67', 'Second trimester|0.56-2.74', '3rd Trimester|0.44-2.92'],
    'ESTRADIOL|pg/mL': ['Reference Range', 'Follicular Phase|1207-1869', 'Mid-Cycle|2413-2977', 'Luteal Phase:|1531-1783', 'Postmenopausal|< or = 1117', 'Postmenopausal (on HRT)|<1229 pg/mL', 'Male|< or = 1321 pg/mL', 'Prepubertal|<1013'],
    'FSH|mIU/mL': ['Women', 'Follicular Phase|2.6-10.3', 'Mid-cycle Peak|3.2-17.8', 'Ovulation|4.6-21.4', 'Luteal Phase|1.6-9.2', 'Postmenopausal|23.1-116.4', 'Men', '13-70 years|1.5-18.2 mIU/mL', '>70 years|3.2-34.1', 'Children', '0-9 years|Not established'],
    'LH|mIU/mL': ['Reference Range', 'Adult Male|1.7-8.5', '18-59 Years|1.6-9.4', '> or = 60 Years|1.7-15.1', 'Female', 'Ovulation phase|7.8-58.4', 'Post-menopausal|10.1-54.8', 'Pregnancy|<1.6', 'Oral contraceptives|0.8-5.6'],
    'PROGESTERONE|ng/mL': ['Female', 'Follicular Phase|<1.1', 'Luteal Phase|2.7-21.6', 'Post menopausal|<0.6', 'Pregnancy', '1st Trimester|4.2-34.1', '2nd Trimester|24.1-76.2', '3rd Trimester|52.1-302.2', 'Male|<1.5 ng/mL'],
    'TESTOSTERONE, TOTAL, MS|250-1100 ng/dL': ['Pediatric Reference Ranges by Pubertal Stage', 'Tanner Stage|Males (ng/dL)|Females (ng/dL)', 'Stage I|< or = 6|< or = 9', 'Stage II|< or = 168|< or = 25', 'Stage III|22-718|< or = 29', 'Tanner IV|26-913|< or = 32',
      'V|111-974|<34', 'Tanner 5|111-974 ng/dL', 'Age|Male|Female', '20-29|83-457|5-46', '> 60 years|41-499|3-38', 'Men 18-69 years|251-1099 ng/dL', 'Smokers|231-1001', 'Non-smokers|<1001'],
    'HCG, TOTAL, QN|<5 mIU/mL': ['Gestational Age|hCG Range (mIU/mL)', '<1 Week|6-51', '1-2 Weeks|51-501', '3 weeks|5.9-71.3', '4 weeks post LMP|9.4-751', '2-3 Months|12,000-270,100', 'Second Trimester|3,100-117,100', 'Non-pregnant|<6', 'Pre-menopausal|<6 mIU/mL', 'Indeterminate|6-24',
      'Weeks of gestation|Range', '5|217-7138', '6|158-31795'],
    'VITAMIN D,25-OH,TOTAL,IA|30-100 ng/mL': ['Vitamin D Status|25-OH Vitamin D', 'Deficiency|<21 ng/mL', 'Deficient|<21', 'Insufficiency|21 - 29 ng/mL', 'Optimal|> or = 31 ng/mL', 'Sufficient|31-99 ng/mL', 'Toxicity|>149 ng/mL', 'Potential toxicity|>149', '<21 ng/mL|Deficiency', '21-29 ng/mL|Insufficiency'],
    'HEMOGLOBIN A1C|<5.7 % of total Hgb': ['A1c|Interpretation', '<5.6|Non-diabetic', '5.8-6.3|Prediabetes', '> or = 6.6|Diabetes', 'Non-diabetic|<5.6%', 'Prediabetes|5.8-6.3 %', 'Diabetes|> or = 6.6 %', 'Glycemic goal|<7.1 %', 'Glycemic control for adults with diabetes|<7.1',
      'A1c (%)|eAG (mg/dL)', '6|127', '7|155', '8|182'],
    'CHOL/HDLC RATIO|<5.0 (calc)': ['Desirable|<201 mg/dL', 'Borderline High|201-238 mg/dL', 'High|> or = 241 mg/dL', 'Very High|>501', 'Near optimal|101-128', 'Above optimal|101-128 mg/dL', 'Risk group A|<71 mg/dL', 'CHD Risk|Male|Female', '1/2 Average|3.5|3.2', 'Average|5.1|4.5', '2X Average|9.7|7.2', '3X Average|23.5|11.1',
      'Low Risk|<3.4', 'T. Chol/HDL Ratio|Men|Women', '1/2 Avg.Risk|3.5|3.2', 'Avg.Risk|5.1|4.5'],
    'HS CRP|<1.0 mg/L': ['Relative Risk|hs-CRP mg/L', 'Low|<1.1', 'Average|1.1-2.9', 'High|>3.1 mg/L', 'Lower relative cardiovascular risk|<1.1', '<1.1|Lower relative cardiovascular risk.', '1.1-2.9|Average relative cardiovascular risk.', '3.2-9.9|Higher relative cardiovascular risk.',
      '>9.9|Persistent elevation, upon retesting, may be', 'associated with infection and inflammation.'],
    'VITAMIN B12|200-1100 pg/mL': ['Normal|> or = 301 pg/mL', 'Indeterminate|201-299 pg/mL', 'Deficient|<201 pg/mL', 'Please Note: Between 5 and 10% of patients with values between', '201 and 399 pg/mL may have symptoms of a deficiency;', 'less than 1% of patients with values above 399 pg/mL will have symptoms.'],
    'EBV VIRAL CAPSID AG (VCA) AB (IGG)|<18.00 U/mL': ['Interpretation|VCA IgM|VCA IgG|EBNA IgG', 'Susceptible|Negative|Negative|Negative', 'No previous infection|Neg|Neg|Neg', 'Acute infection|Positive|Positive|Negative', 'Acute (primary) infection|Positive|Negative|Negative',
      'Recent EBV infection|Positive|Positive|Positive or negative', 'Past infection|Negative|Positive|Positive', 'Past infection (> 3 months)|Not Detected|Detected|Detected', 'Reactivation|Positive|Positive|Positive', 'Natural immunity|Negative|Positive|Positive', 'Not infected|Negative|Negative|Negative', 'Resolved infection|Negative|Positive|Positive', 'Convalescent|Negative|Positive|Negative', 'Past infection|-|+|+'],
    'HEPATITIS B SURFACE ANTIBODY QL|NON-REACTIVE|REACTIVE': ['Interpretation|HBsAg|Anti-HBc|Anti-HBs', 'Susceptible|Negative|Negative|Negative', 'Immune due to natural infection|Negative|Positive|Positive', 'Immune due to vaccine|Negative|Negative|Positive', 'Vaccinated|Non-Reactive|Reactive',
      'Acutely infected|Positive|Positive|Negative', 'Chronic infection|Positive|Positive|Negative', 'Carrier|Positive|Negative', 'Never infected|Negative|Negative', 'HBsAg|Anti-HBc|Anti-HBs|Interpretation', 'Negative|Negative|Negative|Susceptible', 'Negative|Positive|Positive|Immune due to natural infection',
      'Negative|Negative|Positive|Immune due to vaccine', 'Positive|Positive|Negative|Acutely infected'],
    'IRON, TOTAL|50-180 mcg/dL': ['Men|51-181 mcg/dL', 'Women|41-189 mcg/dL', 'Women 20-49 years|41-189', 'Newborn|101-249', 'Iron deficiency|<16 ng/mL', 'Iron overload|>299 ng/mL', 'Children 1-5 years|22-99 mcg/dL', 'Toxic|>349 mcg/dL', 'Detection limit|<6 mcg/dL', 'Limit of detection|<6'],
  };
  for (const [test, table] of Object.entries(tables)) {
    const [name, range, value = '61.83'] = test.split('|');
    const row = [[40, name], ...beside(value, range)];
    const own = outcomes(row);
    assert.ok(own.every((rows) => rows.length === 1 && realDict.match(name).id === rows[0][0]), name);
    const separate = (x, gap) => (text) => text.split('|').map((t, i) => [x + i * gap, t]);
    const together = (x, space) => (text) => [[x, text.replaceAll('|', space)]];
    for (const x of [55, 62, 75, 90, 130, 200]) {
      for (const toCells of [separate(x, 110), separate(x, 160), together(x, ' '), together(x, '    ')]) {
        // All of it, and each line on its own, also with a unit. Alone, "6  127" and "Carrier  Positive  Negative" could be results.
        const alone = table.filter((line) => /[a-z<>]/i.test(line) && !/(tive|ed|neg)\|.*(tive|ed|neg)/i.test(line)).flatMap((line) => (/[-<>=] ?[\d.,]+$/.test(line) ? [[line], [`${line} ng/mL`]] : [[line]]));
        for (const lines of [table, ...alone]) {
          assert.deepEqual(outcomes(row, ...lines.map(toCells)), own, [name, ...lines.slice(0, 1).map(toCells)].join());
        }
      }
    }
  }
});

test('a title is not a missing result', () => {
  const row = [[50, 'CORTISOL, A.M.'], ...beside('9.73', '4.0-22.0 mcg/dL')];
  for (const title of [[[40, 'PROLACTIN']], [[40, 'PROLACTIN'], [120, COLLECTED]], [[40, 'ALBUMIN, URINE']]]) {
    for (const rows of layouts(tsh, title, row)) assert.deepEqual(rows.filter((r) => !r.value).map((r) => r.name), [], title.join());
    // With only a comment under it, it is no title.
    for (const rows of layouts(tsh, title, [[60, 'Deficiency'], [200, '<20 ng/mL']])) {
      assert.deepEqual(rows.map((r) => [r.entry?.id, r.value?.text ?? null, ...r.issues]).slice(1), [[title[0][1] === 'PROLACTIN' ? 'prolactin' : 'urine-albumin', null, 'not-read']], title.join());
    }
  }
});

test('a urine panel where each test has its own title', () => {
  const tests = [['SODIUM', '41', '20-110 mmol/L'], ['POTASSIUM', '33', '12-75 mmol/L'], ['CHLORIDE', '52', '15-115 mmol/L'], ['CREATININE', '117', '20-320 mg/dL']];
  for (const heading of [[[40, 'ELECTROLYTES, RANDOM URINE']], [[40, 'ELECTROLYTES, RANDOM URINE'], [220, COLLECTED]], [[40, 'Specimen: urine']]]) {
    for (const before of [[], [tsh]]) {
      for (const title of [(name) => [[40, name]], (name) => [[40, name], [220, COLLECTED]], (name) => [[40, `${name} ${COLLECTED}`]]]) {
        for (const rows of layouts(...before, heading, ...tests.flatMap(([name, ...cells]) => [title(name), [[50, name], ...beside(...cells)]]))) {
          const read = rows.filter((r) => r.value && r.entry.id !== 'tsh');
          assert.deepEqual(read.map((r) => r.value.text), ['41', '33', '52', '117']);
          assert.deepEqual(read.filter((r) => !/urine/i.test(r.entry.name) && !r.issues.includes('unclear-layout')).map((r) => r.entry.id), [], [heading, title('')].join());
        }
      }
    }
  }
  // A panel's name still ends it.
  const blood = [[[40, 'METABOLIC PANEL']], [[40, 'SODIUM']], [[50, 'SODIUM'], ...beside('137.82', '135-146 mmol/L')]];
  for (const rows of outcomes([[40, 'URINE ELECTROLYTES']], [[40, 'CHLORIDE']], [[50, 'CHLORIDE'], ...beside('52', '15-115 mmol/L')], ...blood)) assert.deepEqual(rows.at(-1), ['sodium', '137.82']);
});

test('a header without a range column counts only if no full header came before it', () => {
  const short2 = [[40, 'Analyte'], [200, 'Value']];
  assert.deepEqual(short(find(short2, [[40, 'ZORBLAX'], [200, 'POSITIVE'], [330, 'Reference Range: NEGATIVE']])), [[null, 'POSITIVE']]);
  // In a comment it is the top of a small table.
  const rows = find(HEADER, [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], short2, [[40, 'TSH'], [200, '2.1'], [330, '0.40-4.50 mIU/L']]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value.text, r.range.text, r.issues.length]), [['glucose', '88', '65-99', 0], ['tsh', '2.1', '0.40-4.50', 0]]);
  // Also if a range is printed in words further down: the value is still in the column of those out of range.
  const [tsh] = find(HEADER, short2, [[40, 'TSH'], [260, '5.21'], [330, '0.40-4.50 mIU/L']], [[40, 'For adults'], [330, 'Reference Range: 0.40-4.50']]);
  assert.deepEqual([tsh.value.text, tsh.flag], ['5.21', 'A']);
});
