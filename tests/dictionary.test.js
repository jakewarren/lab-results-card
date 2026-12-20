import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

// The names below are real ones: these tests need the page's own dictionary.
const real = createDictionary(JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url), 'utf8')));
const matches = (lines) => {
  for (const [name, heading, id] of lines) assert.equal(real.match(name, heading)?.id ?? null, id, `${name} under "${heading}"`);
};

test('a heading that names another specimen never matches a blood entry', () => matches([
  ['ACE', 'ANGIOTENSIN CONVERTING ENZYME (ACE), CSF', null],
  ['HIV-1 RNA, QUANTITATIVE, REAL-TIME PCR', 'HIV-1 RNA, QUANTITATIVE REAL-TIME PCR, CSF', null],
  ['WEST NILE VIRUS IGG', 'WEST NILE VIRUS ANTIBODIES, CEREBROSPINAL FLUID', null],
  ['GLUCOSE', 'GLUCOSE, CSF', null],
  ['GLUCOSE', 'GLUCOSE, BODY FLUID', null],
  ['ALBUMIN', 'ALBUMIN, PLEURAL FLUID', null],
  ['GLUCOSE', 'GLUCOSE, PERITONEAL FLUID', null],
  ['GLUCOSE', 'GLUCOSE, FLUID', null],
  ['GLUCOSE', 'CHEMISTRY, BODY FLUIDS', null],
  ['THYROGLOBULIN', 'THYROGLOBULIN, FINE NEEDLE ASPIRATE', null],
  ['SELENIUM', 'SELENIUM, HAIR', null],
  ['SELENIUM', 'SELENIUM, NAILS', null],
  ['COTININE', 'NICOTINE AND COTININE, ORAL FLUID', null],
  ['CLONAZEPAM', 'BENZODIAZEPINES, ORAL FLUID', null],
  ['CORTISOL', 'CORTISOL, SALIVA', null],
  ['CORTISOL, TOTAL', 'CORTISOL, SALIVA', null],
  ['ALPHA-1-ANTITRYPSIN', 'ALPHA-1-ANTITRYPSIN, RANDOM FECES', null],
  ['ALPHA-1-ANTITRYPSIN, QUANT', 'ALPHA-1-ANTITRYPSIN, RANDOM FECES', null],
]));

test('an entry of that specimen matches, whatever word the heading has for it', () => {
  matches([
    ['CORTISOL, SALIVA', '', 'cortisol-saliva'],
    ['CORTISOL, SALIVA', 'CORTISOL, LC/MS, ORAL FLUID', 'cortisol-saliva'],
    ['CALPROTECTIN, STOOL', 'FECAL CALPROTECTIN', 'calprotectin-stool'],
    ['PANCREATIC ELASTASE-1', 'PANCREATIC ELASTASE, FECES', 'pancreatic-elastase'],
    ['CORTISOL, SALIVA', 'CALPROTECTIN, STOOL', null],
  ]);
  for (const words of [['SALIVA', 'SALIVARY', 'ORAL FLUID'], ['STOOL', 'FECES', 'FECAL']]) {
    const own = real.entries.filter((x) => words.some((w) => normalizeName([x.name, ...x.aliases].join(' ')).split(' ').includes(w)));
    assert.ok(own.length);
    for (const x of own) for (const n of [x.name, ...x.aliases]) matches(['', ...words].map((heading) => [n, heading, x.id]));
  }
});

test('cerebrospinal fluid is CSF, not any fluid', () => {
  const csf = e('csf-glucose', 'Glucose, CSF', ['GLUCOSE, CSF']);
  const d = createDictionary({ tests: [glucose, csf] });
  for (const heading of ['', 'CSF', 'CEREBROSPINAL FLUID']) assert.equal(d.match('GLUCOSE, CSF', heading), csf, heading);
  for (const heading of ['CEREBROSPINAL FLUID', 'PLEURAL FLUID']) assert.equal(d.match('GLUCOSE', heading), null, heading);
  assert.equal(d.match('GLUCOSE, CSF', 'PLEURAL FLUID'), null);
});

test('a title names its specimen between commas, and its date, a reflex or another line may follow', () => matches([
  ['ALPHA-1-ANTITRYPSIN', 'ALPHA-1-ANTITRYPSIN, FECES, 24-HOUR', null],
  ['CORTISOL, TOTAL', 'CORTISOL, LC/MS, SALIVA, 2 SAMPLES', null],
  ['AFP, TUMOR MARKER', 'ALPHA-FETOPROTEIN, AMNIOTIC FLUID AND REFLEX TO ACHE', null],
  ['GLUCOSE', 'Glucose, Pleural Fluid with Reflex', null],
  ['GLUCOSE', 'GLUCOSE, PLEURAL FLUID W/REFL CULTURE', null],
  ['GLUCOSE', 'GLUCOSE, PLEURAL FLUID Collected: 02/03/2026 04:05 PM UTC', null],
  ['GLUCOSE', 'GLUCOSE, PLEURAL FLUID\nAPPEARANCE', null],
  ['GLUCOSE', 'Ordered by: Dr. Who\nGLUCOSE, PLEURAL FLUID', null],
  ['THYROGLOBULIN', 'THYROGLOBULIN, FINE NEEDLE\nASPIRATE', null],
  ['GLUCOSE', 'Panel: (2) GLUCOSE, PLEURAL FLUID', null],
  ['GLUCOSE', 'Panel: (2) PLEURAL FLUID', null],
  ['GLUCOSE', 'FECAL FAT, QUALITATIVE', null],
  ['GLUCOSE', 'Specimen type: CSF', null],
]));

test('a title may name its specimen first', () => matches([
  ...['STOOL CULTURE', 'STOOL PATHOGENS PANEL', 'HAIR METALS', 'HAIR MINERAL ANALYSIS', 'BODY FLUID CHEMISTRY', 'BODY FLUID CELL COUNT', 'Pleural Fluid Analysis', 'BODY FLUID PANEL', 'ORAL FLUID SCREEN', 'HAIR DRUG TEST', 'NAIL DRUG SCREEN', 'SALIVA HORMONE PANEL']
    .map((title) => ['GLUCOSE', title, null]),
  ['CORTISOL, SALIVA', 'SALIVA HORMONE PANEL', 'cortisol-saliva'],
  ['GLUCOSE', 'HAIR LOSS PANEL', 'glucose'],
  // A place is no specimen.
  ...['Fluid Street Clinic', 'Saliva Street Clinic', 'Source: Stool Clinic', 'Source: Saliva Center'].map((place) => ['GLUCOSE', place, 'glucose']),
]));

test('only antibiotics are tested on a germ, and a name may say that it is a level in blood', () => matches([
  ...['CULTURE, BLOOD', 'SUSCEPTIBILITY', 'MIC', 'ISOLATE 1'].flatMap((title) => [
    ...['VANCOMYCIN', 'GENTAMICIN', 'TOBRAMYCIN', 'AMIKACIN'].map((name) => [name, title, null]),
    ['LITHIUM', title, 'lithium'],
    ['VANCOMYCIN, TROUGH', title, 'vancomycin-trough'],
  ]),
  ['LITHIUM', 'CULTURE, URINE', null],
  ['LITHIUM', 'CULTURE, STOOL', null],
  ['LITHIUM', 'DRUG MONITORING, PANEL 5', null],
]));

test('what follows the label of a specimen is one, not a note', () => matches([
  ['GLUCOSE', 'Specimen: Pleural Fluid', null],
  ['GLUCOSE', 'Source: Stool', null],
  ['GLUCOSE', 'Specimen Type: Synovial Fluid', null],
  ['GLUCOSE', 'SPECIMEN SOURCE: SALIVA', null],
  ['GLUCOSE', 'Sample type: Saliva', null],
  ['GLUCOSE', 'Source: Pleural Fluid Collected: 02/03/2026', null],
  ['GLUCOSE', 'Fasting: NO  Specimen: Stool', null],
  ['GLUCOSE', 'Collected: 02/03/2026 Specimen: Pleural Fluid', null],
  ['GLUCOSE', 'Specimen: Stool  Fasting: NO', null],
  ['GLUCOSE', 'Fasting: NO  Panel: (2) PLEURAL FLUID', null],
  ['GLUCOSE', 'GLUCOSE, PLEURAL FLUID Collected: 02/03/2026 Specimen: AB123456', null],
  ['GLUCOSE', 'Specimen: Serum', 'glucose'],
  ['GLUCOSE', 'Specimen: Serum  Comment: drink fluids', 'glucose'],
  ['GLUCOSE', 'Fasting: NO  Source: Fluid Street Clinic', 'glucose'],
  ['GLUCOSE', 'Specimen: AB123456 Collected: 02/03/2026', 'glucose'],
  ['GLUCOSE', 'Source: Fluid Street Clinic', 'glucose'],
]));

test('a specimen or a culture in a note or a page header hides no blood test', () => {
  for (const note of [
    'Patient Name: Fluid Street Clinic', 'Fasting: drink fluids as needed', 'Comment: results confirmed by repeat, no hair or nail products',
    'Lab: Stool and Saliva Specialists, Salt Lake', 'Fluid Street Clinic', 'Drink plenty of fluids', 'Fasting: Yes, no fluids', 'Comment: results confirmed by culture',
  ]) matches([['GLUCOSE', note, 'glucose'], ['VITAMIN D, 25-OH, TOTAL, IA', note, 'vitamin-d'], ['LITHIUM', note, 'lithium']]);
});

test('a specimen is a whole word', () => matches([
  ['GLUCOSE', 'SNAIL AND MOHAIR', 'glucose'],
  ['GLUCOSE', 'GLUCOSE TOLERANCE TEST, ORAL', 'glucose'],
  ['CLONAZEPAM', 'MICROBIOLOGY AND CHEMISTRY', 'clonazepam'],
]));

test("a drug's name in a culture or a drug screen is not its level in blood", () => matches([
  ['VANCOMYCIN', 'CULTURE, AEROBIC BACTERIA', null],
  ['GENTAMICIN', 'CULTURE, AEROBIC BACTERIA', null],
  ['VANCOMYCIN', 'SUSCEPTIBILITY', null],
  ['GENTAMICIN', 'SUSCEPTIBILITIES', null],
  ['GENTAMICIN', 'ISOLATE 1 MIC', null],
  ['VANCOMYCIN, TROUGH', '', 'vancomycin-trough'],
  ['CLONAZEPAM', 'BENZODIAZEPINES CONFIRMATION', null],
  ['CLONAZEPAM', 'DRUG MONITORING, BENZODIAZEPINES', null],
  ['CLONAZEPAM', 'DRUG SCREEN, 10 PANEL', null],
  ['CLONAZEPAM', 'THERAPEUTIC DRUG MONITORING', 'clonazepam'],
  ['CLONAZEPAM', '', 'clonazepam'],
]));

test("a bare drug name under the title of its free, peak, trough or red cell level is not the total", () => matches([
  ['PHENYTOIN', 'PHENYTOIN, FREE', null],
  ['CARBAMAZEPINE', 'Carbamazepine, Free', null],
  ['VALPROIC ACID', 'VALPROIC ACID, FREE Collected: 02/03/2026 04:05 PM UTC', null],
  ['PHENYTOIN', 'FREE PHENYTOIN', null],
  ['PHENYTOIN', 'Panel: (2) PHENYTOIN, FREE', null],
  ['LITHIUM', 'LITHIUM, RBCS', null],
  ['LITHIUM', 'LITHIUM, RBC', null],
  ['LITHIUM', 'LITHIUM, RED BLOOD CELLS', null],
  ['VANCOMYCIN', 'VANCOMYCIN, TROUGH', null],
  ['GENTAMICIN', 'GENTAMICIN, PEAK', null],
  ['DIGOXIN LEVEL', 'DIGOXIN, FREE', null],
  // It says both, so the bare name may be either.
  ['PHENYTOIN', 'PHENYTOIN, FREE AND TOTAL', null],
  ['VALPROIC ACID', 'VALPROIC ACID, TOTAL AND FREE', null],
  ['CARBAMAZEPINE', 'CARBAMAZEPINE AND METABOLITE, FREE/BOUND/TOTAL', null],
  // A name that says which one it is still matches.
  ['PHENYTOIN, FREE', 'PHENYTOIN, FREE', 'phenytoin-free'],
  ['PHENYTOIN, TOTAL', 'PHENYTOIN, TOTAL AND FREE', 'phenytoin'],
  ['VALPROIC ACID, TOTAL', 'VALPROIC ACID, TOTAL AND FREE', 'valproic-acid'],
  ['VANCOMYCIN, PEAK', 'VANCOMYCIN, PEAK AND TROUGH', 'vancomycin-peak'],
  ['VANCOMYCIN, RANDOM', 'VANCOMYCIN, TROUGH', 'vancomycin'],
  ['LITHIUM, SERUM', 'LITHIUM, RBCS', 'lithium'],
  ['CYCLOSPORINE A TROUGH, LC/MS/MS, BLOOD', 'CYCLOSPORINE A TROUGH, LC/MS/MS, BLOOD', 'cyclosporine-a-trough'],
  // The words are about something else, or in a note.
  ['PHENYTOIN', 'PHENYTOIN', 'phenytoin'],
  ['LITHIUM', 'T4, FREE', 'lithium'],
  ['LITHIUM', 'CBC (H/H, RBC, INDICES, WBC, PLT)', 'lithium'],
  ['LITHIUM', 'LITHIUM  Comment: trough, drug free since Monday', 'lithium'],
]));

test('a culture, a confirmation or a sensitivity in the heading of any other test changes nothing', () => matches([
  ['GLUCOSE', 'URINALYSIS, COMPLETE W/REFLEX TO CULTURE', 'urine-glucose'],
  ['HEPATITIS B SURFACE ANTIGEN', 'HEPATITIS B SURFACE ANTIGEN W/REFL CONFIRMATION', 'hepatitis-b-surface-antigen'],
  ['HIV AG/AB, 4TH GEN', 'HIV AG/AB, 4TH GEN W/REFL CONFIRMATION', 'hiv-antigen-antibody'],
  ['HS CRP', 'C-REACTIVE PROTEIN, HIGH SENSITIVITY', 'hs-crp'],
  ['C-REACTIVE PROTEIN', 'C-REACTIVE PROTEIN, HIGH SENSITIVITY', 'crp'],
]));

test('no fuzzy match', () => {
  assert.equal(dict.match('GLUCOSE TOLERANCE'), null);
});

test('search', () => {
  assert.deepEqual(dict.search('chol'), [chol, hdl]);
  assert.deepEqual(dict.search('chol', 1), [chol]);
  assert.deepEqual(dict.entries.length, 5);
});
