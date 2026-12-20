import { EXAMPLE } from './ai-prompt.js';
import { isRepeat, rangeStatus, runChecks } from './checks.js';
import { normalizeName } from './dictionary.js';
import { BLOOD_TYPES, isOtherTable, isRemark, PANEL, readFlag, RESULT_WORD, unitBehind, UNFINISHED, URINE } from './results.js';
import { isUnread, readValue, valueText } from './review-state.js';
import { isDatedLike, isSameDate, normalizeUnit, parseCollected, parseRangeCell } from './values.js';

/** @typedef {import('./results.js').Row} Row */
/** @typedef {import('./report.js').Report} Report */
/** @typedef {import('./dictionary.js').DictEntry} DictEntry */
/** @typedef {ReturnType<typeof import('./dictionary.js').createDictionary>} Dict */
/** @typedef {{row:string, name:string, test:string, value:string, unit:string, range:string, flag:string, collected:string}} Answer  // '' = not given */

const FIELDS = ['row', 'name', 'test', 'value', 'unit', 'range', 'flag', 'collected'];

/** @param {string} text @returns {any[]|null} what is in all lists of objects, or null if one of them has no end */
function readLists(text) {
  const found = [];
  const starts = /\[\s*\{/g;
  for (let start = starts.exec(text); start; start = starts.exec(text)) {
    let list;
    for (let end = start.index; !list;) {
      end = text.indexOf(']', end + 1);
      if (end < 0) return null;
      try {
        list = JSON.parse(`${text.slice(start.index, end).replace(/,\s*$/, '')}]`);
        starts.lastIndex = end;
      } catch {
        // This "]" is inside the list.
      }
    }
    found.push(...list);
  }
  return found;
}

/** Reads what the member pasted: the answer alone, or the whole chat.
 *  @param {string} text @returns {Answer[]} @throws {Error} 'Not a list' or 'Cut off' */
export function parseReply(text) {
  const plain = text.replace(/[\u00a0\u202f]/g, ' ');
  // Phones make quotes curly. Inside a name they are the lab's own.
  const found = readLists(plain) ?? readLists(plain.replace(/[“”]/g, '"'));
  if (!found) throw new Error('Cut off');
  const answers = found.map((o) => Object.fromEntries(FIELDS.map((field) => [field, String(o?.[field] ?? '').trim()])))
    .filter((a) => !(a.test === EXAMPLE.test && a.value === EXAMPLE.value) && Object.values(a).some(Boolean))
    // The text to copy shows the labels in brackets.
    .map((a) => ({ ...a, row: a.row.replace(/^\[(.*)\]$/, '$1') }));
  if (!answers.length) throw new Error('Not a list');
  return answers;
}

// Words that don't make it another test.
const FILLERS = new Set(['TOTAL', 'TOT', 'SERUM', 'PLASMA', 'BLOOD', 'LEVEL', 'TEST', 'QN', 'QUANT', 'IA']);
// "ANTI" is short for an antibody, never for the antigen.
const isLikeWord = (a, b) => a === b || ([a, b].every((w) => /^[A-Z]{3,}$/.test(w)) && (a.startsWith(b) || b.startsWith(a))
  && !([a, b].some((w) => /^ANTI?$/.test(w)) && [a, b].some((w) => w.startsWith('ANTIG'))));

/** Whether two names differ in nothing but abbreviations, fillers and the order of words. In a ratio, the order counts. */
function isLikeName(printed, name) {
  const [a, b] = [printed, name].map((text) => normalizeName(text).split(' ').filter((w) => !FILLERS.has(w)));
  if (/\/|\bratio\b/i.test(`${printed} ${name}`)) return a.length === b.length && a.every((w, i) => isLikeWord(w, b[i]));
  return [[a, b], [b, a]].every(([x, y]) => x.every((w) => y.some((o) => isLikeWord(w, o))));
}

/** @param {string} printed @param {DictEntry} entry @returns {string[]} the test's names that the printed one may stand for */
function likeNames(printed, { name, aliases }) {
  const isBlood = (text) => /\bblood\b/i.test(text);
  // Whole blood isn't serum: "MERCURY, SERUM" isn't "Mercury, blood", and "ZINC, BLOOD" isn't "Zinc".
  const isSpecimen = (n) => (isBlood(printed) ? isBlood(`${name} ${n}`) : !(isBlood(name) && /\b(serum|plasma)\b/i.test(printed)));
  return [name, ...aliases].filter((n) => isLikeName(printed, n) && isSpecimen(n));
}

/** @param {string} printed name @param {DictEntry} entry @returns {boolean} whether the name itself says that it's this test */
export function isSameTest(printed, entry) {
  // "MAGNESIUM" is the red cell test only under a heading that says so.
  const isWhole = (n) => n === entry.name || !entry.context || normalizeName(n).includes(entry.context);
  return !UNFINISHED.test(printed) && likeNames(printed, entry).some(isWhole);
}

/** Whether the name may be another test's, one with a code for this unit: CREAT is also urine creatinine below a line about urine, or right above one.
 *  A panel's heading doesn't end the part about urine here: "URINALYSIS" may stand above "CHEMISTRY". Every line counts for a row that isn't printed.
 *  @param {Row} row @param {Report} report @param {Dict} dict */
function hasLookAlike({ name, entry, unit, rawText }, { pdfText }, dict) {
  const lines = pdfText.split('\n');
  const at = rawText ? lines.lastIndexOf(rawText.split('\n').at(-1)) : -1;
  const near = at < 0 ? lines : lines.slice(0, at + 3);
  return dict.entries.some((e) => e !== entry && Object.hasOwn(e.codes, unit)
    && likeNames(name, e).some((n) => !e.context || near.some((line) => dict.match(n, line) === e)));
}

/** Whether the row may be a result from urine: no blood test that the page is sure of, and no panel's heading, stands between it and a line about urine above.
 *  @param {Row} row @param {Report} report */
function isBelowUrine({ rawText }, { pdfText, rows, otherRows }) {
  const [first] = rawText.split('\n');
  const bloodTests = [...rows, ...otherRows].filter((r) => r.entry && !r.issues.length && !URINE.test(r.entry.name));
  const blood = new Set(bloodTests.flatMap((r) => r.rawText.split('\n')));
  let isUrine = false;
  return pdfText.split('\n').some((line) => {
    // The page ends the part about urine at a panel's heading too.
    isUrine = URINE.test(line) || (isUrine && !blood.has(line) && !PANEL.test(line));
    return isUrine && line === first;
  });
}

/** What is printed may leave a doubt about the row's test or its result, whatever the answer says.
 *  @param {Row} row @param {Report} report @param {Dict} dict @returns {Record<string, boolean>} */
function findDoubts(row, report, dict) {
  const { name, entry, value, range } = row;
  const isText = value.kind === 'text';
  return {
    isOtherName: !isSameTest(name, entry),
    isLookAlike: hasLookAlike(row, report, dict),
    isMaybeUrine: !URINE.test(entry.name) && isBelowUrine(row, report),
    // "O" is only half of a blood type with the Rh factor.
    isBloodType: BLOOD_TYPES.has(entry.id),
    isNoResult: isText && isRemark(value.text, entry),
    // Where the range has numbers, "SEE REPORT" is no result.
    isOddText: isText && (range?.low ?? range?.high) !== undefined && !RESULT_WORD.test(value.text),
  };
}

/** @param {Dict} dict @param {string} name @returns {DictEntry|undefined} */
const findEntry = (dict, name) => dict.entries.find((e) => normalizeName(e.name) === normalizeName(name));

/** @param {Row} row one that is unread @param {Answer[]} answers for this row @param {Report} report @param {Dict} dict
 *  @returns {Row} the same row if they don't give its test and a result */
function fillRow(row, answers, report, dict) {
  const [answer] = answers;
  const entry = answer && (row.entry ?? findEntry(dict, answer.test));
  if (!entry) return row;
  let read;
  try {
    read = readValue(row.value ? valueText(row) : answer.value, entry);
  } catch {
    return row;
  }
  const unit = normalizeUnit(answer.unit);
  const { range } = parseRangeCell(answer.range);
  const flag = readFlag({ text: answer.flag.replace(/^\((.*)\)$/, '$1') });
  const filled = {
    ...row, entry, value: read.value, unit: row.unit || unit, range: row.range ?? range, flag: read.flag ?? (row.value ? null : flag),
    origin: 'ai', confirmed: false, issues: row.issues.filter((i) => i !== 'not-read'),
  };
  const bare = (text) => text.replace(/\s/g, '').replace(/–/g, '-');
  // What the answer leaves empty doesn't differ. What only the answer has does.
  const differs = (given, ...own) => given !== '' && !own.some((o = '') => bare(o) === bare(given));
  const doubts = {
    ...findDoubts(filled, report, dict),
    hasTwoAnswers: answers.length > 1,
    // Taken from the answer, or not the same when read as a result of this test.
    isNewValue: differs(read.value.text, row.value?.text),
    isOtherValue: differs(answer.value, row.value?.text, valueText(row)),
    isOtherUnit: differs(unit, row.unit),
    // "Not Estab." is no range, so it's the same as none.
    isOtherRange: Boolean(range ?? row.range) && differs(range?.text ?? answer.range, row.range?.text),
    isOtherFlag: answer.flag !== '' && (flag === null || flag !== row.flag),
  };
  if (Object.values(doubts).some(Boolean)) filled.issues.push('check-ai');
  return filled;
}

/** Runs the checks on the new rows among these. All others stay as they are.
 *  @param {Report} report @param {Row[]} rows @param {Set<Row>} added the new ones @returns {Row[]} */
function checkAdded(report, rows, added) {
  // A new one that is left out is checked too, for when the member includes it again.
  const context = rows.filter((r) => !r.excluded || added.has(r));
  // The page didn't know these tests in the other copies either. There the same name is the same test.
  const otherRows = report.otherRows.flatMap((o) => {
    const same = [...added].filter((r) => !o.entry && o.value && normalizeName(r.name) === normalizeName(o.name));
    return same.length ? same.map(({ entry }) => ({ ...o, entry })) : o;
  });
  const checked = runChecks({ ...report, rows: context, otherRows });
  return rows.map((row) => {
    if (!added.has(row)) return row;
    const { issues } = checked[context.indexOf(row)];
    const isTwice = context.some((o) => isRepeat(o, row, report));
    return { ...row, issues: [...new Set([...issues, ...(isTwice ? ['duplicate'] : [])])] };
  });
}

/** Fills in the rows that the page couldn't read or recognize. What it read itself stays.
 *  @param {Report} report @param {Row[]} rows of the review as they are now @param {Answer[]} answers @param {Dict} dict
 *  @returns {{rows:Row[], filled:string[]}} filled = ids of the changed rows */
export function fillRows(report, rows, answers, dict) {
  // An answer that names the line instead of its label counts, if only one unread row has that name.
  const unread = rows.filter(isUnread);
  const isNamed = (a, row) => !rows.some((r) => r.id === a.row) && normalizeName(a.row) === normalizeName(row.name)
    && unread.filter((r) => normalizeName(r.name) === normalizeName(row.name)).length === 1;
  const next = rows.map((row) => (isUnread(row) ? fillRow(row, answers.filter((a) => a.row === row.id || isNamed(a, row)), report, dict) : row));
  const added = new Set(next.filter((r, i) => r !== rows[i]));
  return { rows: checkAdded(report, next, added), filled: [...added].map((r) => r.id) };
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Spaces and dashes may differ.
const loose = (text) => escape(text.trim()).replace(/\s+/g, '\\s*').replace(/[-–]/g, '[-–]');
// "g/dL" isn't in "mg/dL", nor "<200" in "<2000".
const whole = (text) => new RegExp(`${/^\w/.test(text) ? '(?<![\\w/])' : ''}${loose(text)}${/\w$/.test(text) ? '(?![\\w/]|[.,]\\d)' : ''}`, 'i');

const NUMBER = String.raw`(?:[<>≤≥]=?\s*)?\d[\d,]*(?:\.\d+)?`;
const FLAG = String.raw`\b(?:HH?|LL?|A)\b`;

/** Where the name starts a line or a cell, with a value of this pattern behind it in group 1; null for a name without letters or digits.
 *  Only punctuation and flags between them: no sign, and no "1," of "1,188". The value doesn't go on as a number, range, ratio, date or "1+", nor "65 to 99". */
function namePattern(name, value) {
  const words = name.match(/[a-z\d]+/gi);
  // A longer one is no test's name, and too long for a pattern.
  if (words?.length > 30) return null;
  const result = value && `(?:[^\\w<>≤≥]|${FLAG})*?(?<![\\w.+-])(${value})(?![\\w+]|[.,]\\d|\\s*[-–/:]\\s*\\d|\\s+to\\s+\\d)`;
  return words && new RegExp(`(?:^|\\n|  )[^\\w\\n]*${words.join('[^a-z\\d]+')}(?![a-z\\d])${result}`, 'gi');
}

/** Whether the name starts a line or a cell with another number behind it too: an earlier result, or a copy that disagrees.
 *  Or the value has a bare number right behind it: the current result, after an earlier one. Not a range, nor a unit such as "10*3/uL". */
function hasOtherNumber(text, name, value) {
  const bare = (t) => t.replace(/\s/g, '');
  const next = namePattern(name, `${loose(value)}(?:\\s|${FLAG})+\\d[\\d,]*(?:\\.\\d+)?(?![\\w.]|[*^]\\d|\\/|\\s*[-–]\\s*\\d)`);
  return [...text.matchAll(namePattern(name, NUMBER) ?? /(?!)/g)].some((m) => bare(m[1]) !== bare(value)) || Boolean(next?.test(text));
}

/** Where the name starts a line or a cell with this result behind it, or -1. Without a value, where the name alone does. */
function findPrinted(text, name, { value = '', unit = '', range = '' } = {}) {
  const printed = namePattern(name, value && loose(value));
  if (!printed) return -1;
  const fields = [unit, range].filter((t) => t.trim());
  // The next two lines hold the unit and the range only if nothing but flags is left of them: in a table they are another result, "K" or "T4" too.
  const isBare = (line) => !/[a-z\d]/i.test(fields.reduce((rest, t) => rest.replace(whole(t), ''), line).replace(new RegExp(FLAG, 'g'), ''));
  for (const m of text.matchAll(printed)) {
    const [line, ...next] = text.slice(m.index + m[0].length).split('\n', 3);
    const end = next.slice(0, 2).findIndex((l) => !isBare(l));
    const rest = [line, ...next.slice(0, end < 0 ? 2 : end)].join('\n');
    if (fields.every((t) => whole(t).test(rest))) return m.index + m[0].search(/[a-z\d]/i);
  }
  return -1;
}

/** @param {string} text @param {string} name @param {{value:string, unit:string, range:string}} result
 *  @returns {boolean} whether the name starts a line or a cell, with the value behind it and the unit and range near */
export const isPrinted = (text, name, result) => findPrinted(text, name, result) >= 0;

// A column or a list of earlier results. A cell may say just "Previous", but not just "Last": "Last Name".
const EARLIER = /(?:^|\n|  )(?:(?:prev(?:ious)?|prior)(?:$|\n|  |\W*(?:result|value))|last\W*(?:result|value))/i;
// In the PDF's text, cells are two spaces apart. isOtherTable only compares the places of cells, so an index will do for x.
const isTable = (text) => isOtherTable({ text, cells: text.split('  ').map((cell, x) => ({ x, text: cell })) });

/** @param {Answer} answer for a whole report @param {Report} report @param {Dict} dict
 *  @param {{isUnsure:boolean, day:string|null}} context day = the date that a row needs no date of its own for
 *  @returns {Row|null} null without a name or a test */
function answerRow(answer, report, dict, { isUnsure, day }) {
  const named = findEntry(dict, answer.test);
  const entry = named ?? dict.match(answer.name);
  const name = answer.name || entry?.name || answer.test;
  if (!name) return null;
  let read = null;
  try {
    read = readValue(answer.value, entry);
  } catch {
    // Not a result of this test: the member reads it.
  }
  const parsed = parseRangeCell(answer.range);
  const given = readFlag({ text: answer.flag.replace(/^\((.*)\)$/, '$1') });
  const date = parseCollected(`Collected: ${answer.collected}`);
  const isDay = (d) => isDatedLike(d, day) || isDatedLike(day, d);
  const fields = { value: read?.value.text ?? '', unit: answer.unit, range: answer.range };
  const at = findPrinted(report.pdfText, name, fields);
  const shown = at < 0 ? findPrinted(report.pdfText, name) : at;
  const row = {
    id: '', name, entry, value: read?.value ?? null, unit: normalizeUnit(answer.unit) || unitBehind(parsed, read?.value, entry), range: parsed.range,
    flag: read ? read.flag ?? given : null, collected: date && !(day && isDay(date)) ? date : null, copy: 0,
    rawText: shown < 0 ? '' : report.pdfText.slice(report.pdfText.lastIndexOf('\n', shown) + 1).split('\n')[0],
    issues: read ? [] : ['not-read'], origin: entry ? 'ai' : 'parser', confirmed: false, excluded: false,
  };
  const doubts = {
    ...(entry && read && findDoubts(row, report, dict)),
    isUnsure,
    isGuessed: Boolean(entry) && !named,
    isNotPrinted: at < 0,
    isOtherResult: Boolean(read) && hasOtherNumber(report.pdfText, name, row.value.text),
    // A flag is sure only where the number and the range say the same: runChecks compares them.
    isOtherFlag: answer.flag !== '' && !(given && given === row.flag && rangeStatus(row.value, row.range)),
    isOtherDate: row.collected !== null || (answer.collected !== '' && !date),
  };
  if (Object.values(doubts).some(Boolean)) row.issues.push('check-ai');
  return row;
}

/** The rows for the answer about a whole report, when the page couldn't read it.
 *  @param {Report} report hasText false = a scan @param {Row[]} rows of the review as they are now @param {Answer[]} answers @param {Dict} dict
 *  @returns {Row[]} the rows, without the unread ones that the answer gives, followed by the answer's with ids ai:0, ai:1 and so on */
export function reportRows(report, rows, answers, dict) {
  const dates = report.pdfText.split('\n').map(parseCollected).filter(Boolean);
  const isUnsure = !report.hasText || report.otherReports > 0 || EARLIER.test(report.pdfText) || report.pdfText.split('\n').some(isTable)
    || dates.some((d) => !isSameDate(d, dates[0]));
  // Without the report's date, the answer's is the report's only if it has just one.
  const dated = answers.map((a) => parseCollected(`Collected: ${a.collected}`)).filter(Boolean);
  const isOne = dated.every((d) => isDatedLike(d, dated[0]) || isDatedLike(dated[0], d));
  const context = { isUnsure, day: report.collected ?? (isOne ? dated[0] ?? null : null) };
  const key = (r) => [r.entry?.id ?? normalizeName(r.name), r.value?.text, r.unit, r.collected].join('|');
  const found = [];
  for (const answer of answers) {
    const row = answerRow(answer, report, dict, context);
    if (row && !found.some((o) => key(o) === key(row))) found.push({ ...row, id: `ai:${found.length}` });
  }
  // Each answer takes the place of one row of the page's that has its test, or with no test the same name, and no value.
  // One the member left out stays left out.
  const given = new Set();
  const answered = found.map((row) => {
    const isSame = (r) => (r.entry ? r.entry.id === row.entry?.id : normalizeName(r.name) === normalizeName(row.name));
    const lost = rows.find((r) => !given.has(r) && r.origin === 'parser' && !r.value && (isUnread(r) || r.excluded) && isSame(r));
    if (lost) given.add(lost);
    return lost?.excluded ? { ...row, excluded: true } : row;
  });
  return checkAdded(report, [...rows.filter((r) => !given.has(r)), ...answered], new Set(answered));
}
