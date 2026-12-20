import { parseValueCell, parseRangeCell, parseCollected, normalizeUnit, isFlagToken, isNoResult } from './values.js';
import { BLOOD_TYPES, RESULT_WORD } from './results.js';
import { unitIssue } from './checks.js';

/** @typedef {import('./results.js').Row} Row */
/** @typedef {import('./dictionary.js').DictEntry} DictEntry */
/** @typedef {import('./values.js').Flag} Flag */
/** @typedef {{entry?:DictEntry|null, name?:string, value?:string, unit?:string, range?:string}} Fields */

/** @param {Row} row @returns {'excluded'|'skipped'|'unrecognized'|'attention'|'ok'} */
export function statusOf(row) {
  if (row.excluded) return 'excluded';
  if (row.value === null && row.issues.includes('not-read')) return 'attention';
  if (row.value === null) return 'skipped';
  if (row.entry === null && row.origin === 'parser') return 'unrecognized';
  if (row.issues.length && !row.confirmed) return 'attention';
  return 'ok';
}

/** @param {Row} row @returns {boolean} whether it blocks the card until the member settles it */
export const needsAttention = (row) => ['attention', 'unrecognized'].includes(statusOf(row));

/** @param {Row} row @returns {boolean} whether the card can't use it as it is, so that it's added rather than edited */
export const isMissing = (row) => ['unrecognized', 'skipped'].includes(statusOf(row)) || row.issues.includes('not-read');

/** @param {Row} row @returns {boolean} whether the page couldn't read or recognize it, and it still blocks the card */
export const isUnread = (row) => isMissing(row) && needsAttention(row);

/** @param {Row} row @returns {boolean} whether the member sees what the PDF prints there: beside a result that the card can't use as it is,
 *  that the AI read, or that needs a check and is printed on more than one line */
export const showsPdf = (row) => (isMissing(row) || row.issues.includes('check-ai') || (needsAttention(row) && row.rawText.includes('\n')))
  && statusOf(row) !== 'excluded' && Boolean(row.rawText);

/** @param {string} low @param {string} high @returns {string} text for parseRangeCell */
export function rangeText(low, high) {
  low = low.trim();
  high = high.trim();
  if (low && high) return `${low}-${high}`;
  if (low) return `> OR = ${low}`;
  return high ? `< OR = ${high}` : '';
}

/** @returns {Row['range']} @throws {Error} */
function parseRange(text) {
  if (!text.trim()) return null;
  const { range, unit } = parseRangeCell(text);
  if (unit || (range?.low === undefined && range?.high === undefined) || range.low > range.high) throw new Error('Not a range');
  return range;
}

/** @param {Row} row @returns {string} the value and flag as the editor shows them */
export const valueText = (row) => (row.value ? [row.value.text, row.flag].filter(Boolean).join(' ') : '');

/** @param {string} text @param {DictEntry|null} entry @returns {{value:import('./values.js').Value, flag:Flag|null}} @throws {Error} 'Not a value' unless all of the text is a result of this test */
export function readValue(text, entry) {
  const t = text.trim();
  if (BLOOD_TYPES.has(entry?.id) && t && !isNoResult(t)) return { value: { kind: 'text', text: t }, flag: null };
  const span = entry?.category === 'Urine' && '' in entry.codes && t.match(/^(\d+\s*[-–]\s*\d+)(?:\s+([HLA]))?$/);
  if (span) return { value: { kind: 'text', text: span[1] }, flag: span[2] ?? null };
  const parsed = parseValueCell(t);
  // The unit has a field of its own: nothing but a flag may be left once the value is taken out.
  const rest = parsed?.value.text && t.replace(parsed.value.text, '').trim();
  if (!parsed || (rest && !isFlagToken(rest))) throw new Error('Not a value');
  if (parsed.value.kind === 'text' && entry && !('' in entry.codes) && !RESULT_WORD.test(parsed.value.text)) throw new Error('Not a value');
  return parsed;
}

/** Applies the fields the member typed. @param {Row} row @param {Fields} f @returns {Row} @throws {Error} when one can't be used */
function apply(row, f) {
  const next = { ...row, origin: row.origin === 'added' ? 'added' : 'edited', confirmed: false };
  if (f.entry !== undefined) next.entry = f.entry;
  if (f.name?.trim()) next.name = f.name.trim();
  else if (f.name !== undefined && next.entry === null) throw new Error('No test');
  // A name that was the old test's own follows the new test.
  else if (next.entry && row.entry && next.entry !== row.entry && row.name === row.entry.name) next.name = next.entry.name;
  const isKept = f.value === valueText(row) && row.value && (!next.entry || next.entry === row.entry || '' in next.entry.codes);
  if (f.value !== undefined && !isKept) {
    const { value, flag } = readValue(f.value, next.entry);
    Object.assign(next, { value, flag });
  }
  if (f.unit !== undefined) next.unit = normalizeUnit(f.unit);
  if (f.range !== undefined) next.range = parseRange(f.range);
  if (next.entry === undefined || (next.entry === null && !next.name)) throw new Error('No test');
  // Without a value there is nothing the member has checked, so the earlier issues stay.
  next.issues = next.value === null ? row.issues : unitIssue(next.entry, next.unit, next.value) ? ['unit-unexpected'] : [];
  // An unrecognized row stays so until a test is chosen for it.
  if (row.entry === null && row.origin === 'parser' && f.entry === undefined) next.origin = row.origin;
  return next;
}

/** @param {Row} row @param {Fields} fields @returns {Row} @throws {Error} 'Not a value', 'Not a range' or 'No test' */
export const editRow = apply;

/** @param {Row} row @returns {Row} */
export const confirmRow = (row) => ({ ...row, confirmed: true });
/** @param {Row} row @returns {Row} */
export const excludeRow = (row) => ({ ...row, excluded: true });
/** @param {Row} row @returns {Row} */
export const includeRow = (row) => ({ ...row, excluded: false });

/** @param {Row[]} rows @returns {Row[]} */
export const excludeUnread = (rows) => rows.map((r) => (isUnread(r) ? excludeRow(r) : r));

/** @param {Row[]} rows @param {Fields & {entry:DictEntry|null, value:string, unit:string, range:string}} f @returns {Row[]} @throws {Error} */
export function addRow(rows, f) {
  const blank = {
    // A whole report's answer takes rows out, so the count alone can repeat an id.
    id: `added-${Math.max(rows.length, ...rows.map((r) => Number(r.id.match(/^added-(\d+)$/)?.[1] ?? 0))) + 1}`, name: f.entry?.name ?? '', entry: f.entry, value: null, unit: '', range: null,
    flag: null, collected: null, copy: 0, rawText: '', issues: [], origin: 'added', confirmed: false, excluded: false,
  };
  const row = apply(blank, f);
  if (!row.value) throw new Error('Not a value');
  return [...rows, row];
}

/** The collection date from the member's two fields. A time keeps the PDF's timezone, or else gets the device's.
 *  @param {string|null} printed as read from the PDF @param {string} date YYYY-MM-DD or '' @param {string} time HH:MM or ''
 *  @returns {string|null} FHIR dateTime, or the date alone when there is no time */
export function editCollected(printed, date, time) {
  if (!date || !time) return date || null;
  if (printed?.startsWith(`${date}T${time}`)) return printed;
  const onDevice = (d, t) => parseCollected(`Collected: ${d.replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1')} ${t}`);
  const edited = onDevice(date, time);
  // An offset that is the device's own follows the new date into or out of daylight saving time.
  const isOwn = !printed?.includes('T') || onDevice(printed.slice(0, 10), printed.slice(11, 16)).slice(19) === printed.slice(19);
  return isOwn ? edited : edited.slice(0, 19) + printed.slice(19);
}

/** @param {{rows:Row[], patient:import('./report.js').Patient|null, collected:string|null}} p @returns {{ok:boolean, reason:string|null}} */
export function canCreateCard({ rows, patient, collected }) {
  const no = (reason) => ({ ok: false, reason });
  if (!patient?.family?.trim()) return no('Add the family name.');
  if (!patient.birthDate) return no('Add the date of birth.');
  if (!collected) return no('Add the date the sample was collected.');
  if (rows.some(needsAttention)) return no('Check, fix or leave out every result that needs attention.');
  if (!cardRows(rows).length) return no('Add or include at least one result.');
  return { ok: true, reason: null };
}

/** @param {Row[]} rows @returns {Row[]} */
export const cardRows = (rows) => rows.filter((r) => statusOf(r) === 'ok');
