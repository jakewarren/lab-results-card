import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  statusOf, needsAttention, isMissing, isUnread, showsPdf, valueText, editRow, confirmRow, excludeRow, includeRow, excludeUnread, addRow, rangeText, editCollected, canCreateCard, cardRows,
} from '../site/lib/review-state.js';
import { parseRangeCell } from '../site/lib/values.js';
import { buildBundle } from '../site/lib/fhir.js';

const urine = { id: 'urine-wbc', name: 'WBC', category: 'Urine', codes: { '/HPF': '5821-4', '': '5821-4' }, aliases: [] };
const abo = { id: 'abo-group', name: 'ABO group', category: 'Blood type', codes: { '': '883-9' }, aliases: [] };
const qual = { id: 'hiv', name: 'HIV', category: 'Infections', codes: { '': '1-1' }, aliases: [] };
const glucose = { id: 'glucose', name: 'Glucose', category: 'x', codes: { 'mg/dL': '2345-7' }, aliases: [] };
const row = (o = {}) => ({
  id: 'r1', name: 'GLUCOSE', entry: glucose,
  value: { kind: 'quantity', number: 131, text: '131' }, unit: 'mg/dL',
  range: { text: '65-99', low: 65, high: 99 }, flag: 'H', collected: null, copy: 0,
  rawText: '', issues: [], origin: 'parser', confirmed: false, excluded: false, ...o,
});
const patient = { family: 'Doe', given: ['Jane'], birthDate: '1980-01-01' };
const collected = '2025-01-02T08:00:00Z';

test('statusOf follows its order', () => {
  assert.equal(statusOf(row({ excluded: true, value: null })), 'excluded');
  assert.equal(statusOf(row({ value: null, issues: ['not-read'], confirmed: true })), 'attention');
  assert.equal(statusOf(row({ value: null })), 'skipped');
  assert.equal(statusOf(row({ entry: null })), 'unrecognized');
  assert.equal(statusOf(row({ entry: null, origin: 'edited' })), 'ok');
  assert.equal(statusOf(row({ issues: ['duplicate'] })), 'attention');
  assert.equal(statusOf(row({ issues: ['duplicate'], confirmed: true })), 'ok');
  assert.equal(statusOf(row()), 'ok');
});

test('needsAttention', () => {
  const rows = [row({ issues: ['duplicate'] }), row({ entry: null }), row({ value: null, issues: ['not-read'] }), row(), row({ value: null }), row({ entry: null, excluded: true })];
  assert.deepEqual(rows.map(needsAttention), [true, true, true, false, false, false]);
});

test('isMissing', () => {
  const rows = [row({ entry: null }), row({ value: null, issues: ['not-read'] }), row({ value: null }), row(), row({ issues: ['duplicate'] }), row({ entry: null, origin: 'edited' })];
  assert.deepEqual(rows.map(isMissing), [true, true, true, false, false, false]);
});

test('showsPdf: beside a result that wasn\'t read, and one that the AI read', () => {
  const rows = [
    row({ value: null, issues: ['not-read'], rawText: 'GLUCOSE  HEMOLYZED' }), row({ origin: 'ai', issues: ['check-ai'], rawText: 'GLUCOSE  131' }),
    row({ origin: 'ai', issues: ['check-ai'] }), row({ rawText: 'GLUCOSE  131' }), row({ value: null, issues: ['not-read'], rawText: 'GLUCOSE', excluded: true }),
  ];
  assert.deepEqual(rows.map(showsPdf), [true, true, false, false, false]);
  // Lines that may be read more than one way.
  assert.equal(showsPdf(row({ issues: ['unclear-layout'], rawText: 'CALCIUM  9.9  8.6-10.3 mg/dL\nCORRECTED' })), true);
  // A Ready row whose name wraps shows nothing more.
  assert.equal(showsPdf(row({ rawText: 'CHOLESTEROL,  180  <200 mg/dL\nTOTAL' })), false);
});

test('edit clears issues and marks edited', () => {
  const r = editRow(row({ issues: ['flag-vs-range'] }), { value: '95' });
  assert.deepEqual(r.value, { kind: 'quantity', number: 95, text: '95' });
  assert.equal(r.origin, 'edited');
  assert.deepEqual(r.issues, []);
  assert.equal(r.flag, null);
  assert.equal(statusOf(r), 'ok');
  assert.equal(editRow(row(), { value: '131 H' }).flag, 'H');
  assert.equal(editRow(row({ flag: null }), { value: '131 H' }).flag, 'H');
});

test('edit with a non-value', () => {
  const bad = (value, entry) => assert.throws(() => editRow(row(entry && { entry }), { value }), { message: 'Not a value' });
  for (const v of ['abc', '', 'high', '9S', 'SEE NOTE', '7.3 mmol/L', '5 .5', '95 - 99', '131 h']) bad(v);
  assert.equal(editRow(row(), { value: 'NEGATIVE' }).value.text, 'NEGATIVE');
  assert.equal(editRow(row({ entry: null, name: 'X' }), { value: 'abc' }).value.text, 'abc');
  assert.equal(editRow(row({ entry: qual }), { value: 'abc' }).value.text, 'abc');
  const r = row();
  assert.throws(() => editRow(r, { value: 'abc', unit: 'mmol/L' }));
  assert.equal(r.unit, 'mg/dL');
});

test('a value the member did not change', () => {
  for (const [text, flag] of [['0-5', null], ['10-20', 'H'], ['AMBER/HAZY', null], ['+1', null]]) {
    const r = row({ value: { kind: 'text', text }, flag });
    const shown = valueText(r);
    assert.equal(shown, flag ? `${text} ${flag}` : text);
    const e = editRow(r, { value: shown, unit: 'mg/L', range: '1-2' });
    assert.deepEqual([e.value, e.flag, e.unit], [r.value, flag, 'mg/L']);
  }
  assert.equal(valueText(row()), '131 H');
  assert.equal(valueText(row({ value: null })), '');
  assert.equal(editRow(row({ entry: urine, unit: '/HPF' }), { value: '0-5' }).value.text, '0-5');
  assert.throws(() => editRow(row(), { value: '0-5' }), { message: 'Not a value' });
});

test('a blood type', () => {
  const r = row({ entry: abo, unit: '' });
  for (const v of ['A POSITIVE', 'A']) {
    const e = editRow(r, { value: v });
    assert.deepEqual([e.value, e.flag], [{ kind: 'text', text: v }, null]);
  }
  assert.throws(() => editRow(r, { value: ' ' }), { message: 'Not a value' });
});

test('garbled text is read again for another test', () => {
  for (const text of ['31.O', 'HEMOLYZED', '8B']) {
    const r = row({ entry: null, value: { kind: 'text', text }, flag: null });
    assert.throws(() => editRow(r, { entry: glucose, value: text }), { message: 'Not a value' });
    assert.equal(editRow(r, { entry: qual, value: text }).value.text, text);
    assert.equal(editRow(r, { entry: null, name: 'Mine', value: text }).value.text, text);
  }
  const same = row({ value: { kind: 'text', text: 'HEMOLYZED' }, flag: null });
  assert.equal(editRow(same, { value: 'HEMOLYZED', unit: 'mg/L' }).value.text, 'HEMOLYZED');
});

test('only a flag may follow the number', () => {
  for (const v of ['95 neg', '95 POS', '95 (calc)', '95 of total hgb']) assert.throws(() => editRow(row(), { value: v }), { message: 'Not a value' }, v);
  assert.equal(editRow(row(), { value: '95 H' }).flag, 'H');
});

test('urine spans and blood types', () => {
  const u = row({ entry: urine, unit: '/HPF' });
  for (const v of ['0 - 5', '0–5', '10-20 H']) assert.equal(editRow(u, { value: v }).value.text, v.replace(' H', ''), v);
  assert.equal(editRow(u, { value: '10-20 H' }).flag, 'H');
  const sodium = { ...glucose, id: 'urine-sodium', category: 'Urine', codes: { 'mmol/L': '1-1' } };
  assert.throws(() => editRow(row({ entry: sodium, unit: 'mmol/L' }), { value: '95 - 99' }), { message: 'Not a value' });
  for (const v of ['SEE NOTE', 'pending']) assert.throws(() => editRow(row({ entry: abo, unit: '' }), { value: v }), { message: 'Not a value' }, v);
});

test('the name', () => {
  const added = addRow([], { entry: glucose, value: '95', unit: 'mg/dL', range: '' })[0];
  const insulin = { ...glucose, id: 'insulin', name: 'Insulin', codes: { 'mg/dL': '1-1' } };
  assert.equal(editRow(added, { entry: insulin }).name, 'Insulin');
  assert.equal(editRow(added, { value: '96' }).origin, 'added');
  assert.equal(editRow(row(), { entry: insulin }).name, 'GLUCOSE');
  assert.equal(editRow(row(), { entry: insulin, name: 'Mine' }).name, 'Mine');
  assert.equal(editRow(row(), { name: '  ' }).name, 'GLUCOSE');
});

test('edit unit and range', () => {
  assert.equal(editRow(row(), { unit: 'MG/DL' }).unit, 'mg/dL');
  assert.deepEqual(editRow(row(), { range: '70-90' }).range, { text: '70-90', low: 70, high: 90 });
  assert.equal(editRow(row(), { range: '' }).range, null);
  assert.equal(editRow(row(), { unit: 'MG/DL' }).value.number, 131);
});

test('edit with only some fields leaves the rest', () => {
  const r = editRow(row(), { unit: 'MG/DL' });
  assert.deepEqual({ ...r, unit: '', origin: '' }, { ...row(), unit: '', origin: '', confirmed: false });
});

test('a bad range throws', () => {
  for (const range of ['abc', '99-65', '70-90 mg/dL']) {
    assert.throws(() => editRow(row(), { range }), { message: 'Not a range' });
  }
});

test('rangeText', () => {
  assert.equal(rangeText('65', '99'), '65-99');
  assert.equal(rangeText('65', ''), '> OR = 65');
  assert.equal(rangeText('', '99'), '< OR = 99');
  assert.equal(rangeText('', ''), '');
  assert.equal(parseRangeCell(rangeText('65', '99')).range.low, 65);
  assert.equal(parseRangeCell(rangeText('65', '99')).range.high, 99);
  assert.equal(parseRangeCell(rangeText('65', '')).range.low, 65);
  assert.equal(parseRangeCell(rangeText('', '99')).range.high, 99);
});

test('confirm keeps the unit as printed', () => {
  const r = row({ unit: 'mg/L', issues: ['unit-unexpected'] });
  assert.equal(statusOf(r), 'attention');
  const c = confirmRow(r);
  assert.equal(statusOf(c), 'ok');
  assert.equal(c.unit, 'mg/L');
  assert.equal(r.confirmed, false);
});

test('exclude and include', () => {
  const rows = [row()];
  const out = excludeRow(rows[0]);
  assert.equal(statusOf(out), 'excluded');
  assert.equal(rows[0].excluded, false);
  assert.deepEqual(cardRows([out]), []);
  assert.equal(cardRows([includeRow(out)]).length, 1);
});

test('choosing a test', () => {
  const unknown = row({ entry: null, issues: ['not-in-pdf'] });
  const r = editRow(unknown, { entry: glucose });
  assert.equal(r.entry, glucose);
  assert.equal(r.origin, 'edited');
  assert.equal(statusOf(r), 'ok');
  const odd = editRow(unknown, { entry: glucose, unit: 'mg/L' });
  assert.deepEqual(odd.issues, ['unit-unexpected']);
  assert.equal(statusOf(odd), 'attention');
  assert.equal(statusOf(confirmRow(odd)), 'ok');
  assert.equal(statusOf(editRow(odd, { unit: 'mg/dL' })), 'ok');
});

test('other edits do not make an unrecognized row ok', () => {
  const r = editRow(row({ entry: null }), { unit: 'mg/dL' });
  assert.equal(statusOf(r), 'unrecognized');
});

test('a test that is not in the list', () => {
  const r = editRow(row({ entry: null }), { entry: null, name: 'My test' });
  assert.equal(r.name, 'My test');
  assert.equal(statusOf(r), 'ok');
  assert.equal(cardRows([r]).length, 1);
  const code = buildBundle({ patient, collected, rows: [r] }).entry[1].resource.code;
  assert.deepEqual(code, { text: 'My test' });
  assert.throws(() => editRow(row({ entry: null }), { entry: null, name: ' ' }), { message: 'No test' });
});

test('addRow: an added result never takes another row\'s id, also after rows were taken out', () => {
  const unread = (id) => row({ id, value: null, issues: ['not-read'] });
  const [, , added] = addRow([unread('0:0'), unread('0:1')], { entry: glucose, value: '95', unit: 'mg/dL', range: '' });
  // A whole report's answer replaces both unread rows with one of its own.
  const rows = [added, row({ id: 'ai:0', origin: 'ai' })];
  const ids = addRow(rows, { entry: glucose, value: '96', unit: 'mg/dL', range: '' }).map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, ids.join(' '));
});

test('addRow', () => {
  const rows = [row()];
  const out = addRow(rows, { entry: glucose, value: '95', unit: 'MG/DL', range: '65-99' });
  assert.equal(out.length, 2);
  assert.equal(rows.length, 1);
  const a = out[1];
  assert.equal(a.origin, 'added');
  assert.deepEqual(a.issues, []);
  assert.equal(a.name, 'Glucose');
  assert.equal(a.unit, 'mg/dL');
  assert.equal(statusOf(a), 'ok');
  assert.equal(statusOf(addRow([], { entry: null, name: 'Mine', value: 'POSITIVE', unit: '', range: '' })[0]), 'ok');
  assert.notEqual(addRow(out, { entry: glucose, value: '1', unit: 'mg/dL', range: '' })[2].id, a.id);
  assert.throws(() => addRow(rows, { entry: glucose, value: 'x1', unit: '', range: '' }), { message: 'Not a value' });
  assert.throws(() => addRow(rows, { entry: glucose, value: '', unit: '', range: '' }), { message: 'Not a value' });
  assert.throws(() => addRow(rows, { entry: null, name: '', value: '1', unit: '', range: '' }), { message: 'No test' });
  assert.throws(() => addRow(rows, { value: '1', unit: '', range: '' }), { message: 'No test' });
  assert.throws(() => addRow(rows, { entry: glucose, value: 'abc', unit: 'mg/dL', range: '' }), { message: 'Not a value' });
  assert.deepEqual(addRow([], { entry: glucose, value: '1', unit: 'mg/L', range: '' })[0].issues, ['unit-unexpected']);
});

test('editCollected', () => {
  const prev = process.env.TZ;
  process.env.TZ = 'America/Chicago';
  try {
    const is = (printed, date, time, expected) => assert.equal(editCollected(printed, date, time), expected, `${printed} ${date} ${time}`);
    const utc = '2026-01-20T14:10:30+00:00';
    is(utc, '2026-01-20', '14:10', utc);
    is(utc, '2026-06-21', '14:10', '2026-06-21T14:10:00+00:00');
    is(utc, '2026-01-20', '09:05', '2026-01-20T09:05:00+00:00');
    is(utc, '2026-01-20', '', '2026-01-20');
    is(utc, '', '14:10', null);
    // Without a printed timezone it was the device's offset, which follows the date.
    is('2026-01-20T09:41:00-06:00', '2026-06-21', '09:41', '2026-06-21T09:41:00-05:00');
    is('2026-01-20', '2026-01-20', '', '2026-01-20');
    is('2026-01-20', '2026-01-21', '', '2026-01-21');
    is('2026-01-20', '2026-06-21', '08:00', '2026-06-21T08:00:00-05:00');
    is(null, '2026-01-21', '', '2026-01-21');
    is(null, '2026-01-21', '00:00', '2026-01-21T00:00:00-06:00');
    is(null, '', '', null);
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
});

test('canCreateCard', () => {
  const ok = { rows: [confirmRow(row())], patient, collected };
  assert.deepEqual(canCreateCard(ok), { ok: true, reason: null });
  const no = (o, reason) => assert.deepEqual(canCreateCard({ ...ok, ...o }), { ok: false, reason });
  const ATTENTION = 'Check, fix or leave out every result that needs attention.';
  const NONE = 'Add or include at least one result.';
  no({ rows: [...ok.rows, row({ issues: ['duplicate'] })] }, ATTENTION);
  no({ rows: [...ok.rows, row({ entry: null })] }, ATTENTION);
  no({ rows: [excludeRow(row())] }, NONE);
  no({ rows: [] }, NONE);
  no({ patient: { ...patient, family: '' } }, 'Add the family name.');
  no({ patient: { ...patient, family: '  ' } }, 'Add the family name.');
  no({ patient: { ...patient, birthDate: '' } }, 'Add the date of birth.');
  no({ patient: null }, 'Add the family name.');
  no({ collected: null }, 'Add the date the sample was collected.');
  assert.equal(canCreateCard({ ...ok, rows: [...ok.rows, row({ value: null })] }).ok, true);
});

test('a result that could not be read', () => {
  const unread = row({ value: null, issues: ['not-read'] });
  assert.equal(canCreateCard({ rows: [row(), unread], patient, collected }).ok, false);
  assert.equal(statusOf(confirmRow(unread)), 'attention');
  assert.equal(statusOf(editRow(unread, { unit: 'mg/dL' })), 'attention');
  assert.equal(statusOf(editRow(unread, { value: '95' })), 'ok');
  assert.equal(statusOf(editRow(row({ value: null }), { value: '95' })), 'ok');
  assert.equal(statusOf(editRow(row({ value: null }), { unit: 'mg/dL' })), 'skipped');
});

test('excludeUnread', () => {
  const rows = [row({ entry: null }), row({ value: null, issues: ['not-read'] }), row(), row({ value: null })];
  assert.deepEqual(excludeUnread(rows).map(statusOf), ['excluded', 'excluded', 'ok', 'skipped']);
  assert.deepEqual(rows.map((r) => r.excluded), [false, false, false, false]);
});

test('isUnread is true for a row that is missing and needs attention', () => {
  const rows = [row({ entry: null }), row({ value: null, issues: ['not-read'] }), row({ value: null }), row(), row({ entry: null, excluded: true })];
  assert.deepEqual(rows.map(isUnread), [true, true, false, false, false]);
});
