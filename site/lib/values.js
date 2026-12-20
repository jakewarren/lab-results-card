/** @typedef {{kind:'quantity', number:number, text:string}
 *          | {kind:'censored', comparator:'<'|'<='|'>'|'>=', number:number, text:string}
 *          | {kind:'text', text:string}} Value   // text = value as printed, without flag or unit ("131", "<10", "NEGATIVE") */
/** @typedef {{text:string, low?:number, high?:number}} Range */
/** @typedef {'H'|'L'|'A'} Flag */

// Printed unit (lowercased, "(calc)", "of total Hgb", "NEG" and "POS" stripped) -> UCUM spelling. Values are never converted.
const UNIT_MAP = {
  'mg/dl': 'mg/dL', 'mcg/dl': 'ug/dL', 'ug/dl': 'ug/dL', 'iu/ml': '[IU]/mL', 'uiu/ml': 'u[IU]/mL', 'miu/l': 'm[IU]/L',
  'ml/min/1.73m2': 'mL/min/{1.73_m2}', 'thousand/ul': '10*3/uL', 'million/ul': '10*6/uL',
  'x10e3/ul': '10*3/uL', 'k/ul': '10*3/uL', 'x10e6/ul': '10*6/uL', 'm/ul': '10*6/uL',
  'mm/hour': 'mm/h', 'mm/hr': 'mm/h', '/hpf': '/[HPF]', 'mmol/l': 'mmol/L', 'pg/ml': 'pg/mL', 'ng/dl': 'ng/dL',
  'ng/ml': 'ng/mL', 'ug/l': 'ug/L', 'mg/l': 'mg/L', 'g/dl': 'g/dL', 'u/l': 'U/L', 'iu/l': '[IU]/L',
  'meq/l': 'meq/L', 'umol/l': 'umol/L', 'fl': 'fL', 'pg': 'pg', 'cells/ul': '/uL', '/lpf': '/[LPF]',
  'nmol/l': 'nmol/L', 'mg/g': 'mg/g', '%': '%', 'miu/ml': 'm[IU]/mL', 'mcg/l': 'ug/L', '% by wt': '%',
  'angstrom': 'Ao', 'mcg/ml': 'ug/mL', 'ug/ml': 'ug/mL', 'pmol/l': 'pmol/L', 'um': 'umol/L', 'nmol/min/ml': 'nmol/min/mL',
  'ml/min': 'mL/min', 'mosm/kg': 'mosm/kg', 'mcg/g creat': 'ug/g{creat}', '% baseline': '%', 'u/ml': 'U/mL', 'ku/l': 'kU/L',
  'sec': 's', 'seconds': 's', 'ng/l': 'ng/L', 'ng/ml/h': 'ng/mL/h', 'ng/ml/hr': 'ng/mL/h', 'ng/ml rbc': 'ng/mL{RBCs}', '/100 wbc': '/100{WBCs}',
  // D-dimer in fibrinogen equivalent units or D-dimer units: about a factor of 2 apart.
  'mg/l feu': 'mg/L{FEU}', 'mcg/ml feu': 'ug/mL{FEU}', 'ug/ml feu': 'ug/mL{FEU}', 'ng/ml feu': 'ng/mL{FEU}', 'ng/ml ddu': 'ng/mL{DDU}',
  // Antibody units: arbitrary units, phospholipid units, index values and titers.
  'au/ml': "[arb'U]/mL", 'units': "[arb'U]", 'u': "[arb'U]", 'gpl-u/ml': "[GPL'U]/mL", 'mpl-u/ml': "[MPL'U]/mL", 'apl-u/ml': "[APL'U]/mL",
  'ai': '{AI}', 'index': '{index}', 'titer': '{titer}',
  // Viral loads: copies or international units per mL, and their logarithms. RU/mL is relative units, as PLA2R is reported.
  'copies/ml': '{copies}/mL', 'log copies/ml': '{Log_copies}/mL', 'log10 copies/ml': '{Log_copies}/mL',
  'log iu/ml': '{Log_IU}/mL', 'log10 iu/ml': '{Log_IU}/mL', 'logiu/ml': '{Log_IU}/mL', 'ru/ml': '{RU}/mL',
  // G6PD: units per gram of hemoglobin, printed "Hb" or "Hgb".
  'u/g hb': 'U/g{Hb}', 'u/g hgb': 'U/g{Hb}',
  // Ratios to creatinine and stool: "mg/g creat" is not "mg/g".
  'mg/g creat': 'mg/g{creat}', 'mcg/g': 'ug/g',
  // Blood alcohol: grams per dL are its percent.
  'g/dl(%)': 'g/dL', 'g/dl (%)': 'g/dL',
};

export const UCUM_UNITS = new Set(Object.values(UNIT_MAP));

/** @param {string} text unit as printed @returns {string} UCUM unit if known, else trimmed text */
export function normalizeUnit(text) {
  const t = text.replace(/\(calc\)|of total hgb|\b(neg|pos)\b/gi, '').trim();
  const key = t.toLowerCase();
  // An answer may say "constructor": only the map's own units are units.
  return Object.hasOwn(UNIT_MAP, key) ? UNIT_MAP[key] : t;
}

// UCUM unit -> as labs print it, where the two differ much. Each must be read back as the same unit.
const PRINTED_UNITS = {
  '[IU]/mL': 'IU/mL', 'u[IU]/mL': 'uIU/mL', 'm[IU]/L': 'mIU/L', 'm[IU]/mL': 'mIU/mL', '[IU]/L': 'IU/L',
  'mL/min/{1.73_m2}': 'mL/min/1.73m2', '10*3/uL': 'Thousand/uL', '10*6/uL': 'Million/uL', '/uL': 'cells/uL',
  '/[HPF]': '/HPF', '/[LPF]': '/LPF', 'ug/g{creat}': 'mcg/g creat', 'mg/g{creat}': 'mg/g creat', 'ug/g': 'mcg/g', Ao: 'Angstrom',
  s: 'sec', 'ng/mL{RBCs}': 'ng/mL RBC', '/100{WBCs}': '/100 WBC', 'mg/L{FEU}': 'mg/L FEU', 'ug/mL{FEU}': 'mcg/mL FEU', 'ng/mL{FEU}': 'ng/mL FEU', 'ng/mL{DDU}': 'ng/mL DDU',
  "[arb'U]/mL": 'AU/mL', "[arb'U]": 'units', "[GPL'U]/mL": 'GPL-U/mL', "[MPL'U]/mL": 'MPL-U/mL', "[APL'U]/mL": 'APL-U/mL',
  '{AI}': 'AI', '{index}': 'index', '{titer}': 'titer',
  '{RU}/mL': 'RU/mL', 'U/g{Hb}': 'U/g Hb', '{copies}/mL': 'copies/mL', '{Log_copies}/mL': 'log copies/mL', '{Log_IU}/mL': 'log IU/mL',
};

/** @param {string} unit of a row @param {string} [printed] its lines: "U" and "units" are one unit
 *  @returns {string} for the member to compare with the PDF, never for the card */
export function unitText(unit, printed) {
  if (unit === "[arb'U]" && /(^|\s)U(\s|$)/.test(printed)) return 'U';
  return Object.hasOwn(PRINTED_UNITS, unit) ? PRINTED_UNITS[unit] : unit;
}

const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+`;
const CMP = String.raw`<\s*OR\s*=|>\s*OR\s*=|<=|>=|<|>`;
const FLAG = String.raw`\[?(?:HH|LL|H|L|A)\]?`;
const NO_RESULT = /^(see (note|comment)s?|(test )?(not (reported|received|performed|calculated|done|applicable)|cancell?ed)|unable to calculate|will follow|quantity not sufficient|n\/a|tnp|dnr|qns|pending)$/i;
const WORDS = /^[A-Za-z]+(?:-[A-Za-z]+)*(?: [A-Za-z]+(?:-[A-Za-z]+)*){0,2}$/;
const GENOTYPE = /^(E?[234]\/E?[234]|[ACGT]\/[ACGT]|[A-Z][a-z]{2}\/[A-Z][a-z]{2})$/;
const toNumber = (s) => Number(s.replace(/,/g, ''));
const toComparator = (s) => {
  const op = s.replace(/\s+/g, '');
  return /OR=/i.test(op) ? op[0] + '=' : op;
};

/** @param {string} text @returns {boolean} */
export function isNoResult(text) {
  return NO_RESULT.test(text.trim().replace(/:$/, ''));
}

/** @param {string} [text] @returns {boolean} whether it is a titer with a comparator: "<1:64" */
export const isTiterBound = (text) => new RegExp(`^(${CMP})\\s*\\d+:\\d+$`, 'i').test(text);

/** @param {string} text @returns {Flag|null} */
export function isFlagToken(text) {
  const m = text.trim().match(new RegExp(`^(${FLAG})$`));
  return m ? m[1].replace(/[[\]]/g, '')[0] : null;
}

/** @param {string} text one value cell @returns {{value:Value, flag:Flag|null, unit:string}|null} */
export function parseValueCell(text) {
  let t = text.trim();
  let flag = null;
  const lead = t.match(new RegExp(`^(${FLAG})\\s+(.+)$`));
  // "TYPE A" is a blood type, and "PATTERN A" an LDL pattern.
  const trail = !/^(type|group|pattern) a$/i.test(t) && t.match(new RegExp(`^(.+?)\\s+(${FLAG})$`));
  if (lead) [flag, t] = [isFlagToken(lead[1]), lead[2]];
  else if (trail) [t, flag] = [trail[1], isFlagToken(trail[2])];
  if (!t || isNoResult(t) || isFlagToken(t)) return null;

  const num = t.match(new RegExp(`^((${CMP})?\\s*(${NUM}))(?:\\s+([^\\d\\s].*))?$`, 'i'));
  if (num) {
    const [, core, cmp, digits, unit] = num;
    // "<20" alone would be detected below the limit.
    if (cmp && /^(not )?detected$/i.test(unit)) return { value: { kind: 'text', text: t }, flag, unit: '' };
    const number = toNumber(digits);
    const value = cmp
      ? { kind: 'censored', comparator: toComparator(cmp.toUpperCase()), number, text: core }
      : { kind: 'quantity', number, text: core };
    // A flag printed between value and unit ("31 H mg/dL"); "L/min" is not followed by a space, so stays a unit.
    const mid = !flag && unit?.match(new RegExp(`^(${FLAG})\\s+(.+)$`));
    if (mid) return { value, flag: isFlagToken(mid[1]), unit: normalizeUnit(mid[2]) };
    return { value, flag, unit: unit ? normalizeUnit(unit) : '' };
  }
  // Semi-quantitative results: "1+", titers "1:80" and "<1:64". Genotypes: "3/4", "E3/E4", "A/G", "Ile/Met". Blood type: "RH(D) POSITIVE".
  if (/^\d+\+$|^\d+:\d+$/.test(t) || isTiterBound(t) || GENOTYPE.test(t) || WORDS.test(t.replace(/^rh ?\(d\)/i, 'RH'))) return { value: { kind: 'text', text: t }, flag, unit: '' };
  return null;
}

export const NO_RANGE = /^(not (established|applicable|available)|n\/a)$/i;

/** @param {string} text reference-range cell @returns {{range:Range|null, unit:string}} */
export function parseRangeCell(text) {
  const t = text.replace(/\(calc\)|of total hgb/gi, '').trim();
  const unitOf = (u) => (u ? normalizeUnit(u) : '');
  const cens = t.match(new RegExp(`^((${CMP})\\s*(${NUM}))(?:\\s+(.+))?$`, 'i'));
  if (cens) {
    const [, core, cmp, digits, unit] = cens;
    const n = toNumber(digits);
    const range = toComparator(cmp.toUpperCase())[0] === '<' ? { text: core, high: n } : { text: core, low: n };
    return { range, unit: unitOf(unit) };
  }
  const span = t.match(new RegExp(`^((${NUM})\\s*[-–]\\s*(${NUM}))(?:\\s+(.+))?$`));
  if (span) {
    const [, core, lo, hi, unit] = span;
    return { range: { text: core.replace(/\s+/g, ''), low: toNumber(lo), high: toNumber(hi) }, unit: unitOf(unit) };
  }
  if (t && UCUM_UNITS.has(normalizeUnit(t))) return { range: null, unit: normalizeUnit(t) };
  // "NOT DETECTED Log IU/mL": without its unit, the logarithm would pass for the amount.
  const worded = t.match(/^(not detected|none detected|negative)\s+((?![\d<>]).*\/.+)$/i);
  if (worded) return { range: { text: worded[1] }, unit: normalizeUnit(worded[2]) };
  if (isTiterBound(t) || (WORDS.test(t) && !NO_RANGE.test(t))) return { range: { text: t }, unit: '' };
  return { range: null, unit: '' };
}

const TZ_HOURS = {
  UTC: 0, GMT: 0, EST: -5, EDT: -4, CST: -6, CDT: -5, MST: -7, MDT: -6, PST: -8, PDT: -7, AKST: -9, AKDT: -8, HST: -10,
};
const pad = (n) => String(n).padStart(2, '0');

const COLLECTED = /(?:Collected|Collection\b[^:\d]*?\bdate[^:\d]*?)\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*\/?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?(?:\s+([A-Za-z]{2,4}))?)?/i;

/** @param {string} text @returns {boolean} whether a collection date is printed, be it one that doesn't exist */
export const hasCollected = (text) => COLLECTED.test(text);

/** @param {string} text @returns {boolean} whether the collection time is printed with a known timezone */
export const hasTimezone = (text) => text.match(COLLECTED)?.[8]?.toUpperCase() in TZ_HOURS;

/** Whether a date is the same moment as a header's, the same clock time in any timezone, or only the header's day. */
export const isDatedLike = (date, header) => Date.parse(date) === Date.parse(header) || Boolean(header?.startsWith(date.slice(0, 19)));

/** Whether two dates are the same printed day or the same moment. */
export const isSameDate = (a, b) => a.slice(0, 10) === b?.slice(0, 10) || Date.parse(a) === Date.parse(b);

/** @param {string} text @returns {string|null} FHIR dateTime, or YYYY-MM-DD when no time is printed. null also for a date that doesn't exist */
export function parseCollected(text) {
  const m = text.match(COLLECTED);
  if (!m) return null;
  const [, mo, d, y, hh, mi, ss = '00', ampm, tz] = m;
  // A day that doesn't exist runs over into another month.
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCMonth() !== mo - 1 || hh > 23 || mi > 59 || ss > 59) return null;
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  if (hh === undefined) return date;
  const h = ampm ? Number(hh) % 12 + (/pm/i.test(ampm) ? 12 : 0) : Number(hh);
  const known = TZ_HOURS[tz?.toUpperCase()];
  const offsetMin = known !== undefined ? known * 60 : -new Date(+y, +mo - 1, +d, h, +mi).getTimezoneOffset();
  const abs = Math.abs(offsetMin);
  const off = `${offsetMin < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return `${date}T${pad(h)}:${mi}:${ss}${off}`;
}
