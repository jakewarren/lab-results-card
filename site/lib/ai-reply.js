import { EXAMPLE_TEST } from './ai-prompt.js';
import { isRepeat, runChecks } from './checks.js';
import { normalizeName } from './dictionary.js';
import { isRemark, readFlag, RESULT_WORD, UNFINISHED, URINE } from './results.js';
import { isUnread, readValue, valueText } from './review-state.js';
import { normalizeUnit, parseRangeCell } from './values.js';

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
    .filter((a) => a.test !== EXAMPLE_TEST)
    // The text to copy shows the labels in brackets.
    .map((a) => ({ ...a, row: a.row.replace(/^\[(.*)\]$/, '$1') }));
  if (!answers.length) throw new Error('Not a list');
  return answers;
}

// Words that don't make it another test.
const FILLERS = new Set(['TOTAL', 'TOT', 'SERUM', 'PLASMA', 'BLOOD', 'LEVEL', 'TEST', 'QN', 'QUANT', 'IA']);
const isLikeWord = (a, b) => a === b || ([a, b].every((w) => /^[A-Z]{3,}$/.test(w)) && (a.startsWith(b) || b.startsWith(a)));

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

/** Whether the name may be another test's, one with a code for this unit: CREAT is also urine creatinine if a line of the PDF is about urine.
 *  @param {Row} row @param {Report} report @param {Dict} dict */
const hasLookAlike = ({ name, entry, unit }, { pdfText }, dict) => dict.entries.some((e) => e !== entry && Object.hasOwn(e.codes, unit)
  && likeNames(name, e).some((n) => !e.context || pdfText.split('\n').some((line) => dict.match(n, line) === e)));

/** Whether the row may be a result from urine: no blood test that the page is sure of stands between it and a line about urine above.
 *  @param {Row} row @param {Report} report */
function isBelowUrine({ rawText }, { pdfText, rows, otherRows }) {
  const [first] = rawText.split('\n');
  const bloodTests = [...rows, ...otherRows].filter((r) => r.entry && !r.issues.length && !URINE.test(r.entry.name));
  const blood = new Set(bloodTests.flatMap((r) => r.rawText.split('\n')));
  let isUrine = false;
  return pdfText.split('\n').some((line) => {
    isUrine = URINE.test(line) || (isUrine && !blood.has(line));
    return isUrine && line === first;
  });
}

/** Whether the value may be no result of its test. Where the range has numbers, "SEE REPORT" isn't one. @param {Row} row */
const isOddText = ({ entry, value, range }) => value.kind === 'text'
  && (isRemark(value.text, entry) || ((range?.low ?? range?.high) !== undefined && !RESULT_WORD.test(value.text)));

/** Whether what is printed leaves a doubt about the row's test or its result. @param {Row} row @param {Report} report @param {Dict} dict */
const isDoubtful = (row, report, dict) => !isSameTest(row.name, row.entry) || hasLookAlike(row, report, dict)
  || (!URINE.test(row.entry.name) && isBelowUrine(row, report)) || isOddText(row);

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
  // What the page didn't read itself differs too.
  const differs = (given, ...own) => given !== '' && !own.some((o = '') => o.replace(/\s/g, '') === given.replace(/\s/g, ''));
  const needsCheck = answers.length > 1 || differs(read.value.text, row.value?.text) || differs(answer.value, row.value?.text, valueText(row)) || differs(unit, row.unit)
    || differs(range?.text ?? answer.range, row.range?.text) || (answer.flag && !flag) || isDoubtful(filled, report, dict);
  if (needsCheck) filled.issues.push('check-ai');
  return filled;
}

/** Runs the checks on the new rows among these. All others stay as they are.
 *  @param {Report} report @param {Row[]} rows @param {Set<Row>} added the new ones @returns {Row[]} */
function checkAdded(report, rows, added) {
  const context = rows.filter((r) => !r.excluded);
  const checked = runChecks({ ...report, rows: context });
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
  const next = rows.map((row) => (isUnread(row) ? fillRow(row, answers.filter((a) => a.row === row.id), report, dict) : row));
  const added = new Set(next.filter((r, i) => r !== rows[i]));
  return { rows: checkAdded(report, next, added), filled: [...added].map((r) => r.id) };
}
