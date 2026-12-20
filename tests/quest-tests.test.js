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
  'Allergens': [
    ['BARLEY (F6) IGE', 'IGE', 'kU/L', '6037-6'],
    ['OAT (F7) IGE', 'IGE', 'kU/L', '6190-3'],
    ['MAIZE/CORN (F8) IGE', 'IGE', 'kU/L', '6087-1'],
    ['CORN IGE', 'IGE', 'kU/L', '6087-1'],
    ['RICE (F9) IGE', 'IGE', 'kU/L', '6230-7'],
    ['RICE', 'IGE', 'kU/L', '6230-7'],
    ['RYE (F5) IGE', 'IGE', 'kU/L', '7674-5'],
    ['BUCKWHEAT (F11) IGE', 'IGE', 'kU/L', '6054-1'],
    ['BUCKWHEAT', 'IGE', 'kU/L', '6054-1'],
    ['PEA (F12) IGE', 'IGE', 'kU/L', '6204-2'],
    ['PEA', 'IGE', 'kU/L', '6204-2'],
    ['ORANGE (F33) IGE', 'IGE', 'kU/L', '6194-5'],
    ['POTATO (F35) IGE', 'IGE', 'kU/L', '6220-8'],
    ['POTATO', 'IGE', 'kU/L', '6220-8'],
    ['COCONUT (F36) IGE', 'IGE', 'kU/L', '6081-4'],
    ['COCONUT', 'IGE', 'kU/L', '6081-4'],
    ['TOMATO (F25) IGE', 'IGE', 'kU/L', '6266-1'],
    ['TOMATO', 'IGE', 'kU/L', '6266-1'],
    ['PORK (F26) IGE', 'IGE', 'kU/L', '6219-0'],
    ['PORK', 'IGE', 'kU/L', '6219-0'],
    ['BEEF (F27) IGE', 'IGE', 'kU/L', '6039-2'],
    ['BEEF', 'IGE', 'kU/L', '6039-2'],
    ['CARROT (F31) IGE', 'IGE', 'kU/L', '6061-6'],
    ['CARROT', 'IGE', 'kU/L', '6061-6'],
    ['STRAWBERRY (F44) IGE', 'IGE', 'kU/L', '6257-0'],
    ['STRAWBERRY', 'IGE', 'kU/L', '6257-0'],
    ['YEAST (F45) IGE', 'IGE', 'kU/L', '6287-7'],
    ['BAKER\'S YEAST', 'IGE', 'kU/L', '6287-7'],
    ['YEAST', 'IGE', 'kU/L', '6287-7'],
    ['GARLIC (F47) IGE', 'IGE', 'kU/L', '6122-6'],
    ['GARLIC', 'IGE', 'kU/L', '6122-6'],
    ['ONION (F48) IGE', 'IGE', 'kU/L', '6193-7'],
    ['ONION', 'IGE', 'kU/L', '6193-7'],
    ['APPLE (F49) IGE', 'IGE', 'kU/L', '6021-0'],
    ['APPLE', 'IGE', 'kU/L', '6021-0'],
    ['CHICKEN MEAT (F83) IGE', 'IGE', 'kU/L', '6071-5'],
    ['CHICKEN MEAT', 'IGE', 'kU/L', '6071-5'],
    ['CELERY (F85) IGE', 'IGE', 'kU/L', '6065-7'],
    ['CELERY', 'IGE', 'kU/L', '6065-7'],
    ['BANANA (F92) IGE', 'IGE', 'kU/L', '6035-0'],
    ['BANANA', 'IGE', 'kU/L', '6035-0'],
    ['KIWI FRUIT (F84) IGE', 'IGE', 'kU/L', '6154-9'],
    ['KIWI FRUIT', 'IGE', 'kU/L', '6154-9'],
    ['KIWI', 'IGE', 'kU/L', '6154-9'],
    ['AVOCADO (F96) IGE', 'IGE', 'kU/L', '6033-5'],
    ['AVOCADO', 'IGE', 'kU/L', '6033-5'],
    ['PEACH (F95) IGE', 'IGE', 'kU/L', '6205-9'],
    ['PEACH', 'IGE', 'kU/L', '6205-9'],
    ['PISTACHIO (F203) IGE', 'IGE', 'kU/L', '7613-3'],
    ['PISTACHIO', 'IGE', 'kU/L', '7613-3'],
    ['PECAN NUT (F201) IGE', 'IGE', 'kU/L', '6208-3'],
    ['PECAN NUT', 'IGE', 'kU/L', '6208-3'],
    ['MUSHROOM (F212) IGE', 'IGE', 'kU/L', '6848-6'],
    ['MUSHROOM', 'IGE', 'kU/L', '6848-6'],
    ['TURKEY MEAT (F284) IGE', 'IGE', 'kU/L', '6271-1'],
    ['TURKEY MEAT', 'IGE', 'kU/L', '6271-1'],
    ['EGG YOLK (F75) IGE', 'IGE', 'kU/L', '6107-7'],
    ['EGG YOLK', 'IGE', 'kU/L', '6107-7'],
    ['CASEIN (F78) IGE', 'IGE', 'kU/L', '6062-4'],
    ['CASEIN', 'IGE', 'kU/L', '6062-4'],
    ['GLUTEN (F79) IGE', 'IGE', 'kU/L', '6125-9'],
    ['GLUTEN', 'IGE', 'kU/L', '6125-9'],
    ['MUSTARD (F89) IGE', 'IGE', 'kU/L', '6185-3'],
    ['MUSTARD', 'IGE', 'kU/L', '6185-3'],
    ['OYSTER (F290) IGE', 'IGE', 'kU/L', '7558-0'],
    ['OYSTER', 'IGE', 'kU/L', '7558-0'],
    ['GALACTOSE-ALPHA-1,3-GALACTOSE (ALPHA-GAL) IGE', 'IGE', 'kU/L', '73837-7'],
    ['ALPHA-GAL', 'IGE', 'kU/L', '73837-7'],
    ['GALACTOSE-ALPHA-1,3-GALACTOSE', 'IGE', 'kU/L', '73837-7'],
    ['HORSE DANDER (E3) IGE', 'IGE', 'kU/L', '6143-2'],
    ['HORSE DANDER', 'IGE', 'kU/L', '6143-2'],
    ['LATEX (K82) IGE', 'IGE', 'kU/L', '6158-0'],
    ['LATEX', 'IGE', 'kU/L', '6158-0'],
    ['PENICILLOYL G (C1) IGE', 'IGE', 'kU/L', '6851-0'],
    ['PENICILLOYL G', 'IGE', 'kU/L', '6851-0'],
    ['PENICILLIN G', 'IGE', 'kU/L', '6851-0'],
    ['GIANT RAGWEED (TALL) (W3) IGE', 'IGE', 'kU/L', '6124-2'],
    ['GIANT RAGWEED (TALL)', 'IGE', 'kU/L', '6124-2'],
    ['GIANT RAGWEED', 'IGE', 'kU/L', '6124-2'],
    ['WESTERN RAGWEED (W2) IGE', 'IGE', 'kU/L', '6275-2'],
    ['WESTERN RAGWEED', 'IGE', 'kU/L', '6275-2'],
    ['SWEET GUM (T211) IGE', 'IGE', 'kU/L', '6260-4'],
    ['SWEET GUM', 'IGE', 'kU/L', '6260-4'],
    ['PRIVET (T210) IGE', 'IGE', 'kU/L', '7632-3'],
    ['PRIVET', 'IGE', 'kU/L', '7632-3'],
    ['HACKBERRY (RT44) IGE', 'IGE', 'kU/L', '7383-3'],
    ['HACKBERRY', 'IGE', 'kU/L', '7383-3'],
    ['WILLOW (T12) IGE', 'IGE', 'kU/L', '6285-1'],
    ['WILLOW', 'IGE', 'kU/L', '6285-1'],
    ['MESQUITE TREE (T20) IGE', 'IGE', 'kU/L', '6173-9'],
    ['MESQUITE TREE', 'IGE', 'kU/L', '6173-9'],
    ['MESQUITE', 'IGE', 'kU/L', '6173-9'],
    ['RED CEDAR (T57) IGE', 'IGE', 'kU/L', '7195-1'],
    ['RED CEDAR', 'IGE', 'kU/L', '7195-1'],
    ['EASTERN RED CEDAR', 'IGE', 'kU/L', '7195-1'],
    ['CANDIDA ALBICANS (M5) IGE', 'IGE', 'kU/L', '6059-0'],
    ['CANDIDA ALBICANS', 'IGE', 'kU/L', '6059-0'],
    ['EPICOCCUM PURPURASCENS (M14) IGE', 'IGE', 'kU/L', '6111-9'],
    ['EPICOCCUM PURPURASCENS', 'IGE', 'kU/L', '6111-9'],
    ['FUSARIUM MONILIFORME (M9) IGE', 'IGE', 'kU/L', '6121-8'],
    ['FUSARIUM MONILIFORME', 'IGE', 'kU/L', '6121-8'],
    ['HELMINTHOSPORIUM HALODES (M8) IGE', 'IGE', 'kU/L', '6138-2'],
    ['HELMINTHOSPORIUM HALODES', 'IGE', 'kU/L', '6138-2'],
    ['CHICKEN FEATHERS (E85) IGE', 'IGE', 'kU/L', '6070-7'],
    ['CHICKEN FEATHERS', 'IGE', 'kU/L', '6070-7'],
    ['HONEY BEE (I1) IGE', 'IGE', 'kU/L', '6844-5'],
    ['HONEY BEE', 'IGE', 'kU/L', '6844-5'],
    ['YELLOW JACKET (I3) IGE', 'IGE', 'kU/L', '6740-5'],
    ['YELLOW JACKET', 'IGE', 'kU/L', '6740-5'],
    ['PAPER WASP (I4) IGE', 'IGE', 'kU/L', '6198-6'],
    ['PAPER WASP', 'IGE', 'kU/L', '6198-6'],
    ['WHITE-FACED HORNET (I2) IGE', 'IGE', 'kU/L', '6280-2'],
    ['WHITE-FACED HORNET', 'IGE', 'kU/L', '6280-2'],
    ['YELLOW HORNET (I5) IGE', 'IGE', 'kU/L', '6288-5'],
    ['YELLOW HORNET', 'IGE', 'kU/L', '6288-5'],
    ['FIRE ANT (I70) IGE', 'IGE', 'kU/L', '6117-6'],
    ['FIRE ANT', 'IGE', 'kU/L', '6117-6'],
    ['IMPORTED FIRE ANT', 'IGE', 'kU/L', '6117-6'],
    ['MOSQUITO (I71) IGE', 'IGE', 'kU/L', '6177-0'],
    ['MOSQUITO', 'IGE', 'kU/L', '6177-0'],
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

test('new allergens match only as IgE', () => {
  const dict = createDictionary(load());
  for (const n of ['APPLE', 'BANANA', 'BEEF', 'HORSE DANDER', 'LATEX', 'HONEY BEE', 'FIRE ANT', 'MOSQUITO']) {
    assert.deepEqual(Object.keys(dict.match(n, 'ALLERGEN SPECIFIC IGE PANEL')?.codes ?? {}), ['kU/L'], n);
    for (const heading of ['', 'COMPREHENSIVE METABOLIC PANEL', 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL']) assert.equal(dict.match(n, heading), null, `${n} in "${heading}"`);
  }
  for (const n of ['TOMATO', 'CASEIN', 'YEAST']) {
    assert.deepEqual(Object.keys(dict.match(n, 'ALLERGEN SPECIFIC IGE PANEL').codes), ['kU/L'], n);
    assert.deepEqual(Object.keys(dict.match(n, 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL').codes), ['ug/mL'], n);
  }
  assert.equal(dict.match('YEAST', 'URINALYSIS, COMPLETE').id, 'urine-yeast');
});

test('the class of an allergy result is not a test', () => {
  const dict = createDictionary(load());
  for (const heading of ['', 'BARLEY (F6) IGE', 'ALLERGEN SPECIFIC IGE PANEL']) assert.equal(dict.match('CLASS', heading), null);
});
