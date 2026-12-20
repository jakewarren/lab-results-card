import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rangeStatus, runChecks, unitIssue } from '../site/lib/checks.js';
import { readReport } from '../site/lib/report.js';
import { loadDict } from './helpers.js';

const GLUCOSE = { id: 'glucose', codes: { 'mg/dL': '2345-7' } };
const CREATININE = { id: 'creatinine', codes: { 'mg/dL': '2160-0' } };
const num = (n, text = String(n)) => ({ kind: 'quantity', number: n, text });
const cens = (comparator, n) => ({ kind: 'censored', comparator, number: n, text: `${comparator}${n}` });
const txt = (text) => ({ kind: 'text', text });
const row = (o = {}) => ({
  id: 'r', name: 'GLUCOSE', entry: GLUCOSE, value: num(88), unit: 'mg/dL', range: { text: '65-99', low: 65, high: 99 },
  flag: null, collected: null, copy: 0, rawText: '', issues: [], origin: 'parser', confirmed: false, excluded: false, ...o,
});
const report = (rows, o = {}) => ({ patient: null, collected: null, rows, otherRows: [], copies: 1, primaryIsQuest: false, otherReports: 0, hasText: true, pdfText: '88 89 10 NEGATIVE NOT DETECTED 131 7', ...o });
const check = (rows, o) => runChecks(report(rows, o)).map((r) => r.issues);
const withOthers = (mine, ...others) => runChecks(report([mine], { otherRows: others }))[0].issues;
const other = (o) => row({ copy: 1, ...o });

test('not-in-pdf', () => {
  assert.deepEqual(check([row()], { pdfText: 'GLUCOSE 188 65-99' }), [['not-in-pdf']]);
  assert.deepEqual(check([row()], { pdfText: 'GLUCOSE 88.5 65-99' }), [['not-in-pdf']]);
  assert.deepEqual(check([row()], { pdfText: 'GLUCOSE 88 65-99' }), [[]]);
  assert.deepEqual(check([row({ value: txt('NOT  DETECTED'), unit: '', entry: null })], { pdfText: 'X\nNOT DETECTED' }), [[]]);
  assert.deepEqual(check([row({ entry: null, value: num(7) })], { pdfText: 'nothing' }), [['not-in-pdf']]);
  assert.deepEqual(check([row({ value: null })], { pdfText: 'nothing' }), [[]]);
  // Part of a longer number, or of a value with a sign.
  assert.deepEqual(check([row({ entry: null, value: num(188) })], { pdfText: 'PLATELETS 1,188 H' }), [['not-in-pdf']]);
  for (const pdfText of ['CRP <10 mg/L', 'CRP < 10 mg/L', 'EGFR > OR = 10', 'EGFR >= 10']) assert.deepEqual(check([row({ entry: null, value: num(10) })], { pdfText }), [['not-in-pdf']], pdfText);
  assert.deepEqual(check([row({ entry: null, value: num(10) })], { pdfText: 'CRP 10 <10' }), [[]]);
  assert.deepEqual(check([row({ entry: null, value: cens('<', 10) })], { pdfText: 'CRP <10' }), [[]]);
  // A scan has no text to look in.
  assert.deepEqual(check([row()], { pdfText: '' }), [[]]);
});

test('unitIssue', () => {
  assert.equal(unitIssue(GLUCOSE, 'mg/dL'), false);
  assert.equal(unitIssue(GLUCOSE, 'mmol/L'), true);
  assert.equal(unitIssue(GLUCOSE, ''), true);
  assert.equal(unitIssue(null, 'x'), false);
  assert.equal(unitIssue({ codes: { '': 'x' } }, ''), false);
  assert.equal(unitIssue({ codes: { '': 'x' } }, 'mg/dL'), true);
  assert.equal(unitIssue({ codes: { '10*3/uL': 'x' } }, ''), true);
  assert.equal(unitIssue(GLUCOSE, 'constructor'), true);
});

test('unitIssue: a viral load without a unit may be the amount or its logarithm, so only words need none', () => {
  const load = { id: 'load', codes: { '[IU]/mL': 'x', '{Log_IU}/mL': 'y', '': 'x' } };
  for (const value of [num(6.1), cens('<', 1.18), txt('<1.18 NOT DETECTED')]) {
    assert.equal(unitIssue(load, '', value), true, value.text);
    assert.equal(unitIssue(load, '{Log_IU}/mL', value), false, value.text);
    assert.deepEqual(check([row({ entry: load, value, unit: '', range: null })], { pdfText: '' }), [['unit-unexpected']], value.text);
  }
  for (const text of ['NOT DETECTED', 'NOT DETECTED IU/mL']) assert.equal(unitIssue(load, '', txt(text)), false, text);
  assert.equal(unitIssue(load, '', txt('NOT DETECTED Log IU/mL')), true);
  // With one code for every unit, or none for a logarithm, nothing is in doubt.
  for (const codes of [{ '{index}': 'x', '': 'x' }, { '': 'x', 'mg/dL': 'y' }]) assert.equal(unitIssue({ codes }, '', num(6.1)), false);
});

test('unit-unexpected', () => {
  assert.deepEqual(check([row({ unit: 'mmol/L' })]), [['unit-unexpected']]);
  assert.deepEqual(check([row({ entry: null, unit: 'mmol/L' })]), [[]]);
});

test('copies-disagree', () => {
  assert.deepEqual(withOthers(row(), other({ value: num(88, '88.0') })), []);
  assert.deepEqual(withOthers(row(), other({ value: num(89) })), ['copies-disagree']);
  assert.deepEqual(withOthers(row({ value: txt('NEGATIVE') }), other({ value: txt('negative') })).includes('copies-disagree'), false);
  assert.deepEqual(withOthers(row({ value: num(10), range: null }), other({ value: cens('<', 10) })), ['copies-disagree']);
  // Only the same collection is compared; one agreeing row is enough; no value, no comparison.
  assert.deepEqual(withOthers(row({ collected: '2025-01-02' }), other({ value: num(89), collected: '2025-01-03' })), []);
  assert.deepEqual(withOthers(row({ collected: '2025-01-02' }), other({ value: num(89), collected: null })), []);
  assert.deepEqual(withOthers(row({ collected: '2025-01-02' }), other({ value: num(89), collected: '2025-01-02T08:00:00Z' })), ['copies-disagree']);
  assert.deepEqual(withOthers(row(), other({ value: num(89) }), other({ value: num(88) })), []);
  assert.deepEqual(withOthers(row(), other({ value: null })), []);
  assert.deepEqual(withOthers(row({ value: null }), other({ value: num(89) })), []);
  // A null date is the report's date.
  const dated = { collected: '2025-01-02T08:20:00-05:00' };
  const issuesFor = (a, b) => runChecks(report([row(a)], { collected: '2025-01-02T08:15:00-05:00', otherRows: [other(b)] }))[0].issues;
  assert.deepEqual(issuesFor({}, { ...dated, value: num(89) }), ['copies-disagree']);
  assert.deepEqual(issuesFor(dated, { value: num(89) }), ['copies-disagree']);
  assert.deepEqual(issuesFor({}, { ...dated, value: num(88) }), []);
  // Each other copy is compared on its own.
  assert.deepEqual(withOthers(row(), other({ value: num(88) }), other({ copy: 2, value: num(89) })), ['copies-disagree']);
  assert.deepEqual(withOthers(row(), other({ value: num(89) }), other({ value: num(88) }), other({ copy: 2, value: num(88) })), []);
  // The same number in two units disagrees; a missing unit does not; extra spaces do not.
  assert.deepEqual(withOthers(row(), other({ unit: 'mmol/L' })), ['copies-disagree']);
  assert.deepEqual(withOthers(row(), other({ unit: '' })), []);
  assert.deepEqual(withOthers(row({ value: txt('NOT  DETECTED') }), other({ value: txt('NOT DETECTED') })), []);
  // Another test, an unrecognized row, and a row's own copy are not compared.
  assert.deepEqual(withOthers(row(), other({ value: num(89), entry: CREATININE })), []);
  assert.deepEqual(withOthers(row({ entry: null }), other({ value: num(89), entry: null })), []);
  const own = row({ copy: 1, value: num(89) });
  assert.deepEqual(runChecks(report([own], { otherRows: [own] }))[0].issues, []);
  assert.deepEqual(runChecks(report([own], { otherRows: [{ ...own }] }))[0].issues, []);
});

test('flag-vs-range', () => {
  const flagged = (flag, value, range = { text: '65-99', low: 65, high: 99 }) => check([row({ flag, value: num(value), range })], { pdfText: String(value) })[0];
  assert.deepEqual(flagged('H', 88), ['flag-vs-range']);
  assert.deepEqual(flagged('H', 131, { text: 'high 100', high: 100 }), []);
  assert.deepEqual(flagged('A', 88), ['flag-vs-range']);
  assert.deepEqual(flagged('A', 131), []);
  assert.deepEqual(flagged('A', 50), []);
  assert.deepEqual(flagged('L', 131), ['flag-vs-range']);
  assert.deepEqual(flagged('L', 50), []);
  assert.deepEqual(flagged(null, 131, { text: 'high 100', high: 100 }), ['flag-vs-range']);
  assert.deepEqual(flagged(null, 88), []);
  assert.deepEqual(flagged('H', 5.7, { text: '<5.7', high: 5.7 }), []);
  assert.deepEqual(flagged('H', 100, { text: '<100', high: 100 }), []);
  assert.deepEqual(flagged('H', 5.7, { text: '< OR = 5.7', high: 5.7 }), ['flag-vs-range']);
  assert.deepEqual(flagged('L', 40, { text: '>40', low: 40 }), []);
  assert.deepEqual(flagged('H', 99), ['flag-vs-range']);
  assert.deepEqual(flagged('H', 88, { text: 'see note' }), []);
  assert.deepEqual(flagged('H', 88, null), []);
  assert.deepEqual(check([row({ flag: 'H', value: cens('>', 200) })], { pdfText: '>200' }), [[]]);
  assert.deepEqual(check([row({ flag: 'H', value: txt('POSITIVE') })], { pdfText: 'POSITIVE' }), [[]]);
});

test('an unrecognized row only gets not-in-pdf', () => {
  assert.deepEqual(check([row({ entry: null, value: num(15), range: { text: '1-9', low: 1, high: 9 } })], { pdfText: '15' }), [[]]);
});

test('rangeStatus', () => {
  assert.equal(rangeStatus(num(50), { text: '65-99', low: 65, high: 99 }), 'below');
  assert.equal(rangeStatus(num(65), { text: '65-99', low: 65, high: 99 }), 'inside');
  assert.equal(rangeStatus(num(100), { text: '65-99', low: 65, high: 99 }), 'above');
  assert.equal(rangeStatus(num(40), { text: '>40', low: 40 }), 'below');
  assert.equal(rangeStatus(txt('x'), { text: '1-2', low: 1, high: 2 }), null);
  assert.equal(rangeStatus(num(1), null), null);
});

test('duplicate', () => {
  const dup = (a, b, o) => check([row(a), row(b)], o);
  assert.deepEqual(dup({}, {}), [['duplicate'], ['duplicate']]);
  assert.deepEqual(dup({ collected: '2025-01-02' }, { collected: '2025-01-03' }), [[], []]);
  assert.deepEqual(dup({ collected: '2025-01-02' }, {}, { collected: '2025-01-02' }), [['duplicate'], ['duplicate']]);
  const at = (collected) => ({ collected });
  assert.deepEqual(dup(at('2025-01-02T08:15:00-05:00'), at('2025-01-02T16:00:00-05:00')), [[], []]);
  assert.deepEqual(dup(at('2025-01-02'), at('2025-01-02T08:15:00-05:00')), [['duplicate'], ['duplicate']]);
  assert.deepEqual(dup(at('2025-01-02T08:15:00-05:00'), at('2025-01-02T13:15:00Z')), [['duplicate'], ['duplicate']]);
  assert.deepEqual(dup({}, { copy: 1 }), [[], []]);
  assert.deepEqual(dup({}, { value: null }), [[], []]);
  assert.deepEqual(dup({ entry: null }, { entry: null }), [[], []]);
  assert.deepEqual(dup({}, { entry: CREATININE, unit: 'mg/dL' }), [[], []]);
});

test('a test without a result flags the rows that may be its result', async () => {
  const dict = await loadDict();
  const issues = (...lines) => runChecks(readReport(lines.flatMap((cells, i) => cells.map(([x, str]) => ({ page: 1, x, y: 100 + 12 * i, w: 5 * str.length, h: 8, str }))), dict))
    .map((r) => [r.entry.id, ...r.issues].join(' '));
  const COLLECTED = 'Collected: 02/03/2026 04:05 PM UTC';
  const MAGNESIUM = [[40, 'MAGNESIUM'], [200, '5.1'], [330, '4.0-6.4 mg/dL']];
  const FOLATE = [[40, 'FOLATE'], [200, '450'], [330, '>280 ng/mL']];
  const FERRITIN = [[40, 'FERRITIN'], [200, '50'], [330, '16-232 ng/mL']];
  const LOST = [[40, 'MAGNESIUM, RBC']];
  assert.deepEqual(issues(LOST, MAGNESIUM), ['magnesium-rbc not-read', 'magnesium unclear-layout']);
  assert.deepEqual(issues([[40, 'FOLATE, RBC']], FOLATE), ['folate-rbc not-read', 'folate unclear-layout']);
  assert.deepEqual(issues(LOST, [[40, COLLECTED]], MAGNESIUM), ['magnesium-rbc not-read', 'magnesium unclear-layout']);
  assert.deepEqual(issues(LOST, FERRITIN, MAGNESIUM), ['magnesium-rbc not-read', 'ferritin', 'magnesium unclear-layout']);
  assert.deepEqual(
    issues([[40, 'CREATININE'], [200, '0.8'], [330, '0.5-1.1 mg/dL']], FERRITIN, [[40, 'CREATININE, RANDOM URINE']]),
    ['creatinine unclear-layout', 'ferritin', 'urine-creatinine not-read'],
  );

  assert.deepEqual(issues([[40, 'FERRITIN']], MAGNESIUM), ['ferritin not-read', 'magnesium']);
  assert.deepEqual(issues(LOST, FOLATE), ['magnesium-rbc not-read', 'folate']);
  // Printed alike, the lost one has its own place.
  assert.deepEqual(
    issues([[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']], FERRITIN, [[40, `URINALYSIS, COMPLETE ${COLLECTED}`]], [[50, 'GLUCOSE']], [[50, 'PH'], [200, '6.0'], [330, '5.0-8.0']]),
    ['glucose', 'ferritin', 'urine-glucose not-read', 'urine-ph'],
  );
});

test('a test without a result flags only rows of its own copy', () => {
  const lost = row({ name: 'GLUCOSE, RANDOM URINE', entry: { id: 'urine-glucose', codes: {}, aliases: ['Glucose'] }, value: null, issues: ['not-read'] });
  assert.deepEqual(check([row(), lost]), [['unclear-layout'], ['not-read']]);
  assert.deepEqual(check([row(), { ...lost, copy: 1 }]), [[], ['not-read']]);
  // A row from another copy: that copy's lost test may have its result in the first one, and then it's only in otherRows.
  assert.deepEqual(check([other()], { otherRows: [{ ...lost, copy: 1 }] }), [['unclear-layout']]);
});

test('keeps what the parser found and does not change its input', () => {
  const r = row({ issues: ['unclear-layout'], unit: 'mmol/L' });
  const rep = report([r]);
  assert.deepEqual(runChecks(rep)[0].issues, ['unclear-layout', 'unit-unexpected']);
  assert.deepEqual(r.issues, ['unclear-layout']);
  assert.deepEqual(runChecks(report([row({ issues: ['unclear-layout'] })]))[0].issues, ['unclear-layout']);
});
