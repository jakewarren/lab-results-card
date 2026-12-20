import { normalizeName } from './dictionary.js';
import { codeFor } from './fhir.js';
import { isDatedLike, isSameDate } from './values.js';

/** @typedef {import('./results.js').Row} Row */
/** @typedef {import('./report.js').Report} Report */
/** @typedef {import('./dictionary.js').DictEntry} DictEntry */
/** @typedef {import('./values.js').Value} Value */
/** @typedef {import('./values.js').Range} Range */

const squash = (text) => text.replace(/\s+/g, ' ');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @param {DictEntry|null} entry @param {string} unit @param {Value} [value] @returns {boolean} whether the entry has no code for this unit */
export function unitIssue(entry, unit, value) {
  return entry !== null && codeFor(entry, unit, value) === undefined;
}

/** A bare < or > bound leaves the bound itself out; "< OR =" and the like keep it in. */
const exclusive = (text, sign) => new RegExp(`${sign}(?!=|\\s*OR\\s*=)`, 'i').test(text);

/** @param {Value} value @param {Range|null} range @returns {'below'|'inside'|'above'|null} */
export function rangeStatus(value, range) {
  if (value.kind !== 'quantity' || !range || (range.low === undefined && range.high === undefined)) return null;
  const { number: n } = value;
  if (range.low !== undefined && (n < range.low || (n === range.low && exclusive(range.text, '>')))) return 'below';
  if (range.high !== undefined && (n > range.high || (n === range.high && exclusive(range.text, '<')))) return 'above';
  return 'inside';
}

const sameText = (a, b) => squash(a).toLowerCase() === squash(b).toLowerCase();
// The same number in two different units is not the same result; a missing unit is not a different unit.
const sameResult = (a, b) => (!a.unit || !b.unit || a.unit === b.unit) && a.value.kind === b.value.kind
  && (a.value.kind === 'text' ? sameText(a.value.text, b.value.text) : a.value.number === b.value.number && a.value.comparator === b.value.comparator);
// A null date is the report's date, so a panel dated in only one copy still matches.
const sameCollection = (a, b) => (a === null || b === null ? a === b : isSameDate(a, b));
// One draw: the same moment, or a date without a time against a time on that day. Two times on one day are two draws.
const sameDraw = (a, b) => a === b || (a !== null && b !== null && (isDatedLike(a, b) || isDatedLike(b, a)));
const about = (a, b, { collected }, same = sameCollection) => a.value && a.entry?.id === b.entry?.id && same(a.collected ?? collected, b.collected ?? collected);
/** Whether o is another result of the row's test from the same draw, in any copy. @param {Row} o @param {Row} row @param {Report} report @returns {boolean} */
export const isRepeat = (o, row, report) => o !== row && Boolean(about(o, row, report, sameDraw));
const flagContradicts = (flag, status) => (flag === 'H' ? status !== 'above' : flag === 'L' ? status !== 'below' : flag === 'A' ? status === 'inside' : status !== 'inside');

/** @param {Report} report @returns {Row[]} the rows with `issues` filled in; the inputs are not changed */
export function runChecks(report) {
  const pdf = squash(report.pdfText);
  const lost = [...report.rows, ...report.otherRows].filter((r) => r.entry && r.issues.includes('not-read'));
  const isNamed = (a, b) => normalizeName(a) === normalizeName(b);
  // "MAGNESIUM, RBC" without a result may be the heading of a row "MAGNESIUM". Printed alike, the two are told apart by their panels.
  const isMaybe = (row, o) => o.copy === row.copy && o.entry.id !== row.entry.id && !isNamed(o.name, row.name) && o.entry.aliases.some((a) => isNamed(a, row.name));
  return report.rows.map((row) => {
    const { entry, value } = row;
    if (!value) return { ...row, issues: [...row.issues] };
    const found = [];
    // "188" isn't "1,188", and "10" isn't "< 10" or "> OR = 10".
    if (pdf && !new RegExp(`(?<![\\w.]|\\d,|[<>≤≥]\\s*(?:[Oo][Rr]\\s*)?=?\\s*)${escape(squash(value.text))}(?![\\w.])`).test(pdf)) found.push('not-in-pdf');
    if (unitIssue(entry, row.unit, value)) found.push('unit-unexpected');
    if (entry) {
      const others = report.otherRows.filter((o) => o.copy !== row.copy && about(o, row, report));
      const disagrees = [...new Set(others.map((o) => o.copy))].some((copy) => !others.some((o) => o.copy === copy && sameResult(o, row)));
      if (disagrees) found.push('copies-disagree');
      const status = rangeStatus(value, row.range);
      if (status && flagContradicts(row.flag, status)) found.push('flag-vs-range');
      if (report.rows.some((o) => o.copy === row.copy && isRepeat(o, row, report))) found.push('duplicate');
      if (lost.some((o) => isMaybe(row, o))) found.push('unclear-layout');
    }
    return { ...row, issues: [...row.issues, ...found.filter((i) => !row.issues.includes(i))] };
  });
}
