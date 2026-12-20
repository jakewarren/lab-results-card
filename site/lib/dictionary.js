/** @typedef {{id:string, name:string, category:string, codes:Record<string,string>, aliases:string[], context?:string}} DictEntry
 *  codes: UCUM unit → LOINC; key "" = no unit / qualitative; first key is the default. */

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
  /\b(ORAL FLUIDS?|SALIVA|SALIVARY)\b/,
  /\bHAIR\b/,
  /\bNAILS?\b/,
  /\bASPIRATE\b/,
  /(?<!\b(ORAL|CEREBROSPINAL) )\bFLUIDS?\b/, // pleural, synovial and so on
  /\b(STOOL|FECES|FECAL)\b/,
];
/** Antibiotics tested on a germ, and drug panels: from urine or oral fluid, often without saying so. Therapeutic monitoring is about levels in blood. */
const NOT_DRUG_LEVELS = /\b(CULTURE|SUSCEPTIBILITY|SUSCEPTIBILITIES|MIC|ISOLATE|CONFIRMATION|DRUG SCREEN|(?<!THERAPEUTIC )DRUG MONITORING)\b/;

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
    const others = SPECIMENS.filter((s) => s.test(place));
    const fits = cands.filter((e) => (!inContext('URIN') || /urine/i.test(e.name))
      && others.every((s) => keys(e).some((k) => s.test(k)))
      && !(e.category === 'Medications' && NOT_DRUG_LEVELS.test(place)));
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
