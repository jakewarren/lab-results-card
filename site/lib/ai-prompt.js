import { isUnread } from './review-state.js';

/** @typedef {import('./results.js').Row} Row */

/** The result in both examples, which come back when the whole chat is pasted. */
export const EXAMPLE = { test: 'name from the list of tests', value: '6.1', unit: '%', range: '5.0-9.0' };
const example = Object.entries(EXAMPLE).map(([field, text]) => `"${field}": "${text}"`).join(', ');

const SHARED_RULES = [
  '"test" is the name in the list of tests that means exactly the same measurement, copied letter for letter. Use null if there is none or you aren\'t sure. Blood, red blood cells and urine are different measurements. So are free and total, and a percentage and a count.',
  '"value", "unit", "range" and "flag" are text in quotes, copied exactly as printed, with signs such as <. Don\'t convert, round, calculate or correct anything. Use null for what isn\'t printed.',
  '"flag" is a mark that the result is out of range, such as H or L. Not a lab\'s code.',
];

/** @param {string[]} rules @returns {string} */
const bullets = (rules) => rules.map((r) => `- ${r}`).join('\n');

/** @param {string} intro @param {string} example @param {string[]} rules @param {import('./dictionary.js').DictEntry[]} entries @param {string} end @returns {string} */
const prompt = (intro, example, rules, entries, end) =>
  [`${intro}\n${example}`, bullets(rules), `TESTS:\n${entries.map((e) => e.name).join('\n')}`, end].join('\n\n');

/** The text for the lines the page couldn't read or recognize.
 *  @param {Row[]} rows all rows of the review @param {{entries:import('./dictionary.js').DictEntry[]}} dict @returns {string} */
export function linesPrompt(rows, dict) {
  const lines = rows.filter(isUnread).map((r) => `[${r.id}] ${r.rawText}`).join('\n');
  return prompt(
    'The lines at the end are from a lab report. A program couldn\'t read them or doesn\'t know the test. Tell me what they say.\n\nAnswer with only a JSON list in a code block, with one object for each label in square brackets:',
    `[{"row": "0:1", ${example}, "flag": null}]`,
    ['"row" is the label in square brackets at the start of each line, such as 0:1, without the brackets. Not the test\'s name.', ...SHARED_RULES, 'Leave out a label whose lines show no result.'],
    dict.entries,
    `LINES:\n${lines}`,
  );
}

/** The text for a whole report. @param {string} pdfText empty for a scan, which is attached instead @param {{entries:import('./dictionary.js').DictEntry[]}} dict @returns {string} */
export function reportPrompt(pdfText, dict) {
  return prompt(
    `Read every result in the lab report ${pdfText ? 'at the end' : 'attached to this message'}.\n\nAnswer with only a JSON list in a code block, with one object for each result:`,
    `[{"name": "name as printed", ${example}, "flag": null, "collected": "01/31/2026 08:10"}]`,
    [
      '"name" is the test\'s name, copied exactly and in full as printed.',
      ...SHARED_RULES,
      '"collected" is when the sample was taken, as MM/DD/YYYY HH:MM, or without the time if none is printed. Use null if no date is printed.',
      'List every result once, in the order of the report. Don\'t stop early. Leave out earlier results that are printed for comparison, and tests without a result.',
    ],
    dict.entries,
    pdfText ? `REPORT:\n${pdfText}` : '',
  ).trimEnd();
}
