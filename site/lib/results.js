import { hasLogarithm, normalizeName } from './dictionary.js';
import {
  parseValueCell, parseRangeCell, isFlagToken, isNoResult, isTiterBound, normalizeUnit, hasCollected, parseCollected, isDatedLike, isSameDate, NO_RANGE, UCUM_UNITS,
} from './values.js';

/** @typedef {import('./lines.js').Line} Line */
/** @typedef {import('./lines.js').Cell} Cell */
/** @typedef {import('./values.js').Value} Value */
/** @typedef {import('./values.js').Range} Range */
/** @typedef {import('./values.js').Flag} Flag */
/** @typedef {import('./dictionary.js').DictEntry} DictEntry */

/** @typedef {'not-in-pdf'|'unit-unexpected'|'copies-disagree'|'flag-vs-range'|'duplicate'|'unclear-layout'|'not-read'|'check-ai'} Issue
 *  check-ai = the member's AI read it, and the page couldn't confirm it. */
/** @typedef {{id:string, name:string, entry:DictEntry|null, value:Value|null, unit:string, range:Range|null,
 *   flag:Flag|null, collected:string|null, copy:number, rawText:string,
 *   issues:Issue[], origin:'parser'|'ai'|'edited'|'added', confirmed:boolean, excluded:boolean}} Row
 *  value null = the lab gave no result (SEE NOTE etc.), or it couldn't be read (issue not-read); entry null = not recognized;
 *  unit = UCUM if known else as printed, "" if none;
 *  collected = null unless another date is printed above it (the report's collected applies otherwise);
 *  origin ai = a result with a test that the member's AI filled in or found. */

/** @typedef {{kind?:string, from:number, to:number}} Span one column, from its label to the next */
/** @typedef {{test?:number, value?:number, valueEnd?:number, outOfRange?:number, range?:number, units?:Span, others?:Span[], isUnclear?:boolean, hasUnknown?:boolean}} Columns
 *  x of each column label; valueEnd = where right-aligned values end, if there is no range column; others = columns with nothing about this result; isUnclear = not exactly one value column;
 *  hasUnknown = another label ('Goal') between the value and the range.
 *  A missing one is undefined, so every comparison with it is false. */
/** @typedef {{x:number, text:string, collected:string|null, end:number, titleX?:number, rowX?:number, isCulture?:boolean, isGerm?:boolean}} Heading
 *  end = index of its last line; titleX = x of its last line until its first test;
 *  rowX = x of its tests, once one was seen indented; isCulture = it has lines about its specimen instead;
 *  isGerm = it stands below a culture and may name what grew, above the antibiotics tested on it. */
/** @typedef {{i:number, cols:Columns, context?:string, collected:string|null, isTable?:boolean}} Skipped a line without a row: its index,
 *  and the columns, heading and date above it; isTable = in a table of risk bands or of results by date. */

// Distances in PDF points, measured on Quest, Function and CPL reports.
const SAME_X = 2; // two lines in the same column
const LABEL_SLACK = 5; // a cell may start this far left of its column label
const NAME_SLACK = 12; // how far names in one column may differ
const MARKED_SLACK = 20; // the same after a name with a "!" marker, whose own x is an estimate
const WRAP_INDENT = 15; // the next line of a wrapped name or heading, or a cell under its own label
const BELOW_INDENT = 20; // values printed on the line below their name start further right than this
const VALUE_SLACK = 30; // right-aligned words start left of the value label
const TITLE_INDENT = 40; // the first test under a heading or an order title
const VALUE_INDENT = 100; // values start further right of a name than this, comments don't

const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATE = new RegExp(`\\d{1,2}/\\d{1,2}/\\d{2,4}|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b${MONTH} \\d{1,2}, \\d{4}`, 'i');
// A cell with only a date, in any common format.
const BARE_DATE = new RegExp(`^(\\d{1,4}[-/. ](\\d{1,2}|${MONTH})[-/. ]\\d{2,4}|${MONTH}( \\d{1,2},?)? \\d{4})( \\d{1,2}:\\d{2}.*)?$`, 'i');
const NAME_LABEL = /^(tests?|component|analyte|biomarker)( name)?$/i;
// "Reference range: <100" is a comment.
const RANGE_LABEL = /^ref(erence|\.)? (range|interval)\D*$/i;
const VALUE_LABEL = /^(((your|test|current|patient) )?(results?|values?)( (and|&) flag)?|in range)$/i;
const SPAN = /^([\d.,]+\s*[-–]\s*[\d.,]+)(?:\s+(\D.*))?$/;
// Units that UNIT_MAP doesn't have: "g/L", "x10^9/L".
const UNIT = /^(x?10[e*^]\d+|[a-z]*)\/[umd]?(l|g|hpf|lpf|min)\b\S*$/i;
// "CREATININE," goes on below, so it isn't plain creatinine.
export const UNFINISHED = /[,/-]$/;
// On two lines, "eGFR" and "CREATININE" may be two tests, and so may "eGFR (CREATININE)" and "CYSTATIN C".
const TWO_TESTS = /^egfr\s+(creatinine|\(creatinine\))/i;
export const URINE = /\burin/i;
// The class of an allergy result, 0 to 6, says nothing its number doesn't.
const CLASS = /^class\s+(0\/1|[0-6])(?=\s|$)/i;
export const PANEL = /\b(panel|profile|cbc|chemistry)\b/i;
// Words that sentences use and panel names don't.
const SENTENCE = /\b(is|are|was|were|be|been|may|can|should|will|has|have|not|when|than|this|that|from|during)\b/;
// What Quest prints only under a culture's title. "SPECIMEN SOURCE: URINE" may also stand above tests at the title's own x.
const CULTURE_LINE = /^(micro number|test status|specimen quality): *\S/i;
const CULTURE = /\b(culture|susceptibilit(?:y|ies)|isolate)\b/i;
// Titles of levels in blood. "MULTI-DRUG RESISTANT E. COLI" is a germ.
const DRUG_TITLE = /\b(therapeutic|toxicology|drug levels?)\b/i;
const RESULT = '(?:(?:not |none |non[- ]?|(?:weak|low|high|strong|repeated|presumptive)(?:ly)? )?(?:detected|reactive|seen|immune|present|pos(?:itive)?)'
  + '|undetect(?:ed|able)|below detection limit|no antibod(?:y|ies) detected|(?:not|none) observed|within normal limits|no growth|neg(?:ative)?|(?:ab)?normal|absent|trace|equivocal|indeterminate|inconclusive|borderline)';
const RESULT_WORDS = new RegExp(`\\b${RESULT}\\b`, 'gi');
// A result in words, also with a unit. "Normal to mildly increased" is a line of a comment table.
export const RESULT_WORD = new RegExp(`^\\s*${RESULT}(\\s*$|,| /| (by|for|after) )`, 'i');
// What urine tests print for a number of cells.
const AMOUNT = new RegExp('^(none|nil|zero|few|some|several|many|mod(erate)?|occ(asional)?|rare|scant|slight|light|small|large|heavy|marked|abundant'
  + '|numerous|too numerous to count|innumerable|packed( field)?|full field|field full|loaded|tntc)( to (few|moderate|many))?$', 'i');
// A result of blood in urine: "HEMOLYZED, TRACE".
const URINE_BLOOD = /^ha?emolyzed\W+(trace|small|moderate|large|\d\+)\W*$/i;
// What labs print instead of a result: something about the specimen, or that the result is somewhere else.
const REMARK = new RegExp('^((\\w+ly|gross) )?(ha?emoly(zed|sis)|lipemi[ac]|icter(ic|us)|clotted|contaminated|leak(ed|ing)|spilled|thawed|stored|lost|expired'
  + '|(mis|un)label+ed|unsuitable|unacceptable|rejected|invalid|error|comment|see (\\w+ )*(below|report))\\b|\\b(specimen|sample|tube|insufficient|stability|too old)\\b', 'i');
/** @param {string} text of a value @param {DictEntry} entry @returns {boolean} whether it is printed instead of a result of this test */
export const isRemark = (text, entry) => REMARK.test(text) && !(entry.id === 'urine-blood' && URINE_BLOOD.test(text));
// What tables that explain several results call their lines: "Past infection  Negative  Positive". A test's name goes on: "IMMUNE STATUS".
const STATE = new RegExp('^((no|not|never|early|late|primary|acute(ly)?|chronic(ally)?|current|recent|past|previous(ly)?|prior|natural|resolved)\\b.*)?'
  + '\\b(infect(ion|ed)|immun(e|ity)|susceptible|carrier|vaccinated|exposure|exposed|recovered|convalescent|reactivation)(?=$| (by|due|from|after|or)\\b| ?\\([<>\\d])', 'i');
// What comment tables call their lines: "Deficiency  <20 ng/mL".
const BAND = new RegExp('\\b((in)?sufficien|deficien|overload|optimal|desirable|(ab)?normal|borderline|average|risk|goal|target|toxic|therapeutic|elevated|increased'
  + '|high|low|mild|moderate|severe|positive|negative|equivocal|indeterminate|inconclusive|detection|limit|(pre)?diabet|smok|(non-?)?pregnan|trimester|phase|cycle|ovulat|\\w*menopaus|\\w*pubert|tanner'
  + '|adult|child|newborn|(fe)?male|(wo)?men\\b|(year|month|week|age)s?\\b|stage|class|category)', 'i');

// For these tests "A" is the result, never a flag: "A POSITIVE".
export const BLOOD_TYPES = new Set(['abo-group', 'rh-type', 'abo-rh']);

const sameX = (a, b) => Math.abs(a - b) <= SAME_X;
const isProse = (text) => (text.match(/\b[a-z]+\b/g) ?? []).length >= 4;
const labelX = (line, re) => line.cells.find((c) => re.test(c.text.trim()))?.x;

/** @param {Line} line @returns {Columns|null} null when the line isn't a column header */
export function readColumns(line) {
  const test = labelX(line, NAME_LABEL);
  const values = line.cells.filter((c) => VALUE_LABEL.test(c.text.trim()));
  const value = values[0]?.x;
  const range = labelX(line, RANGE_LABEL);
  // MyQuest has no range column: each row says "Reference Range: 65-99 mg/dL".
  if (range === undefined && test < value && line.cells.length === 2) return { test, value, valueEnd: values[0].x2, others: [], isUnclear: false, hasUnknown: false };
  if (range === undefined || (test ?? value) === undefined) return null;
  const spans = line.cells.map(({ x, text }, i) => {
    const to = (line.cells[i + 1]?.x ?? Infinity) - LABEL_SLACK;
    const kind = text.trim().match(/^(prev|prior|last|lab$|status$|flag$|units?$)/i)?.[1].toLowerCase();
    // Right-aligned values can start under the label left of theirs, so that column is narrow.
    return i && x < value ? { kind: kind ?? 'other', from: x - WRAP_INDENT, to: Math.min(to, x + WRAP_INDENT) } : { kind, from: x - LABEL_SLACK, to };
  });
  const outOfRange = labelX(line, /^out (of )?range$/i);
  return {
    test, value, range, outOfRange,
    units: spans.find((c) => /^unit/.test(c.kind)), others: spans.filter((c) => c.kind && !/^unit/.test(c.kind)),
    isUnclear: values.length !== 1, hasUnknown: line.cells.some(({ x }, i) => x > value && x < range && x !== outOfRange && !spans[i].kind),
  };
}

/** A table of risk bands or of results by date: its numbers may not be this report's results. */
export function isOtherTable(line) {
  const range = labelX(line, RANGE_LABEL);
  const isDated = line.cells.some((c, i) => i && !(c.x > range) && DATE.test(c.text));
  return isDated && range !== undefined
    || range === undefined && NAME_LABEL.test(line.cells[0].text.trim()) && (isDated || /\brisk\b/i.test(line.text));
}

/** Whether a line next to a header has the dates of two or more result columns. Other dates ("Reported") sit outside them. */
export function isDateLine(line, { test, range }) {
  const dates = line?.cells.filter((c) => BARE_DATE.test(c.text.trim())) ?? [];
  return dates.length >= line?.cells.length - 1 && dates.filter((c) => !(c.x <= test + NAME_SLACK) && c.x < range - LABEL_SLACK).length >= 2;
}

export const withoutPageNumber = (text) => text.replace(/\bp(age|g)\W*\d+|\b\d+ of \d+\b|^\d+ ?\/ ?\d+$/gi, '');

/** x of the name itself: CPL hangs a "! " marker left of the name column. */
const nameStart = ({ x, x2, text }) => x + (x2 - x) * (text.match(/^!\s*/)?.[0].length ?? 0) / text.length;

/** A range cell and the cells it wraps into; a unit may break around its slash, and a number after its decimal point. */
const readRange = (cells) => parseRangeCell(cells.map((c) => c.text.trim()).join(' ')
  .replace(/^(see note|reference range):\s*/i, '').replace(/([a-z]) \//gi, '$1/').replace(/\/ /g, '/').replace(/(\d\.) (?=\d)/g, '$1'));

// "98765-4321" is a zip code.
const hasNumbers = (range) => (range?.low ?? range?.high) !== undefined && !(range.low > range.high);
/** The unit behind a range. "NEGATIVE mg/dL" gives a dipstick's "NEGATIVE" none, but a viral load in words needs it: its logarithm has a code of its own.
 *  @param {{range:Range|null, unit:string}} printed @param {Value|null|undefined} value @param {DictEntry|null|undefined} entry @returns {string} */
export const unitBehind = ({ range, unit }, value, entry) => (value?.kind === 'text' && range && !hasNumbers(range)
  && entry && '' in entry.codes && !hasLogarithm(entry) ? '' : unit);
const isIn = (cell, span) => cell.x >= span?.from && cell.x < span.to;
const isCode = (cell) => /^0\d$/.test(cell.text.trim());
const isNumber = (cell) => /quantity|censored/.test(parseValueCell(cell.text)?.value.kind);
const isKnownUnit = (unit) => UCUM_UNITS.has(unit) || /^\S+\/\S+$/.test(unit);

/** @param {{text:string}} cell @returns {Flag|null} */
export const readFlag = ({ text }) => isFlagToken(text) ?? (/^(high|low|abnormal)$/i.test(text.trim()) ? text.trim()[0].toUpperCase() : null);

/** Whether a cell is a range. Words of up to 3 letters are lab codes. */
function isRange(cell) {
  const { range } = readRange(cell ? [cell] : []);
  return hasNumbers(range) || range?.text.length > 3;
}

function isUnit(cell, cols) {
  const { range, unit } = readRange([cell]);
  // "A/G" is a genotype.
  return isIn(cell, cols.units) || (unit !== '' && !range) || (UNIT.test(cell.text.trim()) && !parseValueCell(cell.text));
}

/** Whether a cell in front of the range could be the value. */
const isPossible = (cell, cols) => isNoResult(cell.text)
  || (/[a-z\d]/i.test(cell.text) && !/:(\s|$)/.test(cell.text) && !CLASS.test(cell.text.trim()) && !readFlag(cell) && !isUnit(cell, cols));

/** Whether a cell could be the rest of a name ("IONIZED", "B12", but not "(1)"). */
const isNamePart = (cell, cols) => /[a-z]{2}|[a-z]\d/i.test(cell.text) && isPossible(cell, cols) && !isNumber(cell);

/** Where ranges start: some headers print the range label right of them. */
const rangesFrom = (cols) => ((cols.outOfRange ?? cols.value) + cols.range) / 2;

/** Whether the value is in its column, the range column has only a unit or "not established", and nothing is printed behind that
 *  but an older result and a lab code. @param {Cell} cell @param {Cell|undefined} rangeCell @param {Line[]} row @param {Columns} cols */
function isInColumns(cell, rangeCell, row, cols) {
  if (!(rangeCell?.x >= cols.range - LABEL_SLACK) || isIn(rangeCell, cols.units)) return false;
  const isValue = !cols.hasUnknown && cell.x >= cols.value - VALUE_SLACK && cell.x <= rangesFrom(cols);
  const isEmpty = readRange([rangeCell]).unit !== '' || NO_RANGE.test(rangeCell.text.trim());
  const isAside = (c) => BARE_DATE.test(c.text.trim())
    || cols.others.some((span) => isIn(c, span) && (span.kind === 'lab' ? /^[A-Z\d]{2,3}$/.test(c.text.trim()) : isNumber(c)));
  return isValue && isEmpty && row.flatMap((l) => l.cells).every((c) => c.x <= rangeCell.x || isAside(c));
}

/** Whether none of the lines since the last result can be the title of a table of goals. Real reports print only two kinds there:
 *  headings with the collection date in its own cell, and notes: whole sentences, indented under the last result.
 *  @param {(Line|null)[]} lines null = a known test or a column header @param {number} x of the last result */
function hasNoTitle(lines, x) {
  const isDated = (l) => l.cells.slice(1).some((c) => /^\s*collected/i.test(c.text) && parseCollected(c.text));
  const isNote = (l) => l?.cells.length === 1 && l.cells[0].x > x + WRAP_INDENT && l.cells[0].x <= x + TITLE_INDENT;
  const isEnd = (l) => /\.\)?\s*$/.test(l.text);
  // A sentence goes on in the next line, without a capital. Only its last lines may be short.
  const isWhole = (l, before, after) => (isEnd(l) || (isNote(after) && !/^\s*[A-Z]/.test(after.text))) && (isProse(l.text) || (isNote(before) && !isEnd(before)));
  return lines.every((l, i) => !l || isDated(l) || (isNote(l) && isWhole(l, lines[i - 1], lines[i + 1])));
}

/** Index of the range among the cells right of a name: in its own column, else the last one behind the first value. */
function rangeIndex(cells, cols) {
  const labelled = cells.findIndex((c) => c.x >= cols.range - LABEL_SLACK);
  if (labelled >= 0) return labelled;
  // "A" is also a result (LDL pattern). A flag printed first has a number after it.
  const first = cells.findIndex((c, i) => !readFlag(c) || (c.text.trim() === 'A' && !/\d/.test(cells[i + 1]?.text ?? '')));
  const isBehind = (c, i) => i > first || c.x > rangesFrom(cols)
    || (cols.value === undefined && !parseValueCell(c.text) && !isNoResult(c.text));
  for (const reads of [(c) => hasNumbers(readRange([c]).range), isRange, (c) => isUnit(c, cols)]) {
    const at = cells.map((c, i) => reads(c) && isBehind(c, i)).lastIndexOf(true);
    if (at >= 0) return at;
  }
  return cells.length;
}

/** The cells about this report's result: none from other columns, none from a date on, and no lab code beside a value. */
function currentCells(cells, cols) {
  const own = cells.filter((c) => !/^final\b/i.test(c.text.trim())
    && !cols.others?.some((span) => isIn(c, span) && (/prev|prior|last|lab/.test(span.kind) || !readFlag(c))));
  const end = own.findIndex((c) => DATE.test(c.text));
  const current = end < 0 ? own : own.slice(0, end);
  const plain = current.filter((c) => !isCode(c));
  return plain.slice(0, rangeIndex(plain, cols)).some((c) => isPossible(c, cols)) ? plain : current;
}

/** The name on a line, and the cells with its result. Words in front of the value belong to the name ("CALCIUM", "IONIZED"). */
function splitLine(line, cols) {
  const cells = currentCells(line.cells.slice(1), cols);
  const before = cells.slice(0, rangeIndex(cells, cols));
  const end = before.findIndex((c) => c.x >= cols.value - VALUE_SLACK || !isNamePart(c, cols));
  const words = end >= 0 && before.slice(end).some((c) => isPossible(c, cols)) ? end : 0;
  return {
    name: [line.cells[0], ...cells.slice(0, words)].map((c) => c.text.trim()).join(' ').replace(/^!\s*/, ''),
    cells: cells.slice(words),
  };
}

/** @param {string} text value cell @returns {{value:Value|null, flag:Flag|null, unit:string}} */
function readValue(text) {
  if (!text || isNoResult(text)) return { value: null, flag: null, unit: '' };
  const parsed = parseValueCell(text);
  if (parsed) return parsed;
  const [, body, last] = text.trim().match(/^(.+)\s+(\S+)$/) ?? [];
  const flag = isFlagToken(last ?? '');
  const printed = flag ? body : text.trim();
  const [, span, unit] = printed.match(SPAN) ?? [];
  return { value: { kind: 'text', text: span ?? printed }, flag, unit: unit ? normalizeUnit(unit) : '' };
}

/** Reads the cells right of a name. hasText = something is printed where the value belongs; hasSign = so is a "<" in a cell of its own;
 *  isPlain = surely a result: a number with a unit or a range; isUnclear = another cell could be the value too, or this one something else.
 *  @param {Cell[]} cells @param {Columns} cols */
function readCells(cells, cols) {
  const end = rangeIndex(cells, cols);
  const before = cells.slice(0, end);
  const possible = before.filter((c) => isPossible(c, cols));
  const printed = possible.filter((c) => parseValueCell(c.text) || isNoResult(c.text));
  // Any other text is a value ("10-20 /HPF") if a range follows, or if it is short and in the value column.
  const isText = ({ text }) => isRange(cells[end]) || (cols.range !== undefined && text.length <= 30 && !/\.\s*$/.test(text));
  // With no header and no range, words behind an "A" are a lab code, a comment or an older result: "A" is the result (blood type).
  const isLetter = cols.range === undefined && end === cells.length && before[0]?.text.trim() === 'A' && !possible.some((c) => /\d/.test(c.text));
  const cell = isLetter ? before[0] : possible.length ? printed.find(isNumber) ?? printed[0] ?? possible.find(isText)
    : before.find((c) => /^(A|high|low|abnormal)$/i.test(c.text.trim()));

  let { value, flag, unit } = readValue(cell?.text ?? '');
  if (value) {
    flag ??= before.filter((c) => c !== cell).map(readFlag).find(Boolean) ?? null;
    if (!flag && cell.x >= cols.outOfRange - LABEL_SLACK) flag = 'A';
  }
  unit ||= normalizeUnit(cells.find((c, i) => i !== end && isUnit(c, cols))?.text ?? '');
  const beside = readRange(cells.slice(end, end + 1));
  // Behind the value, words with no range after them are a comment.
  const isOther = (c) => c !== cell && (end < cells.length || c.x < cell.x || /\d/.test(c.text));
  return {
    cell, value, flag, unit, rangeCell: cells[end], hasText: possible.length > 0, hasSign: before.some((c) => /^[<>≤≥]=?$/.test(c.text.trim())),
    isUnclear: Boolean(cell) && (possible.some(isOther) || isCode(cell) || (!possible.includes(cell) && (cols.range === undefined || hasNumbers(beside.range)))
      || (cell.x < cols.value - VALUE_SLACK && !sameX(cell.x2, cols.valueEnd) && isNamePart(cell, cols))),
    // "<20 ng/mL  Deficiency" is a line of a comment table.
    isPlain: Boolean(value) && value.kind !== 'text'
      && (hasNumbers(beside.range) || (isKnownUnit(unit) && (value.kind === 'quantity' || !beside.range))),
  };
}

/** Whether a line is part of a comment, not a panel name. */
const isSentence = (text) => /[.;]\)?\s*$/.test(text)
  || (isProse(text) && (/^[a-z]/.test(text) || SENTENCE.test(text)));

/** Whether a row that may be a page header is surely a result. @param {Row} row */
export const isSureResult = ({ entry, value, unit, range, issues }) => entry !== null || issues.includes('not-read')
  || hasNumbers(range) || isKnownUnit(unit) || RESULT_WORD.test(value?.text.replace(/^(A|B|AB|O)\s+/, ''));

/** The cells of a line. Some PDFs print it as one text, with spaces for columns. @param {Line} line @returns {Cell[]} */
const splitCells = (line) => line.cells.flatMap((c) => c.text.trim().split(/\s{2,}/).map((text) => ({ ...c, text })));

/** Whether a line says what several results mean together: "Past infection  Negative  Positive", or with the meaning last. */
function isMeaning(line) {
  const texts = splitCells(line).map((c) => c.text);
  const isWord = (text) => RESULT_WORD.test(text);
  return (STATE.test(texts[0]) && texts.slice(1).filter(isWord).length >= 2)
    || (STATE.test(texts.at(-1)) && isWord(texts[0]) && isWord(texts[1]));
}

/** Finds a value on a line without a row: one with a range or a unit beside it, in any order, or one in the value column.
 *  @param {Line} line @param {{cols:Columns, isTable?:boolean, isBelow?:boolean}} skipped @returns {{name:string, hasLimit:boolean, isBand:boolean}|null}
 *  isBelow = it starts where the values of the line above or below do; name = what is printed in front, '' if nothing is; hasLimit = a range is beside it;
 *  isBand = it is a line of a comment table, unless the name is a test's */
function findValue(line, { cols, isTable, isBelow }) {
  if (isSentence(line.text.replace(RESULT_WORDS, ''))) return null;
  const [first, ...rest] = splitCells(line);
  const cells = [first, ...currentCells(rest, cols)];
  const isLimit = (c) => hasNumbers(readRange([c]).range) || isTiterBound(c.text);
  const isWord = (c) => RESULT_WORD.test(parseValueCell(c.text)?.value.text ?? c.text);
  const isBeside = (at, test) => cells.some((c, i) => i && i !== at && test(c));
  const hasUnit = (at) => isKnownUnit(parseValueCell(cells[at].text)?.unit) || isBeside(at, (c) => isUnit(c, cols));
  const isInColumn = (c) => c.x >= cols.value - VALUE_SLACK && c.x <= rangesFrom(cols);
  const canBe = (c) => isPossible(c, cols) && !BARE_DATE.test(c.text);
  const isResult = (c, i) => canBe(c) && (isWord(c) || /\d/.test(parseValueCell(c.text)?.value.text)
    ? isBeside(i, (o) => isLimit(o) || isWord(o)) || (!isWord(c) && hasUnit(i)) || (!isLimit(c) && (isInColumn(c) || (isTable && isNumber(c))))
    // Any other text needs a range or a unit, or the same text as its range: "COLOR  YELLOW  YELLOW".
    : i > 0 && !isLimit(c) && (((isInColumn(c) || /\d/.test(c.text)) && (isBeside(i, isLimit) || hasUnit(i)))
      || (/[a-z]{3}/i.test(c.text) && c.text.toLowerCase() === cells[i + 1]?.text.toLowerCase())));
  // Or a result in words as its range: "ATYPICAL  NEGATIVE". "ABNORMAL" alone is also a flag.
  const hasWordRange = (c, i) => (canBe(c) || isWord(c)) && (i > 0 || isBelow || isInColumn(c)) && cells.slice(i + 1).some(isWord);
  let at = cells.findIndex(isResult);
  if (at < 0) at = cells.findIndex(hasWordRange);
  if (at < 0) return null;
  const nameEnd = readFlag(first) ? 0 : cells.findIndex((c, i) => i === at || (i && (isLimit(c) || readFlag(c) || isUnit(c, cols))));
  const name = cells.slice(0, nameEnd).map((c) => c.text).join(' ').replace(/^!\s*/, '');
  const hasLimit = isBeside(at, isLimit);
  // "PREGNANCY SCREEN  POSITIVE  NEGATIVE" is a result and its range.
  let isBand = BAND.test(name) && (isLimit(cells[at]) || !(hasLimit || hasUnit(at) || isBeside(at, isWord)));
  if (!name) isBand = (!hasLimit && isLimit(cells[at])) || ((hasLimit || !isWord(cells[at])) && BAND.test(cells[at].text));
  // Only results have a flag: "[A]  POSITIVE  <0.90".
  const isFlagged = cells.slice(nameEnd).some((c) => isFlagToken(c.text) ?? parseValueCell(c.text)?.flag);
  return { name, hasLimit, isBand: isBand && !isFlagged };
}

/** @param {Line[]} lines @param {{match:(name:string, context?:string)=>DictEntry|null}} dict
 *  @param {{copy?:number, collected?:string|null}} [options] collected = the report's date, by default the first one in the lines
 *  @returns {Row[]} */
export function findResults(lines, dict, { copy = 0, collected: reportDate = lines.map((l) => parseCollected(l.text)).find(Boolean) } = {}) {
  /** @type {Row[]} */
  const rows = [];
  /** @type {Columns} */
  let cols = {};
  /** @type {Heading|null} */
  let heading = null;
  let lastMatchX;
  let nameSlack = NAME_SLACK;
  let inOtherTable = false;
  /** Number of headings since a line that names urine and has no result. Headings with no test between them count as one. */
  let sinceUrine = Infinity;
  /** The date above the last line that names urine. @type {string|null} */
  let urineDate = null;
  let isCounted = false;
  /** Page of the last test. Unrecognized rows don't count as tests here: they may be lines of a page header. */
  let testPage;
  /** The last collection date printed so far. */
  let lastDate = null;
  /** Whether the report's date came back at the top of a page: its header may stand inside a panel from another day. */
  let isBack = false;
  const isReportDate = (date) => !date || isSameDate(date, reportDate);
  /** Lines since the last certain result with a numeric range, for hasNoTitle. A report's first lines, above its column header, don't count. @type {(Line|null)[]} */
  let sinceResult = [];
  /** @type {Skipped[]} */
  const skipped = [];
  /** The row of each line that gave one. @type {Map<Line, Row>} */
  const rowOf = new Map();
  /** Rows with nothing but a name and a range. @type {Set<Row>} */
  const blank = new Set();
  /** Lines that name a test without giving its result, with the line indented under it if it may be a title. @type {Map<Line, Line|undefined>} */
  const named = new Map();
  /** "creatinine" and "cystatin", as the headings and tests of a panel name them. The last one says what the next eGFR is from. @type {string[]} */
  let signs = [];
  /** Whether another panel may have started since the last sign. */
  let isNewPanel = false;

  /** Whether the last title or row is a culture's, or stands below one without being another test. */
  let inCulture = false;

  const addRow = (row) => rows.push({
    id: `${copy}:${rows.length}`, value: null, unit: '', range: null, flag: null, collected: null, copy,
    issues: [], origin: 'parser', confirmed: false, excluded: false, ...row,
  });
  const read = (line) => readCells(splitLine(line, cols).cells, cols);
  /** The date of a result at this place. null = the report's. */
  const currentDate = () => {
    const own = heading?.collected ?? null;
    return (own && isSameDate(own, lastDate)) || isReportDate(lastDate) ? own : lastDate;
  };
  const hasValue = (line) => read(line).cell !== undefined;
  /** Whether line i is also on another page. It may be a page header, so it settles nothing, whatever panel it names. */
  const isRepeated = (i) => lines.some((l) => l.page !== lines[i].page && withoutPageNumber(l.text) === withoutPageNumber(lines[i].text));

  /** Adds the signs in a heading or a test's name. isTitle = it may start another panel. */
  function readSigns(text, isTitle = false) {
    const found = (!URINE.test(text) && text.toLowerCase().match(/creatinine|cystatin/g)) || [];
    // A bare name may be repeated inside its panel, so it only starts another one after an eGFR.
    const last = rows.findLast((r) => /^(egfr.*|creatinine|cystatin-c)$/.test(r.entry?.id));
    isNewPanel ||= isTitle && (!/^(creatinine|cystatin c)$/i.test(text.trim()) || /^egfr/.test(last?.entry.id));
    if (!found.length) return;
    signs = isNewPanel ? found : [...signs, ...found];
    isNewPanel = false;
  }

  /** The test that line i names, if the line has no result. */
  function loneTest(i) {
    const { name, cells } = lines[i] ? splitLine(lines[i], cols) : {};
    return name && !cells.length ? dict.match(name, heading?.text) : null;
  }

  /** Whether line i names a test of its own, and isn't the rest of the name above, as "(CYSTATIN C)" is:
   *  it has a date, its result is on the next line, or it is a title and one of the next two tests is the same. */
  function isOwnTest(i) {
    const entry = loneTest(i);
    if (!entry || /^\s*\(/.test(lines[i].text)) return false;
    const next = lines.slice(i + 1, i + 10).map((l) => dict.match(splitLine(l, cols).name, heading?.text)).filter(Boolean);
    return Boolean(parseCollected(lines[i].text) || valuesBelow(i + 1, nameStart(lines[i].cells[0]), entry)) || next.slice(0, 2).includes(entry);
  }

  /** Whether a plain "eGFR" may be from the other one than the last sign. @param {number} end index of the line after it */
  function isMixed(end) {
    const nearest = signs.at(-1);
    const isOther = loneTest(end)?.id === (nearest === 'cystatin' ? 'creatinine' : 'cystatin-c');
    return new Set(signs).size > 1 || (isNewPanel && nearest === 'cystatin') || (isOther && !(nearest && isOwnTest(end)));
  }

  /** The longest name in the dictionary that starts at line i. It may wrap above or below its value. */
  function readName(i) {
    const x = nameStart(lines[i].cells[0]);
    const join = (n) => {
      const part = lines.slice(i, i + n);
      if (part.length < n || part.some((l) => Math.abs(nameStart(l.cells[0]) - x) > WRAP_INDENT)) return null;
      const split = part.map((l) => splitLine(l, cols));
      const at = Math.max(0, part.findIndex(hasValue));
      if (split.slice(0, at).some((l) => l.cells.length) || part.slice(at + 1).some(hasValue)) return null;
      const name = split.map((l) => l.name).join(' ');
      return {
        name, entry: (n === 1 ? UNFINISHED : TWO_TESTS).test(name) ? null : dict.match(name, heading?.text),
        cells: split[at].cells, below: split.slice(at + 1).flatMap((l) => l.cells), used: n,
      };
    };
    const long = [3, 2].map(join);
    const one = join(1);
    // The title "CYSTATIN C" below an "eGFR" is not the rest of its name.
    if (one.entry && one.cells.length && isOwnTest(i + 1)) return one;
    return long.find((l) => l?.entry) ?? (UNFINISHED.test(one.name) && one.cells.length && long[1] || one);
  }

  /** The next result, if it is indented under the name at line i: then that name is a title. @returns {Line|undefined} */
  function resultUnder(i, x) {
    const next = lines.slice(i + 1).find((l) => hasValue(l) || nameStart(l.cells[0]) <= x + SAME_X);
    const nextX = next && nameStart(next.cells[0]);
    return nextX > x + SAME_X && nextX <= x + TITLE_INDENT ? next : undefined;
  }

  /** The cells of line i, if they are the result of the name above it. */
  function valuesBelow(i, x, entry) {
    const line = lines[i];
    if (line?.page !== lines[i - 1].page || line.cells[0].x <= x + BELOW_INDENT || line.cells[0].x < cols.value - VALUE_SLACK) return null;
    const cells = currentCells(line.cells, cols);
    const { cell, value, rangeCell, isUnclear, isPlain } = readCells(cells, cols);
    // A word needs its range, and must not be another test's name.
    const isWord = entry && value?.kind === 'text' && isRange(rangeCell) && !dict.match(cell.text);
    return !isUnclear && (isPlain || isWord || (entry && cell && !value)) ? cells : null;
  }

  /** Adds the result that starts at line i. Returns the number of lines it took, 0 if there is none. */
  function readRow(i, x) {
    let { name, entry, cells, below, used } = readName(i);
    const nameX = lastMatchX ?? cols.test;
    const isAtNames = x <= nameX + nameSlack;
    // Comments name tests too. Right of the name column, a result needs a heading: near it, or in line with its first test.
    const isUnderHeading = x <= heading?.titleX + TITLE_INDENT || sameX(x, heading?.rowX);
    if (entry && lastMatchX !== undefined && !isAtNames && !isUnderHeading) {
      if (cells.length) named.set(lines[i]);
      return used;
    }
    const isAlone = !cells.length && !below.length;
    const values = isAlone && valuesBelow(i + used, x, entry);
    // "ABO GROUP AND RH TYPE" is a test of its own, and the heading of those two.
    const next = lines[i + used];
    if (entry?.id === 'abo-rh' && isAlone && next && BLOOD_TYPES.has(dict.match(splitLine(next, cols).name)?.id)) return 0;
    const isSign = /^(creatinine|cystatin-c)$/.test(entry?.id);
    const isOwnTitle = isSign && isAlone && !values && isOwnTest(i);
    const under = entry && isAlone ? resultUnder(i, x) : undefined;
    if (isSign) readSigns(name, isOwnTitle || Boolean(under));
    // "CYSTATIN C" is the heading of its eGFR too. Any other name may be repeated inside a panel, whose heading must stay.
    if (entry && isAlone && (under || (!values && (URINE.test(name) || (isOwnTitle && entry.id === 'cystatin-c'))))) {
      named.set(lines[i], under);
      return 0;
    }
    if (values) {
      cells = values;
      used++;
    }
    let { cell, value, flag, unit, rangeCell, hasText, hasSign, isUnclear, isPlain } = readCells(cells, cols);
    // An unknown test whose cell is a letter and a word may be a blood type too.
    if (value && (entry ? BLOOD_TYPES.has(entry.id) : /^A\s+\D+$/.test(cell.text.trim()))) [value, flag] = [{ kind: 'text', text: cell.text.trim() }, null];
    if (!entry && !(nameX === undefined ? isPlain : cell && (isAtNames || (isUnderHeading && isRange(rangeCell))))) return 0;
    // Below an eGFR that names its source, a plain one may be from the other.
    if (!entry || /^egfr.*creatinine/i.test(name)) readSigns(name);

    const inRange = (c) => c.x >= rangeCell?.x - LABEL_SLACK;
    const rangeCells = rangeCell ? [rangeCell, ...below.filter(inRange)] : [];
    let range = readRange(rangeCells);
    const after = lines[i + used];
    const isRest = after?.page === lines[i].page && after.cells.every(inRange);
    const longer = readRange(isRest ? [...rangeCells, ...currentCells(after.cells, cols)] : []);
    if ((longer.range || longer.unit) && (!longer.unit || UCUM_UNITS.has(longer.unit))) {
      range = longer;
      used++;
    }
    unit ||= unitBehind(range, value, entry);
    // "RANDOM URINE" below a test may be the rest of its name, or the next heading.
    const first = splitLine(lines[i], cols).name;
    const isUrineBelow = !UNFINISHED.test(first)
      && lines.slice(i + 1, i + used + 1).some((l) => /\burine\b/i.test(l.text) && !parseCollected(l.text) && !read(l).value);
    // "IONIZED, WB" below "CALCIUM" may be the rest of its name, even if the whole of it is unknown: "CALCIUM, IONIZED" is another test.
    // So may a word such as "CORRECTED" ("CORRECTED FOR ALBUMIN"), whose test the dictionary may not have. A title isn't, and an eGFR's own rules say what is from what.
    const lineBelow = lines[i + used];
    const isBelow = lineBelow?.page === lines[i].page && Math.abs(nameStart(lineBelow.cells[0]) - x) <= WRAP_INDENT && !hasValue(lineBelow);
    const rest = isBelow && !/^egfr/.test(entry?.id) && !isOwnTest(i + used) ? splitLine(lineBelow, cols).name.split(/\s+/) : [];
    const isNameBelow = rest.some((_, n) => ![null, entry].includes(dict.match(`${name} ${rest.slice(0, n + 1).join(' ')}`, heading?.text)))
      || (Boolean(entry) && /^\(?(corrected|adjusted|ionized|free|bioavailable|direct|indirect|wb|rbc)\)?[,.]?$/i.test(rest[0] ?? ''));
    const isPlainEgfr = /^egfr/.test(entry?.id) && !/creatinine|cystatin/i.test(name);
    if (isPlainEgfr) entry = dict.match(name, signs.at(-1));
    // "CYSTATIN C" below an "eGFR", without a comma or brackets, may be the rest of its name or a title.
    const isMaybeTitle = /^egfr$/i.test(first) && /^egfr cystatin/i.test(name) && signs.at(-1) === 'creatinine';
    if (isMaybeTitle) readSigns(name);
    const isEgfrUnclear = isMaybeTitle || (isPlainEgfr && isMixed(i + used));
    // A heading that names urine may be a note, unless it is dated and the test is indented under it.
    const isUrinePanel = parseCollected(heading?.text.match(/\burin.*/is)?.[0] ?? '') && x > heading.x + SAME_X;
    const isLookAlike = entry && !/^egfr/.test(entry.id) && !isUrinePanel && (sinceUrine < 2 || isUrineBelow)
      && [dict.match(first), dict.match(name, 'URINE')].some((other) => other && other !== entry && Object.hasOwn(other.codes, unit));
    const isResult = hasNumbers(range.range) || isTiterBound(range.range?.text) || (entry && value?.kind === 'censored' && isAtNames
      && isInColumns(cell, rangeCell, lines.slice(i, i + used), cols) && hasNoTitle(sinceResult, lastMatchX));
    const isGoal = (value?.kind === 'censored' || SPAN.test(value?.text) || isTiterBound(value?.text)) && !isResult;
    // "A POSITIVE" may be a flagged result or a blood type. In front of a number, "A" is a flag.
    const isMaybeType = flag && /^A\s+\D+$/.test(cell.text.trim());
    // "Deficiency  <20 ng/mL" below a name is a line of a comment table, and so is a genotype or titer with words: "2/3  Lower risk".
    const isBand = values && value?.kind === 'text'
      && (hasNumbers(range.range) || (/[:/]|^[acgt]{2}$/i.test(value.text) && !isTiterBound(range.range?.text)));
    // "O" without "POSITIVE" is half of the result.
    const isHalf = entry?.id === 'abo-rh' && !/pos|neg|[+-]/i.test(value?.text);
    const needsCheck = value && (isUnclear || hasSign || cols.isUnclear || isGoal || isMaybeType || isBand || isHalf || isEgfrUnclear || isLookAlike || isNameBelow);
    const isText = entry && value?.kind === 'text' && !BLOOD_TYPES.has(entry.id);
    // "HEMOLYZED" is no result of a test that gives numbers, but "NEGATIVE" is, and so is "MANY /HPF" in urine.
    const words = isText && value.text.match(/^([a-z][a-z\s-]*?)(\s+\/\S+)?$/i)?.[1];
    const isUrine = URINE.test(entry?.name);
    const isAmount = isUrine && AMOUNT.test(words);
    // Urine pH and specific gravity are numbers, never amounts.
    const isUsual = words && '' in entry.codes && (isAmount ? !/^urine-(ph|specific-gravity)$/.test(entry.id) : !hasNumbers(range.range));
    const isOtherWord = words && !needsCheck && !RESULT_WORD.test(words) && !isUsual;
    // "31.O" is no value. Other text is one if words are normal for the test: "AMBER/HAZY", "+1" in urine, LDL pattern "A/B".
    const isPlus = isUrine && /^(\++\d?|\+\/-)$/.test(value?.text);
    const isPattern = entry?.id === 'ldl-pattern' && /^a\/b$/i.test(value?.text);
    const isGarbled = isText && !words && !parseValueCell(cell.text) && !SPAN.test(value.text)
      && (hasNumbers(range.range) || !(range.range || '' in entry.codes) || !(isPlus || isPattern || /[a-z]{3}/i.test(value.text)) || /\.\s*$/.test(value.text));
    const isNoValue = entry && value?.kind === 'text' && isRemark(value.text, entry);
    const isUnread = isNoValue || isOtherWord || isGarbled || (!value && (!cell || isUnclear));
    if (isUnread) [value, flag] = [null, null];
    const own = heading?.collected ?? null;
    // A heading's date that doesn't exist leaves the row with the report's.
    const isDateUnclear = value && (isBack || (own ? !isSameDate(own, lastDate) : !isReportDate(lastDate) || hasCollected(heading?.text ?? '')));
    addRow({
      name, entry, value, unit, range: range.range, flag, collected: currentDate(),
      rawText: lines.slice(i, i + used + (isNameBelow ? 1 : 0)).map((l) => l.text).join('\n'),
      issues: isUnread ? ['not-read'] : needsCheck || isDateUnclear ? ['unclear-layout'] : [],
    });
    if (!hasText && isUnread) blank.add(rows.at(-1));
    if (entry) {
      testPage = lines[i].page;
      isCounted = false;
    }
    if (value && needsCheck) return used;
    if (entry) {
      lastMatchX = x;
      nameSlack = x > lines[i].cells[0].x ? MARKED_SLACK : NAME_SLACK;
    }
    if (heading) {
      heading.titleX = undefined;
      if (x > heading.x + SAME_X) heading.rowX = x;
    }
    return used;
  }

  /** Makes line i a heading, or adds it to the one it belongs to: a second line, or a line among its tests. */
  function readHeading(i, x, collected) {
    const { text } = lines[i];
    const wraps = heading?.end === i - 1
      && (x > heading.x + SAME_X ? x <= heading.x + (heading.isCulture ? TITLE_INDENT : WRAP_INDENT) : heading.collected && sameX(x, heading.x) && !PANEL.test(text));
    if (!collected && (wraps || sameX(x, heading?.rowX))) {
      heading.text += `\n${text}`;
      readSigns(text);
      const joined = parseCollected(heading.text);
      if (joined && joined !== heading.collected) lastDate = heading.collected = joined;
      heading.end = i;
      heading.titleX = x;
    } else {
      // Any other line may be a note among urine tests, or part of a page header. Those have dates too.
      if (!isRepeated(i)) {
        // In a urine panel, each test can have its own title. One with another date is from another sample.
        const isUrineTitle = named.has(lines[i]) && (!collected || isDatedLike(collected, urineDate ?? collected))
          && dict.match(text.replace(/\s*\bcollect.*$/i, ''), 'URINE');
        if (PANEL.test(text) || (collected && !isUrineTitle && lines[i].page === testPage)) sinceUrine = Infinity;
        else if (!isCounted && !isUrineTitle) sinceUrine++;
        isCounted = true;
      }
      // Lines right below each other are one heading: a title and its dates.
      readSigns(text, PANEL.test(text) || heading?.end !== i - 1);
      const isGerm = inCulture && !collected && !PANEL.test(text) && !DRUG_TITLE.test(text) && !dict.match(text);
      inCulture = isGerm || CULTURE.test(text);
      heading = { x, text: isGerm ? `${text}\nCULTURE` : text, collected, end: i, titleX: x, isGerm };
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (CLASS.test(line.text.trim()) && rows.at(-1)?.unit === 'kU/L') continue;
    // MyQuest's key to its symbols.
    if (/^priority out of range\b/i.test(line.text)) continue;
    const collected = parseCollected(line.text);
    if (collected) {
      isBack ||= line.page !== testPage && isReportDate(collected) && !isReportDate(lastDate);
      if (PANEL.test(line.text) && !isRepeated(i)) isBack = false;
      lastDate = collected;
    }
    const columns = isOtherTable(line) ? null : readColumns(line);
    // Below a full header, one without a range column is the top of a table in a comment, unless it is Instalab's. MyQuest's are in a copy of their own.
    if (columns && columns.range === undefined && cols.range !== undefined && !/^biomarker$/i.test(line.cells[0].text.trim())) {
      sinceResult.push(line);
      continue;
    }
    if (columns) {
      // Another table layout has its own name column.
      if (!sameX(columns.value, cols.value)) lastMatchX = undefined;
      sinceResult = cols.range === undefined && !rows.some((r) => r.entry) ? [] : [...sinceResult, null];
      cols = columns;
      cols.isUnclear ||= isDateLine(lines[i - 1], cols) || isDateLine(lines[i + 1], cols);
      inOtherTable = false;
      continue;
    }
    inOtherTable ||= isOtherTable(line);
    if (inOtherTable) {
      if (!isOtherTable(line)) skipped.push({ i, cols: {}, collected: currentDate(), isTable: true });
      sinceResult.push(line);
      continue;
    }

    const { text } = line.cells[0];
    const x = nameStart(line.cells[0]);
    const isLabel = /:\s*$/.test(text);
    const { hasText } = read(line);
    const isSubheading = /^m[ai]croscopic/i.test(text) && URINE.test(heading?.text);
    const isNote = isSubheading || (isLabel ? !URINE.test(text) : !collected && isSentence(text));

    // Standalone tests sit at the heading's own x, left of the panel's tests and of the lines of a culture.
    if (((heading?.rowX !== undefined || heading?.isCulture) && x <= heading.x + SAME_X && !isNote) || (heading?.isGerm && x < heading.x - SAME_X)) {
      heading = null;
      isNewPanel = true;
    }
    if (x > heading?.x + SAME_X && CULTURE_LINE.test(line.text)) heading.isCulture = true;

    const last = rows.at(-1);
    const isDated = collected && !hasText;
    if (isDated) named.set(line, resultUnder(i, x));
    const used = isLabel || isDated ? 0 : readRow(i, x);
    const row = rows.at(-1) === last ? null : rows.at(-1);
    if (row) inCulture = !row.entry && (inCulture || CULTURE.test(row.name));
    for (let n = i; n < i + (used || 1); n++) {
      if (row) rowOf.set(lines[n], row);
      else skipped.push({ i: n, cols, context: heading?.text, collected: currentDate() });
    }
    if (used) i += used - 1;
    else if (last && x > (lastMatchX ?? cols.test + NAME_SLACK) + SAME_X) {
      const printed = line.text.match(/Reference range:?\s*(.+)$/i);
      if (printed && !hasNumbers(last.range)) last.range = parseRangeCell(printed[1]).range ?? last.range;
    } else if (!isNote && (!hasText || cols.value === undefined)) readHeading(i, x, collected);
    // One word beside an unknown name may be a status ("Corrected"), so the line may still be a heading.
    const { entry, value, range, issues } = row ?? {};
    if (value && entry && hasNumbers(range) && !issues.length) sinceResult = [];
    else sinceResult.push(entry ? null : line);
    if (URINE.test(line.text) && !(value && (range || !/^((a\s+)?[a-z]+|0\d)$/i.test(value.text)))) {
      sinceUrine = 0;
      urineDate = lastDate;
      isCounted = false;
    }
  }

  /** Lists what may be a result on the lines without a row, so the member knows it wasn't read: a test that is named there,
   *  or any name with a value. Reference tables and summaries repeat tests, so one that has a value isn't listed again. */
  function addMissed() {
    const taken = new Set();
    const clean = (text) => text.trim().replace(/^!\s*/, '');
    const isName = (text) => /[a-z]{2}/i.test(text) && !/:(\s|$)/.test(text) && !DATE.test(text)
      && !isSentence(text) && !hasNumbers(parseRangeCell(text).range);
    const isSame = (a, b) => normalizeName(a) === normalizeName(b);

    skipped.forEach((skip, n) => {
      const line = lines[skip.i];
      if (taken.has(line) || rowOf.has(line)) return;
      const add = (name, entry, part) => {
        const id = (entry ?? dict.match(name))?.id;
        const rawText = part.map((l) => l.text).join('\n');
        // An unknown name can be in two panels, with two results.
        const isListed = rows.some((r) => (r.value || r.issues.length) && !blank.has(r)
          && (id ? r.entry?.id === id : isSame(r.name, name) && r.rawText === rawText));
        if (isListed) return;
        addRow({ name, entry, collected: skip.collected, rawText, issues: ['not-read'] });
        for (const l of part) rowOf.set(l, rows.at(-1));
      };
      const around = [lines[skip.i - 1], lines[skip.i + 1]].filter((l) => l?.page === line.page);
      const isBelow = around.some((l) => line.cells[0].x > nameStart(l.cells[0]) + VALUE_INDENT);
      let found = findValue(line, { ...skip, isBelow });
      // A page header can have a number below a column label.
      if (found && isRepeated(skip.i)) found = findValue(line, { cols: {}, isBelow });

      const x = nameStart(line.cells[0]);
      // The numbers may sit on lines of their own between the lines of a name.
      const near = skipped.slice(n, n + 5).filter((s) => s.i < skip.i + 5).map((s) => lines[s.i]);
      const part = near.filter((l) => Math.abs(nameStart(l.cells[0]) - x) <= WRAP_INDENT).slice(0, 3);
      for (; part.length; part.pop()) {
        const name = clean([found?.name || line.cells[0].text, ...part.slice(1).map((l) => l.cells[0].text)].map((t) => t.trim()).join(' '));
        const entry = (part.length === 1 ? UNFINISHED : TWO_TESTS).test(name) ? null : dict.match(name, skip.context);
        if (!entry) continue;
        for (const l of near.slice(0, near.indexOf(part.at(-1)) + 1)) taken.add(l);
        const under = rowOf.get(named.get(line));
        const isTitle = under?.value && (!under.issues.length || isSame(under.name, name));
        const isMissing = (skip.isTable || named.has(line)) && !isTitle && !rows.some((r) => r.entry?.id === entry.id);
        if (found || isMissing) add(name, entry, part);
        return;
      }
      // One such line alone may be a result.
      if (!found || (isMeaning(line) && around.some(isMeaning))) return;
      if (found.name) {
        if (!found.isBand && isName(found.name)) add(found.name, null, [line]);
        return;
      }
      // A value with nothing in front of it belongs to the name above or below.
      // Several in a row are a comment table.
      if (around.some((l) => /\S\s{2,}\S/.test(l.text) && !/[a-z]{2}/i.test(l.cells[0].text) && !DATE.test(l.text))) return;
      const owners = around.filter((l) => skipped.some((s) => lines[s.i] === l) && isName(l.cells[0].text) && !isProse(l.text))
        .map((l) => ({ l, name: clean(l.cells[0].text), entry: dict.match(clean(l.cells[0].text), skip.context) }));
      const known = owners.find(({ entry }) => entry && !rows.some((r) => r.value && r.entry?.id === entry.id));
      if (found.isBand && !known) return;
      const owner = known ?? owners[0];
      // An unknown name right above goes before a row without a value.
      const isAbove = owner && owner.l === lines[skip.i - 1] && !(owner.entry ?? dict.match(owner.name));
      // The name may have its row already, without this line.
      const row = known || isAbove ? rowOf.get(owner.l) : around.map((l) => rowOf.get(l)).find((r) => r && !r.value);
      if (row) {
        row.issues = ['not-read'];
        row.rawText += `\n${line.text}`;
        blank.delete(row);
      } else if (owner) {
        add(owner.name, owner.entry, [owner.l, line]);
      } else if (found.hasLimit) add(line.text, null, [line]);
    });
  }

  addMissed();
  // A test's name without a result is a title or a mention if the test has another row.
  const bestRow = ({ entry }) => rows.find((r) => r.entry === entry && !blank.has(r)) ?? rows.find((r) => r.entry === entry);
  return rows.filter((r) => !blank.has(r) || r === bestRow(r));
}
