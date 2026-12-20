import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBundle, codeFor } from '../site/lib/fhir.js';

const patient = { family: 'Doe', given: ['Jane'], birthDate: '1980-01-01' };
const glucose = { id: 'glucose', name: 'Glucose', codes: { 'mg/dL': '2345-7' }, aliases: [] };
const UCUM = 'http://unitsofmeasure.org';
const row = (o = {}) => ({
  id: 'r1', name: 'GLUCOSE', entry: glucose,
  value: { kind: 'quantity', number: 95, text: '95' }, unit: 'mg/dL',
  range: { text: '65-99', low: 65, high: 99 }, flag: null, collected: null, copy: 0,
  rawText: '', issues: [], origin: 'parser', confirmed: true, excluded: false, ...o,
});
const obs = (o, collected = '2025-01-02T08:00:00Z') =>
  buildBundle({ patient, collected, rows: [row(o)] }).entry[1].resource;

test('patient is resource:0', () => {
  const b = buildBundle({ patient, collected: '2025-01-02', rows: [] });
  assert.equal(b.type, 'collection');
  assert.deepEqual(b.entry[0], { fullUrl: 'resource:0', resource: { resourceType: 'Patient', name: [{ family: 'Doe', given: ['Jane'] }], birthDate: '1980-01-01' } });
});

test('no given names', () => {
  const b = buildBundle({ patient: { ...patient, given: [] }, collected: '2025-01-02', rows: [] });
  assert.deepEqual(b.entry[0].resource.name, [{ family: 'Doe' }]);
});

test('quantity observation', () => {
  const b = buildBundle({ patient, collected: 'C', rows: [row(), row()] });
  assert.equal(b.entry[2].fullUrl, 'resource:2');
  const o = b.entry[1].resource;
  assert.equal(b.entry[1].fullUrl, 'resource:1');
  assert.deepEqual(o, {
    resourceType: 'Observation', status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucose' }], text: 'GLUCOSE' },
    subject: { reference: 'resource:0' }, effectiveDateTime: 'C',
    valueQuantity: { value: 95, unit: 'mg/dL', system: UCUM, code: 'mg/dL' },
    referenceRange: [{ low: { value: 65, unit: 'mg/dL', system: UCUM, code: 'mg/dL' }, high: { value: 99, unit: 'mg/dL', system: UCUM, code: 'mg/dL' }, text: '65-99' }],
  });
});

test('censored', () => {
  const q = obs({ value: { kind: 'censored', comparator: '<', number: 10, text: '<10' } }).valueQuantity;
  assert.equal(q.comparator, '<');
  assert.equal(q.value, 10);
});

test('text value', () => {
  const o = obs({ value: { kind: 'text', text: 'NEGATIVE' }, unit: '' });
  assert.equal(o.valueString, 'NEGATIVE');
  assert.equal('valueQuantity' in o, false);
});

test('unknown unit', () => {
  assert.deepEqual(obs({ unit: 'widgets/hr' }).valueQuantity, { value: 95, unit: 'widgets/hr' });
  assert.deepEqual(obs({ unit: 'constructor' }).code, { text: 'GLUCOSE' });
});

test('no unit', () => {
  assert.deepEqual(obs({ unit: '' }).valueQuantity, { value: 95 });
});

test('flag', () => {
  assert.deepEqual(obs({ flag: 'H' }).interpretation, [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: 'H' }] }]);
  assert.equal('interpretation' in obs({ flag: null }), false);
});

test('range text only', () => {
  assert.deepEqual(obs({ range: { text: 'NEGATIVE' } }).referenceRange, [{ text: 'NEGATIVE' }]);
});

test('row date wins', () => {
  assert.equal(obs({ collected: 'ROW' }).effectiveDateTime, 'ROW');
  assert.equal(obs({ collected: null }).effectiveDateTime, '2025-01-02T08:00:00Z');
});

test('code by unit', () => {
  const e = { ...glucose, codes: { 'mg/dL': '2345-7', 'mmol/L': '14749-6' } };
  assert.equal(codeFor(e, 'mmol/L'), '14749-6');
  assert.equal(codeFor(e, 'x'), undefined);
  assert.equal(obs({ entry: e, unit: 'mmol/L' }).code.coding[0].code, '14749-6');
});

test('a unit without a code is written as text only', () => {
  assert.deepEqual(obs({ unit: 'mg/L' }).code, { text: 'GLUCOSE' });
  // So is a viral load's number without a unit.
  assert.deepEqual(obs({ entry: { ...glucose, codes: { '[IU]/mL': '11011-4', '{Log_IU}/mL': '38180-6', '': '11011-4' } }, unit: '' }).code, { text: 'GLUCOSE' });
});

test('text-only code', () => {
  assert.deepEqual(obs({ entry: null }).code, { text: 'GLUCOSE' });
});
