import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, createDictionary } from '../site/lib/dictionary.js';

test('normalizeName', () => {
  assert.equal(normalizeName('VITAMIN D,25-OH,TOTAL,IA'), 'VITAMIN D 25 OH TOTAL IA');
  assert.equal(normalizeName('! C-REACTIVE PROTEIN'), 'C REACTIVE PROTEIN');
  assert.equal(normalizeName('Cholesterol/HDL Ratio (Calculated)'), 'CHOLESTEROL HDL RATIO');
  assert.equal(normalizeName('Osmolality (Calculated)'), 'OSMOLALITY CALCULATED');
  assert.equal(normalizeName('Serum Osmolality (Calc)'), 'SERUM OSMOLALITY CALC');
  for (const name of ['SERUM OSMO (CALC)', 'SERUM OSM (CALC)']) assert.match(normalizeName(name), / CALC$/, name);
  assert.equal(normalizeName('CHOLESTEROL, TOTAL'), 'CHOLESTEROL TOTAL');
  assert.equal(normalizeName('% SATURATION'), '% SATURATION');
  for (const name of ['EPA+DPA', 'EPA + DPA', '(EPA+ DPA)']) assert.equal(normalizeName(name), 'EPA PLUS DPA');
  assert.equal(normalizeName('POTASSIUM (K+)'), 'POTASSIUM K');
});

const e = (id, name, aliases, context) => ({ id, name, codes: { '': 'x' }, aliases, ...(context && { context }) });
const chol = e('chol', 'Cholesterol', ['Cholesterol, Total']);
const glucose = e('glucose', 'Glucose', ['GLUCOSE']);
const uglucose = e('urine-glucose', 'Urine glucose', ['GLUCOSE'], 'URIN');
const uph = e('urine-ph', 'Urine pH', ['PH'], 'URIN');
const hdl = e('hdl', 'HDL Cholesterol', ['HDL CHOL']);
const dict = createDictionary({ tests: [chol, glucose, uglucose, uph, hdl] });

test('match by alias and by name', () => {
  assert.equal(dict.match('CHOLESTEROL, TOTAL'), chol);
  assert.equal(dict.match('cholesterol'), chol);
});

test('context picks the contextual entry', () => {
  assert.equal(dict.match('GLUCOSE'), glucose);
  assert.equal(dict.match('GLUCOSE', 'URINALYSIS, COMPLETE Collected: 01/02/2024'), uglucose);
  assert.equal(dict.match('GLUCOSE', 'COMPREHENSIVE METABOLIC PANEL'), glucose);
});

test('context matches only at the start of a word', () => {
  for (const heading of ['COLLECTED DURING EXERCISE', 'THIOPURINE METABOLITES']) {
    assert.equal(dict.match('GLUCOSE', heading), glucose);
    assert.equal(dict.match('PH', heading), null);
  }
  assert.equal(dict.match('GLUCOSE', 'Random (urine)'), uglucose);
});

test('context-only entry never matches without its context', () => {
  assert.equal(dict.match('PH'), null);
  assert.equal(dict.match('PH', 'URINALYSIS'), uph);
});

test('urine heading never matches a blood entry', () => {
  const creatinine = e('creatinine', 'Creatinine', []);
  const ualbumin = e('urine-albumin', 'Urine albumin', ['ALBUMIN, URINE']);
  const d = createDictionary({ tests: [creatinine, ualbumin] });
  const heading = 'ALBUMIN, RANDOM URINE W/CREATININE';
  assert.equal(d.match('CREATININE', heading), null);
  assert.equal(d.match('CREATININE'), creatinine);
  assert.equal(d.match('ALBUMIN, URINE', heading), ualbumin);
});

test('a name that says urine is its own context', () => {
  const sodium = e('sodium', 'Sodium', []);
  const usodium = e('urine-sodium', 'Sodium, urine', ['SODIUM', 'SODIUM, RANDOM URINE'], 'URIN');
  const d = createDictionary({ tests: [sodium, usodium] });
  assert.equal(d.match('SODIUM, RANDOM URINE'), usodium);
  assert.equal(d.match('SODIUM, URINE', 'CHEMISTRY'), usodium);
  assert.equal(d.match('SODIUM', 'CHEMISTRY'), sodium);
});

test('no fuzzy match', () => {
  assert.equal(dict.match('GLUCOSE TOLERANCE'), null);
});

test('search', () => {
  assert.deepEqual(dict.search('chol'), [chol, hdl]);
  assert.deepEqual(dict.search('chol', 1), [chol]);
  assert.deepEqual(dict.entries.length, 5);
});
