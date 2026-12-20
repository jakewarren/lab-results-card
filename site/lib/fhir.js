import { hasLogarithm } from './dictionary.js';
import { UCUM_UNITS } from './values.js';

const LOINC = 'http://loinc.org';
const UCUM = 'http://unitsofmeasure.org';
const INTERP = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation';
const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';

/** @param {import('./dictionary.js').DictEntry} entry @param {string} unit @param {import('./values.js').Value} [value]
 *  @returns {string|undefined} undefined when the entry lists no code for the unit, or when a viral load's number has none: it may be the logarithm */
export function codeFor(entry, unit, value) {
  if (unit === '' && /\d|\blog/i.test(value?.text) && hasLogarithm(entry)) return undefined;
  return Object.hasOwn(entry.codes, unit) ? entry.codes[unit] : undefined;
}

function quantity(value, unit) {
  if (!unit) return { value };
  return UCUM_UNITS.has(unit) ? { value, unit, system: UCUM, code: unit } : { value, unit };
}

function observation(row, collected) {
  const { entry, value, unit, range, flag } = row;
  const code = entry && codeFor(entry, unit, value);
  const o = {
    resourceType: 'Observation',
    status: 'final',
    category: [{ coding: [{ system: CATEGORY, code: 'laboratory' }] }],
    code: code
      ? { coding: [{ system: LOINC, code, display: entry.name }], text: row.name }
      : { text: row.name },
    subject: { reference: 'resource:0' },
    effectiveDateTime: row.collected ?? collected,
  };
  if (value.kind === 'text') o.valueString = value.text;
  else {
    o.valueQuantity = quantity(value.number, unit);
    if (value.kind === 'censored') o.valueQuantity.comparator = value.comparator;
  }
  if (flag) o.interpretation = [{ coding: [{ system: INTERP, code: flag }] }];
  if (range) {
    const r = {};
    if (range.low !== undefined) r.low = quantity(range.low, unit);
    if (range.high !== undefined) r.high = quantity(range.high, unit);
    o.referenceRange = [{ ...r, text: range.text }];
  }
  return o;
}

/**
 * @param {{patient: import('./report.js').Patient, collected: string, rows: import('./results.js').Row[]}} p
 */
export function buildBundle({ patient, collected, rows }) {
  const { family, given, birthDate } = patient;
  const entry = [{
    fullUrl: 'resource:0',
    // FHIR doesn't allow an empty array.
    resource: { resourceType: 'Patient', name: [{ family, ...(given.length && { given }) }], birthDate },
  }];
  rows.forEach((row, i) => entry.push({ fullUrl: `resource:${i + 1}`, resource: observation(row, collected) }));
  return { resourceType: 'Bundle', type: 'collection', entry };
}
