/** @typedef {{id:string, name:string, category:string, codes:Record<string,string>, aliases:string[], context?:string}} DictEntry
 *  codes: UCUM unit → LOINC; key "" = no unit / qualitative; first key is the default. */

/** Whether a test is also reported as a logarithm, as viral loads are: then its number says nothing without a unit. @param {DictEntry} entry */
export const hasLogarithm = (entry) => Object.keys(entry.codes).some((unit) => unit.startsWith('{Log_'));

/** Uppercase, punctuation to spaces (keeps %), trailing CALC/CALCULATED dropped, except for osmolality: calculated, it is another test.
 *  A + between words becomes PLUS: "EPA+DPA+DHA" is one test, the lines "EPA", "DPA" and "DHA" are three. */
export function normalizeName(text) {
  return text.toUpperCase().replace(/\b\s*\+\s*\b/g, ' PLUS ').replace(/[^A-Z0-9%]+/g, ' ').trim().replace(/^(?!.*\bOSM)(.+) (CALC|CALCULATED)$/, '$1');
}

/** Normalized, with one spelling for the red cell tests: "RBC MAGNESIUM" and "Magnesium, red blood cell" become "MAGNESIUM RBC". */
const redCells = (text) => normalizeName(text).replace(/\bRED BLOOD CELLS?\b/g, 'RBC')
  .replace(/\b(MAGNESIUM|FOLATE|ZINC|SELENIUM|POTASSIUM) RBC\b|\bRBC (MAGNESIUM|FOLATE|ZINC|SELENIUM|POTASSIUM)\b/g, '$1$2 RBC');

/** Specimens other than blood and urine, as headings and names say them. The words on one line are one specimen. */
const SPECIMENS = [
  /\b(CSF|CEREBROSPINAL FLUIDS?)\b/,
  /\bSALIVARY\b|^SALIVA\b|\b(ORAL FLUIDS?|SALIVA)$/,
  /\bHAIR$/,
  /\bNAILS?$/,
  /\bASPIRATE$/,
  /(?<!\b(ORAL|CEREBROSPINAL) )\bFLUIDS?$/, // pleural, synovial and so on
  /\bFECAL\b|^(STOOL|FECES)\b|\b(STOOL|FECES)$/,
];
/** What follows these labels is no note: "Panel: (2) URINALYSIS" is a title, and "Source: Stool" names a specimen. */
const KEPT = String.raw`\b(panel|source|(specimen|sample)( type)?)`;
const NOTE = new RegExp(`(?<!${KEPT}):.*?(?=${KEPT}:|$)`, 'gim');
/** A heading without what follows any other label: that is a note, a name or a date. The line break keeps the labels apart. */
const withoutNotes = (heading) => heading.replace(NOTE, '\n');
/** "Saliva Street Clinic" names no specimen. */
const PLACE = /\b(CLINIC|HOSPITAL|CENTER|STREET|AVENUE|ROAD)\b/;
/** The parts of a heading that may name a specimen. A title has it between commas, in three words at most: "THYROGLOBULIN, FINE NEEDLE ASPIRATE".
 *  What is done with it may follow: "BODY FLUID CELL COUNT", "HAIR METALS". But a "HAIR LOSS PANEL" is from blood.
 *  In a note or a clinic's name it is among other words: "no hair or nail products". Only CSF can't be, so it counts anywhere. */
const specimenParts = (heading) => [
  ...withoutNotes(heading).split(/[,:\n]| {2,}|\bw\/|\b(?:with|and reflex|reflex|collected|culture|chemistry|screen|panel|profile|tests?|drugs?|analysis|metals|minerals?|cell count)\b/i).map(normalizeName).filter((part) => part.split(' ').length <= 3 && !PLACE.test(part)),
  ...normalizeName(heading).match(SPECIMENS[0]) ?? [],
];
/** Drug panels: from urine or oral fluid, often without saying so. Therapeutic monitoring is about levels in blood. */
const NOT_DRUG_LEVELS = /\b(CONFIRMATION|DRUG SCREEN|(?<!THERAPEUTIC )DRUG MONITORING)\b/;
/** Titles above antibiotics tested on a germ, and the ones that the dictionary has as levels in blood. */
const ON_GERM = /\b(CULTURE|SUSCEPTIBILITY|SUSCEPTIBILITIES|MIC|ISOLATE)\b/;
const ANTIBIOTIC = /^(AMIKACIN|GENTAMICIN|TOBRAMYCIN|VANCOMYCIN)\b/;
/** Titles of a level that isn't the drug's usual one, and the names that say which one they are: under "PHENYTOIN, FREE" a bare "PHENYTOIN" doesn't. */
const OTHER_LEVEL = /\b(FREE|PEAK|TROUGH|RBCS?)\b/;
const OWN_LEVEL = /\b(FREE|PEAK|TROUGH|RBCS?|TOTAL|RANDOM|SERUM)\b/;

/** @param {{tests: DictEntry[]}} data */
export function createDictionary(data) {
  const entries = data.tests;
  const keys = (e) => [...new Set([e.name, ...e.aliases].map(normalizeName))];
  const byAlias = new Map();
  for (const e of entries) for (const k of keys(e)) byAlias.set(k, [...(byAlias.get(k) ?? []), e]);

  function match(name, context = '') {
    const bare = normalizeName(name);
    const cands = byAlias.get(bare);
    if (!cands) return null;
    // These headings are about urine without saying so. Any other test there may be from blood, below a heading that was missed.
    if (/^(ALBUMIN|CREATININE)$/.test(bare) && / MICROALB| ALBUMIN CREATININE RATIO /.test(` ${normalizeName(context)} `)) context = 'URINE';
    // Whole words: "IGG4" is not IgG. URIN is the start of one: "DURING" is not urine. A name can say it too: "SODIUM, RANDOM URINE".
    // Heading and name apart: "MAGNESIUM, RBC" above "FOLATE" doesn't say "RBC FOLATE".
    const place = ` ${[context, name].map(redCells).join(' ')} `;
    const inContext = (key) => place.includes(key === 'URIN' ? ' URIN' : ` ${key} `);
    // Under a urine heading a bare "CREATININE" is urine: never fall back to the blood test.
    // The same goes for other specimens: "GLUCOSE, CSF" above "GLUCOSE" is not blood glucose.
    const parts = specimenParts(context);
    const others = SPECIMENS.filter((s) => parts.some((part) => s.test(part)));
    const title = ` ${redCells(withoutNotes(context))} `;
    const isOtherLevel = (e) => NOT_DRUG_LEVELS.test(title) || (ON_GERM.test(title) && ANTIBIOTIC.test(bare) && !OWN_LEVEL.test(bare))
      || (OTHER_LEVEL.test(title) && !OWN_LEVEL.test(bare) && keys(e).some((k) => title.includes(` ${k} `)));
    const fits = cands.filter((e) => (!inContext('URIN') || /urine/i.test(e.name))
      && others.every((s) => keys(e).some((k) => s.test(k)))
      && !(e.category === 'Medications' && isOtherLevel(e)));
    return fits.find((e) => e.context && inContext(normalizeName(e.context))) ?? fits.find((e) => !e.context) ?? null;
  }

  function search(query, limit = 20) {
    const q = normalizeName(query);
    return entries.filter((e) => keys(e).some((k) => k.includes(q)))
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .slice(0, limit);
  }

  return { match, search, entries };
}
