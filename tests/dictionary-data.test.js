import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeName, createDictionary } from '../site/lib/dictionary.js';
import { normalizeUnit, UCUM_UNITS } from '../site/lib/values.js';

const load = () => JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url), 'utf8'));

/** LOINC mod 10 check digit (Luhn). */
function validLoinc(code) {
  if (!/^\d{1,7}-\d$/.test(code)) return false;
  const [body, check] = code.split('-');
  const sum = [...body].reverse().reduce((s, ch, i) => {
    const d = i % 2 === 0 ? Number(ch) * 2 : Number(ch);
    return s + (d > 9 ? d - 9 : d);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(check);
}

test('file shape', () => {
  const data = load();
  assert.equal(data.version, 1);
  for (const e of data.tests) {
    assert.ok(e.id && e.name && Array.isArray(e.aliases) && Object.keys(e.codes).length, JSON.stringify(e));
  }
});

test('ids unique', () => {
  const ids = load().tests.map((e) => e.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});

test('every entry has a known category', () => {
  const known = [
    'Blood count', 'Blood type', 'Metabolic & electrolytes', 'Kidneys', 'Liver & pancreas', 'Diabetes & glucose', 'Heart & lipids',
    'Thyroid', 'Hormones', 'Iron', 'Vitamins & minerals', 'Fatty acids', 'Inflammation & immunity', 'Autoimmunity', 'Infections',
    'Allergies', 'Food sensitivities', 'Metals & toxins', 'Genetics', 'Brain', 'Urine', 'Medications',
  ];
  const used = new Set();
  for (const e of load().tests) {
    assert.ok(known.includes(e.category), `${e.id} ${e.category}`);
    used.add(e.category);
  }
  assert.deepEqual(known.filter((c) => !used.has(c)), []);
});

test('loinc format and check digit', () => {
  for (const c of ['2345-7', '2276-4', '14749-6']) assert.ok(validLoinc(c), c);
  assert.ok(!validLoinc('2345-6'));
  for (const e of load().tests) for (const c of Object.values(e.codes)) assert.ok(validLoinc(c), `${e.id} ${c}`);
});

test('units are UCUM spellings', () => {
  for (const e of load().tests) {
    for (const k of Object.keys(e.codes)) {
      assert.ok(k === '' || (normalizeUnit(k) === k && UCUM_UNITS.has(k)), `${e.id} "${k}"`);
    }
  }
});

test('no alias collisions', () => {
  const seen = new Map();
  for (const e of load().tests) {
    for (const alias of new Set([e.name, ...e.aliases].map(normalizeName))) {
      const key = `${alias}|${e.context ?? ''}`;
      assert.ok(!seen.has(key), `${key}: ${seen.get(key)} and ${e.id}`);
      seen.set(key, e.id);
    }
  }
});

test('covers the panels', () => {
  const dict = createDictionary(load());
  const names = [
    // Metabolic
    'GLUCOSE', 'UREA NITROGEN BUN', 'CREATININE', 'EGFR', 'SODIUM', 'POTASSIUM', 'CHLORIDE', 'CARBON DIOXIDE',
    'CALCIUM', 'PROTEIN TOTAL', 'ALBUMIN', 'GLOBULIN', 'ALBUMIN GLOBULIN RATIO', 'BILIRUBIN TOTAL',
    'ALKALINE PHOSPHATASE', 'AST', 'ALT',
    // CBC
    'WHITE BLOOD CELL COUNT', 'RED BLOOD CELL COUNT', 'HEMOGLOBIN', 'HEMATOCRIT', 'MCV', 'MCH', 'MCHC', 'RDW',
    'PLATELET COUNT',
    // Lipids
    'CHOLESTEROL TOTAL', 'HDL CHOLESTEROL', 'TRIGLYCERIDES', 'LDL CHOLESTEROL', 'NON HDL CHOLESTEROL',
    'CHOL HDLC RATIO',
    // Other common tests
    'TSH', 'T4 FREE', 'T3 FREE', 'HEMOGLOBIN A1C', 'FERRITIN', 'IRON TOTAL', 'VITAMIN D 25 OH TOTAL IA', 'HS CRP',
    'C REACTIVE PROTEIN',
  ];
  for (const n of names) assert.ok(dict.match(n), n);
  for (const n of ['PH', 'SPECIFIC GRAVITY']) assert.ok(dict.match(n, 'URINALYSIS'), n);
});

test('urine and blood tests with the same printed name get different codes', () => {
  const dict = createDictionary(load());
  for (const n of ['GLUCOSE', 'WBC', 'RBC']) {
    const blood = dict.match(n);
    const urine = dict.match(n, 'URINALYSIS, COMPLETE');
    assert.equal(blood.context, undefined, n);
    assert.equal(urine.context, 'URIN', n);
    assert.notDeepEqual(blood.codes, urine.codes, n);
  }
});

test('urine heading never matches a blood entry', () => {
  const dict = createDictionary(load());
  const heading = 'ALBUMIN, RANDOM URINE W/CREATININE';
  assert.equal(dict.match('CREATININE', heading).id, 'urine-creatinine');
  assert.equal(dict.match('CREATININE').id, 'creatinine');
  assert.equal(dict.match('GLUCOSE', heading).id, 'urine-glucose');
  assert.equal(dict.match('ALBUMIN, URINE', heading).id, 'urine-albumin');
});

test('blood tests that are also measured in urine have a urine entry with the same units', () => {
  const dict = createDictionary(load());
  for (const n of [
    'SODIUM', 'POTASSIUM', 'CHLORIDE', 'CREATININE', 'CALCIUM', 'UREA NITROGEN', 'BUN', 'UREA NITROGEN (BUN)', 'URIC ACID', 'MAGNESIUM', 'PHOSPHORUS', 'OSMOLALITY',
  ]) {
    const blood = dict.match(n);
    const urine = dict.match(n, 'ELECTROLYTES, RANDOM URINE');
    assert.equal(urine?.context, 'URIN', n);
    assert.deepEqual(Object.keys(urine.codes), Object.keys(blood.codes), n);
    assert.ok(Object.values(urine.codes).every((c) => !Object.values(blood.codes).includes(c)), n);
    if (!n.includes('BUN')) for (const full of [`${n}, URINE`, `${n}, RANDOM URINE`, `${n}, URINE, RANDOM`]) assert.equal(dict.match(full), urine, full);
  }
});

test('urine glucose has a code for each unit of blood glucose, and the one without a unit is the default', () => {
  const urine = createDictionary(load()).match('GLUCOSE', 'URINALYSIS');
  assert.deepEqual(Object.entries(urine.codes), [['', '25428-4'], ['mg/dL', '5792-7'], ['mmol/L', '22705-8']]);
});

test('longer names of calcium and globulin are tests of their own', () => {
  const dict = createDictionary(load());
  for (const [id, ...names] of [
    ['calcium-ionized', 'CALCIUM IONIZED', 'CALCIUM, IONIZED', 'IONIZED CALCIUM'],
    ['alpha-1-globulin', 'ALPHA 1 GLOBULIN', 'ALPHA-1-GLOBULIN'], ['alpha-2-globulin', 'ALPHA 2 GLOBULIN', 'ALPHA-2 GLOBULIN'],
    ['beta-globulin', 'BETA GLOBULIN'], ['gamma-globulin', 'GAMMA GLOBULIN'],
  ]) for (const n of names) assert.equal(dict.match(n)?.id, id, n);
});

test('eGFR from cystatin C and from creatinine get different codes', () => {
  const dict = createDictionary(load());
  const unit = 'mL/min/{1.73_m2}';
  assert.equal(dict.match('EGFR').codes[unit], '98979-8');
  assert.equal(dict.match('EGFR', 'COMPREHENSIVE METABOLIC PANEL').codes[unit], '98979-8');
  assert.equal(dict.match('EGFR', 'CYSTATIN C WITH GLOMERULAR FILTRATION RATE, ESTIMATED (EGFR)').codes[unit], '50210-4');
  // Quest also names them in full, whatever the panel.
  for (const heading of ['', 'COMPREHENSIVE METABOLIC PANEL', 'CYSTATIN C WITH EGFR']) {
    assert.equal(dict.match('eGFR (CREATININE)', heading)?.codes[unit], '98979-8', heading);
    assert.equal(dict.match('eGFR (CREATININE, CYSTATIN C)', heading)?.codes[unit], '98980-6', heading);
  }
});

test('EPA+DPA+DHA is the omega-3 total, and its parts are tests of their own', () => {
  const dict = createDictionary(load());
  for (const n of ['OMEGA-3 TOTAL', 'EPA+DPA+DHA', 'OmegaCheck Whole Blood: (EPA+DPA+DHA)']) assert.deepEqual(dict.match(n)?.codes, { '%': '90911-9' }, n);
  for (const n of ['EPA', 'DPA', 'DHA']) assert.equal(dict.match(n)?.id, n.toLowerCase(), n);
});

test('cortisol by LC/MS has the code of total cortisol, and blood types have no unit', () => {
  const dict = createDictionary(load());
  assert.equal(dict.match('CORTISOL, TOTAL, LC/MS')?.id, 'cortisol-total');
  assert.deepEqual(dict.match('ABO GROUP')?.codes, { '': '883-9' });
  assert.deepEqual(dict.match('RH TYPE')?.codes, { '': '10331-7' });
  assert.deepEqual(dict.match('ABO GROUP AND RH TYPE')?.codes, { '': '882-1' });
});

// The entry of each test, by the name Quest prints.
const FUNCTION_TESTS = {
  'Extended Heart & Metabolic': {
    ADIPONECTIN: 'adiponectin', 'APOLIPOPROTEIN A1': 'apolipoprotein-a1', 'APOLIPOPROTEIN B': 'apolipoprotein-b',
    'APOLIPOPROTEIN B/A1 RATIO': 'apolipoprotein-b-a1-ratio', 'FIBRINOGEN ANTIGEN, NEPHELOMETRY': 'fibrinogen-antigen', 'OXIDIZED LDL': 'oxidized-ldl',
    MYELOPEROXIDASE: 'myeloperoxidase', 'LP PLA2 ACTIVITY': 'lp-pla2-activity', 'CYSTATIN C': 'cystatin-c', 'INSULIN, INTACT, LC/MS/MS': 'insulin-intact',
    'C-PEPTIDE, LC/MS/MS': 'c-peptide', 'INSULIN RESISTANCE SCORE': 'insulin-resistance-score', 'TMAO (TRIMETHYLAMINE N OXIDE)': 'tmao',
  },
  Genetics: {
    rs1333049: '9p21-rs1333049', rs2200733: '4q25-rs2200733', rs10757278: '9p21-rs10757278', rs10033464: '4q25-rs10033464',
    'LPA ASPIRIN GENOTYPE': 'lpa-aspirin-genotype', 'METHYLENETETRAHYDROFOLATE REDUCTASE (MTHFR), DNA': 'mthfr', 'APOE GENOTYPE': 'apoe-genotype',
  },
  Thyroid: {
    TBG: 'thyroxine-binding-globulin', 'TSI (THYROID STIMULATING IMMUNOGLOBULIN)': 'tsi', TRAB: 'trab',
  },
  Celiac: {
    'GLIADIN (DEAMIDATED) AB (IGG)': 'gliadin-igg', 'TISSUE TRANSGLUTAMINASE AB, IGG': 'ttg-igg', 'TISSUE TRANSGLUTAMINASE AB, IGA': 'ttg-iga',
    'GLIADIN (DEAMIDATED) AB (IGA)': 'gliadin-iga', 'IMMUNOGLOBULIN A': 'immunoglobulin-a',
  },
  'Extended Autoimmunity': {
    'COMPLEMENT COMPONENT C4C': 'complement-c4', 'COMPLEMENT COMPONENT C3C': 'complement-c3', 'CARDIOLIPIN AB (IGM)': 'cardiolipin-igm',
    'CARDIOLIPIN AB (IGG)': 'cardiolipin-igg', 'CARDIOLIPIN AB (IGA)': 'cardiolipin-iga', 'B2 GLYCOPROTEIN I (IGM)AB': 'beta-2-glycoprotein-igm',
    'B2 GLYCOPROTEIN I (IGA)AB': 'beta-2-glycoprotein-iga', 'B2 GLYCOPROTEIN I (IGG)AB': 'beta-2-glycoprotein-igg',
    'RHEUMATOID FACTOR (IGM)': 'rheumatoid-factor-igm', 'RHEUMATOID FACTOR (IGG)': 'rheumatoid-factor-igg',
    'RHEUMATOID FACTOR (IGA)': 'rheumatoid-factor-iga', "SJOGREN'S ANTIBODY (SS-A)": 'ss-a-antibody', "SJOGREN'S ANTIBODY (SS-B)": 'ss-b-antibody',
    'ANA SCREEN, IFA': 'ana-screen', 'ANA TITER': 'ana-titer', 'ANA PATTERN': 'ana-pattern',
    'THYROID PEROXIDASE ANTIBODIES': 'thyroid-peroxidase-antibodies', 'SCL-70 ANTIBODY': 'scl-70-antibody',
    'MUTATED CITRULLINATED VIMENTIN (MCV) AB': 'mcv-antibody', 'CYCLIC CITRULLINATED PEPTIDE (CCP) AB (IGG)': 'ccp-igg',
    'SM/RNP ANTIBODY': 'sm-rnp-antibody', 'SM ANTIBODY': 'sm-antibody', 'RNP ANTIBODY': 'rnp-antibody', 'JO-1 ANTIBODY': 'jo-1-antibody',
    'SED RATE BY MODIFIED WESTERGREN': 'sedimentation-rate', 'DNA AB (DS) CRITHIDIA,IFA': 'dsdna-crithidia',
    'DNA AB (DS) CRITHIDIA TITER': 'dsdna-crithidia-titer', 'CHROMATIN (NUCLEOSOMAL) ANTIBODY': 'chromatin-antibody',
    'CENTROMERE B ANTIBODY': 'centromere-b-antibody',
  },
  'Extended Immune Regulation': {
    'IMMUNOGLOBULIN G': 'immunoglobulin-g', 'IMMUNOGLOBULIN M': 'immunoglobulin-m', 'IMMUNOGLOBULIN G SUBCLASS 1': 'igg-subclass-1',
    'IMMUNOGLOBULIN G SUBCLASS 2': 'igg-subclass-2', 'IMMUNOGLOBULIN G SUBCLASS 3': 'igg-subclass-3', 'IMMUNOGLOBULIN G SUBCLASS 4': 'igg-subclass-4',
  },
  'Mold & Environmental Toxin Response': {
    'OSMOLALITY (SERUM)': 'osmolality-serum', 'PLASMINOGEN ACTIVATOR INHIBITOR (PAI 1) AG': 'pai-1-antigen',
    'COMPLEMENT COMPONENT C4a, PLASMA': 'complement-c4a',
  },
  Hormones: {
    ANDROSTENEDIONE: 'androstenedione', DIHYDROTESTOSTERONE: 'dihydrotestosterone', 'IGF 1, LC/MS': 'igf-1', PROGESTERONE: 'progesterone',
    'HCG, TOTAL, QN': 'hcg-quantitative', 'HCG, TOTAL, QL': 'hcg-qualitative', 'ANTI-MULLERIAN HORMONE (AMH), FEMALE': 'amh',
  },
  Toxins: {
    'BISPHENOL A, TOTAL (CONJ/UNCONJ), URINE': 'bisphenol-a', 'ARSENIC, BLOOD': 'arsenic-blood', 'ARSENIC, URINE': 'urine-arsenic', ALUMINUM: 'aluminum',
    'Branched PFOA (Sb PFOA)': 'pfoa-branched', 'Branched PFOS (Sm PFOS)': 'pfos-branched', PFUnDA: 'pfunda', PFHxS: 'pfhxs', PFNA: 'pfna', PFDA: 'pfda',
    'Linear PFOS (n PFOS)': 'pfos-linear', 'Linear PFOA (n PFOA)': 'pfoa-linear', 'NASEM Recommended Summation': 'pfas-nasem-sum', MeFOSAA: 'mefosaa',
  },
  'Extended Vitamins, Minerals, Nutrients': {
    'VITAMIN E, ALPHA TOCOPHEROL': 'vitamin-e-alpha', 'FOLATE, SERUM': 'folate', 'VITAMIN E, BETA GAMMA TOCOPHEROL': 'vitamin-e-beta-gamma',
    SELENIUM: 'selenium', 'SELENIUM, BLOOD': 'selenium-blood', 'VITAMIN B12': 'vitamin-b12', 'VITAMIN A (RETINOL)': 'vitamin-a',
    'IODINE, SERUM/PLASMA': 'iodine', 'IODINE, RANDOM URINE': 'urine-iodine', COPPER: 'copper', 'COENZYME Q10': 'coenzyme-q10',
    'CHROMIUM, BLOOD': 'chromium-blood', 'CHROMIUM, PLASMA': 'chromium-serum',
  },
  Brain: {
    'ABETA 42': 'amyloid-beta-42', 'ABETA 40': 'amyloid-beta-40', 'ABETA 42/40 RATIO': 'amyloid-beta-ratio', 'AD DETECT PTAU217, PLASMA': 'p-tau217',
    'NEUROFILAMENT LIGHT CHAIN (NfL)': 'neurofilament-light-chain',
  },
  'Osteoporosis, Hyperparathyroidism, and Myeloma': {
    'ABNORMAL PROTEIN BAND 1': 'abnormal-protein-band-1', 'ABNORMAL PROTEIN BAND 2': 'abnormal-protein-band-2',
    'ABNORMAL PROTEIN BAND 3': 'abnormal-protein-band-3', CALCIUM: 'calcium', 'PROTEIN, TOTAL': 'protein-total', 'CALCIUM, IONIZED': 'calcium-ionized',
    'ALPHA 1 GLOBULIN': 'alpha-1-globulin', 'ALPHA 2 GLOBULIN': 'alpha-2-globulin', 'BETA 1 GLOBULIN': 'beta-1-globulin',
    'BETA 2 GLOBULIN': 'beta-2-globulin', 'GAMMA GLOBULIN': 'gamma-globulin', 'PARATHYROID HORMONE, INTACT': 'parathyroid-hormone',
  },
  'Food Allergies': {
    "COW'S MILK (F2) IGE": 'cows-milk-ige', 'EGG WHITE (F1) IGE': 'egg-white-ige', 'SOYBEAN (F14) IGE': 'soybean-ige', 'WHEAT (F4) IGE': 'wheat-ige',
    'PEANUT (F13) IGE': 'peanut-ige', 'ALMOND (F20) IGE': 'almond-ige', 'CASHEW NUT (F202) IGE': 'cashew-ige', 'HAZELNUT (F17) IGE': 'hazelnut-ige',
    'WALNUT (F256) IGE': 'walnut-ige', 'MACADAMIA NUT (RF345) IGE **': 'macadamia-ige', 'BRAZIL NUT (F18) IGE': 'brazil-nut-ige',
    'SHRIMP (F24) IGE': 'shrimp-ige', 'CRAB (F23) IGE': 'crab-ige', 'CLAM (F207) IGE': 'clam-ige', 'CODFISH (F3) IGE': 'codfish-ige',
    'LOBSTER (F80) IGE': 'lobster-ige', 'SALMON (F41) IGE': 'salmon-ige', 'SCALLOP (F338) IGE': 'scallop-ige', 'TUNA (F40) IGE': 'tuna-ige',
    'SESAME SEED (F10) IGE': 'sesame-ige',
  },
  'Food Sensitivities (IgG)': {
    'CODFISH (F3) IGG': 'codfish-igg', 'WHEAT (F4) IGG': 'wheat-igg', 'SOYBEAN (F14) IGG': 'soybean-igg', 'PEANUT (F13) IGG': 'peanut-igg',
    'EGG WHITE (F1) IGG': 'egg-white-igg', 'YEAST (F45) IGG': 'yeast-igg', 'MAIZE/CORN (F8) IGG': 'corn-igg', 'COFFEE (F221) IGG': 'coffee-igg',
    'CASEIN (F78) IGG': 'casein-igg', 'TOMATO (F25) IGG': 'tomato-igg', 'CACAO (CHOCOLATE) (F93) IGG': 'cacao-igg',
  },
  'Indoor & Outdoor Allergies': {
    'ASPERGILLUS FUMIGATUS (M3) IGE': 'aspergillus-ige', 'CLADOSPORIUM HERBARUM (M2) IGE': 'cladosporium-ige',
    'PENICILLIUM NOTATUM (M1) IGE': 'penicillium-ige', 'ALTERNARIA ALTERNATA (M6) IGE': 'alternaria-ige',
    'AUREOBASIDIUM PULLULANS (M12) IGE': 'aureobasidium-ige', 'MUCOR RACEMOSUS (M4) IGE': 'mucor-ige', 'ENGLISH PLANTAIN (W9) IGE': 'english-plantain-ige',
    'SCALE (W15) IGE': 'scale-ige', 'NETTLE (W20) IGE': 'nettle-ige', "LAMB'S QUARTERS (GOOSE FOOT) (W10) IGE": 'lambs-quarters-ige',
    'ROUGH MARSH ELDER (W16) IGE': 'rough-marsh-elder-ige', 'WALL PELLITORY (W19) IGE': 'wall-pellitory-ige', 'WORMWOOD (W5) IGE': 'wormwood-ige',
    'FIREBUSH (W17) IGE': 'firebush-ige', 'SHEEP SORREL (W18) IGE': 'sheep-sorrel-ige', 'ROUGH PIGWEED (W14) IGE': 'rough-pigweed-ige',
    'MUGWORT (W6) IGE': 'mugwort-ige', 'FALSE RAGWEED (W4) IGE': 'false-ragweed-ige', 'RUSSIAN THISTLE (W11) IGE': 'russian-thistle-ige',
    'COMMON RAGWEED (SHORT) (W1) IGE': 'common-ragweed-ige', 'EUCALYPTUS (T18) IGE': 'eucalyptus-ige', 'WHITE PINE (T16) IGE': 'white-pine-ige',
    'ACACIA (T19) IGE': 'acacia-ige', 'HICKORY/PECAN TREE (T22) IGE': 'hickory-pecan-tree-ige', 'MELALEUCA (T21) IGE': 'melaleuca-ige',
    'SYCAMORE (T11) IGE': 'sycamore-ige', 'OLIVE TREE (T9) IGE': 'olive-tree-ige', 'WALNUT TREE (T10) IGE': 'walnut-tree-ige',
    'COTTONWOOD (T14) IGE': 'cottonwood-ige', 'WHITE MULBERRY (T70) IGE': 'white-mulberry-ige', 'WHITE ASH (T15) IGE': 'white-ash-ige',
    'MAPLE (BOX ELDER) (T1) IGE': 'maple-ige', 'BIRCH (T3) IGE': 'birch-ige', 'ALDER (T2) IGE': 'alder-ige', 'ELM (T8) IGE': 'elm-ige',
    'OAK (T7) IGE': 'oak-ige', 'MOUNTAIN CEDAR (T6) IGE': 'mountain-cedar-ige', 'RED TOP GRASS (G9) IGE': 'red-top-grass-ige',
    'VELVET GRASS (G13) IGE': 'velvet-grass-ige', 'BAHIA GRASS (G17) IGE': 'bahia-grass-ige', 'JOHNSON GRASS (G10) IGE': 'johnson-grass-ige',
    'BROME GRASS (G11) IGE': 'brome-grass-ige', 'CULTIVATED WHEAT (G15)IGE': 'wheat-pollen-ige', 'CULTIVATED OAT (G14) IGE': 'oat-pollen-ige',
    'JUNE GRASS(KENTUCKY BLUE) (G8) IGE': 'june-grass-ige', 'PERENNIAL RYE GRASS (G5) IGE': 'perennial-rye-grass-ige',
    'SWEET VERNAL GRASS (G1) IGE': 'sweet-vernal-grass-ige', 'BERMUDA GRASS (G2) IGE': 'bermuda-grass-ige',
    'ORCHARD GRASS (COCKSFOOT) (G3) IGE': 'orchard-grass-ige', 'TIMOTHY GRASS (G6) IGE': 'timothy-grass-ige',
    'MEADOW FESCUE (G4) IGE': 'meadow-fescue-ige', 'COCKROACH (I6) IGE': 'cockroach-ige', 'DOG DANDER (E5) IGE': 'dog-dander-ige',
    'CAT DANDER (E1) IGE': 'cat-dander-ige', 'MOUSE URINE PROTEINS (E72) IGE': 'mouse-urine-ige',
    'DERMATOPHAGOIDES PTERONYSSINUS (D1) IGE': 'dust-mite-pteronyssinus-ige', 'DERMATOPHAGOIDES FARINAE (D2) IGE': 'dust-mite-farinae-ige',
    'BLOMIA TROPICALIS (D201) IGE': 'dust-mite-blomia-ige', 'IMMUNOGLOBULIN E': 'immunoglobulin-e',
  },
  'Lyme & Tick-Borne': {
    'LYME DISEASE AB(IGG),BLOT': 'lyme-igg-blot', 'LYME DISEASE AB(IGM),BLOT': 'lyme-igm-blot', 'LYME AB (IGG)': 'lyme-igg', 'LYME AB (IGM)': 'lyme-igm',
    'B. MIYAMOTOI AB (IGG)': 'borrelia-miyamotoi-igg', 'B. MIYAMOTOI AB (IGM)': 'borrelia-miyamotoi-igm',
    'BABESIA MICROTI AB (IGG), SCREEN': 'babesia-microti-igg', 'BABESIA MICROTI AB (IGG), TITER': 'babesia-microti-igg-titer',
    'BABESIA MICROTI AB (IGM), SCREEN': 'babesia-microti-igm', 'BABESIA MICROTI AB (IGM), TITER': 'babesia-microti-igm-titer',
    'B. HENSELAE AB (IGG), SCREEN': 'bartonella-henselae-igg', 'B. HENSELAE AB (IGG), TITER': 'bartonella-henselae-igg-titer',
    'B. HENSELAE AB (IGM), SCREEN': 'bartonella-henselae-igm', 'B. HENSELAE AB (IGM), TITER': 'bartonella-henselae-igm-titer',
    'B. QUINTANA AB (IGG), SCREEN': 'bartonella-quintana-igg', 'B. QUINTANA AB (IGG), TITER': 'bartonella-quintana-igg-titer',
    'B. QUINTANA AB (IGM), SCREEN': 'bartonella-quintana-igm', 'B. QUINTANA AB (IGM), TITER': 'bartonella-quintana-igm-titer',
    'E. CHAFFEENSIS AB (IGG), SCREEN': 'ehrlichia-chaffeensis-igg', 'E. CHAFFEENSIS AB (IGG), TITER': 'ehrlichia-chaffeensis-igg-titer',
    'E. CHAFFEENSIS AB (IGM), SCREEN': 'ehrlichia-chaffeensis-igm', 'E. CHAFFEENSIS AB (IGM), TITER': 'ehrlichia-chaffeensis-igm-titer',
    'A. PHAGOCYTOPHILUM AB (IGG), SCREEN': 'anaplasma-igg', 'A. PHAGOCYTOPHILUM AB (IGG), TITER': 'anaplasma-igg-titer',
    'A. PHAGOCYTOPHILUM AB (IGM), SCREEN': 'anaplasma-igm', 'A. PHAGOCYTOPHILUM AB (IGM), TITER': 'anaplasma-igm-titer',
  },
  'Viral Antibodies': {
    'HEPATITIS B SURFACE ANTIBODY QL': 'hepatitis-b-surface-antibody', 'HEPATITIS B SURFACE ANTIGEN': 'hepatitis-b-surface-antigen',
    'EBV VIRAL CAPSID AG (VCA) AB (IGM)': 'ebv-vca-igm', 'CYTOMEGALOVIRUS ANTIBODY (IGM)': 'cmv-igm', 'HERPESVIRUS 6 AB (IGM)': 'hhv-6-igm',
    'HEPATITIS B CORE AB TOTAL': 'hepatitis-b-core-antibody', 'HERPESVIRUS 6 AB (IGG)': 'hhv-6-igg', 'CYTOMEGALOVIRUS ANTIBODY (IGG)': 'cmv-igg',
    'HEPATITIS A AB, TOTAL': 'hepatitis-a-antibody', 'EBV VIRAL CAPSID AG (VCA) AB (IGG)': 'ebv-vca-igg', 'EBV NUCLEAR AG (EBNA) AB (IGG)': 'ebv-ebna-igg',
    'HEPATITIS C ANTIBODY': 'hepatitis-c-antibody', 'EBV EARLY ANTIGEN D AB (IGG)': 'ebv-early-antigen-igg',
  },
  'Sexual Health Panel': {
    'CHLAMYDIA TRACHOMATIS RNA, TMA, UROGENITAL': 'chlamydia-rna', 'NEISSERIA GONORRHOEAE RNA, TMA, UROGENITAL': 'gonorrhea-rna',
    'HSV 1 IGG, TYPE SPECIFIC AB': 'hsv-1-igg', 'HSV 2 IGG, TYPE SPECIFIC AB': 'hsv-2-igg', 'HIV AG/AB, SCREEN': 'hiv-antigen-antibody',
    'RPR (DX) W/REFL TITER AND CONFIRMATORY TESTING': 'rpr', 'RPR TITER': 'rpr-titer', 'TRICHOMONAS VAGINALIS RNA, QL TMA': 'trichomonas-rna',
  },
  'Membership and others': {
    'ABO GROUP': 'abo-group', 'RH TYPE': 'rh-type', 'ABO GROUP AND RH TYPE': 'abo-rh', 'CREATININE CLEARANCE': 'creatinine-clearance',
  },
};
// These need their panel.
const IN_PANEL = [
  ['eGFR', 'CYSTATIN C WITH GLOMERULAR FILTRATION RATE, ESTIMATED (EGFR)', 'egfr-cystatin-c'],
  ['ALBUMIN', 'PROTEIN, TOTAL AND PROTEIN ELECTROPHORESIS', 'albumin-electrophoresis'],
  ['AMORPHOUS SEDIMENT', 'URINALYSIS, COMPLETE', 'urine-amorphous-sediment'],
  ['CALCIUM OXALATE CRYSTALS', 'URINALYSIS, COMPLETE', 'urine-calcium-oxalate-crystals'],
  ['YEAST', 'URINALYSIS, COMPLETE', 'urine-yeast'],
];

test("Function's tests are covered", () => {
  const dict = createDictionary(load());
  const names = Object.values(FUNCTION_TESTS).flatMap(Object.entries).map(([name, id]) => [name, '', id]);
  for (const [name, context, id] of [...names, ...IN_PANEL]) assert.equal(dict.match(name, context)?.id, id, name);
});

test("common tests outside Function's list are covered", () => {
  const dict = createDictionary(load());
  // The names of one line are one test.
  const tests = {
    'Metabolic & electrolytes': [['MAGNESIUM'], ['PHOSPHATE (AS PHOSPHORUS)', 'PHOSPHORUS'], ['ANION GAP'], ['OSMOLALITY', 'OSMOLALITY (SERUM)'], ['LACTIC ACID']],
    'Liver & pancreas': [
      ['BILIRUBIN, DIRECT'], ['BILIRUBIN, INDIRECT'], ['LD', 'LDH', 'LACTATE DEHYDROGENASE'], ['PREALBUMIN'], ['AMMONIA'], ['CERULOPLASMIN'],
      ['ALPHA-1-ANTITRYPSIN, QUANT'],
    ],
    Thyroid: [['T3, TOTAL'], ['T4 (THYROXINE), TOTAL'], ['T3 UPTAKE'], ['FREE T4 INDEX (T7)'], ['CALCITONIN']],
    'Blood count': [
      ['PROTHROMBIN TIME', 'PT'], ['INR'], ['PARTIAL THROMBOPLASTIN TIME, ACTIVATED', 'APTT'], ['FIBRINOGEN ACTIVITY, CLAUSS'], ['D-DIMER, QUANTITATIVE'],
      ['RETICULOCYTE COUNT'], ['BAND NEUTROPHILS'], ['METAMYELOCYTES'], ['IMMATURE GRANULOCYTES'], ['NUCLEATED RBC', 'NRBC'],
    ],
    Iron: [['TRANSFERRIN'], ['UIBC'], ['TOTAL IRON BINDING CAPACITY', 'TIBC']],
    'Heart & lipids': [
      ['CREATINE KINASE, TOTAL', 'CK, TOTAL'], ['NT-PROBNP'], ['B TYPE NATRIURETIC PEPTIDE (BNP)', 'BNP'], ['TROPONIN T, HIGH SENSITIVITY'],
      ['DIRECT LDL', 'LDL DIRECT'], ['VLDL CHOLESTEROL'],
    ],
    'Diabetes & glucose': [['EAG (MG/DL)', 'ESTIMATED AVERAGE GLUCOSE'], ['EAG (MMOL/L)']],
    Hormones: [['ACTH, PLASMA'], ['17-HYDROXYPROGESTERONE'], ['ALDOSTERONE'], ['PLASMA RENIN ACTIVITY'], ['BETA HCG', 'HCG, TOTAL, QN']],
    'Vitamins & minerals': [
      ['FOLATE, RBC'], ['VITAMIN B1 (THIAMINE), BLOOD'], ['VITAMIN B6, PLASMA'], ['VITAMIN C'], ['VITAMIN A', 'VITAMIN A (RETINOL)'],
      ['VITAMIN E', 'VITAMIN E, ALPHA TOCOPHEROL'],
    ],
    'Inflammation & immunity': [['CEA'], ['CA 125'], ['CA 19-9'], ['AFP, TUMOR MARKER']],
    Infections: [
      ['HEPATITIS A IGM'], ['RPR (DX) W/REFL TITER', 'RPR (DX) W/REFL TITER AND CONFIRMATORY TESTING'],
      ['CHLAMYDIA TRACHOMATIS RNA, TMA', 'CHLAMYDIA TRACHOMATIS RNA, TMA, UROGENITAL'],
      ['NEISSERIA GONORRHOEAE RNA, TMA', 'NEISSERIA GONORRHOEAE RNA, TMA, UROGENITAL'],
    ],
    'Metals & toxins': [['LEAD, BLOOD'], ['LEAD (VENOUS)']],
  };
  const found = new Set();
  for (const [category, lines] of Object.entries(tests)) {
    for (const names of lines) {
      const entry = dict.match(names[0]);
      assert.equal(entry?.category, category, names[0]);
      for (const n of names) assert.equal(dict.match(n), entry, n);
      assert.ok(!found.has(entry), `${names[0]} is a test of its own`);
      found.add(entry);
    }
  }
});

test("longer names aren't the shorter test", () => {
  const dict = createDictionary(load());
  for (const pair of [
    ['MAGNESIUM', 'MAGNESIUM, RBC'], ['BILIRUBIN, DIRECT', 'BILIRUBIN, TOTAL'], ['T3, TOTAL', 'T3, FREE'], ['T4 (THYROXINE), TOTAL', 'T4, FREE'],
    ['DIRECT LDL', 'LDL-CHOLESTEROL'], ['FOLATE, RBC', 'FOLATE, SERUM'],
  ]) {
    const [a, b] = pair.map((n) => Object.values(dict.match(n)?.codes ?? {}));
    assert.ok(a.length && b.length && !a.some((c) => b.includes(c)), pair.join(' and '));
  }
  const [red, serum] = ['FOLATE, RBC', 'FOLATE, SERUM'].map((n) => dict.match(n).codes[normalizeUnit('ng/mL RBC')]);
  assert.equal(red, '2283-0');
  assert.equal(serum, undefined, 'a unit of red cells is never serum folate');
});

test('calculated osmolality is not the measured test', () => {
  const dict = createDictionary(load());
  for (const n of ['OSMOLALITY (CALC)', 'OSMOLALITY, CALCULATED']) assert.equal(dict.match(n), null, n);
  for (const n of ['SERUM OSMOLALITY (CALC)', 'OSMOLALITY, SERUM (CALC)']) assert.equal(dict.match(n), null, n);
  assert.equal(dict.match('OSMOLALITY')?.id, 'osmolality-serum');
  assert.equal(dict.match('LDL-CHOLESTEROL (CALC)')?.id, 'ldl-cholesterol');
});

test('magnesium and folate under their own red cell heading are the red cell tests', () => {
  const dict = createDictionary(load());
  for (const [name, serum, red, other] of [['MAGNESIUM', 'magnesium', 'magnesium-rbc', 'FOLATE'], ['FOLATE', 'folate', 'folate-rbc', 'MAGNESIUM']]) {
    // A heading may be two lines that were joined.
    for (const heading of [
      `${name}, RBC`, `${name}, RED BLOOD CELL`, `${name}, RED BLOOD CELLS`, `RBC ${name}`, `RED BLOOD CELL ${name}`,
      `${name}, RBC ${other}, RBC`, `${other}, RBC ${name}, RBC`, `RBC ${name} RBC ${other}`,
    ]) assert.equal(dict.match(name, heading)?.id, red, `${name} under "${heading}"`);
    for (const heading of ['', 'CBC (INCLUDES DIFF/PLT)', 'RBC INDICES', `${other}, RBC`, `RBC ${other}`, `${other}, RBC ${name}`]) {
      assert.equal(dict.match(name, heading)?.id, serum, `${name} under "${heading}"`);
    }
    for (const n of [`${name}, RBC`, `${name}, red blood cell`]) assert.equal(dict.match(n)?.id, red, n);
    assert.notEqual(dict.match(`RBC ${name}`)?.id, serum);
  }
});

test('percentages and counts of blood cells get different codes', () => {
  const dict = createDictionary(load());
  for (const [percent, count] of [
    ['RETICULOCYTE COUNT', 'RETICULOCYTE, ABSOLUTE'], ['BAND NEUTROPHILS', 'ABSOLUTE BAND NEUTROPHILS'], ['METAMYELOCYTES', 'ABSOLUTE METAMYELOCYTES'],
    ['IMMATURE GRANULOCYTES', 'ABSOLUTE IMMATURE GRANULOCYTES'], ['NUCLEATED RBC', 'ABSOLUTE NUCLEATED RBC'],
  ]) {
    const [p, c] = [percent, count].map((n) => dict.match(n)?.codes ?? {});
    assert.ok(p['%'] && c['/uL'] && p['%'] !== c['/uL'], percent);
    assert.equal(c['10*3/uL'], c['/uL'], count);
    assert.ok(!('/uL' in p) && !('10*3/uL' in p) && !('%' in c), percent);
  }
});

test('D-dimer in FEU and in DDU get different codes, and a unit that says neither gets none', () => {
  const { codes } = createDictionary(load()).match('D-DIMER, QUANTITATIVE') ?? {};
  for (const unit of ['mg/L FEU', 'mcg/mL FEU', 'ng/mL FEU']) assert.equal(codes?.[normalizeUnit(unit)], '48065-7', unit);
  assert.equal(codes[normalizeUnit('ng/mL DDU')], '48066-5');
  for (const unit of ['ng/mL', 'mg/L', 'mcg/mL', '']) assert.equal(codes[normalizeUnit(unit)], undefined, unit);
});

test('bare words match only in their panel', () => {
  const dict = createDictionary(load());
  const both = ['WHEAT', 'CODFISH', 'SOYBEAN', 'PEANUT', 'EGG WHITE'];
  const ige = ['OAK', 'ELM', 'BIRCH', 'SCALE', 'NETTLE', 'COCKROACH', 'DOG DANDER', 'CRAB', 'CLAM', 'SALMON', 'ALMOND'];
  const igg = ['COFFEE', 'TOMATO', 'CASEIN', 'YEAST', 'MAIZE/CORN', 'CACAO'];
  for (const n of [...both, ...ige, ...igg, 'DOG', 'CAT', 'MILK', 'WALNUT', 'CORN']) {
    for (const context of ['', 'COMPREHENSIVE METABOLIC PANEL', 'FOOD ALLERGY PROFILE']) assert.equal(dict.match(n, context), null, `${n} in "${context}"`);
  }
  const unitsOf = (n, context) => Object.keys(dict.match(n, context)?.codes ?? {});
  for (const n of [...both, ...ige]) assert.deepEqual(unitsOf(n, 'ALLERGEN SPECIFIC IGE PANEL'), ['kU/L'], n);
  for (const n of [...both, ...igg]) assert.deepEqual(unitsOf(n, 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL'), ['ug/mL'], n);
  for (const n of ige) assert.equal(dict.match(n, 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL'), null, n);
  // IgG4 is another test, with codes of its own.
  for (const n of [...both, ...igg]) assert.equal(dict.match(n, 'FOOD SPECIFIC IGG4 PANEL'), null, n);
  assert.equal(dict.match('YEAST', 'URINALYSIS, COMPLETE').id, 'urine-yeast');
  // A food and a pollen: the same unit, so only the whole name tells them apart.
  for (const n of ['WALNUT', 'HAZELNUT', 'WALL PELLITORY', 'DOG', 'CAT']) assert.equal(dict.match(n, 'ALLERGEN SPECIFIC IGE PANEL'), null, n);
});

test('metals and iodine in blood and in urine get different codes', () => {
  const dict = createDictionary(load());
  for (const n of ['ARSENIC', 'ALUMINUM', 'SELENIUM', 'IODINE']) {
    const blood = dict.match(n);
    const urine = dict.match(n, 'HEAVY METALS PANEL, RANDOM URINE');
    assert.equal(urine?.context, 'URIN', n);
    assert.notEqual(blood.codes['ug/L'], undefined, n);
    assert.notEqual(urine.codes['ug/L'], undefined, n);
    assert.notEqual(blood.codes['ug/L'], urine.codes['ug/L'], n);
    for (const full of [`${n}, URINE`, `${n}, RANDOM URINE`]) assert.equal(dict.match(full), urine, full);
  }
  // Blood, serum and red cells: the bare word doesn't say which.
  for (const n of ['CHROMIUM', 'LEAD']) assert.equal(dict.match(n), null, n);
});

test('creatinine and albumin under a heading of their ratio are from urine', () => {
  const dict = createDictionary(load());
  for (const heading of ['MICROALBUMIN/CREATININE RATIO', 'Microalb/Creat Ratio, Random', 'ALBUMIN/CREATININE RATIO', 'ALBUMIN/CREATININE RATIO Collected: 02/03/2026']) {
    assert.equal(dict.match('CREATININE', heading)?.id, 'urine-creatinine', heading);
    assert.equal(dict.match('ALBUMIN', heading), null, heading);
    assert.equal(dict.match('ALBUMIN, URINE', heading)?.id, 'urine-albumin', heading);
    // Any other test there is more likely from blood, below a heading that was missed.
    for (const id of ['glucose', 'sodium', 'calcium']) assert.equal(dict.match(id, heading)?.id, id, heading);
  }
  for (const heading of ['COMPREHENSIVE METABOLIC PANEL', 'Albumin, Creatinine, Glucose', 'BUN/CREATININE RATIO', 'PREALBUMIN/CREATININE RATIO']) {
    for (const id of ['creatinine', 'albumin']) assert.equal(dict.match(id, heading)?.id, id, heading);
  }
});

test('albumin by electrophoresis has its own code', () => {
  const dict = createDictionary(load());
  assert.deepEqual(dict.match('ALBUMIN', 'PROTEIN ELECTROPHORESIS').codes, { 'g/dL': '2862-1' });
  assert.deepEqual(dict.match('ALBUMIN', 'COMPREHENSIVE METABOLIC PANEL').codes, { 'g/dL': '1751-7' });
  assert.equal(dict.match('ALBUMIN', 'PROTEIN ELECTROPHORESIS, RANDOM URINE'), null);
});

test('HLA-B27 and the short name of the sedimentation rate', () => {
  const dict = createDictionary(load());
  for (const n of ['HLA-B27 ANTIGEN', 'HLA-B27 Antigen', 'HLA-B27']) assert.deepEqual(dict.match(n)?.codes, { '': '4821-5' }, n);
  assert.equal(dict.match('ESR')?.id, 'sedimentation-rate');
  assert.ok(Object.hasOwn(dict.match('ESR').codes, normalizeUnit('mm/hr')));
});
