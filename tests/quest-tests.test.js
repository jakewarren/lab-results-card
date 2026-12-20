import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictionary } from '../site/lib/dictionary.js';
import { normalizeUnit } from '../site/lib/values.js';

const load = () => JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url), 'utf8'));
const codeFor = (entry, unit) => entry.codes[unit] ?? entry.codes[Object.keys(entry.codes)[0]];

/** Names as Quest prints them: [name, heading, unit, LOINC]. Each group is added by its own task. */
const QUEST_TESTS = {
  'Medication levels': [
    ['LITHIUM', '', 'mmol/L', '14334-7'],
    ['LITHIUM, SERUM', '', 'mmol/L', '14334-7'],
    ['DIGOXIN', '', 'ng/mL', '10535-3'],
    ['DIGOXIN LEVEL', '', 'ng/mL', '10535-3'],
    ['VALPROIC ACID', '', 'mcg/mL', '4086-5'],
    ['VALPROIC ACID, TOTAL', '', 'mcg/mL', '4086-5'],
    ['VALPROIC ACID, FREE', '', 'mcg/mL', '4087-3'],
    ['CARBAMAZEPINE, TOTAL', '', 'mcg/mL', '3432-2'],
    ['CARBAMAZEPINE', '', 'mcg/mL', '3432-2'],
    ['PHENYTOIN', '', 'mcg/mL', '3968-5'],
    ['PHENYTOIN, TOTAL', '', 'mcg/mL', '3968-5'],
    ['PHENYTOIN, FREE', '', 'mcg/mL', '3969-3'],
    ['PHENOBARBITAL', '', 'mcg/mL', '3948-7'],
    ['LAMOTRIGINE', '', 'mcg/mL', '6948-4'],
    ['LEVETIRACETAM', '', 'mcg/mL', '30471-7'],
    ['TOPIRAMATE', '', 'mcg/mL', '17713-9'],
    ['ZONISAMIDE', '', 'mcg/mL', '29620-2'],
    ['LACOSAMIDE', '', 'mcg/mL', '59297-2'],
    ['GABAPENTIN', '', 'mcg/mL', '9738-6'],
    ['PREGABALIN', '', 'mcg/mL', '47414-8'],
    ['FELBAMATE', '', 'mcg/mL', '6899-9'],
    ['ETHOSUXIMIDE', '', 'mcg/mL', '3616-0'],
    ['CLONAZEPAM', '', 'ng/mL', '3494-2'],
    ['VANCOMYCIN', '', 'mcg/mL', '20578-1'],
    ['VANCOMYCIN, RANDOM', '', 'mcg/mL', '20578-1'],
    ['VANCOMYCIN, PEAK', '', 'mcg/mL', '4090-7'],
    ['VANCOMYCIN, TROUGH', '', 'mcg/mL', '4092-3'],
    ['GENTAMICIN', '', 'mcg/mL', '35668-3'],
    ['GENTAMICIN, RANDOM', '', 'mcg/mL', '35668-3'],
    ['TOBRAMYCIN', '', 'mcg/mL', '35670-9'],
    ['TOBRAMYCIN, RANDOM', '', 'mcg/mL', '35670-9'],
    ['AMIKACIN', '', 'mcg/mL', '35669-1'],
    ['AMIKACIN, RANDOM', '', 'mcg/mL', '35669-1'],
    ['THEOPHYLLINE', '', 'mcg/mL', '4049-3'],
    ['CAFFEINE', '', 'mcg/mL', '3422-3'],
    ['CYCLOSPORINE A TROUGH, LC/MS/MS, BLOOD', '', 'ng/mL', '53828-0'],
    ['CYCLOSPORINE A TROUGH, LC/MS/MS', '', 'ng/mL', '53828-0'],
    ['CYCLOSPORINE A TROUGH', '', 'ng/mL', '53828-0'],
    ['TACROLIMUS, HIGHLY SENSITIVE, LC/MS/MS', '', 'ng/mL', '11253-2'],
    ['TACROLIMUS, HIGHLY SENSITIVE', '', 'ng/mL', '11253-2'],
    ['SIROLIMUS, LC/MS/MS', '', 'ng/mL', '29247-4'],
    ['SIROLIMUS', '', 'ng/mL', '29247-4'],
    ['EVEROLIMUS, BLOOD', '', 'ng/mL', '50544-6'],
    ['EVEROLIMUS', '', 'ng/mL', '50544-6'],
    ['METHOTREXATE', '', 'umol/L', '14836-1'],
    ['ACETAMINOPHEN', '', 'mcg/mL', '3298-7'],
    ['SALICYLATE', '', 'mg/dL', '4024-6'],
    ['NORTRIPTYLINE', '', 'ng/mL', '3872-9'],
    ['DESIPRAMINE', '', 'ng/mL', '3531-1'],
    ['OLANZAPINE', '', 'ng/mL', '12389-3'],
    ['QUETIAPINE, SERUM/PLASMA', '', 'ng/mL', '26776-5'],
    ['QUETIAPINE', '', 'ng/mL', '26776-5'],
    ['ARIPIPRAZOLE, QUANTITATIVE, SERUM/PLASMA', '', 'ng/mL', '38893-4'],
    ['ARIPIPRAZOLE', '', 'ng/mL', '38893-4'],
    ['HALOPERIDOL', '', 'ng/mL', '3669-9'],
    ['ESCITALOPRAM, SERUM/PLASMA', '', 'ng/mL', '34405-1'],
    ['ESCITALOPRAM', '', 'ng/mL', '34405-1'],
    ['CITALOPRAM, SERUM/PLASMA', '', 'ng/mL', '34635-3'],
    ['CITALOPRAM', '', 'ng/mL', '34635-3'],
    ['SERTRALINE', '', 'ng/mL', '6906-2'],
    ['DESMETHYLSERTRALINE', '', 'ng/mL', '6897-3'],
    ['DULOXETINE, SERUM/PLASMA', '', 'ng/mL', '46227-5'],
    ['DULOXETINE', '', 'ng/mL', '46227-5'],
    ['HYDROXYCHLOROQUINE, BLOOD', '', 'ng/mL', '95921-3'],
    ['HYDROXYCHLOROQUINE', '', 'ng/mL', '95921-3'],
    ['FLECAINIDE', '', 'mcg/mL', '3638-4'],
    ['NICOTINE', '', 'ng/mL', '3853-9'],
    ['COTININE', '', 'ng/mL', '10365-5'],
    ['INFLIXIMAB LEVEL', '', 'mcg/mL', '86896-8'],
    ['INFLIXIMAB', '', 'mcg/mL', '86896-8'],
    ['ADALIMUMAB LEVEL', '', 'mcg/mL', '86894-3'],
    ['ADALIMUMAB', '', 'mcg/mL', '86894-3'],
  ],
};

/** The entries exist and no two share a code: look-alikes keep codes of their own. */
function differ(...ids) {
  const tests = load().tests;
  const entries = ids.map((id) => tests.find((e) => e.id === id));
  entries.forEach((e, i) => assert.ok(e, ids[i]));
  const codes = entries.flatMap((e) => Object.values(e.codes));
  assert.equal(new Set(codes).size, codes.length, ids.join(', '));
}

test('Quest prints it, the dictionary knows it', () => {
  const dict = createDictionary(load());
  for (const [name, heading, unit, loinc] of Object.values(QUEST_TESTS).flat()) {
    const entry = dict.match(name, heading);
    assert.ok(entry, name);
    assert.equal(codeFor(entry, normalizeUnit(unit)), loinc, name);
  }
});

test('medications: look-alikes have codes of their own', () => {
  differ('valproic-acid', 'valproic-acid-free');
  differ('phenytoin', 'phenytoin-free');
  differ('vancomycin', 'vancomycin-peak', 'vancomycin-trough');
  differ('sertraline', 'desmethylsertraline');
  differ('nicotine', 'cotinine');
});

test('a blood level is never the answer under a urine heading', () => {
  const dict = createDictionary(load());
  for (const n of ['LITHIUM', 'DIGOXIN', 'GABAPENTIN']) assert.equal(dict.match(n, 'DRUG MONITORING, URINE'), null, n);
});
