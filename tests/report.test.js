import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChecks } from '../site/lib/checks.js';
import { dropRepeated as drop, readHeader, readReport, splitCopies } from '../site/lib/report.js';
import { L, loadDict } from './helpers.js';

const dict = await loadDict();
const dropRepeated = (lines) => drop(lines, dict);

const HEADER = [[40, 'Test'], [200, 'In Range'], [260, 'Out Of Range'], [330, 'Reference Range'], [480, 'Lab']];
const QUEST = [[[10, 'Patient Information'], [200, 'Specimen Information']], [[10, 'Report Status: Final']]];
const GLUCOSE = [[40, 'GLUCOSE'], [200, '88'], [330, '65-99 mg/dL']];
const CREATININE = [[40, 'CREATININE'], [200, '0.8'], [330, '0.5-1.1 mg/dL']];
const FERRITIN = [[40, 'FERRITIN'], [200, '50'], [330, '16-232 ng/mL']];
const NO_FERRITIN = [[40, 'FERRITIN'], [200, 'SEE NOTE:']];

/** Lines of one page, 12 pt apart. */
const page = (n, ...lines) => lines.map((cells, i) => L(100 + 12 * i, cells, n));
const read = (lines) => readReport(lines.flatMap(({ page: p, y, cells }) => cells.map(({ x, text }) => ({ page: p, x, y, w: 5 * text.length, h: 8, str: text }))), dict);
/** Each argument is the lines of a part of one page. */
const readParts = (...parts) => read(parts.flatMap((lines, i) => page(i + 1, ...lines, [[10, 'Page 1 of 1']])));
/** The same with the patient's name on each part, which makes them copies. */
const readCopies = (...copies) => readParts(...copies.map((lines) => [[[10, 'Patient: JANE DOE']], ...lines]));
const summary = (rows) => rows.map((r) => [r.entry?.id ?? r.name, r.copy, r.value?.text ?? null]);

test('splitCopies', () => {
  const split = (...footers) => splitCopies(footers.flatMap((text, i) => page(i + 1, GLUCOSE, [[10, text]])))
    .map((lines) => [...new Set(lines.map((l) => l.page))]);
  assert.deepEqual(split('Page 1 of 16', 'Page 2 of 16', 'Appendix 1 [Enhanced PDF Report X.pdf] - Page 1 of 14'), [[1, 2], [3]]);
  assert.deepEqual(split('PAGE 1 OF 3', 'PAGE 2 OF 3', 'PAGE 3 OF 3'), [[1, 2, 3]]);
  assert.deepEqual(split('Page 1', 'Page 2'), [[1, 2]]);
  assert.deepEqual(split('Page 1 of 11', 'Page 11 of 11'), [[1, 2]]);
  for (const footer of ['Page 1', 'Page: 1 of 1', 'Page 1/1', 'Continued on next page  Page 1 of 1']) assert.deepEqual(split(footer, footer), [[1], [2]], footer);
  for (const text of ['Continued from page 1', 'See page 1', 'Results on page 1', 'CONTINUED FROM PAGE 1  Page 2 of 2']) assert.deepEqual(split('Page 1 of 2', text), [[1, 2]], text);
  assert.deepEqual(split('Page 1 of 1', 'See page 1  Page 1 of 1'), [[1], [2]]);
});

test('a page about another person starts a new part', () => {
  const count = (...pages) => splitCopies(pages.flatMap((lines, i) => page(i + 1, ...lines.map((text) => [[10, text]])))).length;
  assert.equal(count(['Patient: DOE, JANE'], ['Patient: ROE, JOHN']), 2);
  assert.equal(count(['Patient: DOE, JANE'], ['Patient: DOE, JOHN']), 2);
  assert.equal(count(['DOB: 02/03/1985'], ['DOB: 05/06/1970']), 2);
  // The name may only come on a later page.
  assert.equal(count(['Cover'], ['Patient: DOE, JANE'], ['DOB: 02/03/1985'], ['Patient: ROE, JOHN'], ['DOB: 05/06/1970']), 2);
  assert.equal(count(['Cover'], ['Patient: DOE, JANE'], ['DOB: 02/03/1985'], ['Jane Doe'], ['Patient: Jane Doe', 'DOB: 02/03/1985']), 1);
});

test('readHeader with Quest layout', () => {
  const header = [
    [[10, 'Patient Information'], [200, 'Specimen Information']],
    [[200, 'Specimen: DB066889V']],
    [[10, 'PATIENT, SAMPLE']],
    [[10, 'DOB: 01/01/1970'], [100, 'AGE: 52'], [200, 'Lab Ref #: 0067807']],
    [[10, 'Gender: F'], [100, 'Fasting: N'], [200, 'Collected: 09/23/2022 / 12:06 EDT']],
    [[10, 'Report Status: Final']],
  ];
  const expected = {
    patient: { family: 'PATIENT', given: ['SAMPLE'], birthDate: '1970-01-01' }, collected: '2022-09-23T12:06:00-04:00', isQuest: true,
  };
  assert.deepEqual(readHeader(page(1, ...header)), expected);
  assert.deepEqual(readHeader(page(1, header[0], header[3], header[1], header[2], ...header.slice(4))), expected, 'DOB line first');
  assert.equal(readHeader(page(1, ...header.slice(0, 5))).isQuest, false, 'no report status');
});

test('the name comes from the patient column', () => {
  const name = (...lines) => readHeader(page(1, ...lines)).patient?.family;
  const heading = [[10, 'Patient Information'], [200, 'Specimen Information'], [400, 'Client Information']];
  assert.equal(name(heading, [[200, 'DB066889V'], [400, 'SOME CLINIC']], [[10, 'DOE, JANE'], [200, 'Requisition: 1']]), 'DOE');
  assert.equal(name(heading.map(([x, text], i) => [[200, 10, 400][i], text]).sort((a, b) => a[0] - b[0]), [[10, 'DB066889V'], [200, 'DOE, JANE']]), 'DOE');
  assert.equal(name(heading, [[200, 'DB066889V']]), undefined);
});

test('readHeader with CPL layout', () => {
  const { patient, collected, isQuest } = readHeader(page(1,
    [[10, 'Patient: JANE DOE']], [[10, 'Male DOB: 02/03/1985']], [[10, 'Collection or observation date-time: 01/20/2026 09:41:00']]));
  assert.deepEqual(patient, { family: 'DOE', given: ['JANE'], birthDate: '1985-02-03' });
  assert.match(collected, /^2026-01-20T09:41:00/);
  assert.equal(isQuest, false);
});

test('readHeader with Health Gorilla layout', () => {
  assert.deepEqual(readHeader(page(1, [[10, 'PATIENT INFORMATION:']], [[10, 'Jane Doe']])).patient, { family: 'Doe', given: ['Jane'], birthDate: '' });
});

test('a label and its value in two cells', () => {
  assert.deepEqual(readHeader(page(1, [[10, 'Patient:'], [80, 'DOE, JANE ANN'], [200, 'Date of Birth:'], [300, '2/3/1985']])).patient,
    { family: 'DOE', given: ['JANE', 'ANN'], birthDate: '1985-02-03' });
});

test('a wide gap inside a name', () => {
  const name = (...lines) => {
    const { family, given } = readHeader(page(1, ...lines)).patient;
    return [family, ...given].join();
  };
  // CPL leaves one where a middle name is missing. The helper's cells are 6 pt per character wide.
  assert.equal(name([[10, 'Patient: JANE'], [98, 'DOE'], [126, 'DOB: 02/03/1985']]), 'DOE,JANE');
  assert.equal(name([[10, 'Patient:'], [90, 'JANE'], [124, 'DOE'], [200, 'SOME CLINIC']]), 'DOE,JANE');
  assert.equal(name([[10, 'Patient Information']], [[10, 'DOE,'], [44, 'JANE'], [200, 'SOME CLINIC']]), 'DOE,JANE');
});

test('only the patient\'s name is the patient', () => {
  const name = (...lines) => {
    const { family, given } = readHeader(page(1, ...lines.map((l) => (Array.isArray(l) ? l : [[10, l]])))).patient ?? { family: '', given: [] };
    return [family, ...given].join();
  };
  const [heading, birth] = ['Patient Information', 'DOB: 02/03/1985'];
  assert.equal(name('Patient Name: JANE DOE'), 'DOE,JANE');
  assert.equal(name([[10, 'Patient Name:'], [100, 'DOE, JANE']]), 'DOE,JANE');
  for (const own of [[], [birth], ['Age: 40', 'Sex: F', 'Patient ID: 123', 'Phone (H): 555-0100', 'Fasting: N'], [[[10, 'Gender:'], [60, 'F']]]]) {
    assert.equal(name(heading, ...own, 'Name: Jane Doe', 'Ordering Physician:', 'SMITH, ROBERT'), 'Doe,Jane');
    assert.equal(name(heading, ...own, [[10, 'Name:'], [60, 'Jane Doe']]), 'Doe,Jane');
    assert.equal(name(heading, ...own, 'Jane Doe', 'Springfield, IL'), 'Doe,Jane');
    for (const other of ['Ordering Physician:', 'Ordering Physician: SMITH, ROBERT', 'Ordering Physician', 'Ordered By', 'Provider Information', 'COMPREHENSIVE METABOLIC PANEL',
      'Springfield, IL', '12 Main St', 'Provider ID: 5', 'Test Name', 'Test', 'Female', [[40, 'SMITH, ROBERT']], [[40, 'GLUCOSE'], [200, 'NOT DETECTED']]]) {
      assert.equal(name(heading, ...own, other, 'SMITH, ROBERT'), '', String(other));
    }
  }
  // A label without a value may have it on the next line.
  assert.equal(name(heading, 'Fasting:', 'Not Known'), '');
  // Below a heading in the middle of the page, its column is someone else's.
  assert.equal(name([[250, heading]], 'Name: Jane Doe', [[40, 'PROTEIN'], [250, 'NOT DETECTED']]), '');
  assert.equal(name([[10, 'Patient:'], [80, 'SOME CLINIC']]), '');
});

test('a suffix stays with the family name', () => {
  const name = (text) => {
    const { family, given } = readHeader(page(1, [[10, `Patient: ${text}`]])).patient;
    return [family, ...given];
  };
  assert.deepEqual(name('JOHN DOE JR'), ['DOE JR', 'JOHN']);
  assert.deepEqual(name('John Doe III'), ['Doe III', 'John']);
  assert.deepEqual(name('JOHN DOE, JR'), ['DOE JR', 'JOHN']);
  assert.deepEqual(name('DOE JR., JOHN A'), ['DOE JR.', 'JOHN', 'A']);
  assert.deepEqual(name('DOE, JOHN SR.'), ['DOE SR.', 'JOHN']);
});

test('birth date labels', () => {
  const birth = (text) => readHeader(page(1, [[10, text]])).patient?.birthDate;
  for (const label of ['DOB:', 'Date of Birth:', 'Birth Date:', 'Birthdate:']) assert.equal(birth(`${label} 2/3/1985`), '1985-02-03', label);
  assert.equal(birth('DOB: 02/03/85'), undefined);
});

test('a missing name or birth date', () => {
  const patient = (...lines) => readHeader(page(1, ...lines)).patient;
  assert.deepEqual(patient([[10, 'Patient:'], [80, 'DOB: 02/03/1985']]), { family: '', given: [], birthDate: '1985-02-03' });
  // Only the date right after its label is a birth date.
  assert.deepEqual(patient([[10, 'Patient: JANE DOE']], [[10, 'DOB:'], [80, 'Reported: 01/21/2026']]), { family: 'DOE', given: ['JANE'], birthDate: '' });
  assert.equal(patient([[10, 'Patient ID: 123']], [[10, 'Reported: 01/21/2026']]), null);
});

test('the collection date may be on a later page', () => {
  const lines = [...page(1, [[10, 'Patient: JANE DOE']]), ...page(2, [[10, 'Collected: 01/20/2026']], [[10, 'Collected: 01/22/2026']])];
  assert.equal(readHeader(lines).collected, '2026-01-20');
});

test('a collection time without a timezone', () => {
  const collected = (...texts) => readHeader(page(1, ...texts.map((text) => [[10, text]]))).collected;
  const [bare, panel] = ['Collected: 02/03/2026 04:05 PM', 'LIPID PANEL Collected: 02/03/2026 04:05 PM'];
  const prev = process.env.TZ;
  try {
    for (const zone of ['America/Chicago', 'Asia/Tokyo']) {
      process.env.TZ = zone;
      const local = zone === 'Asia/Tokyo' ? '2026-02-03T16:05:00+09:00' : '2026-02-03T16:05:00-06:00';
      assert.equal(collected(bare, `${panel} UTC`), '2026-02-03T16:05:00+00:00');
      assert.equal(collected(bare, 'Collected: 02/03/2026 05:05 PM UTC', `${panel} UTC`), '2026-02-03T16:05:00+00:00');
      assert.equal(collected(`${bare} EST`, panel), '2026-02-03T16:05:00-05:00');
      assert.equal(collected(`${bare} EST`, `${panel} UTC`), '2026-02-03T16:05:00-05:00');
      // Another time, another day, no zone, or the zone of another time on the line changes nothing.
      for (const later of ['Collected: 02/03/2026 04:05 AM UTC', 'Collected: 02/04/2026 04:05 PM UTC', panel, `${panel}  Received: 02/03/2026 09:05 PM UTC`]) {
        assert.equal(collected(bare, later), local, later);
      }
      assert.equal(collected('Collected: 02/03/2026', `${panel} UTC`), '2026-02-03');
      const report = readCopies([[[10, bare]], [[10, 'Patient: JANE DOE']], HEADER, [[30, `${panel} UTC`]], [[40, 'TRIGLYCERIDES'], [200, '190'], [330, '<150 mg/dL']]]);
      assert.deepEqual([report.collected, report.rows.map((r) => r.collected)], ['2026-02-03T16:05:00+00:00', [null]]);
    }
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
});

test('dropRepeated', () => {
  const head = [[[10, 'Patient ID: 123']], [[10, 'Gender:'], [25, 'F']]];
  const results = [GLUCOSE, CREATININE, FERRITIN];
  const lines = results.flatMap((result, i) => [
    ...page(i + 1, ...head, HEADER, i ? [[10, 'Continued']] : [[10, 'First page']], result), L(750, [[10, `PAGE ${i + 1} OF 3`]], i + 1),
  ]);
  const kept = dropRepeated(lines).map((l) => l.text);
  const text = (cells) => L(0, cells).text;
  assert.deepEqual(kept, [text(HEADER), 'First page', text(GLUCOSE), text(HEADER), text(CREATININE), text(HEADER), text(FERRITIN)]);
  const single = lines.filter((l) => l.page === 1);
  assert.deepEqual(dropRepeated(single), single);
});

test('dropRepeated keeps results and lines of one page in a 2-page copy', () => {
  const lines = [
    ...page(1, [[10, 'Patient ID: 123']], GLUCOSE, CREATININE),
    ...page(2, [[10, 'Patient ID: 123']], [[10, 'Only here']], [[40, 'GLUCOSE'], [200, '91'], [330, '65-99 mg/dL']]),
  ];
  assert.deepEqual(dropRepeated(lines), lines.filter((l) => !l.text.startsWith('Patient')));
});

test('dropRepeated keeps every line that describes a table', () => {
  const dates = [[200, '02/03/2026'], [260, '03/03/2025']];
  const header = [[40, 'Test'], [200, 'Result'], [330, 'Reference Range']];
  const dated = [[40, 'Test'], [200, '02/03/2026'], [260, '03/03/2025'], [330, 'Reference Range']];
  const risk = [[40, 'Test'], [200, 'Low Risk'], [260, 'High Risk']];
  for (const table of [[dates, header], [header, dates], [dated], [risk]]) {
    const lines = [...page(1, ...table, GLUCOSE), ...page(2, ...table, CREATININE)];
    assert.deepEqual(dropRepeated(lines), lines);
  }
  const lines = [...page(1, dates, GLUCOSE, header, GLUCOSE), ...page(2, dates, CREATININE, header, CREATININE)];
  assert.equal(dropRepeated(lines).length, 6, 'dates that are not next to a header');
});

test('only the page number may differ in a repeated line', () => {
  const kept = (...footers) => dropRepeated(footers.flatMap((text, i) => page(i + 1, [[10, text]]))).length;
  for (const footer of [(n) => `Page ${n}`, (n) => `Page: ${n} of 3`, (n) => `Page ${n}/3`, (n) => `${n} of 3`, (n) => `${n}/3`, (n) => `Final  ${n} of 3`,
    (n) => `${n} of 3  Final`, (n) => `Pg. ${n}`, (n) => `PG ${n} OF 3`, String]) {
    assert.equal(kept(footer(1), footer(2), footer(3)), 0, footer(1));
  }
  assert.equal(kept('Room 1', 'Room 2', 'Room 3'), 3);
  // Any other lone number may be a result.
  for (const numbers of [['88', '131'], ['2', '3'], ['2', '1'], ['0', '1', '2']]) assert.equal(kept(...numbers), numbers.length, numbers.join());
  const second = [...page(3, [[10, '1']]), ...page(4, [[10, '2']])];
  assert.equal(dropRepeated(second).length, 0, "counted from the copy's first page");
  assert.equal(kept('ANA TITER  1/80', 'ANA TITER  1/160', 'ANA TITER  1/80'), 3);
});

test('dates and results that differ between pages are kept', () => {
  const glucose = (value) => [[40, 'GLUCOSE'], [200, value], [330, '65-99 mg/dL']];
  const collected = (date) => [[10, `Collected: ${date}`]];
  const name = [[10, 'Patient: DOE, JANE']];
  const rows = (...pages) => read(pages.flatMap((lines, i) => page(i + 1, name, ...lines))).rows.map((r) => [r.value.text, r.collected, ...r.issues]);
  assert.deepEqual(rows([HEADER, glucose('88')], [HEADER, glucose('131')]), [['88', null], ['131', null]]);
  const [first, second] = [collected('01/20/2026'), collected('06/20/2025')];
  assert.deepEqual(rows([first, HEADER, glucose('88')], [second, HEADER, glucose('131')]), [['88', null], ['131', '2025-06-20']]);
  assert.deepEqual(rows([first, HEADER, glucose('88')], [second, HEADER, glucose('131')], [second, HEADER, CREATININE]),
    [['88', null], ['131', '2025-06-20'], ['0.8', '2025-06-20']]);
  // An undated heading between that line and the results makes the date unsure.
  const panel = [[30, 'METABOLIC PANEL']];
  for (const head of [[HEADER, panel], [panel, HEADER]]) {
    assert.deepEqual(rows([first, HEADER, glucose('88')], [second, ...head, glucose('131')]), [['88', null], ['131', '2025-06-20', 'unclear-layout']]);
    assert.deepEqual(rows([first, ...head, glucose('88')], [second, HEADER, glucose('131')], [second, ...head, CREATININE]),
      [['88', null], ['131', '2025-06-20'], ['0.8', '2025-06-20', 'unclear-layout']]);
  }
  // The report's date on every page is part of the page header. Other dates are kept.
  assert.equal(dropRepeated([...page(1, name, first), ...page(2, name, first)]).length, 0);
  assert.deepEqual(dropRepeated([...page(1, first, second), ...page(2, first, second)]).map((l) => l.text), ['Collected: 06/20/2025', 'Collected: 06/20/2025']);
  // So page 2's extra date also counts on page 3, but is unsure there.
  assert.deepEqual(rows([first, HEADER, glucose('88')], [first, second, HEADER, glucose('131')], [first, HEADER, panel, CREATININE]),
    [['88', null], ['131', '2025-06-20'], ['0.8', '2025-06-20', 'unclear-layout']]);
});

test('an undated panel after a dated one', () => {
  const rows = (...pages) => read(pages.flatMap((lines, i) => page(i + 1, ...lines))).rows.map((r) => [r.value.text, r.collected, ...r.issues]);
  const collected = (text) => [[10, text]];
  const first = collected('Collected: 01/20/2026');
  const panel = [[30, 'METABOLIC PANEL']];
  for (const heading of [[[[30, 'THYROID']], [[30, 'Collected: 06/21/2025']]], [[[30, 'THYROID Collected: 06/21/2025']]]]) {
    assert.deepEqual(rows([first, HEADER, ...heading, GLUCOSE, panel, CREATININE]), [['88', '2025-06-21'], ['0.8', '2025-06-21', 'unclear-layout']]);
  }
  for (const date of ['01/20/2026', '01/20/2026 09:41 AM']) {
    assert.deepEqual(rows([collected(`Collected: ${date}`), HEADER, [[30, 'THYROID']], collected('Collected: 01/20/2026'), GLUCOSE, panel, CREATININE]), [['88', null], ['0.8', null]]);
    assert.deepEqual(rows([first, HEADER, GLUCOSE], [collected(`Collected: ${date}`), HEADER, panel, CREATININE]), [['88', null], ['0.8', null]]);
  }
  assert.deepEqual(rows([first, HEADER, GLUCOSE], [collected('JANE DOE Collected: 06/20/2025'), HEADER, CREATININE, panel, FERRITIN]),
    [['88', null], ['0.8', '2025-06-20'], ['50', '2025-06-20', 'unclear-layout']]);
});

test('a dated panel over page breaks', () => {
  const rows = (...pages) => read(pages.flatMap((lines, i) => page(i + 1, ...lines))).rows.map((r) => [r.value.text, r.collected, ...r.issues]);
  const panel = [[30, 'METABOLIC PANEL']];
  const sodium = [[40, 'SODIUM'], [200, '80'], [330, '135-146 mmol/L']];
  // Function's page header prints UTC without saying so.
  for (const [date, zone, own] of [['06/21/2025', '', '2025-06-21'], ['06/21/2025 04:05 PM', ' UTC', '2025-06-21T16:05:00+00:00']]) {
    const header = [[10, `Collected: ${date.replace('06/21/2025', '01/20/2026')}`]];
    const lipids = [[30, `LIPID PANEL Collected: ${date}${zone}`]];
    const thyroid = [[30, `THYROID PANEL Collected: ${date.replace('06/21/2025', '01/20/2026')}${zone}`]];
    const start = [header, HEADER, lipids, GLUCOSE];
    const [one, two, three] = ['88', '0.8', '50'].map((value) => [value, own]);
    assert.deepEqual(rows(start, [header, HEADER, CREATININE]), [one, two]);
    assert.deepEqual(rows(start, [header, HEADER, CREATININE], [header, HEADER, FERRITIN]), [one, two, three]);
    assert.deepEqual(rows(start, [header, HEADER, CREATININE, panel, FERRITIN]), [one, two, [...three, 'unclear-layout']]);
    assert.deepEqual(rows(start, [header, HEADER, panel, CREATININE], [header, HEADER, thyroid, FERRITIN, panel, sodium]),
      [one, [...two, 'unclear-layout'], ['50', null], ['80', null]]);
    // A line on two pages may be a page header, also when it names a panel.
    const unsure = ['0.8', '50'].map((value) => [value, null, 'unclear-layout']);
    assert.deepEqual(rows(start, [header, HEADER, thyroid, CREATININE], [header, HEADER, thyroid, FERRITIN]), [one, ...unsure]);
    // When a page lacks the header, its date isn't dropped, and may stand inside the panel.
    assert.deepEqual(rows(start, [header, HEADER, CREATININE], [header, HEADER, FERRITIN], [[[10, 'Performing Laboratory']]]), [one, ...unsure]);
    assert.deepEqual(rows([[[10, 'SOME CLINIC']], ...start], [header, HEADER, [[30, 'LIPID PANEL (continued)']], CREATININE]), [one, unsure[0]]);
    // Page 1 has a longer header.
    assert.deepEqual(rows([[[10, 'SOME CLINIC']], ...start], [header, HEADER, CREATININE], [header, HEADER, FERRITIN]), [one, two, three]);
  }
});

test('a urine sample a few minutes after the blood draw', () => {
  const at = (heading, time) => [[30, `${heading}Collected: 01/20/2026 ${time} AM`]];
  const rows = (urine) => read([
    page(1, at('', '08:15'), HEADER, at('LIPID PANEL ', '08:15'), GLUCOSE, at('URINALYSIS ', '08:20'), [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']], ...urine),
    page(2, HEADER, at('FERRITIN ', '08:15'), FERRITIN), page(3, HEADER, at('CREATININE ', '08:15'), CREATININE),
  ].flat()).rows.map((r) => [r.value.text, r.collected?.slice(0, 16) ?? null, ...r.issues]);
  assert.deepEqual(rows([]), [['88', null], ['YELLOW', '2026-01-20T08:20'], ['50', null], ['0.8', null]]);
  const tsh = [[40, 'TSH'], [200, '9.1'], [330, '0.40-4.50 mIU/L']];
  assert.deepEqual(rows([[[30, 'THYROID PANEL']], tsh])[2], ['9.1', null]);
  // The same heading on pages 2 and 3 is kept, because its time isn't the report's.
  const both = [page(1, at('', '08:15'), HEADER, GLUCOSE), page(2, HEADER, at('IRON ', '08:20'), FERRITIN), page(3, HEADER, at('IRON ', '08:20'), CREATININE)];
  assert.deepEqual(read(both.flat()).rows.map((r) => r.collected?.slice(0, 16) ?? null), [null, '2026-01-20T08:20', '2026-01-20T08:20']);
});

test('a page header that names a panel', () => {
  const name = [[10, 'Patient: DOE, JANE']];
  const urine = [HEADER, [[30, 'URINALYSIS, COMPLETE']], [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]];
  const tests = [[[40, 'GLUCOSE'], [200, '150'], [330, '<15 mg/dL']], [[40, 'WBC'], [200, '9'], [330, '0-5 /HPF']]];
  const lipids = [HEADER, [[30, 'LIPID PANEL Collected: 06/21/2025']], GLUCOSE];
  const longer = [[10, 'SOME STREET']];
  const last = [[[10, 'Performing Laboratory']]];
  for (const text of ['Order: Comprehensive Metabolic Panel', 'SOME CLINICAL CHEMISTRY LAB', 'Wellness Profile']) {
    for (const number of [() => [], (n) => [[450, `Page ${n} of 4`]]]) {
      const rows = (first, ...pages) => read(pages.flatMap((lines, i) => page(i + 1, name, ...(i ? [] : first), [[10, text], [300, 'Collected: 01/20/2026'], ...number(i + 1)], ...lines))).rows;
      for (const first of [[], [longer]]) {
        for (const pages of [[[HEADER, ...tests]], [[HEADER, tests[0]], [HEADER, tests[1]]], [[HEADER, tests[0]], [HEADER, tests[1]], last]]) {
          const found = rows(first, urine, ...pages).slice(1);
          assert.deepEqual(found.map((r) => r.value.text), ['150', '9'], text);
          assert.ok(found.every((r) => r.entry.id.startsWith('urine-') || r.issues.includes('unclear-layout')), text);
        }
        for (const pages of [[[HEADER, CREATININE]], [[HEADER, CREATININE], [HEADER, FERRITIN]]]) {
          const found = rows(first, lipids, ...pages).slice(1);
          assert.ok(found.every((r) => r.collected === '2025-06-21' || r.issues.includes('unclear-layout')), text);
        }
      }
      // Page 1 may have another header.
      const header = (n) => [[10, text], [300, 'Collected: 01/20/2026'], ...number(n)];
      const later = (first, second, third) => read([...page(1, name, [[10, 'Collected: 01/20/2026']], ...first), ...page(2, name, header(2), HEADER, second), ...page(3, name, header(3), HEADER, third)]).rows.slice(1);
      assert.deepEqual(later(urine, ...tests).map((r) => [r.value.text, r.entry.id.startsWith('urine-') || r.issues.includes('unclear-layout')]), [['150', true], ['9', true]], text);
      assert.deepEqual(later(lipids, CREATININE, FERRITIN).map((r) => [r.value.text, r.collected, ...r.issues]), [['0.8', null, 'unclear-layout'], ['50', null, 'unclear-layout']], text);
      // At the same height on every page it is dropped.
      assert.deepEqual(rows([], urine, [HEADER, ...tests]).map((r) => r.entry.id), ['urine-color', 'urine-glucose', 'urine-wbc'], text);
      assert.deepEqual(rows([], lipids, [HEADER, CREATININE]).map((r) => [r.collected, ...r.issues]), [['2025-06-21'], ['2025-06-21']], text);
    }
  }
});

test('page numbers without "page"', () => {
  const name = [[10, 'Patient: DOE, JANE']];
  const glucose = (value) => [[40, 'GLUCOSE'], [200, value], [330, '<15 mg/dL']];
  const pages = [[HEADER, [[30, 'URINALYSIS, COMPLETE']], [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]],
    [HEADER, glucose('150')], [HEADER, glucose('160'), [[40, 'WBC'], [200, '9'], [330, '0-5 /HPF']]]];
  const ids = (toPage) => read(pages.flatMap((lines, i) => toPage(lines, i + 1))).rows.map((r) => [r.entry?.id, r.value.text]);
  for (const number of [String, (n) => `Pg. ${n}`, (n) => `${n} of 3  Final`]) {
    const cells = (n) => number(n).split('  ').map((text, i) => [10 + 100 * i, text]);
    for (const toPage of [(lines, n) => page(n, cells(n), name, ...lines), (lines, n) => [...page(n, name, ...lines), L(750, cells(n), n)]]) {
      assert.deepEqual(ids(toPage), [['urine-color', 'YELLOW'], ['urine-glucose', '150'], ['urine-glucose', '160'], ['urine-wbc', '9']], number(1));
    }
  }
});

test('a page header that names a panel, with the page number as a fraction', () => {
  const urine = [[30, 'URINALYSIS, COMPLETE']];
  const tests = [[[40, 'CREATININE'], [200, '120'], [330, '20-320 mg/dL']], [[40, 'SODIUM'], [200, '80'], [330, '28-272 mmol/L']]];
  const rows = (header) => read([[urine, [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]], tests, [[[30, 'IRON PANEL']], FERRITIN]]
    .flatMap((lines, i) => page(i + 1, header(i + 1), [[10, 'Patient: DOE, JANE']], HEADER, ...lines))).rows.map((r) => r.entry?.id);
  for (const header of [(n) => [[10, 'Clinical Chemistry Report'], [400, `${n}/3`]], (n) => [[10, `Clinical Chemistry Report ${n} / 3`]]]) {
    assert.deepEqual(rows(header), ['urine-color', 'urine-creatinine', 'urine-sodium', 'ferritin'], String(header(1)));
  }
  // Only this page's number over the number of pages: any other fraction may be a titer.
  for (const texts of [['1/80', '1/160'], ['1/4', '2/4'], ['2/2', '1/2'], ['x1/2', 'x2/2'], ['1/2 a', '2/2 a']]) {
    assert.equal(dropRepeated(texts.flatMap((text, i) => page(i + 1, [[10, 'SOME TEXT'], [400, text]]))).length, 2, texts.join());
  }
  assert.equal(dropRepeated(['1/2', '2/2'].flatMap((text, i) => page(i + 1, [[10, 'SOME TEXT'], [400, text]]))).length, 0);
});

test('a value and its flag drawn twice for bold are read once', () => {
  const ldl = [[40, 'LDL CHOLESTEROL'], [260, '131'], [260.4, '131'], [300, 'H'], [300.4, 'H'], [330, '<100 mg/dL']];
  const [row, ...more] = readCopies([HEADER, ldl]).rows;
  assert.deepEqual([row.entry.id, row.value.text, row.flag, row.unit, row.range.text, row.issues, more], ['ldl-cholesterol', '131', 'H', 'mg/dL', '<100', [], []]);
});

test('the same result on every page is kept', () => {
  const name = [[10, 'Patient: DOE, JANE']];
  const rows = (dates, ...lines) => read(dates.flatMap((date, i) => page(i + 1, name, [[10, `Collected: ${date}`]], HEADER, ...lines))).rows
    .map((r) => [r.entry?.id, r.value.text, r.collected]);
  const total = [[[40, 'CHOLESTEROL,'], [200, '250'], [330, '<200 mg/dL']], [[40, 'TOTAL']]];
  const color = [[[30, 'URINALYSIS, COMPLETE']], [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]];
  for (const [id, text, ...lines] of [['glucose', '88', GLUCOSE], ['cholesterol-total', '250', ...total], ['urine-color', 'YELLOW', ...color]]) {
    const [one, two] = [[id, text, null], [id, text, '2025-06-20']];
    assert.deepEqual(rows(['01/20/2026', '06/20/2025'], ...lines), [one, two], id);
    assert.deepEqual(rows(['01/20/2026', '06/20/2025', '06/20/2025'], ...lines), [one, two], id);
    assert.deepEqual(rows(['01/20/2026', '01/20/2026'], ...lines), [one], id);
  }
});

test('a urine line on every page is kept', () => {
  const name = [[10, 'Patient: DOE, JANE']];
  const glucose = [[40, 'GLUCOSE'], [200, '150'], [330, '<15 mg/dL']];
  const wbc = [[40, 'WBC'], [200, '9'], [330, '0-5 /HPF']];
  const bloodRows = (...pages) => read(pages.flatMap((lines, i) => page(i + 1, name, ...lines))).rows
    .filter((r) => r.entry && !/urin/i.test(r.entry.name) && !r.issues.includes('unclear-layout')).map((r) => r.entry.id);
  for (const urine of ['Specimen Type: Urine', 'URINALYSIS, COMPLETE']) {
    const head = [[10, urine]];
    assert.deepEqual(bloodRows([head, [[40, 'CREATININE'], [200, '120'], [330, '20-275 mg/dL']]], [head, glucose]), [], urine);
    assert.deepEqual(bloodRows([head, [[40, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']], [[40, 'PH'], [200, '9.5'], [330, '5.0-8.0']]], [head, glucose]), [], urine);
    assert.deepEqual(bloodRows([HEADER, FERRITIN], [head, glucose], [head, wbc]), ['ferritin'], urine);
  }
  for (const both of ['Specimens: Serum, Urine', 'Plasma / Urine', 'Whole Blood and Urine']) {
    assert.equal(dropRepeated([...page(1, [[10, both]]), ...page(2, [[10, both]])]).length, 0, both);
  }
});

test('readReport merge', () => {
  const first = [HEADER, GLUCOSE, CREATININE, [[40, 'MADE UP TEST'], [200, '5'], [330, '1-9 mg/dL']], [[40, 'OTHER TEST'], [200, '7'], [330, '1-9 mg/dL']]];
  const quest = [...QUEST, HEADER, [[40, 'GLUCOSE'], [200, '89'], [330, '65-99 mg/dL']], [[40, 'Made-up test'], [200, '6'], [330, '1-9 mg/dL']]];
  const two = readCopies(first, quest);
  assert.equal(two.copies, 2);
  assert.equal(two.primaryIsQuest, true);
  assert.equal(two.hasText, true);
  const merged = [['glucose', 1, '89'], ['Made-up test', 1, '6'], ['creatinine', 0, '0.8'], ['OTHER TEST', 0, '7']];
  assert.deepEqual(summary(two.rows), merged);
  assert.deepEqual(summary(two.otherRows), [['glucose', 0, '88'], ['creatinine', 0, '0.8'], ['MADE UP TEST', 0, '5'], ['OTHER TEST', 0, '7']]);
  assert.ok(two.pdfText.startsWith(`Patient: JANE DOE\n${L(0, HEADER).text}\n${L(0, GLUCOSE).text}\n`));

  const three = readCopies(first, quest, [HEADER, CREATININE, FERRITIN]);
  assert.equal(three.copies, 3);
  assert.deepEqual(summary(three.rows), [...merged, ['ferritin', 2, '50']]);
  assert.equal(three.otherRows.length, 6);
});

test('readReport fills a missing value from the other copy', () => {
  assert.deepEqual(summary(readCopies([HEADER, FERRITIN], [...QUEST, HEADER, NO_FERRITIN, GLUCOSE]).rows), [['ferritin', 0, '50'], ['glucose', 1, '88']]);
  assert.deepEqual(summary(readCopies([HEADER, NO_FERRITIN], [...QUEST, HEADER, NO_FERRITIN, GLUCOSE]).rows), [['ferritin', 1, null], ['glucose', 1, '88']]);
  // The primary copy can name it twice, and the second copy may lack the value too.
  assert.deepEqual(summary(readCopies([...QUEST, HEADER, NO_FERRITIN, GLUCOSE, NO_FERRITIN], [HEADER, NO_FERRITIN], [HEADER, FERRITIN]).rows),
    [['ferritin', 2, '50'], ['glucose', 0, '88']]);
  assert.deepEqual(summary(readCopies([...QUEST, HEADER, GLUCOSE], [HEADER, NO_FERRITIN], [HEADER, FERRITIN]).rows), [['glucose', 0, '88'], ['ferritin', 2, '50']]);
});

test('a row without a value gives way', () => {
  assert.deepEqual(summary(readCopies([HEADER, NO_FERRITIN, GLUCOSE, FERRITIN]).rows), [['glucose', 0, '88'], ['ferritin', 0, '50']]);
});

test('the same result printed twice', () => {
  const omega = (name, value, range = []) => [[40, name], [200, value], ...range.map((text) => [330, text])];
  const rows = (...lines) => readCopies([HEADER, ...lines]).rows.map((r) => [r.name, r.value?.text ?? null, r.range?.text ?? null]);
  const [bare, full] = [omega('OMEGA-3 TOTAL', '9.5', ['%']), omega('EPA+DPA+DHA', '9.50', ['>5.4 %'])];
  for (const lines of [[bare, full], [full, bare], [bare, full, bare]]) assert.deepEqual(rows(...lines), [['EPA+DPA+DHA', '9.50', '>5.4']]);
  assert.deepEqual(rows(bare, GLUCOSE, bare), [['OMEGA-3 TOTAL', '9.5', null], ['GLUCOSE', '88', '65-99']]);
  assert.deepEqual(rows(omega('ANA SCREEN, IFA', 'NEGATIVE', ['NEGATIVE']), omega('ANA SCREEN, IFA', 'Negative', ['NEGATIVE'])), [['ANA SCREEN, IFA', 'NEGATIVE', 'NEGATIVE']]);
  // Another value, comparator, unit or date is another result.
  for (const other of [omega('EPA+DPA+DHA', '9.6', ['>5.4 %']), omega('EPA+DPA+DHA', '<9.5', ['>5.4 %']), omega('EPA+DPA+DHA', '9.5', ['>5.4 mg/L'])]) {
    assert.equal(rows(bare, other).length, 2, other.join());
  }
  assert.equal(rows(omega('EPA+DPA+DHA', '<9.5', ['>5.4 %']), omega('EPA+DPA+DHA', '>9.5', ['>5.4 %'])).length, 2);
  assert.equal(rows([[40, 'MADE UP TEST'], [200, '5'], [330, '1-9 mg/dL']], [[40, 'MADE UP TEST'], [200, '5'], [330, '1-9 mg/dL']]).length, 2, 'unrecognized');
  const dated = (date) => [[30, `SOME PANEL Collected: ${date}`]];
  const report = [...QUEST, [[10, 'Collected: 01/20/2026']], [[10, 'FIRST PANEL']], HEADER, bare];
  assert.equal(readCopies([...report, dated('01/21/2026'), full]).rows.length, 2);
  // A row without a date has the report's.
  assert.equal(readCopies([...report, dated('01/20/2026'), full]).rows.length, 1);
  // Each copy is cleaned on its own.
  const { rows: merged, otherRows } = readCopies([...QUEST, HEADER, bare, full], [HEADER, full, bare]);
  assert.deepEqual([summary(merged), summary(otherRows)], [[['omega-3-total', 0, '9.50']], [['omega-3-total', 1, '9.50']]]);
});

test('EPA, DPA and DHA on three lines are never the omega-3 total', () => {
  const lines = [[[40, 'EPA'], [200, '9.5'], [330, '0.2-1.5 %']], [[40, 'DPA']], [[40, 'DHA']]];
  assert.deepEqual(summary(readCopies([HEADER, ...lines]).rows), [['epa', 0, '9.5'], ['dpa', 0, null], ['dha', 0, null]]);
  const risk = [[40, 'Test'], [200, 'Low Risk'], [260, 'High Risk']];
  assert.deepEqual(summary(readCopies([risk, ...lines]).rows), [['epa', 0, null], ['dpa', 0, null], ['dha', 0, null]]);
});

/** Test or name, copy, value and issues of each row. */
const outcome = (rows) => rows.map((r) => [r.entry?.id ?? r.name, r.copy, r.value?.text ?? null, ...r.issues]);
const UNREAD = [[40, 'FERRITIN'], [200, '3#.x7'], [330, '16-232 ng/mL']];
const MYSTERY = [[75, 'MYSTERY MARKER'], [200, '31.7'], [330, '11-43 ng/mL']];

test('a result that only one copy can read is one row with its value', () => {
  const [glucose0, glucose1] = [0, 1].map((copy) => ['glucose', copy, '88']);
  const atNames = [[40, 'MYSTERY MARKER'], ...MYSTERY.slice(1)];
  for (const [unread, read, id, value] of [[UNREAD, FERRITIN, 'ferritin', '50'], [[[40, 'FERRITIN']], FERRITIN, 'ferritin', '50'], [MYSTERY, atNames, 'MYSTERY MARKER', '31.7']]) {
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, read], [...QUEST, HEADER, GLUCOSE, unread]).rows), [glucose1, [id, 0, value]], id);
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, unread], [...QUEST, HEADER, GLUCOSE, read]).rows), [glucose1, [id, 1, value]], id);
    // Read by no copy, or only printed in one.
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, unread], [...QUEST, HEADER, GLUCOSE, unread]).rows), [glucose1, [id, 1, null, 'not-read']], id);
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, unread], [...QUEST, HEADER, GLUCOSE]).rows), [glucose1, [id, 0, null, 'not-read']], id);
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, unread, unread]).rows), [glucose0, [id, 0, null, 'not-read']], id);
  }
});

test('a result that one copy gives and another one leaves out is never lost', () => {
  for (const [first, quest, copy] of [[UNREAD, NO_FERRITIN, 0], [NO_FERRITIN, UNREAD, 1]]) {
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, first], [...QUEST, HEADER, GLUCOSE, quest]).rows), [['glucose', 1, '88'], ['ferritin', copy, null, 'not-read']]);
  }
  for (const lines of [[NO_FERRITIN, UNREAD], [UNREAD, NO_FERRITIN]]) {
    assert.deepEqual(outcome(readCopies([HEADER, GLUCOSE, ...lines]).rows), [['glucose', 0, '88'], ['ferritin', 0, null, 'not-read']]);
  }
});

test("a second result of a test that can't be read is kept", () => {
  assert.deepEqual(outcome(readCopies([HEADER, FERRITIN, UNREAD]).rows), [['ferritin', 0, '50'], ['ferritin', 0, null, 'not-read']]);
  assert.deepEqual(outcome(readCopies([HEADER, [[40, 'FERRITIN']], FERRITIN]).rows), [['ferritin', 0, '50']], 'a title');
});

test('a result printed at the same place on every page is kept', () => {
  const name = [[10, 'Patient: DOE, JANE']];
  const unknown = [[40, 'MADE UP TEST'], [200, '7.3'], [330, '1.9-9.1 mg/dL']];
  for (const [line, ...expected] of [[unknown, 'MADE UP TEST', '7.3'], [[[40, 'MADE UP TEST'], [200, 'REACTIVE'], [330, 'NON-REACTIVE']], 'MADE UP TEST', 'REACTIVE'],
    [[[40, 'MADE UP TEST'], [200, 'A REACTIVE'], [330, 'NON-REACTIVE']], 'MADE UP TEST', 'A REACTIVE'],
    [[[40, 'BLOOD TYPE'], [200, 'O POSITIVE']], 'BLOOD TYPE', 'O POSITIVE'],
    [UNREAD, 'ferritin', null], [NO_FERRITIN, 'ferritin', null], [MYSTERY, 'MYSTERY MARKER', null]]) {
    for (const pages of [2, 3]) {
      const { rows } = read(Array.from({ length: pages }, (_, i) => page(i + 1, name, [[10, 'Account'], [200, '7731902'], [330, 'Active']], HEADER, line)).flat());
      const found = rows.map((r) => [r.entry?.id ?? r.name, r.value?.text ?? null]);
      assert.deepEqual(found[0], expected);
      assert.ok(found.every(([id]) => id === expected[0]), 'no page header');
    }
  }
});

test('an address with a zip code on every page is no result', () => {
  for (const address of [[[10, 'SOME CLINIC'], [200, '4417 MADE UP ST'], [330, '98765-4321']], [[40, 'SOME CLINIC'], [200, '4417'], [330, '98765-4321']]]) {
    const pages = [GLUCOSE, FERRITIN, CREATININE].map((test, i) => page(i + 1, address, HEADER, test));
    assert.deepEqual(read(pages.flat()).rows.map((r) => r.entry?.id), ['glucose', 'ferritin', 'creatinine'], address.join());
  }
});

test('an unclear layout stays flagged through the merge', () => {
  const unclear = [[40, 'FERRITIN'], [200, '50'], [260, '61'], [330, '16-232 ng/mL']];
  const { rows } = readCopies([HEADER, unclear], [...QUEST, HEADER, NO_FERRITIN, GLUCOSE]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.issues]), [['ferritin', ['unclear-layout']], ['glucose', []]]);
});

test('a page break inside a urine panel', () => {
  const head = [[[10, 'Patient ID: 123']], [[10, 'Gender: F'], [200, 'Client: SOME CLINIC']]];
  const { rows } = read([
    ...page(1, ...head, HEADER, [[43.5, 'URINALYSIS, COMPLETE']], [[53.5, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]),
    ...page(2, ...head, HEADER, [[53.5, 'GLUCOSE'], [200, 'NEGATIVE'], [330, 'NEGATIVE']]),
  ]);
  assert.deepEqual(summary(rows), [['urine-color', 0, 'YELLOW'], ['urine-glucose', 0, 'NEGATIVE']]);
});

test('a page header inside a urine panel', () => {
  const { rows } = read([
    ...page(1, HEADER, [[43.5, 'URINALYSIS, COMPLETE']], [[53.5, 'COLOR'], [200, 'YELLOW'], [330, 'YELLOW']]),
    ...page(2, [[10, 'DOE, JANE']], [[10, 'DOB: 02/03/1985']], [[10, 'Collected: 02/03/2026']], [[53.5, 'GLUCOSE'], [200, '150'], [330, '<15 mg/dL']]),
  ]);
  assert.deepEqual(rows.map((r) => [r.entry.id, r.issues]), [['urine-color', []], ['glucose', ['unclear-layout']]]);
});

const details = (name, birthDate, collected) => [[[10, `Patient: ${name}`]], [[10, `DOB: ${birthDate}`]], [[10, `Collected: ${collected}`]], [[10, 'SOME CLINIC']]];

test('two reports in one PDF', () => {
  const jane = ['DOE, JANE', '02/03/1985', '01/20/2026 / 18:30 EST'];
  const second = (...header) => {
    const { rows, otherRows, copies, otherReports } = readParts([...QUEST, ...details(...jane), HEADER, GLUCOSE], [...details(...header), HEADER, FERRITIN]);
    assert.equal(copies + otherReports, 2);
    assert.deepEqual([rows.length, otherRows.length], copies === 2 ? [2, 1] : [1, 0]);
    return otherReports;
  };
  for (const other of [['ROE, JANE', jane[1], jane[2]], ['DOE, JOHN', jane[1], jane[2]], ['DOE, JOHN', '', jane[2]], ['DOE, JOHN', '02/03/85', jane[2]], [jane[0], '02/04/1985', jane[2]],
    ['', '', jane[2]], ['', '', ''], [jane[0], jane[1], '01/23/2026'], [jane[0], jane[1], '01/21/2026'], [jane[0], jane[1], '06/20/2025'],
    [jane[0], jane[1], '01/21/2026 / 23:30 UTC'], [jane[0], jane[1], '01/21/2026 / 18:35 EST'], [jane[0], jane[1], '01/21/2026 / 08:30 EST']]) {
    assert.equal(second(...other), 1, other.join());
  }
  for (const same of [jane, ['Jane Doe', jane[1], '01/20/2026'], ['J DOE', '', '01/20/2026'], ['Jane Ann Doe', jane[1], '01/20/2026 / 23:30 UTC'],
    [jane[0], jane[1], '01/21/2026 / 08:29 EST'], ['', jane[1], jane[2]], [jane[0], '', '']]) {
    assert.equal(second(...same), 0, same.join());
  }
});

test('reports without a time are copies only if they share a day', () => {
  const parts = (...dates) => readParts(...dates.map((date, i) => [...details('DOE, JANE', '02/03/1985', date), HEADER, GLUCOSE, [CREATININE, FERRITIN][i]]));
  for (const [a, b, isCopy] of [['01/15/2026', '01/16/2026'], ['01/15/2026 8:10 AM CST', '01/16/2026'], ['01/16/2026 8:10 AM CST', '01/15/2026'], ['01/15/2026 7:30 PM CST', '01/17/2026'],
    ['01/15/2026', '01/15/2026', true], ['01/15/2026 8:10 AM CST', '01/15/2026', true],
    // Function prints UTC, where the evening is already the next day.
    ['01/15/2026 7:30 PM CST', '01/16/2026', true], ['01/15/2026 7:30 PM CST', '01/15/2026', true]]) {
    for (const dates of [[a, b], [b, a]]) {
      const { copies, otherReports, rows } = parts(...dates);
      assert.deepEqual([copies, otherReports], isCopy ? [2, 0] : [1, 1], dates.join());
      assert.deepEqual(summary(rows), [['glucose', 0, '88'], ['creatinine', 0, '0.8'], ...(isCopy ? [['ferritin', 1, '50']] : [])], dates.join());
    }
  }
});

test('a date that does not exist is no date', () => {
  const panel = (date) => [[[30, `THYROID PANEL Collected: ${date}`]], [[40, 'TSH'], [200, '2.1'], [330, '0.40-4.50 mIU/L']]];
  const dates = (own, date) => {
    const { collected, rows } = readParts([...details('DOE, JANE', '02/03/1985', own), HEADER, GLUCOSE, ...panel(date)]);
    return [collected, ...rows.map((r) => r.collected)];
  };
  assert.deepEqual(dates('01/15/2026', '14/55/2026'), ['2026-01-15', null, null]);
  // Without its own date the panel gets the report's, which may be wrong.
  for (const [date, issues] of [['14/55/2026', ['unclear-layout']], ['20/01/2026 / 08:10 EST', ['unclear-layout']], ['01/15/2026 / 25:10 EST', ['unclear-layout']], ['01/15/2026', []]]) {
    const { rows } = readParts([...details('DOE, JANE', '02/03/1985', '01/15/2026'), HEADER, GLUCOSE, ...panel(date)]);
    assert.deepEqual(rows.map((r) => r.issues), [[], issues], date);
  }
  // "1:80" on the next line of a heading is no time.
  assert.deepEqual(readParts([...details('DOE, JANE', '02/03/1985', '01/15/2026'), HEADER, [[30, 'THYROID PANEL Collected: 06/20/2025']], [[40, '1:80 DILUTION']], panel('')[1]]).rows.map((r) => r.collected), ['2025-06-20']);
  // The member has to give the report's date then. A panel's may be of another day.
  assert.deepEqual(dates('16/01/2026', '05/01/2026'), [null, null, '2026-05-01']);
});

test('two people are kept apart whatever the footer', () => {
  for (const footer of ['Page 1', 'Page: 1 of 1', 'Page 1/1', '1 of 1', '', 'Page 2 of 2']) {
    const report = read([
      ...page(1, ...details('DOE, JANE', '02/03/1985', '01/20/2026'), HEADER, GLUCOSE, CREATININE, [[10, footer.replace('2 of', '1 of')]]),
      ...page(2, ...details('ROE, JOHN', '05/06/1970', '01/20/2026'), HEADER, FERRITIN, [[10, footer]]),
    ]);
    assert.deepEqual([report.patient.family, report.copies, report.otherReports, report.rows.length], ['DOE', 1, 1, 2], footer);
  }
});

test('copies may print one name in different ways', () => {
  const otherReports = (a, b) => readParts([...details(a, '', ''), HEADER, GLUCOSE], [...details(b, '', ''), HEADER, GLUCOSE]).otherReports;
  for (const [a, b] of [['VAN DYKE, JANE', 'Jane Van Dyke'], ['OBRIEN, SHAUN', "Shaun O'Brien"], ['MUNOZ, ANA', 'Ana Mu\u00f1oz'], ['MUNOZ, ANA', 'Ana Mun\u0303oz'],
    ['GARCIA LOPEZ, ANA', 'Ana Garc\u00eda-L\u00f3pez'], ['SMITH, JOHN JR', 'John Smith Jr.'], ['SMITH, JOHN', 'John Smith III'], ['DOE, J', 'Jane Doe'], ['DOE, ANN', 'Jane Ann Doe']]) {
    assert.deepEqual([otherReports(a, b), otherReports(b, a)], [0, 0], a);
  }
  for (const [a, b] of [['ROE, JANE', 'MUNROE, JANE'], ['DOE, JANE', 'John Doe'], ['DOE, JANE', 'John J Doe'], ['DOE, JOHN JR', 'Jane Doe Jr'], ['DOE SR, JOHN', 'John Doe Jr.']]) {
    assert.deepEqual([otherReports(a, b), otherReports(b, a)], [1, 1], a);
  }
});

test('another report fills nothing', () => {
  const ferritin = [HEADER, NO_FERRITIN, GLUCOSE];
  const report = readParts([...details('JOHN ROE', '02/03/1985', '01/20/2026'), HEADER, FERRITIN], [...QUEST, [[10, 'Patient: JANE DOE']], ...ferritin]);
  assert.deepEqual([report.copies, report.otherReports, report.collected, report.patient.birthDate], [1, 1, null, '']);
  assert.deepEqual(summary(report.rows), [['ferritin', 1, null], ['glucose', 1, '88']]);
  // Nobody knows whose the primary is, so no other part is surely a copy of it.
  const bare = readParts([...QUEST, ...ferritin], [...details('JANE DOE', '02/03/1985', '01/20/2026'), HEADER, FERRITIN]);
  assert.deepEqual([bare.copies, bare.otherReports, bare.patient, bare.collected], [1, 1, null, null]);
  assert.deepEqual(summary(bare.rows), [['ferritin', 0, null], ['glucose', 0, '88']]);
});

test('the report date reaches every row', () => {
  const panels = (first, second) => [HEADER, [[30, `SOME PANEL Collected: ${first}`]], GLUCOSE, [[30, `OTHER PANEL Collected: ${second}`]], FERRITIN];
  const quest = [...QUEST, [[10, 'Collected: 01/20/2026 / 12:06 EST']]];
  const dates = (rows) => rows.map((r) => [r.entry.id, r.collected]);
  const prev = process.env.TZ;
  process.env.TZ = 'America/Chicago';
  try {
    // The same moment, the same clock time, or the same day without a time.
    for (const first of ['01/20/2026 / 12:06 EST', '01/20/2026 05:06 PM UTC', '01/20/2026 12:06', '01/20/2026 12:06 PM PST', '01/20/2026']) {
      assert.deepEqual(dates(readCopies([...quest, ...panels(first, '01/21/2026')]).rows), [['glucose', null], ['ferritin', '2026-01-21']], first);
    }
    assert.deepEqual(dates(readCopies([...quest, ...panels('01/20/2026 12:07 EST', '01/19/2026 12:06 EST')]).rows),
      [['glucose', '2026-01-20T12:07:00-05:00'], ['ferritin', '2026-01-19T12:06:00-05:00']]);
    // A copy's rows are compared with its own header.
    for (const own of ['01/20/2026', '01/20/2026 12:06 PM UTC', '01/20/2026 05:06 PM UTC']) {
      const { rows, otherRows, copies } = readCopies([...quest, HEADER, GLUCOSE], [[[10, `Collected: ${own}`]], ...panels(own, own)]);
      assert.deepEqual([copies, dates(rows), dates(otherRows)], [2, [['glucose', null], ['ferritin', null]], [['glucose', null], ['ferritin', null]]], own);
    }
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
});

test('readReport with no Quest copy', () => {
  const report = readCopies([HEADER, GLUCOSE], [HEADER, GLUCOSE, CREATININE], [HEADER, FERRITIN]);
  assert.equal(report.primaryIsQuest, false);
  assert.deepEqual(summary(report.rows), [['glucose', 1, '88'], ['creatinine', 1, '0.8'], ['ferritin', 2, '50']]);
});

test('the report header comes from the primary copy, or else from another one', () => {
  const other = [...details('Jane Doe', '', '01/20/2026'), HEADER, GLUCOSE];
  const own = readParts(other, [...QUEST, ...details('JANE DOE', '', '01/20/2026 / 12:06 EST'), HEADER, GLUCOSE]);
  assert.deepEqual([own.patient.family, own.collected, own.copies], ['DOE', '2026-01-20T12:06:00-05:00', 2]);
  // Each missing part is filled on its own.
  const full = [...details('Jane Doe', '02/03/1985', '01/20/2026'), HEADER, GLUCOSE];
  const filled = readParts(full, [...QUEST, [[10, 'Patient: JANE DOE']], HEADER, GLUCOSE]);
  assert.deepEqual([filled.patient, filled.collected], [{ family: 'DOE', given: ['JANE'], birthDate: '1985-02-03' }, '2026-01-20']);
  assert.ok(filled.rows.every((r) => r.collected === null));
  const named = readParts(full, [...QUEST, [[10, 'DOB: 02/03/1985']], HEADER, GLUCOSE]);
  assert.deepEqual([named.patient, named.copies], [{ family: 'Doe', given: ['Jane'], birthDate: '1985-02-03' }, 2]);
});

test('readReport with no text', () => {
  assert.deepEqual(readReport([], dict), {
    patient: null, collected: null, rows: [], otherRows: [], copies: 0, primaryIsQuest: false, otherReports: 0, hasText: false, pdfText: '',
  });
});

const right = (end, text) => [end - 5 * text.length, text];
const full = (rows) => rows.map((r) => [r.entry?.id ?? r.name, r.value?.text ?? null, r.unit, r.range?.text ?? null, r.flag, r.issues.join()]);

test('the MyQuest layout: no label on the name, the range in its row, and a footer and a key that are no results', () => {
  const table = (title, ...rows) => [
    [[54, title]], [[57, 'Analyte'], right(356, 'Value')],
    ...rows.map(([name, value, range]) => [[57, name], right(356, value), [368, `Reference Range: ${range}`]]),
  ];
  const top = [
    [[54, 'DOE,JANE']],
    [[54, 'DOB: 02/03/1985'], [140, 'Age: 41'], [190, 'Specimen: AB123456C'], [300, 'Collected: 01/20/2026 09:47'], [450, 'Client #: 12345678']],
    [[54, 'Sex: F'], [140, 'Fasting: N'], [450, 'SMITH,ROBERT']],
    [[54, 'FASTING:NO']],
  ];
  const footer = (n, of) => [[54, 'DOE,JANE (AB123456C)'], [298, `${n} / ${of}`], [522, '01/23/26']];
  const key = [[[54, 'Key']], [[65, 'Priority Out of Range'], [190, 'Out of Range']]];
  const first = table('HLA-B27 ANTIGEN', ['HLA-B27 ANTIGEN', 'POSITIVE A', 'NEGATIVE']);
  const second = [
    ...table('SED RATE BY MODIFIED WESTERGREN', ['SED RATE BY MODIFIED WESTERGREN', '31 H', '< OR = 20 mm/h']),
    ...table('HEPATITIS PANEL', ['HEPATITIS C ANTIBODY', 'NON-REACTIVE', 'NON-REACTIVE'], ['ZORBLAX ANTIGEN', 'NOT DETECTED', 'NOT DETECTED']),
  ];
  const expected = [
    ['hla-b27', 'POSITIVE', '', 'NEGATIVE', 'A', ''], ['sedimentation-rate', '31', 'mm/h', '< OR = 20', 'H', ''],
    ['hepatitis-c-antibody', 'NON-REACTIVE', '', 'NON-REACTIVE', null, ''], ['ZORBLAX ANTIGEN', 'NOT DETECTED', '', 'NOT DETECTED', null, ''],
  ];
  for (const report of [
    read(page(1, ...top, ...first, ...second, ...key, footer(1, 1))),
    read([...page(1, ...top, ...first, footer(1, 2)), ...page(2, ...second, ...key, footer(2, 2))]),
  ]) {
    assert.deepEqual(report.patient, { family: 'DOE', given: ['JANE'], birthDate: '1985-02-03' });
    assert.match(report.collected, /^2026-01-20T09:47:00/);
    assert.equal(report.copies, 1);
    assert.deepEqual(full(runChecks(report)), expected);
  }
  // Behind another report of the same person, "1 / 2" starts a new part. The small table in the first one's comment changes no columns.
  const before = [
    [[10, 'Patient: DOE, JANE'], [200, 'DOB: 02/03/1985'], [400, 'Collected: 01/20/2026 09:47']], HEADER, [[30, 'THYROID PANEL']],
    [[40, 'Analyte'], [200, 'Value']], [[40, 'TSH'], [260, '5.21'], [330, '0.40-4.50 mIU/L'], [480, 'IG']],
  ];
  const plain = [[[54, 'ZORBLAX SCREEN']], [[57, 'Analyte'], right(356, 'Value')], [[57, 'ZORBLAX SCREEN'], right(356, 'POSITIVE')]];
  const after = read([...page(1, ...before), ...page(2, ...top, ...plain, ...first, footer(1, 2)), ...page(3, ...second, ...key, footer(2, 2))]);
  assert.deepEqual([after.copies, after.otherReports], [2, 0]);
  assert.deepEqual(full(runChecks(after)), [['ZORBLAX SCREEN', 'POSITIVE', '', null, null, ''], ...expected, ['tsh', '5.21', 'm[IU]/L', '0.40-4.50', 'A', '']]);
});

test('only a name stands for the patient above the birth date', () => {
  const name = (above, x = 10) => readHeader(page(1, [[x, above]], [[10, 'DOB: 02/03/1985']])).patient.family;
  assert.equal(name('Jane Doe'), 'Doe');
  for (const other of ['LIPID PANEL', 'Final Report', 'Springfield, IL', '12 Main St', 'Jane', 'Ordered by: Robert Smith']) assert.equal(name(other), '', other);
  assert.equal(name('ROBERT SMITH', 200), '', 'in another column');
});

test('the Instalab layout: a column for the date, the unit in the name, and goals that are no reference ranges', () => {
  const cover = [
    [[36, 'Instalab Results'], [460, 'Generated Jan 23, 2026']], [[36, 'Jane Doe']], [[36, 'DOB 02/03/1985 · Female · MRN …12ab3c']],
    [[36, 'Report period Jan 20, 2026 · 1 timepoint']], [[45, 'CONTENTS']], [[36, 'Inflammation'], [289, '2'], [316, 'Urinalysis'], [570, '2']],
  ];
  const table = (title, dates, ...rows) => [
    [[45, title]], [[45, `${rows.length} markers · ${dates.length} timepoint · Jan 20, 2026`]],
    [[40, 'Biomarker'], right(378, 'Goal'), ...dates.map((d, i) => right(571 - 60 * i, d))],
    ...rows.map(([test, goal, ...values]) => [[40, test], right(378, goal), ...values.map((v, i) => right(571 - 60 * i, v))]),
  ];
  const parse = (...tables) => read([
    ...page(1, ...cover, [[36, 'Jane Doe · DOB 02/03/1985 · Confidential'], [520, 'Page 1 of 2']]),
    ...page(2, [[36, 'Jane Doe · DOB 02/03/1985 · Female']], ...tables.flat(), [[36, 'Jane Doe · DOB 02/03/1985 · Confidential'], [520, 'Page 2 of 2']]),
  ]);
  const report = parse(
    table('Inflammation', ['01/20/26'], ['HLA-B27 Antigen', 'Negative', 'Positive H'], ['ESR (mm/hr)', '<20', '31 H'], ['Zorblax (Total) (mg/dL)', '3 – 5', '4.1']),
    table('Urinalysis', ['01/20/26'], ['Glucose', 'Negative', 'Negative']),
  );
  assert.deepEqual([report.patient, report.collected, report.copies], [{ family: 'Doe', given: ['Jane'], birthDate: '1985-02-03' }, '2026-01-20', 1]);
  // "H" is above Instalab's goal, not above the lab's range.
  assert.deepEqual(full(runChecks(report)), [
    ['hla-b27', 'Positive', '', null, null, ''], ['sedimentation-rate', '31', 'mm/h', null, null, ''], ['Zorblax (Total)', '4.1', 'mg/dL', null, null, ''],
    ['urine-glucose', 'Negative', '', null, null, ''],
  ]);
  assert.ok(report.rows[1].rawText.includes('<20'), 'the line is shown as printed');

  // A panel from another day keeps its date.
  const later = parse(table('Inflammation', ['01/20/26'], ['ESR (mm/hr)', '<20', '12']), table('Thyroid', ['01/23/26'], ['TSH (mIU/L)', '0.5 – 2.5', '1.8']));
  assert.deepEqual(later.rows.map((r) => [r.entry.id, r.collected]), [['sedimentation-rate', null], ['tsh', '2026-01-23']]);

  // The table ends with its page, unless its header is printed again, and where another table starts.
  const esr = table('Inflammation', ['01/20/26'], ['ESR (mm/hr)', '<20', '12']);
  const own = [HEADER, [[30, 'COMPREHENSIVE METABOLIC PANEL']], GLUCOSE, [[40, 'TSH'], [200, '2.1'], [330, '0.40-4.50 mIU/L']]];
  const ids = (rows) => rows.map((r) => [r.entry?.id, r.value?.text, r.issues.join()]);
  const both = [['sedimentation-rate', '12', ''], ['glucose', '88', ''], ['tsh', '2.1', '']];
  assert.deepEqual(ids(runChecks(parse(esr, own))), both, 'on the same page');
  const next = (...lines) => read([...page(1, ...cover), ...page(2, ...esr), ...page(3, ...lines)]);
  const appended = next([[10, 'Patient: JANE DOE'], [200, 'DOB: 02/03/1985'], [400, 'Collected: 01/20/2026']], ...own);
  assert.deepEqual([ids(runChecks(appended)), appended.otherReports], [both, 0], 'on the next page');
  const other = next([[10, 'Patient: JOHN ROE'], [200, 'DOB: 05/06/1970'], [400, 'Collected: 01/20/2026']], ...own);
  assert.equal(other.otherReports, 1, 'another person on the next page');
  const goesOn = next(esr[2], [[40, 'HLA-B27 Antigen'], right(378, 'Negative'), right(571, 'Positive')]);
  assert.deepEqual(ids(runChecks(goesOn)), [['sedimentation-rate', '12', ''], ['hla-b27', 'Positive', '']], 'with its header again');

  const before = [[[10, 'Patient: JANE DOE'], [200, 'DOB: 02/03/1985'], [400, 'Collected: 01/20/2026']], ...own];
  const behind = read([...page(1, ...before), ...page(2, ...esr)]);
  assert.deepEqual([behind.copies, ids(runChecks(behind))], [1, [...both.slice(1), both[0]]], 'below a full header');

  // With several dates, no value is taken for the current one.
  const several = runChecks(parse(table('Inflammation', ['01/20/26', '10/20/25'], ['HLA-B27 Antigen', 'Negative', 'Positive', 'Positive'], ['ESR (mm/hr)', '<20', '12', '9'])));
  assert.equal(several.length, 2);
  assert.ok(several.every((r) => r.value === null && r.issues.includes('not-read')));
});
