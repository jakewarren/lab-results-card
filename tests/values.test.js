import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseValueCell, isNoResult, isFlagToken, parseRangeCell, normalizeUnit, unitText, UCUM_UNITS, parseCollected,
} from '../site/lib/values.js';

const pv = (t) => parseValueCell(t);

test('parseValueCell: numbers', () => {
  assert.deepEqual(pv('77'), { value: { kind: 'quantity', number: 77, text: '77' }, flag: null, unit: '' });
  assert.deepEqual(pv('0.70').value, { kind: 'quantity', number: 0.7, text: '0.70' });
  assert.deepEqual(pv('1,234').value, { kind: 'quantity', number: 1234, text: '1,234' });
  assert.equal(pv('.5').value.number, 0.5);
  assert.equal(pv('131 H').flag, 'H');
  assert.deepEqual(pv('[H] 3.0 MG/DL'), { value: { kind: 'quantity', number: 3, text: '3.0' }, flag: 'H', unit: 'mg/dL' });
  assert.equal(pv('17.0 NG/ML').unit, 'ng/mL');
});

test('parseValueCell: censored', () => {
  assert.deepEqual(pv('<10').value, { kind: 'censored', comparator: '<', number: 10, text: '<10' });
  assert.deepEqual(pv('< OR = 5').value, { kind: 'censored', comparator: '<=', number: 5, text: '< OR = 5' });
  assert.deepEqual(pv('>1000').value, { kind: 'censored', comparator: '>', number: 1000, text: '>1000' });
});

test('parseValueCell: text values', () => {
  assert.deepEqual(pv('NEGATIVE').value, { kind: 'text', text: 'NEGATIVE' });
  assert.equal(pv('NONE SEEN').value.text, 'NONE SEEN');
  assert.equal(pv('YELLOW').value.text, 'YELLOW');
  assert.equal(pv('1+').value.text, '1+');
  assert.deepEqual(pv('NON-REACTIVE').value, { kind: 'text', text: 'NON-REACTIVE' });
  assert.equal(pv('NON-REACTIVE H').flag, 'H');
  const t = pv('1:80 H');
  assert.equal(t.value.text, '1:80');
  assert.equal(t.flag, 'H');
});

test('parseValueCell: a limit with "NOT DETECTED" behind it is one result in words', () => {
  for (const t of ['<20 NOT DETECTED', '<1.30 Not Detected', '<20 DETECTED']) assert.deepEqual(pv(t), { value: { kind: 'text', text: t }, flag: null, unit: '' }, t);
  assert.deepEqual(pv('<20 DETECTED A'), { value: { kind: 'text', text: '<20 DETECTED' }, flag: 'A', unit: '' });
  assert.deepEqual(pv('<20 copies/mL'), { value: { kind: 'censored', comparator: '<', number: 20, text: '<20' }, flag: null, unit: '{copies}/mL' });
  assert.equal(pv('35 DETECTED').value.number, 35);
});

test('parseValueCell: not values', () => {
  for (const s of ['SEE NOTE:', '65-99 mg/dL', '05/06/2025', '', 'H', '(calc)', '0-5', '65-99', 'NON-', '-', 'A-1']) {
    assert.equal(pv(s), null, s);
  }
});

test('isNoResult and isFlagToken', () => {
  for (const s of ['SEE NOTE', 'see note:', 'NOT REPORTED', 'TNP', 'QNS', 'CANCELLED', 'CANCELED', 'PENDING', 'TEST NOT PERFORMED', 'NOT CALCULATED', 'QUANTITY NOT SUFFICIENT', 'SEE COMMENT', 'DNR', 'NOT APPLICABLE']) assert.ok(isNoResult(s), s);
  for (const s of ['NEGATIVE', 'NOT DETECTED', 'NOT ESTABLISHED', 'HEMOLYZED']) assert.equal(isNoResult(s), false, s);
  const flags = { H: 'H', L: 'L', A: 'A', HH: 'H', LL: 'L', '[H]': 'H', '[L]': 'L', '[A]': 'A' };
  for (const [k, v] of Object.entries(flags)) assert.equal(isFlagToken(k), v, k);
  assert.equal(isFlagToken('X'), null);
});

test('parseRangeCell', () => {
  const r = (t) => parseRangeCell(t);
  assert.deepEqual(r('65-99 mg/dL'), { range: { text: '65-99', low: 65, high: 99 }, unit: 'mg/dL' });
  assert.deepEqual(r('<200 mg/dL').range, { text: '<200', high: 200 });
  assert.deepEqual(r('> OR = 40 mg/dL').range, { text: '> OR = 40', low: 40 });
  assert.deepEqual(r('< OR = 5.0 (calc)'), { range: { text: '< OR = 5.0', high: 5 }, unit: '' });
  assert.equal(r('<5.7 % of total Hgb').unit, '%');
  assert.equal(r('20-48 % (calc)').unit, '%');
  assert.deepEqual(r('mg/dL (calc)'), { range: null, unit: 'mg/dL' });
  assert.deepEqual(r('1.001-1.035'), { range: { text: '1.001-1.035', low: 1.001, high: 1.035 }, unit: '' });
  assert.deepEqual(r('NEGATIVE').range, { text: 'NEGATIVE' });
  assert.deepEqual(r('NON-REACTIVE').range, { text: 'NON-REACTIVE' });
  assert.equal(r('Not established').range, null);
  assert.deepEqual(r('0-15').range, { text: '0-15', low: 0, high: 15 });
});

test('parseRangeCell: the unit behind a range in words', () => {
  const r = (t) => parseRangeCell(t);
  assert.deepEqual(r('NOT DETECTED Log IU/mL'), { range: { text: 'NOT DETECTED' }, unit: '{Log_IU}/mL' });
  assert.deepEqual(r('None Detected copies/mL'), { range: { text: 'None Detected' }, unit: '{copies}/mL' });
  assert.deepEqual(r('NEGATIVE mg/dL (calc)'), { range: { text: 'NEGATIVE' }, unit: 'mg/dL' });
  // A unit that isn't known is kept, so that the row needs a check.
  assert.deepEqual(r('NOT DETECTED Log cps/mL'), { range: { text: 'NOT DETECTED' }, unit: 'Log cps/mL' });
  for (const t of ['NEGATIVE', 'NOT DETECTED', 'NON-REACTIVE', 'NONE SEEN', 'NEGATIVE AI']) assert.deepEqual(r(t), { range: { text: t }, unit: '' }, t);
  for (const t of ['NONE SEEN /HPF', 'NEGATIVE 0-5 /HPF', 'NEGATIVE <1.0 S/CO']) assert.deepEqual(r(t), { range: null, unit: '' }, t);
});

test('normalizeUnit', () => {
  const cases = {
    'MG/DL': 'mg/dL', 'mcg/dL': 'ug/dL', 'UG/DL': 'ug/dL', 'IU/ML': '[IU]/mL', 'uIU/mL': 'u[IU]/mL', 'mIU/L': 'm[IU]/L',
    'mL/min/1.73m2': 'mL/min/{1.73_m2}', 'Thousand/uL': '10*3/uL', 'Million/uL': '10*6/uL',
    'MM/HOUR': 'mm/h', '/HPF': '/[HPF]', 'mmol/L': 'mmol/L', weird: 'weird',
    'mIU/mL': 'm[IU]/mL', 'mcg/L': 'ug/L', '% by wt': '%', Angstrom: 'Ao',
    'mcg/mL': 'ug/mL', 'kU/L': 'kU/L', 'U/mL': 'U/mL', 'AU/mL': "[arb'U]/mL", UNITS: "[arb'U]", U: "[arb'U]", 'GPL-U/mL': "[GPL'U]/mL", AI: '{AI}', index: '{index}',
    'x10E3/uL': '10*3/uL', 'K/uL': '10*3/uL', 'x10E6/uL': '10*6/uL', 'M/uL': '10*6/uL',
    'NEG AI': '{AI}', NEG: '', uM: 'umol/L', 'nmol/min/mL': 'nmol/min/mL', 'mOsm/kg': 'mosm/kg', 'mcg/g creat': 'ug/g{creat}', '% baseline': '%',
    sec: 's', seconds: 's', 'ng/L': 'ng/L', 'ng/mL/h': 'ng/mL/h', 'ng/mL/hr': 'ng/mL/h', 'ng/mL RBC': 'ng/mL{RBCs}', '/100 WBC': '/100{WBCs}',
    'copies/mL': '{copies}/mL', 'Copies/mL': '{copies}/mL', 'log copies/mL': '{Log_copies}/mL', 'Log Copies/mL': '{Log_copies}/mL', 'log10 copies/mL': '{Log_copies}/mL',
    'log IU/mL': '{Log_IU}/mL', 'Log IU/mL': '{Log_IU}/mL', 'log10 IU/mL': '{Log_IU}/mL', 'LogIU/mL': '{Log_IU}/mL', 'RU/mL': '{RU}/mL', 'U/g Hb': 'U/g{Hb}', 'U/g Hgb': 'U/g{Hb}',
    'mg/g creat': 'mg/g{creat}', 'mcg/g': 'ug/g', 'mg/g': 'mg/g', 'g/dL(%)': 'g/dL', 'g/dL (%)': 'g/dL',
    'mg/L FEU': 'mg/L{FEU}', 'mcg/mL FEU': 'ug/mL{FEU}', 'ug/mL FEU': 'ug/mL{FEU}', 'ng/mL FEU': 'ng/mL{FEU}', 'ng/mL DDU': 'ng/mL{DDU}',
  };
  for (const [k, v] of Object.entries(cases)) assert.equal(normalizeUnit(k), v, k);
  // Text that names a property of every object is only text.
  for (const t of ['__proto__', 'constructor', 'toString']) assert.equal(normalizeUnit(t), t);
  assert.ok(UCUM_UNITS.has('mg/dL'));
});

test('parseCollected', () => {
  const c = parseCollected;
  assert.equal(c('Collected: 04/28/2014 / 10:00 EDT'), '2014-04-28T10:00:00-04:00');
  assert.equal(c('Collected: 02/03/2026 04:05 PM UTC'), '2026-02-03T16:05:00+00:00');
  assert.equal(c('Collected: 01/02/2026'), '2026-01-02');
  assert.equal(c('Collected: 1/2/2026'), '2026-01-02');
  assert.equal(c('Collected: 1/20/2026 8:15 AM UTC'), '2026-01-20T08:15:00+00:00');
  assert.equal(c('Gender: F  Fasting: N  Collected: 09/23/2022 / 12:08 EDT'), '2022-09-23T12:08:00-04:00');
  assert.equal(c('DOB: 01/01/1970  Lab Ref #: 0067807'), null);
  assert.equal(c('Received: 09/23/2022 / 12:09 EDT'), null);
  assert.equal(c('nothing here'), null);
  assert.equal(c('Collected: Pending  Received: 09/23/2022 / 12:09 EDT'), null);
  assert.equal(c('Collection Method: Venipuncture  DOB: 01/01/1970'), null);
});

test('parseCollected: a day or a time that does not exist', () => {
  for (const day of ['14/55/2026', '00/10/2026', '01/00/2026', '02/30/2026', '02/29/2026', '04/31/2026']) {
    for (const time of ['', ' 8:10 AM CST', ' / 08:10 EST']) assert.equal(parseCollected(`Collected: ${day}${time}`), null, day + time);
  }
  for (const time of ['25:10', '8:75 AM', '08:10:75', '24:00']) assert.equal(parseCollected(`Collected: 01/15/2026 ${time}`), null, time);
  assert.equal(parseCollected('Collected: 02/29/2024'), '2024-02-29');
  assert.equal(parseCollected('Collected: 12/31/2025 11:59 PM CST'), '2025-12-31T23:59:00-06:00');
});

test('parseCollected: no timezone uses the local offset for that date', () => {
  const prev = process.env.TZ;
  process.env.TZ = 'America/Chicago';
  try {
    assert.equal(c('Collection or observation date-time: 01/20/2026 09:41:00'), '2026-01-20T09:41:00-06:00');
    assert.equal(c('Collection or observation date-time: 06/15/2026 09:41:00'), '2026-06-15T09:41:00-05:00');
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
  function c(t) { return parseCollected(t); }
});

test('parseValueCell: flag printed between value and unit', () => {
  const r = pv('31 H mg/dL');
  assert.equal(r.value.number, 31);
  assert.equal(r.flag, 'H');
  assert.equal(r.unit, 'mg/dL');
  assert.deepEqual([pv('31 [L] mg/dL').flag, pv('31 [L] mg/dL').unit], ['L', 'mg/dL']);
  const c = pv('<7 L nmol/L');
  assert.deepEqual([c.value.kind, c.value.comparator, c.value.number, c.flag, c.unit], ['censored', '<', 7, 'L', 'nmol/L']);
  assert.deepEqual([pv('31 L/min').flag, pv('31 L/min').unit], [null, 'L/min']);
});

test('unitText: every unit as labs print it', () => {
  const { tests } = JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url)));
  for (const unit of new Set([...UCUM_UNITS, ...tests.flatMap((t) => Object.keys(t.codes))])) {
    assert.doesNotMatch(unitText(unit), /[[\]{}*'_]/, unit);
    // Read back, it is the same unit again: so no two units look the same, and none looks like one that was printed.
    assert.equal(normalizeUnit(unitText(unit)), unit);
  }
  assert.deepEqual(['m[IU]/L', '10*3/uL', 'mg/dL', '', 'widgets/hr'].map(unitText), ['mIU/L', 'Thousand/uL', 'mg/dL', '', 'widgets/hr']);
  assert.equal(unitText('{RU}/mL'), 'RU/mL');
  // "U" and "units" are one unit, shown as the line has it.
  assert.equal(unitText("[arb'U]", 'F-ACTIN ANTIBODY (IGG)  <20  <20 U'), 'U');
  for (const printed of [undefined, '', 'ANTI-CCP  <16  <20 UNITS', 'U1 RNP ANTIBODY  <20  <20 units']) assert.equal(unitText("[arb'U]", printed), 'units', printed);
  assert.equal(unitText('mg/dL', 'VITAMIN U  5 mg/dL'), 'mg/dL');
  assert.deepEqual(['__proto__', 'constructor'].map(unitText), ['__proto__', 'constructor']);
});
