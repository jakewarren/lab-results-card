import { normalizeName } from './dictionary.js';
import { readGoalTables } from './instalab.js';
import { buildLines } from './lines.js';
import { findResults, isDateLine, isOtherTable, isSureResult, PANEL, readColumns, withoutPageNumber } from './results.js';
import { hasCollected, hasTimezone, isDatedLike, parseCollected } from './values.js';

/** @typedef {import('./lines.js').Item} Item */
/** @typedef {import('./lines.js').Line} Line */
/** @typedef {import('./results.js').Row} Row */

/** @typedef {{family:string, given:string[], birthDate:string}} Patient  // birthDate YYYY-MM-DD */
/** @typedef {{patient:Patient|null, collected:string|null, rows:Row[], otherRows:Row[], copies:number,
 *   primaryIsQuest:boolean, otherReports:number, hasText:boolean, pdfText:string}} Report
 *  collected = FHIR dateTime; otherReports = reports in the PDF about another person or date, left out of rows and otherRows;
 *  pdfText = buildLines(items).map(l => l.text).join('\n'). */

const SAME_Y = 5; // a repeated line may move this far from page to page
const NAME_SLACK = 15; // the name may start this far from the x of its heading
const NAME_GAP = 15; // CPL leaves a gap in the name where a middle name is missing
const HOUR = 60 * 60 * 1000;

const PATIENT_HEADING = /^\s*patient information:?\s*$/i;
// Details of the patient that may stand between that heading and the name.
const OWN_DETAIL = /^\s*((patient|health|male|female) )?(dob|date of birth|birth ?date|age|sex|gender|id|phone|telephone|fasting)\b/i;
// Words of headings and of other people's details.
const NO_NAME = /\b(information|details|name|panel|profile|chemistry|results?|reports?|status|specimen|by|order\w*|referr\w*|physician|provider|doctor|client|clinic|hospital|laborator\w+|medical|health|center)\b/i;
const CITY = /,\s*(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/;
const SUFFIX = /[\s,]+((?:jr|sr|ii|iii|iv)\.?)$/i;

/** @param {Line[]} lines @returns {Line[][]} one PDF may hold the same report more than once, or different ones */
export function splitCopies(lines) {
  /** @type {Line[][]} */
  const copies = [];
  let patient = null;
  for (const page of new Set(lines.map((l) => l.page))) {
    const own = lines.filter((l) => l.page === page);
    const found = findPatient(own);
    // "Continued from page 1" is on another page.
    const isFirst = own.some((l) => /\bpage\W*1\b/i.test(l.text.replace(/\b(from|see|on)\s+page\W*1\b/gi, ''))
      || (isNameFooter(l, found) && l.cells.some((c) => /^1 ?\/ ?\d+$/.test(c.text.trim()))));
    if (!copies.length || isFirst || comparePatients(patient, found).includes(false)) {
      copies.push(own);
      patient = found;
    } else {
      copies.at(-1).push(...own);
      patient = fillPatient(patient, found);
    }
  }
  return copies;
}

/** Drops page headers and footers, which would end a panel that goes on over a page break.
 *  @param {Line[]} lines of one copy @param {Parameters<typeof findResults>[1]} dict @returns {Line[]} */
export function dropRepeated(lines, dict) {
  const pages = [...new Set(lines.map((l) => l.page))];
  if (pages.length < 2) return lines;
  // The first page often has a longer header than the others.
  const repeating = pages.slice(pages.length > 2 ? 1 : 0);
  // Any other number alone on a line may be a result.
  const isPageNumber = ({ text, page }) => text.trim() === String(pages.indexOf(page) + 1);
  // "2/3" at the end of a line on page 2 of 3. Any other fraction may be a titer.
  const withoutFraction = ({ text, page }) => text.replace(new RegExp(`\\s${pages.indexOf(page) + 1} ?/ ?${pages.length}\\s*$`), '');
  const withoutPage = (line) => (isPageNumber(line) ? '' : withoutPageNumber(withoutFraction(line)));
  const isOn = (page, line) => lines.some((l) => l.page === page && Math.abs(l.y - line.y) <= SAME_Y && withoutPage(l) === withoutPage(line));
  // findResults needs the column labels, and the dates next to them.
  const isHeader = (line, i) => readColumns(line) || isOtherTable(line)
    || [lines[i - 1], lines[i + 1]].some((l) => {
      const cols = l && readColumns(l);
      return cols && isDateLine(line, cols);
    });
  // The same result on two pages may be from two days.
  const results = new Set(findResults(lines, dict).filter(isSureResult).flatMap((r) => r.rawText.split('\n')));
  const dates = lines.map((l) => parseCollected(l.text));
  const first = dates.find(Boolean);
  // A heading that starts on a later page may be at the same height on all of those.
  const isPanel = (line) => PANEL.test(line.text) && !lines.some((l) => l.page === pages[0] && withoutPage(l) === withoutPage(line));
  // It also needs to know which results are from urine or from another day.
  const isContext = (line, i) => (/\burin/i.test(line.text) && !/\b(serum|plasma|blood)\b/i.test(line.text))
    || (dates[i] && (isPanel(line) || !isDatedLike(dates[i], first)));
  return lines.filter((line, i) => isHeader(line, i) || results.has(line.text) || isContext(line, i) || !repeating.every((page) => isOn(page, line)));
}

/** The name at the start of these cells, or '' when it may be something else. */
function startName(cells) {
  const end = cells.findIndex((c, i) => /[:\d]/.test(c.text) || c.x - cells[i - 1]?.x2 > NAME_GAP);
  const name = cells.slice(0, end < 0 ? undefined : end).map((c) => c.text.trim()).join(' ');
  return /[^\s,][\s,]+[^\s,]/.test(name) && !NO_NAME.test(name) ? name : '';
}

/** The name after a label. */
function labelledName(cells, label) {
  const at = cells.findIndex((c) => label.test(c.text));
  if (at < 0) return '';
  const text = cells[at].text.replace(label, '');
  return startName([...(text ? [{ ...cells[at], text }] : []), ...cells.slice(at + 1)]);
}

/** The name directly under "Patient Information". Quest prints specimen and client details beside the patient's. */
function nameUnderHeading(lines) {
  const at = lines.findIndex((l) => l.cells.some((c) => PATIENT_HEADING.test(c.text)));
  if (at < 0) return '';
  const headings = lines[at].cells;
  const own = headings.findIndex((c) => PATIENT_HEADING.test(c.text));
  const { x } = headings[own];
  const from = own ? x - NAME_SLACK : -Infinity;
  const to = (headings[own + 1]?.x ?? Infinity) - NAME_SLACK;
  for (const line of lines.slice(at + 1)) {
    const cells = line.cells.filter((c) => c.x >= from && c.x < to);
    if (!cells.length) continue;
    const { text } = cells[0];
    if (Math.abs(cells[0].x - x) > NAME_SLACK) return '';
    if (/^\s*name\s*:/i.test(text)) return labelledName(cells, /^\s*name\s*:\s*/i);
    if (!OWN_DETAIL.test(text)) return CITY.test(text.trim()) ? '' : startName(cells);
    // Its value may be on the next line.
    if (/:\s*$/.test(text) && cells.length === 1) return '';
  }
  return '';
}

/** A name without a label, on the line above the birth date. */
function nameAboveBirthDate(lines) {
  const at = lines.findIndex((l) => /^\s*(DOB|Date of Birth|Birth ?Date)\b/i.test(l.text));
  const { cells } = lines[at - 1] ?? { cells: [] };
  const isName = cells.length === 1 && Math.abs(cells[0].x - lines[at].cells[0].x) <= NAME_SLACK && !CITY.test(cells[0].text.trim());
  return isName ? startName(cells) : '';
}

/** "LAST, FIRST MIDDLE" or "First Middle Last". A suffix stays with the family name. */
function splitName(name) {
  const suffix = name.match(SUFFIX)?.[1] ?? '';
  const rest = name.replace(SUFFIX, '');
  const { family, given } = (rest.match(/^(?<family>[^,]*),(?<given>.*)$/) ?? rest.match(/^(?<given>.*?)(?<family>\S*)$/)).groups;
  return { family: `${family.trim()} ${suffix}`.trim(), given: given.split(/\s+/).filter(Boolean) };
}

/** @param {Line[]} lines of one page @returns {Patient|null} */
function findPatient(lines) {
  const name = lines.map((l) => labelledName(l.cells, /^\s*patient(?: name)?\s*:\s*/i)).find(Boolean) ?? (nameUnderHeading(lines) || nameAboveBirthDate(lines));
  const [, month, day, year] = lines.map((l) => l.text.match(/\b(?:DOB|Date of Birth|Birth ?Date)\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\b/i)).find(Boolean) ?? [];
  return name || year ? { ...splitName(name), birthDate: year ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : '' } : null;
}

/** @param {Line[]} lines of one copy @returns {{patient:Patient|null, collected:string|null, isQuest:boolean}} */
export function readHeader(lines) {
  const first = lines.filter((l) => l.page === lines[0].page);
  const has = (text) => first.some((l) => l.text.includes(text));
  // Where the first one doesn't exist, the member gives the date: the next may be a panel's from another day.
  const dated = lines.map((l) => l.text).filter(hasCollected);
  const [collected = null] = dated.map(parseCollected);
  // Function's page header prints UTC without saying so. Its panel headings print the same time with the zone.
  const withZone = dated.filter(hasTimezone).map(parseCollected).find((date) => date && date.slice(0, 19) === collected?.slice(0, 19));
  return {
    patient: findPatient(first),
    collected: withZone ?? collected,
    isQuest: has('Specimen Information') && has('Report Status:'),
  };
}

/** Words of a name without case, accents, punctuation and suffixes. */
const nameWords = (name) => name.replace(SUFFIX, '').normalize('NFD').replace(/[^\p{L}\s-]/gu, '').toUpperCase().split(/[\s-]+/).filter(Boolean);

/** Whether a line is MyQuest's page footer: "DOE,JANE (AB123456C)  1 / 2  01/23/26". @param {Line} line @param {Patient|null} patient */
function isNameFooter({ cells }, patient) {
  const words = (name) => nameWords(name.replace(/,/g, ' ')).sort().join(' ');
  return Boolean(patient?.family) && cells.some((c) => /^\d+ ?\/ ?\d+$/.test(c.text.trim()))
    && words(cells[0].text.replace(/\(.*/, '')) === words([...patient.given, patient.family].join(' '));
}

/** "Jane Van Dyke" gives only "Dyke", "VAN DYKE, JANE" both words. Father and son may differ only in their suffix. */
function isSameFamily(a, b) {
  const [x, y] = [a, b].map((name) => ` ${nameWords(name).join(' ')}`);
  const [s, t] = [a, b].map((name) => name.match(SUFFIX)?.[1].replace('.', '').toUpperCase());
  return (x.endsWith(y) || y.endsWith(x)) && (!s || !t || s === t);
}

/** "J" and "Jane" agree. Other initials say too little: "John J" isn't "Jane". */
const isSameGiven = (a, b) => nameWords(a.join(' ')).some((x, i) => nameWords(b.join(' ')).some((y, j) => (x.startsWith(y) || y.startsWith(x))
  && (Math.min(x.length, y.length) > 1 || i + j === 0)));

/** For each detail found in both, whether it agrees. @param {Patient|null} a @param {Patient|null} b @returns {boolean[]} */
function comparePatients(a, b) {
  const checks = [];
  if (a?.family && b?.family) checks.push(isSameFamily(a.family, b.family));
  if (a?.family && b?.family && a.given.length && b.given.length) checks.push(isSameGiven(a.given, b.given));
  if (a?.birthDate && b?.birthDate) checks.push(a.birthDate === b.birthDate);
  return checks;
}

/** @param {Patient|null} a @param {Patient|null} b @returns {Patient|null} a, with what it lacks from b */
const fillPatient = (a, b) => (a && b ? { ...(a.family ? a : b), birthDate: a.birthDate || b.birthDate } : a ?? b);

const hasTime = (date) => date.length > 10;

/** The days a date may be printed as elsewhere: Function prints UTC. @param {string} date @returns {string[]} YYYY-MM-DD */
const daysOf = (date) => [date.slice(0, 10), ...(hasTime(date) ? [new Date(date).toISOString().slice(0, 10)] : [])];

/** Whether two dates may be of one collection. A missing date doesn't differ. @param {string|null} a @param {string|null} b */
function isSameCollection(a, b) {
  if (!a || !b) return true;
  if (hasTime(a) && hasTime(b)) return Math.abs(Date.parse(a) - Date.parse(b)) < 14 * HOUR;
  return daysOf(a).some((day) => daysOf(b).includes(day));
}

/** Whether a part is surely about the same person and collection. */
function isCopy(part, { patient, collected }) {
  const checks = comparePatients(part.patient, patient);
  return checks.length > 0 && checks.every(Boolean) && isSameCollection(part.collected, collected);
}

/** The same for rows about the same test. */
const testKey = (row) => row.entry?.id ?? normalizeName(row.name);

/** One copy's rows, without the lab's "no result" for a test that has another row, and without results printed twice. @param {Row[]} rows */
function cleanRows(rows) {
  const filled = new Set(rows.filter((r) => r.value || r.issues.length).map(testKey));
  const resultKey = ({ entry, value, unit, collected }) => [
    entry?.id, value?.comparator, value?.number ?? value?.text.toUpperCase(), unit, Date.parse(collected),
  ].join('|');
  const best = (row) => {
    const same = rows.filter((r) => resultKey(r) === resultKey(row));
    return same.find(({ range }) => (range?.low ?? range?.high) !== undefined) ?? same[0];
  };
  const firstUnread = ({ rawText }) => rows.find((r) => !r.value && r.rawText === rawText);
  return rows.filter((r) => (r.value ? !r.entry || r === best(r) : r.issues.length ? r === firstUnread(r) : !filled.has(testKey(r))));
}

/** @param {Item[]} items @param {{match:(name:string, context?:string)=>import('./dictionary.js').DictEntry|null}} dict @returns {Report} */
export function readReport(items, dict) {
  const lines = buildLines(items);
  const parts = splitCopies(readGoalTables(lines)).map((copyLines, copy) => {
    const header = readHeader(copyLines);
    const rows = findResults(dropRepeated(copyLines.filter((l) => !isNameFooter(l, header.patient)), dict), dict, { copy, collected: header.collected });
    // Without a date of its own, a row follows the report's date when the member edits it.
    for (const row of rows) if (row.collected && isDatedLike(row.collected, header.collected)) row.collected = null;
    return { ...header, rows: cleanRows(rows) };
  });
  const recognized = (part) => part.rows.filter((r) => r.entry).length;
  const primary = [...parts].sort((a, b) => b.isQuest - a.isQuest || recognized(b) - recognized(a))[0];

  let { patient, collected, rows } = primary ?? { patient: null, collected: null, rows: [] };
  const others = [];
  for (const other of parts) {
    if (other === primary || !isCopy(other, { patient, collected })) continue;
    others.push(other);
    patient = fillPatient(patient, other.patient);
    collected ??= other.collected;
    const [known, filled] = [rows, rows.filter((r) => r.value)].map((list) => new Set(list.map(testKey)));
    /** The other copy's rows for a test without a value here: those with a value, else the one that couldn't be read. */
    const better = (row) => {
      if (filled.has(testKey(row))) return [];
      const same = other.rows.filter((r) => testKey(r) === testKey(row));
      const read = same.filter((r) => r.value);
      return read.length || row.issues.length ? read : same.filter((r) => r.issues.length);
    };
    // A Set, because two rows without a value can be filled by the same one.
    rows = [...new Set([
      ...rows.flatMap((row) => (better(row).length ? better(row) : row)),
      ...other.rows.filter((r) => !known.has(testKey(r))),
    ])];
  }
  const otherRows = others.flatMap((c) => c.rows);
  const copies = primary ? 1 + others.length : 0;
  return {
    patient, collected, rows, otherRows, copies, primaryIsQuest: primary?.isQuest ?? false, otherReports: parts.length - copies,
    hasText: lines.length > 0, pdfText: lines.map((l) => l.text).join('\n'),
  };
}
