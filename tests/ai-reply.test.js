import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillRows, isPrinted, isSameTest, parseReply, reportRows } from '../site/lib/ai-reply.js';
import { linesPrompt, reportPrompt } from '../site/lib/ai-prompt.js';
import { runChecks } from '../site/lib/checks.js';
import { readReport } from '../site/lib/report.js';
import { addRow, confirmRow, editRow, excludeRow, statusOf } from '../site/lib/review-state.js';
import { loadDict } from './helpers.js';

const dict = await loadDict();
const entryOf = (id) => dict.entries.find((e) => e.id === id);

const HEADER = [[[40, 'Patient: DOE, JANE'], [300, 'DOB: 02/03/1985']], [[40, 'Collected: 01/20/2026']], [[40, 'Test'], [200, 'Result'], [330, 'Reference Range']]];
const toCells = (line) => (typeof line === 'string' ? line.split('  ').map((str, i) => [[40, 200, 330][i], str]) : line);
/** Each page is a copy of the report. A line is "NAME  value  range" or its cells. */
const itemsOf = (...pages) => pages.flatMap((lines, p) => [...HEADER, ...lines.map(toCells), [[40, 'Page 1 of 1']]]
  .flatMap((cells, i) => cells.map(([x, str]) => ({ page: p + 1, x, y: 100 + 12 * i, w: 5 * str.length, h: 8, str }))));
const review = (items) => {
  const report = readReport(items, dict);
  return { report, rows: runChecks(report) };
};
const read = (...lines) => review(itemsOf(lines));
const fill = ({ report, rows }, ...answers) => fillRows(report, rows, parseReply(JSON.stringify(answers)), dict);
/** The first row after an answer for it. */
const fillOne = (line, answer, ...others) => {
  const page = read(...[line].flat(), ...others);
  const { rows, filled } = fill(page, { row: page.rows[0].id, ...answer });
  assert.deepEqual(filled, rows.filter((r, i) => r !== page.rows[i]).map((r) => r.id));
  return rows[0];
};
const stays = (line, answer) => {
  const page = read(line);
  const { rows, filled } = fill(page, { row: page.rows[0].id, ...answer });
  assert.deepEqual(filled, []);
  assert.equal(rows[0], page.rows[0]);
};

const CHOL = 'CHOL, TOT  180  <200 mg/dL';
const LOST = 'HEPATITIS C ANTIBODY  HEMOLYZED';
const GOOD = { test: 'Cholesterol, total', value: '180', unit: 'mg/dL', range: '<200', flag: null };

test('parseReply finds the list in whatever is pasted', () => {
  const one = '[{"row": "0:3", "test": "Glucose", "value": 88, "unit": null}]';
  const two = one.replace('0:3', '0:4');
  const answer = { row: '0:3', name: '', test: 'Glucose', value: '88', unit: '', range: '', flag: '', collected: '' };
  for (const text of [one, `Here you go [as asked]:\n\`\`\`json\n${one}\n\`\`\`\nAnything else [y/n]?`, one.replaceAll('"', '”'), one.replace('}]', '},]'), `{"results": ${one}}`]) {
    assert.deepEqual(parseReply(text), [answer], text);
  }
  assert.deepEqual(parseReply(`${one}\nPart 2:\n${two}`), [answer, { ...answer, row: '0:4' }]);
  assert.deepEqual(parseReply('[{"row": " 0:3 ", "name": "SO-CALLED “X” [A]", "flag": "[H]"}]'), [{ ...answer, name: 'SO-CALLED “X” [A]', test: '', value: '', flag: '[H]' }]);
  assert.deepEqual(parseReply(`${linesPrompt(read(CHOL).rows, dict)}\n${one}`), [answer]);
  assert.deepEqual(parseReply(`${reportPrompt('GLUCOSE  88', dict)}\n${one}`), [answer]);
  // An answer that keeps the example's test, but not its result, is the AI's own.
  const kept = { ...answer, test: 'name from the list of tests', value: '7.2' };
  assert.deepEqual(parseReply(JSON.stringify([kept])), [kept]);
  // A chat may change the example's dash.
  const example = { ...answer, row: '0:1', test: 'name from the list of tests', value: '6.1', unit: '%', range: '5.0–9.0' };
  assert.deepEqual(parseReply(JSON.stringify([example, answer])), [answer]);
});

test('parseReply allows for what phones and chats add', () => {
  const one = '[{"row": "0:3", "value": "88"}]';
  assert.deepEqual(parseReply(one.replaceAll(' ', '\u00a0')), parseReply(one));
  assert.deepEqual(parseReply(one.replace('0:3', '[0:3]')), parseReply(one));
  assert.throws(() => parseReply(linesPrompt([], dict).replaceAll(' ', '\u00a0')), { message: 'Not a list' });
});

test('parseReply drops objects without any of the fields', () => {
  assert.throws(() => parseReply('[{"section": "CHEM", "tests": []}]'), { message: 'Not a list' });
  assert.deepEqual(parseReply('[{"section": "CHEM"}, {"row": "0:3"}, null]').map((a) => a.row), ['0:3']);
});

test('parseReply tells no answer from half of one', () => {
  const one = '[{"row": "0:3", "value": "88"}]';
  for (const text of ['', 'I can’t help with that.', '{"a": 1}', '[]', '[1, 2]', linesPrompt(read(CHOL).rows, dict)]) assert.throws(() => parseReply(text), { message: 'Not a list' }, text);
  for (const text of ['[{"row": "0:3", "value": "88"}, {"row": "0:4", "val', `${one}\n[{"row": "0:4"`, `${linesPrompt([], dict)}\n[{"row": "0:4"`]) assert.throws(() => parseReply(text), { message: 'Cut off' }, text);
});

test('isSameTest allows abbreviations only', () => {
  const same = (printed, id) => isSameTest(printed, entryOf(id));
  for (const [printed, id] of [
    ['CHOL, TOT', 'cholesterol-total'], ['ALK PHOS', 'alkaline-phosphatase'], ['GLUCOSE, SERUM', 'glucose'], ['HDL CHOL', 'hdl-cholesterol'], ['FERRITIN LEVEL', 'ferritin'],
    ['MAG, RBC', 'magnesium-rbc'], ['BUN/CREAT RATIO', 'bun-creatinine-ratio'],
  ]) assert.equal(same(printed, id), true, printed);
  for (const [printed, id] of [
    ['TESTOSTERONE', 'testosterone-free'], ['MAGNESIUM', 'magnesium-rbc'], ['CALCIUM, IONIZED', 'calcium'], ['PHOS', 'alkaline-phosphatase'], ['T3', 't3-free'],
    ['HGB', 'hemoglobin'], ['EPA/ARACHIDONIC ACID RATIO', 'arachidonic-acid-epa-ratio'],
    // Whole blood isn't serum, a heading's word isn't in the name, and a name that ends with a comma goes on.
    ['MERCURY, SERUM', 'mercury-blood'], ['ARSENIC, PLASMA', 'arsenic-blood'], ['ZINC, BLOOD', 'zinc'], ['KETONES, SERUM', 'urine-ketones'], ['OCCULT BLOOD TEST', 'urine-blood'], ['CREATININE,', 'creatinine'],
  ]) assert.equal(same(printed, id), false, printed);
  for (const printed of ['', 'SERUM, TOTAL']) assert.equal(dict.entries.some((e) => isSameTest(printed, e)), false, printed);
});

test('an antibody is never the antigen', () => {
  for (const name of ['ANTI-HEPATITIS B SURFACE', 'HEPATITIS B SURFACE ANTI', 'HEPATITIS B SURFACE ANT']) {
    assert.equal(isSameTest(name, entryOf('hepatitis-b-surface-antigen')), false, name);
    assert.deepEqual(fillOne(`${name}  REACTIVE  NON-REACTIVE`, { test: 'Hepatitis B surface antigen' }).issues, ['check-ai'], name);
  }
  assert.equal(isSameTest('HEP B SURFACE ANTIG', entryOf('hepatitis-b-surface-antigen')), true);
  assert.equal(isSameTest('HEP C ANTI', entryOf('hepatitis-c-antibody')), true);
});

test('a good answer only adds the test to a row that the page could read', () => {
  const page = read(CHOL, 'FERRITIN  48  16-232 ng/mL');
  const [parsed, ferritin] = page.rows;
  assert.equal(statusOf(parsed), 'unrecognized');
  const { rows, filled } = fill(page, { row: parsed.id, ...GOOD });
  assert.deepEqual(rows[0], { ...parsed, entry: entryOf('cholesterol-total'), origin: 'ai', issues: [] });
  assert.equal(rows[0].name, 'CHOL, TOT');
  assert.equal(statusOf(rows[0]), 'ok');
  assert.equal(rows[1], ferritin);
  assert.deepEqual(filled, [parsed.id]);
});

test('what the page read itself is kept, and an answer that differs needs a check', () => {
  const [parsed] = read(CHOL).rows;
  const issues = (change) => {
    const row = fillOne(CHOL, { ...GOOD, ...change });
    assert.deepEqual([row.value, row.unit, row.range, row.flag], [parsed.value, 'mg/dL', parsed.range, null]);
    return row.issues;
  };
  for (const change of [{ value: '4.7' }, { value: '<180' }, { unit: 'mmol/L' }, { range: '<240' }, { range: 'see note' }, { flag: '*' }]) assert.deepEqual(issues(change), ['check-ai'], JSON.stringify(change));
  for (const change of [{ value: null, unit: null, range: null }, { value: 180, unit: 'MG/DL (calc)', range: '< 200 mg/dL' }]) assert.deepEqual(issues(change), [], JSON.stringify(change));
  assert.deepEqual(fillOne('CHOL, TOT  240 H  <200 mg/dL', { ...GOOD, value: '240 H' }).issues, []);
});

test('a range that is none, or has another dash, doesn\'t differ', () => {
  const COLUMNS = [[40, 'Test'], [200, 'Result'], [270, 'Units'], [330, 'Reference Range']];
  for (const printed of ['Not Estab.', 'NOT ESTABLISHED', 'N/A']) {
    const page = read(COLUMNS, [[40, 'Eos'], [200, '3'], [270, '%'], [330, printed]]);
    const [row] = fill(page, { row: page.rows[0].id, test: 'Eosinophils, percent', value: '3', unit: '%', range: printed }).rows;
    assert.deepEqual([row.entry.id, row.range, ...row.issues], ['eosinophils-percent', null], printed);
  }
  const [a, b] = ['125–200', '125-200'];
  for (const [printed, range] of [[a, b], [b, a]]) assert.deepEqual(fillOne(`CHOL, TOT  180  ${printed} mg/dL`, { ...GOOD, range }).issues, [], range);
});

test('a flag that differs from the page\'s needs a check', () => {
  const COLUMNS = [[40, 'Test'], [200, 'Result'], [270, 'Units'], [330, 'Reference Range'], [430, 'Flag']];
  const page = read(COLUMNS, [[40, 'VIT C LEVEL'], [200, '0.1'], [270, 'mg/dL'], [430, 'L']]);
  const [parsed] = page.rows;
  assert.equal(parsed.flag, null);
  const withFlag = (flag) => fill(page, { row: parsed.id, test: 'Vitamin C', value: '0.1', unit: 'mg/dL', flag }).rows[0];
  assert.deepEqual([withFlag('L').flag, ...withFlag('L').issues], [null, 'check-ai']);

  const HIGH = 'CHOL, TOT  240 H  <200 mg/dL';
  const issues = (flag) => fillOne(HIGH, { ...GOOD, value: '240', flag }).issues;
  for (const flag of ['H', '(H)', 'High', null]) assert.deepEqual(issues(flag), [], flag);
  for (const flag of ['L', 'A', '*']) assert.deepEqual(issues(flag), ['check-ai'], flag);
  assert.equal(fillOne(HIGH, { ...GOOD, value: '240', flag: 'L' }).flag, 'H');
});

test('without a test that fits the name, a check or no change', () => {
  const line = 'ZORBLAX INDEX  6.1  5.0-9.0 %';
  const row = fillOne(line, { test: 'Hematocrit', value: '6.1', unit: '%', range: '5.0-9.0' });
  assert.deepEqual([row.entry.id, ...row.issues], ['hematocrit', 'check-ai']);
  for (const name of [null, 'Zorblax index']) stays(line, { test: name, value: '6.1' });
});

test('anything taken from the answer needs a check', () => {
  const COLUMNS = [[40, 'Test'], [200, '01/10/2025'], [260, '01/20/2026'], [330, 'Reference Range']];
  const page = read(COLUMNS, [[40, 'GLUCOSE'], [200, '91'], [260, '88'], [330, '65-99 mg/dL']]);
  assert.deepEqual(page.rows[0].issues, ['not-read']);
  const [older] = fill(page, { row: page.rows[0].id, test: 'Glucose', value: '91', unit: 'mg/dL', range: '65-99' }).rows;
  assert.deepEqual([older.value.number, older.unit, older.range, older.origin, ...older.issues], [91, 'mg/dL', { text: '65-99', low: 65, high: 99 }, 'ai', 'check-ai']);
  assert.equal(statusOf(older), 'attention');

  const remark = fillOne('HEPATITIS C ANTIBODY  HEMOLYZED', { test: 'Hepatitis C antibody', value: 'HEMOLYZED' });
  assert.deepEqual([remark.value.text, ...remark.issues], ['HEMOLYZED', 'check-ai']);
  const noUnit = fillOne('CHOL, TOT  180', GOOD);
  assert.deepEqual([noUnit.unit, noUnit.range.text, ...noUnit.issues], ['mg/dL', '<200', 'check-ai']);
});

test('the page\'s value has to suit the test', () => {
  stays('ALBUM  4.O  3.6-5.1 g/dL', { test: 'Albumin', value: '4.0', unit: 'g/dL' });
  stays('GLUC  HEMOLYZED  65-99 mg/dL', { test: 'Glucose', value: 'HEMOLYZED' });
  assert.deepEqual(fillOne('HEP C ANTIBODY  HEMOLYZED  NON-REACTIVE', { test: 'Hepatitis C antibody', value: 'HEMOLYZED' }).issues, ['check-ai']);
  // Of blood in urine, this is a result.
  assert.deepEqual(fillOne('OCCULT, URINE  HEMOLYZED TRACE  NEGATIVE', { test: 'Urine occult blood' }).issues, []);
  // "A" may be a flag or half of a blood type, and words are no result where the range has numbers.
  assert.deepEqual(fillOne('HEP C ANTIBODY  A POSITIVE  NON-REACTIVE', { test: 'Hepatitis C antibody' }).issues, ['check-ai']);
  const ratio = (value) => fillOne(`BUN/CREAT RATIO  ${value}  6-22`, { test: 'BUN/creatinine ratio', value }).issues;
  assert.deepEqual([ratio('16'), ratio('SEE BELOW')], [[], ['check-ai']]);
  assert.deepEqual(ratio('SEE REPORT'), ['check-ai']);
});

test('flags and values of a row that wasn\'t read', () => {
  const answered = (value, flag) => {
    const row = fillOne('GLUCOSE  HEMOLYZED', { test: 'Glucose', value, unit: 'mg/dL', flag });
    return [row.value.text, row.flag, row.issues.includes('check-ai')];
  };
  for (const flag of ['H', '[H]', '(H)', 'HH', 'High']) assert.deepEqual(answered('105', flag), ['105', 'H', true], flag);
  assert.deepEqual(answered('50', 'Low'), ['50', 'L', true]);
  assert.deepEqual(answered('105', 'Abnormal'), ['105', 'A', true]);
  assert.deepEqual(answered('105', '*'), ['105', null, true]);
  assert.deepEqual(answered('105 H', 'H'), ['105', 'H', true]);
  for (const value of [null, 'SEE NOTE', 'HEMOLYZED', '105 mg/dL', '1O5']) stays('GLUCOSE  HEMOLYZED', { test: 'Glucose', value, unit: 'mg/dL' });
});

test('a row that wasn\'t read keeps the test that the page found', () => {
  const row = fillOne(LOST, { test: 'Hepatitis A IgM antibody', value: 'NON-REACTIVE' });
  assert.deepEqual([row.entry.id, row.value.text, ...row.issues], ['hepatitis-c-antibody', 'NON-REACTIVE', 'check-ai', 'not-in-pdf']);
});

test('a name that may be another test\'s needs a check', () => {
  const creatinine = (...others) => fillOne('CREAT  1.1  0.6-1.3 mg/dL', { test: 'Creatinine', value: '1.1', unit: 'mg/dL', range: '0.6-1.3' }, ...others).issues;
  assert.deepEqual(creatinine(), []);
  for (const heading of ['URINALYSIS, COMPLETE', 'MICROALBUMIN, RANDOM']) assert.deepEqual(creatinine([[30, heading]]), ['check-ai'], heading);
  assert.deepEqual(fillOne('SELEN, SERUM  110  ug/L', { test: 'Selenium' }).issues, []);
  for (const name of ['Selenium', 'Selenium, blood']) assert.deepEqual(fillOne('SELEN  110  ug/L', { test: name, value: '110', unit: 'ug/L' }).issues, ['check-ai'], name);
});

test('calculated osmolality isn\'t the measured test', () => {
  for (const name of ['SERUM OSMOLALITY (CALC)', 'OSMOLALITY, SERUM (CALC)', 'SERUM OSMO (CALC)', 'OSMO, CALC', 'SERUM OSM (CALC)']) {
    assert.deepEqual(fillOne(`${name}  290  278-305 mOsm/kg`, { test: 'Osmolality, serum' }).issues, ['check-ai'], name);
  }
});

test('a result that the report has somewhere below isn\'t read', () => {
  const words = ['SEE BELOW', 'SEE NOTE BELOW', 'SEE COMMENT BELOW', 'SEE REPORT'];
  for (const line of words.flatMap((text) => [`HEPATITIS C ANTIBODY  ${text}  NON-REACTIVE`, `GLUCOSE  ${text}  65-99 mg/dL`])) {
    assert.deepEqual(read(line).rows.map((r) => [r.value, statusOf(r), ...r.issues]), [[null, 'attention', 'not-read']], line);
  }
  assert.deepEqual(fillOne('HEP C ANTIBODY  SEE BELOW  NON-REACTIVE', { test: 'Hepatitis C antibody' }).issues, ['check-ai']);
});

test('a test from blood below a line about urine needs a check', () => {
  const issues = (name, ...lines) => {
    const page = read([[30, 'HEAVY METALS, RANDOM URINE']], ...lines);
    return fill(page, { row: page.rows.at(-1).id, test: name }).rows.at(-1).issues;
  };
  const MERCURY = 'MERCURY  2  <5 mcg/L';
  assert.deepEqual(issues('Mercury, blood', MERCURY), ['check-ai']);
  assert.deepEqual(issues('Amylase', 'AMYLASE  90  21-101 U/L'), ['check-ai']);
  // The page reads a blood test only where no heading is about urine.
  assert.deepEqual(issues('Mercury, blood', [[30, 'CHEMISTRY PANEL']], 'FERRITIN  48  16-232 ng/mL', MERCURY), []);
});

test('a blood type always needs a check', () => {
  for (const value of ['O', 'O POSITIVE']) assert.deepEqual(fillOne(`ABO/RH TEST  ${value}`, { test: 'Blood type, ABO and Rh', value }).issues, ['check-ai'], value);
});

test('copies that disagree about a filled row', () => {
  const issues = (other) => {
    const page = review(itemsOf([CHOL], [other]));
    assert.equal(page.rows.length, 1);
    return fill(page, { row: page.rows[0].id, test: GOOD.test }).rows[0].issues;
  };
  assert.deepEqual(issues('CHOL, TOT  190  <200 mg/dL'), ['copies-disagree']);
  assert.deepEqual(issues('Chol., Tot  180  <200 mg/dL'), []);
  // One name for two tests: each is compared with the one it agrees with.
  const SAMPLES = ['CREAT  1.1  0.6-1.3 mg/dL', [[30, 'CREATININE, RANDOM URINE']], 'CREAT  120  20-320 mg/dL'];
  const page = review(itemsOf(SAMPLES, SAMPLES));
  const { rows } = fill(page, ...page.rows.filter((r) => r.name === 'CREAT').map((r, i) => ({ row: r.id, test: ['Creatinine', 'Creatinine, urine'][i] })));
  assert.deepEqual(rows.filter((r) => r.name === 'CREAT').map((r) => [r.entry.id, ...r.issues]), [['creatinine', 'check-ai'], ['urine-creatinine', 'check-ai']]);
});

test('a test that is on the card twice', () => {
  const OTHER = 'TOTAL CHOLESTEROL  180  <200 mg/dL';
  const two = read(CHOL, OTHER);
  const answer = { row: two.rows[0].id, ...GOOD };
  const { rows } = fill(two, answer);
  assert.deepEqual(rows[0].issues, ['duplicate']);
  assert.equal(rows[1], two.rows[1]);
  assert.deepEqual(fill({ ...two, rows: [two.rows[0], excludeRow(two.rows[1])] }, answer).rows[0].issues, []);

  const copies = review(itemsOf([CHOL], [OTHER]));
  const lost = copies.rows.find((r) => !r.entry);
  assert.equal(copies.rows.find((r) => r.entry).copy, 1 - lost.copy);
  const filled = fill(copies, { ...answer, row: lost.id }).rows;
  assert.deepEqual(filled.map((r) => r.issues), copies.rows.map((r) => (r === lost ? ['duplicate'] : [])));

  const twice = read(CHOL, 'CHOLEST, TOTAL  190  <200 mg/dL');
  const both = fill(twice, ...twice.rows.map((r) => ({ row: r.id, test: GOOD.test })));
  assert.deepEqual(both.rows.map((r) => r.issues), [['duplicate'], ['duplicate']]);
  // Another day is another result.
  const days = read(CHOL, [[30, 'LIPID PANEL Collected: 01/23/2026']], OTHER);
  assert.deepEqual(fill(days, { ...answer, row: days.rows[0].id }).rows[0].issues, []);
});

test('the answer still fits after the same PDF was read again', () => {
  const items = itemsOf([CHOL, 'ZORBLAX INDEX  6.1  5.0-9.0 %', LOST]);
  const [before, after] = [review(items), review(items)];
  const answers = before.rows.map((r, i) => ({ row: r.id, ...[GOOD, { test: null }, { test: 'Hepatitis C antibody', value: 'NEGATIVE' }][i] }));
  assert.deepEqual(fill(after, ...answers), fill(before, ...answers));
  assert.deepEqual(fill(after, ...answers).filled, [answers[0].row, answers[2].row]);
});

test('nothing from another report\'s answer is ready', () => {
  const page = read(CHOL, 'CREAT  1.1  0.6-1.3 mg/dL', 'ZORBLAX INDEX  6.1  5.0-9.0 %', LOST);
  const foreign = [
    { test: 'Cholesterol, total', value: '201', unit: 'mg/dL', range: '<200', flag: 'H' }, { test: 'Ferritin', value: '48', unit: 'ng/mL', range: '16-232' },
    { test: 'Hematocrit', value: '41', unit: '%', range: '38-50' }, { test: 'TSH', value: '1.2', unit: 'mIU/L', range: '0.4-4.5' },
  ];
  const { rows, filled } = fill(page, ...foreign.map((a, i) => ({ row: page.rows[i].id, ...a })));
  assert.ok(filled.length >= 3);
  assert.deepEqual(rows.map(statusOf).filter((s) => s === 'ok'), []);
});

test('rows that the member or the page has settled stay', () => {
  const page = read(CHOL, 'ZORBLAX INDEX  6.1  5.0-9.0 %', 'FERRITIN  48  16-232 mmol/L', 'SODIUM  140  135-146 mmol/L');
  const [chol, zorblax, ferritin, sodium] = page.rows;
  const rows = addRow([editRow(chol, { entry: entryOf('cholesterol-total'), value: '181' }), excludeRow(zorblax), confirmRow(ferritin), sodium], { entry: entryOf('zinc'), value: '80', unit: 'ug/dL', range: '' });
  const after = fill({ ...page, rows }, ...rows.map((r) => ({ row: r.id, ...GOOD })));
  assert.deepEqual(after.filled, []);
  after.rows.forEach((r, i) => assert.equal(r, rows[i]));
});

test('of two answers for one row, the first counts and needs a check', () => {
  const page = read(CHOL);
  const [{ id }] = page.rows;
  const { rows, filled } = fill(page, { row: id, ...GOOD }, { row: id, ...GOOD, test: 'Ferritin' });
  assert.deepEqual([rows[0].entry.id, ...rows[0].issues], ['cholesterol-total', 'check-ai']);
  assert.deepEqual(filled, [id]);
});

test('what the page had doubts about stays in doubt', () => {
  const page = read([[40, 'CHOL, TOT'], [200, '180'], [260, '175'], [330, '<200 mg/dL']]);
  assert.deepEqual(page.rows[0].issues, ['unclear-layout']);
  assert.deepEqual(fill(page, { row: page.rows[0].id, test: GOOD.test }).rows[0].issues, ['unclear-layout']);
});

test('isPrinted finds the name with the result behind it', () => {
  for (const [text, name, value, unit, range, printed] of [
    ['GLUCOSE  88 H  65-99 mg/dL', 'GLUCOSE', '88', 'mg/dL', '65-99', true],
    ['GLUCOSE\n88  mg/dL', 'GLUCOSE', '88', 'mg/dL', '', true],
    ['CHOLESTEROL,\nTOTAL  180  <200', 'CHOLESTEROL, TOTAL', '180', '', '<200', true],
    ['CRP  <10  mg/L', 'CRP', '10', '', '', false],
    ['PLATELETS  1,188', 'PLATELETS', '188', '', '', false],
    ['TSH  .5', 'TSH', '5', '', '', false],
    ['BASE EXCESS  -2.1', 'BASE EXCESS', '2.1', '', '', false],
    ['PROTEIN  1+', 'PROTEIN', '1', '', '', false],
    ['GLUCOSE  65-99 mg/dL', 'GLUCOSE', '65', '', '', false],
    ['PROTEIN  7.1  mg/dL', 'PROTEIN', '7.1', 'g/dL', '', false],
    ['TESTOSTERONE, FREE  88', 'TESTOSTERONE', '88', '', '', false],
    ['FREE TESTOSTERONE  88', 'TESTOSTERONE', '88', '', '', false],
    ['SODIUM\nPOTASSIUM  4.2', 'SODIUM', '4.2', '', '', false],
    ['GLUCOSE  88  92', 'GLUCOSE', '92', '', '', false],
    // The unit and the range may be on the next lines, but not on another result's.
    ['GLUCOSE\n88\nmg/dL\n65-99', 'GLUCOSE', '88', 'mg/dL', '65-99', true],
    ['GLUCOSE  88 mg/dL\n65-99', 'GLUCOSE', '88', 'mg/dL', '65-99', true],
    ['GLUCOSE  88  65-99 mg/dL\nSODIUM  140  70-100', 'GLUCOSE', '88', 'mg/dL', '70-100', false],
    ['NEUTROPHILS  55  %\nLYMPHOCYTES  35  %  20-40', 'NEUTROPHILS', '55', '%', '20-40', false],
    ['NEUTROPHILS  55\nABSOLUTE NEUTROPHILS  3190  cells/uL', 'NEUTROPHILS', '55', 'cells/uL', '', false],
    ['GLUCOSE  88\nK  4.2  3.5-5.3 mmol/L', 'GLUCOSE', '88', 'mmol/L', '', false],
    ['GLUCOSE  88  mg/dL\nT4  7.2  4.5-12.0', 'GLUCOSE', '88', 'mg/dL', '4.5-12.0', false],
    ['TRIGLYCERIDES\n160\nH\n<150 mg/dL', 'TRIGLYCERIDES', '160', 'mg/dL', '<150', true],
    ['GLUCOSE  65 to 99 mg/dL', 'GLUCOSE', '65', '', '', false],
  ]) assert.equal(isPrinted(text, name, { value, unit, range }), printed, `${text} ${value}`);
  // A name of a thousand words is no test's.
  assert.equal(isPrinted('A B '.repeat(1000), 'A B '.repeat(500), { value: '1', unit: '', range: '' }), false);
});

/** A report that prints every cell on a line of its own, so that the page reads only the names. */
const pageOf = (lines, header = 'Collected: 01/20/2026') => review(['Patient: DOE, JANE', ...(header ? [header] : []), ...lines.flatMap((l) => l.split('  '))]
  .map((str, i) => ({ page: 1, x: 40, y: 100 + 12 * i, w: 5 * str.length, h: 8, str })));
const whole = ({ report, rows }, ...answers) => reportRows(report, rows, parseReply(JSON.stringify(answers)), dict);
const fromAi = (rows) => rows.filter((r) => r.id.startsWith('ai:'));
const LIPIDS = ['GLUCOSE  88  65-99 mg/dL', 'TRIGLYCERIDES  160 H  <150 mg/dL', 'CHOLESTEROL,  TOTAL  180  <200 mg/dL'];
const ANSWERS = [
  { name: 'GLUCOSE', test: 'Glucose', value: '88', unit: 'mg/dL', range: '65-99', flag: null, collected: '01/20/2026' },
  { name: 'TRIGLYCERIDES', test: 'Triglycerides', value: '160', unit: 'mg/dL', range: '<150', flag: 'H', collected: '01/20/2026' },
  { name: 'CHOLESTEROL, TOTAL', test: 'Cholesterol, total', value: '180', unit: 'mg/dL', range: '<200', flag: null, collected: '01/20/2026' },
];

test('a correct answer for a whole report is ready', () => {
  const page = pageOf(LIPIDS);
  assert.deepEqual(page.rows.map((r) => [r.entry.id, r.value, ...r.issues]), ['glucose', 'triglycerides', 'cholesterol-total'].map((id) => [id, null, 'not-read']));
  const rows = whole(page, ...ANSWERS);
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.entry.id, r.value.text, r.unit, r.range.text, r.flag, r.collected, r.origin, r.rawText, statusOf(r)]), [
    ['ai:0', 'GLUCOSE', 'glucose', '88', 'mg/dL', '65-99', null, null, 'ai', 'GLUCOSE', 'ok'],
    ['ai:1', 'TRIGLYCERIDES', 'triglycerides', '160', 'mg/dL', '<150', 'H', null, 'ai', 'TRIGLYCERIDES', 'ok'],
    ['ai:2', 'CHOLESTEROL, TOTAL', 'cholesterol-total', '180', 'mg/dL', '<200', null, null, 'ai', 'CHOLESTEROL,', 'ok'],
  ]);
});

test('the unit behind a range in words is for a viral load, not for a dipstick in words', () => {
  const unitOf = (name, value, range) => whole(review([]), { name, test: name, value, range })[0].unit;
  assert.equal(unitOf('Hepatitis C viral load', '6.10', 'NOT DETECTED Log IU/mL'), '{Log_IU}/mL');
  assert.equal(unitOf('Hepatitis C viral load', 'NOT DETECTED', 'NOT DETECTED Log IU/mL'), '{Log_IU}/mL');
  assert.equal(unitOf('Urine ketones', 'NEGATIVE', 'NEGATIVE mg/dL'), '');
});

test('every result from a scan needs a check', () => {
  const scan = review([]);
  assert.equal(scan.report.hasText, false);
  const rows = whole(scan, ...ANSWERS);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.value.text, r.rawText, ...r.issues]), [['glucose', '88', '', 'check-ai'], ['triglycerides', '160', '', 'check-ai'], ['cholesterol-total', '180', '', 'check-ai']]);
});

test('a wrong answer for a whole report needs a check', () => {
  const GLUCOSE = { name: 'GLUCOSE', test: 'Glucose', value: '88', unit: 'mg/dL', range: '65-99' };
  for (const [lines, answer] of [
    [['GLUCOSE  88  65-99 mg/dL', 'SODIUM  140  135-146 mmol/L'], { ...GLUCOSE, value: '140' }],
    [['GLUCOSE  88  65-99 mg/dL'], { ...GLUCOSE, value: '89' }],
    [['CRP  <10  <10 mg/L'], { name: 'CRP', test: 'C-reactive protein', value: '10', unit: 'mg/L', range: '<10' }],
    [['PROTEIN, TOTAL  7.1  6.1-8.1 mg/dL'], { name: 'PROTEIN, TOTAL', test: 'Protein, total', value: '7.1', unit: 'g/dL', range: '6.1-8.1' }],
    [['CREATININE, RANDOM URINE', 'CREATININE  120  20-320 mg/dL'], { name: 'CREATININE', test: 'Creatinine', value: '120', unit: 'mg/dL', range: '20-320' }],
    [['TESTOSTERONE  88  250-1100 ng/dL'], { name: 'TESTOSTERONE', test: 'Testosterone, free', value: '88', unit: 'pg/mL' }],
    [['HEPATITIS C ANTIBODY  HEMOLYZED  NON-REACTIVE'], { name: 'HEPATITIS C ANTIBODY', test: 'Hepatitis C antibody', value: 'HEMOLYZED', range: 'NON-REACTIVE' }],
  ]) {
    const [row] = fromAi(whole(pageOf(lines), answer));
    assert.ok(row.issues.includes('check-ai'), JSON.stringify(answer));
  }
});

test('in a PDF with earlier results, other dates or other reports, every result needs a check', () => {
  for (const [label, lines, change] of [
    ['previous result', ['Test  Result  Previous Result  Reference Range', ...LIPIDS]],
    ['prior value', [...LIPIDS, 'Prior Value']],
    ['previous alone', [...LIPIDS, 'Previous']],
    ['prior alone', [...LIPIDS, 'Test  Prior  Reference Range']],
    ['two days', [...LIPIDS, 'HEMOGLOBIN A1C  Collected: 01/23/2026', 'HEMOGLOBIN A1C  5.4  <5.7 %']],
    ['another report', LIPIDS, { otherReports: 1 }],
  ]) {
    const page = pageOf(lines);
    const rows = whole({ ...page, report: { ...page.report, ...change } }, ...ANSWERS);
    assert.deepEqual(fromAi(rows).map((r) => r.issues), ANSWERS.map(() => ['check-ai']), label);
  }
  // A received date isn't a collection date, and a last name no earlier result.
  assert.deepEqual(fromAi(whole(pageOf([...LIPIDS, 'Received: 01/21/2026', 'Last Name: DOE']), ...ANSWERS)).map(statusOf), ['ok', 'ok', 'ok']);
});

test('nothing in the answer for a whole report vanishes', () => {
  const page = pageOf(['GLUCOSE  88  65-99 mg/dL', 'SODIUM  140  135-146 mmol/L', 'ZORBLAX INDEX  6.1  5.0-9.0 %']);
  const rows = whole(page, { name: 'GLUCOSE', test: 'Glucose', value: 'SEE NOTE' }, { name: 'ZORBLAX INDEX', test: 'Zorblax index', value: '6.1', unit: '%' }, { value: '140', unit: 'mmol/L' });
  assert.deepEqual(rows.map((r) => [r.id, r.name, r.entry?.id, r.value?.text, statusOf(r), r.issues.includes('not-read')]), [
    [page.rows[1].id, 'SODIUM', 'sodium', undefined, 'attention', true],
    ['ai:0', 'GLUCOSE', 'glucose', undefined, 'attention', true],
    ['ai:1', 'ZORBLAX INDEX', undefined, '6.1', 'unrecognized', false],
  ]);
  assert.equal(rows[0], page.rows[1]);
  // A row without a test gives way to the answer for the same name.
  const lost = read('GLUCOSE  88  65-99 mg/dL', [[250, 'ZORBLAX INDEX'], [330, '6.1 %']]);
  assert.deepEqual(lost.rows.map((r) => [r.entry?.id, ...r.issues]), [['glucose'], [undefined, 'not-read']]);
  const named = (name) => whole(lost, { name, value: '6.1', unit: '%' }).map((r) => r.id);
  assert.deepEqual(named('ZORBLAX INDEX'), [lost.rows[0].id, 'ai:0']);
  assert.deepEqual(named('ZORBLAX'), [...lost.rows.map((r) => r.id), 'ai:0']);
});

test('what the member did stays, and the answer for the same test is on the card twice', () => {
  const page = pageOf([...LIPIDS, 'SODIUM  140  135-146 mmol/L']);
  const [glucose, triglycerides, cholesterol] = page.rows;
  const fixed = editRow(glucose, { value: '88', unit: 'mg/dL', range: '65-99' });
  const rows = addRow([fixed, triglycerides, cholesterol], { entry: entryOf('sodium'), value: '140', unit: 'mmol/L', range: '' });
  const after = reportRows(page.report, rows, parseReply(JSON.stringify([ANSWERS[0], { name: 'SODIUM', test: 'Sodium', value: '140', unit: 'mmol/L', range: '135-146' }])), dict);
  assert.equal(after[0], fixed);
  assert.equal(after.find((r) => r.origin === 'added'), rows.at(-1));
  assert.deepEqual(fromAi(after).map((r) => [r.entry.id, ...r.issues]), [['glucose', 'duplicate'], ['sodium', 'duplicate']]);
});

test('a test the member left out stays left out, and nothing vanishes', () => {
  const page = pageOf(['GLUCOSE  88  65-99 mg/dL', 'SODIUM  140  135-146 mmol/L']);
  const rows = page.rows.map((r) => (r.entry.id === 'sodium' ? excludeRow(r) : r));
  const after = whole({ ...page, rows }, ANSWERS[0], { name: 'SODIUM', test: 'Sodium', value: '140', unit: 'mmol/L', range: '135-146', collected: '01/20/2026' });
  assert.deepEqual(after.map((r) => [r.id, r.entry.id, r.value?.text, statusOf(r), ...r.issues]), [['ai:0', 'glucose', '88', 'ok'], ['ai:1', 'sodium', '140', 'excluded']]);
  // Without a test, the same name.
  const lost = read('GLUCOSE  88  65-99 mg/dL', [[250, 'ZORBLAX INDEX'], [330, '6.1 %']]);
  const left = whole({ ...lost, rows: lost.rows.map((r) => (r.entry ? r : excludeRow(r))) }, { name: 'ZORBLAX INDEX', value: '6.1', unit: '%' });
  assert.deepEqual(left.map((r) => [r.id, r.value?.text, statusOf(r)]), [[lost.rows[0].id, '88', 'ok'], ['ai:0', '6.1', 'excluded']]);
});

test('a result given twice', () => {
  const page = pageOf(LIPIDS);
  assert.deepEqual(fromAi(whole(page, ANSWERS[0], ANSWERS[0])).map((r) => [r.id, ...r.issues]), [['ai:0']]);
  assert.deepEqual(fromAi(whole(page, ANSWERS[0], { ...ANSWERS[0], value: '89' })).map((r) => r.issues.includes('duplicate')), [true, true]);
});

test('the dates in the answer for a whole report', () => {
  const dated = (header, ...dates) => fromAi(whole(pageOf(LIPIDS, header), ...dates.map((collected, i) => ({ ...ANSWERS[i], collected }))))
    .map((r) => [r.collected, r.issues.includes('check-ai')]);
  assert.deepEqual(dated('Collected: 01/15/2026', '01/15/2026', '01/20/2026'), [[null, false], ['2026-01-20', true]]);
  assert.deepEqual(dated(null, '01/20/2026', '01/20/2026'), [[null, false], [null, false]]);
  assert.deepEqual(dated(null, '01/20/2026', '01/21/2026'), [['2026-01-20', true], ['2026-01-21', true]]);
  assert.deepEqual(dated('Collected: 01/15/2026', '14/55/2026'), [[null, true]]);
});

test('a panel\'s heading ends the part about urine', () => {
  const lipids = ANSWERS.slice(1);
  const issues = (...lines) => fromAi(whole(pageOf([...lines, ...LIPIDS.slice(1)]), ...lipids)).map((r) => r.issues);
  assert.deepEqual(issues('URINALYSIS, COMPLETE', 'COLOR  YELLOW  YELLOW', 'LIPID PANEL'), [[], []]);
  assert.deepEqual(issues('URINALYSIS, COMPLETE', 'COLOR  YELLOW  YELLOW', 'HEAVY METALS PANEL, RANDOM URINE'), [['check-ai'], ['check-ai']]);
  assert.deepEqual(issues('URINALYSIS, COMPLETE', 'COLOR  YELLOW  YELLOW'), [['check-ai'], ['check-ai']]);
});

test('a result printed with another one of the same test needs a check', () => {
  const DATED = [[[40, 'Test'], [200, '01/10/2025'], [260, '01/20/2026'], [330, 'Reference Range']], [[40, 'GLUCOSE'], [200, '96'], [260, '88'], [330, '65-99 mg/dL']]];
  for (const value of ['96', '88']) assert.deepEqual(fromAi(whole(review(itemsOf(DATED)), { ...ANSWERS[0], value })).map((r) => r.issues), [['check-ai']], value);
  const issues = (value) => fromAi(whole(pageOf([...LIPIDS, 'EARLIER RESULTS', 'GLUCOSE  92  65-99 mg/dL']), { ...ANSWERS[0], value }, ANSWERS[2])).map((r) => r.issues);
  assert.deepEqual([issues('92'), issues('88')], [[['check-ai'], []], [['check-ai'], []]]);
  // The same result in another copy is no other result.
  assert.deepEqual(fromAi(whole(pageOf([...LIPIDS, ...LIPIDS]), ...ANSWERS)).map(statusOf), ['ok', 'ok', 'ok']);
  // Cells may be printed close together.
  assert.deepEqual(fromAi(whole(pageOf([...LIPIDS, 'Previous ResultReference Range']), ANSWERS[0])).map((r) => r.issues), [['check-ai']]);
});

test('an earlier result in a column before the current one needs a check', () => {
  // Header cells on one line where they have two spaces between them, results stacked.
  const at = (...lines) => review(['Patient: DOE, JANE', 'Collected: 01/20/2026', ...lines]
    .flatMap((l, y) => l.split('  ').map((str, x) => ({ page: 1, x: 40 + 160 * x, y: 100 + 12 * y, w: 5 * str.length, h: 8, str }))));
  const BODY = ['GLUCOSE', '92', '88', '65-99 mg/dL'];
  for (const header of [['Test', 'Previous', 'Current', 'Reference Range'], ['Test  Prior  Current  Reference Range'], ['Test', '01/10/2025', '01/20/2026', 'Reference Range']]) {
    for (const value of ['92', '88']) assert.deepEqual(fromAi(whole(at(...header, ...BODY), { ...ANSWERS[0], value })).map((r) => r.issues), [['check-ai']], `${header} ${value}`);
  }
  // A mark on the current result doesn't hide it. On one line, only the answer's row counts here.
  const marked = (line, answer) => whole({ ...read(line), rows: [] }, answer).map((r) => r.issues);
  assert.deepEqual(marked('GLUCOSE  92  88*  65-99 mg/dL', { ...ANSWERS[0], value: '92' }), [['check-ai']]);
  assert.deepEqual(marked('GLUCOSE  88*  65-99 mg/dL', { ...ANSWERS[0], value: '88' }), [[]]);
  // A unit that starts with a number isn't a result.
  const wbc = { ...ANSWERS[0], name: 'WBC', test: 'White blood cell count', value: '6.1', unit: '10*3/uL', range: '3.8-10.8' };
  assert.deepEqual(fromAi(whole(pageOf(['WBC  6.1  10*3/uL  3.8-10.8']), wbc)).map(statusOf), ['ok']);
});

test('a name that urine tests share needs a check below a line about urine, or right above one', () => {
  const CMP = ['GLUCOSE  88  65-99 mg/dL', 'SODIUM  140  135-146 mmol/L'];
  const UA = ['URINALYSIS, COMPLETE', 'COLOR  YELLOW  YELLOW'];
  const answers = [ANSWERS[0], { name: 'SODIUM', test: 'Sodium', value: '140', unit: 'mmol/L', range: '135-146' }];
  const statuses = (...lines) => fromAi(whole(pageOf(lines), ...answers)).map(statusOf);
  assert.deepEqual(statuses(...CMP, ...UA), ['ok', 'ok']);
  assert.deepEqual(statuses(...UA, 'COMPREHENSIVE METABOLIC PANEL', ...CMP), ['attention', 'attention']);
  // A panel's heading doesn't end the part about urine for these.
  const page = read([[30, 'URINALYSIS, COMPLETE']], [[30, 'CHEMISTRY']], 'CREAT  120  20-320 mg/dL');
  const [row] = fill(page, { row: page.rows.at(-1).id, test: 'Creatinine', value: '120', unit: 'mg/dL', range: '20-320' }).rows.slice(-1);
  assert.deepEqual([row.entry.id, ...row.issues], ['creatinine', 'check-ai']);
});

test('answer text that names a property of every object is only text', () => {
  for (const unit of ['__proto__', 'constructor', 'toString']) {
    const row = fillOne('GLUCOSE  HEMOLYZED', { test: 'Glucose', value: '105', unit });
    assert.deepEqual([row.value.text, row.unit, ...row.issues], ['105', unit, 'check-ai', 'not-in-pdf', 'unit-unexpected'], unit);
    const [found] = fromAi(whole(pageOf(LIPIDS), { ...ANSWERS[0], unit }));
    assert.equal(found.unit, unit);
  }
});

test('an answer that names the line fills it, if only one unread row has that name', () => {
  const answer = { row: 'CHOL, TOT', ...GOOD };
  const page = read(CHOL);
  const { rows, filled } = fill(page, answer);
  assert.deepEqual(filled, [page.rows[0].id]);
  assert.equal(rows[0].origin, 'ai');
  for (const other of [read(CHOL, CHOL), read(LOST)]) assert.deepEqual(fill(other, answer).filled, []);
});
