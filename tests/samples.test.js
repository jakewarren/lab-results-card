// Real reports, local only. A failure prints both sides of a comparison, so for private ones
// compare only counts, booleans, test ids and issues, and never use the file's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runChecks } from '../site/lib/checks.js';
import { createDictionary } from '../site/lib/dictionary.js';
import { codeFor } from '../site/lib/fhir.js';
import { readReport } from '../site/lib/report.js';
import { loadDict, loadSamples } from './helpers.js';

const dict = await loadDict();
const idOf = (row) => row.entry?.id ?? 'unrecognized';

/** Without a test in the dictionary, its result must still reach the member: in a row that is unrecognized or has an issue. */
function checkNothingLost(items, rows) {
  const results = rows.filter((r) => r.entry && r.value);
  const known = [...new Set(results.map(idOf))];
  const lost = Array.from({ length: 10 }, (_, group) => {
    const out = new Set(known.filter((_id, i) => i % 10 === group));
    const left = runChecks(readReport(items, createDictionary({ tests: dict.entries.filter((e) => !out.has(e.id)) })));
    const shown = left.filter((r) => !r.entry || r.issues.length);
    const isShown = ({ rawText, value }) => shown.some((r) => (!r.value || r.value.text === value.text)
      && rawText.split('\n').filter((l) => l.includes(value.text)).some((l) => r.rawText.split('\n').includes(l)));
    return results.filter((r) => out.has(idOf(r)) && !isShown(r)).map(idOf);
  }).flat();
  assert.equal(lost.join(', '), '', 'results that vanish when their test is unknown');
}

function checkReport({ items, emptyPages }, minRows) {
  const report = readReport(items, dict);
  const rows = runChecks(report);
  assert.ok(report.hasText, 'has text');
  assert.equal(emptyPages.length, 0, 'every page has text');
  assert.ok(report.patient !== null, 'patient found');
  assert.ok(report.collected !== null, 'collection date found');
  assert.equal(report.otherReports, 0, 'no other reports');
  assert.ok(rows.filter((r) => r.entry).length >= minRows, `at least ${minRows} recognized rows`);
  checkNothingLost(items, rows);
  return { report, rows };
}

function checkCopies(report) {
  const { rows, otherRows } = report;
  assert.ok(report.primaryIsQuest, "the lab's own copy comes first");

  // With every other value changed, each row that is compared disagrees.
  const changed = otherRows.map((r) => ({ ...r, value: r.value && { kind: 'text', text: 'changed' } }));
  const compared = runChecks({ ...report, otherRows: changed }).filter((r) => r.issues.includes('copies-disagree')).length;
  assert.ok(compared >= 100, `only ${compared} rows were compared with the other copy`);

  const own = rows.filter((r) => r.copy !== otherRows[0].copy);
  const key = ({ entry, value, unit, range }) => JSON.stringify([entry?.id, value, unit, range]);
  const missing = (from, to) => from.filter((r) => !to.some((o) => key(o) === key(r))).map(idOf);
  assert.equal([...new Set([...missing(own, otherRows), ...missing(otherRows, own)])].join(', '), '', 'both copies have the same tests, values, units and ranges');
}

/** Values checked by eye, git-ignored: {"<file name>": {"copies": n, "rows": n, "values": {"<loinc>": "<printed value>"}}} */
async function loadExpected() {
  const text = await readFile(new URL('../samples/private/expected.json', import.meta.url), 'utf8').catch(() => '{}');
  // The error of JSON.parse quotes the file.
  try { return JSON.parse(text); } catch { throw new Error('expected.json is not valid JSON'); }
}

test('private samples', async (t) => {
  const samples = await loadSamples('private');
  if (!samples.length) return t.skip('no samples');
  const expected = await loadExpected();
  assert.ok(Object.keys(expected).every((name) => samples.some((s) => s.name === name)), 'every file in expected.json is there');
  for (const sample of samples) {
    const { name, items } = sample;
    await t.test(`private sample with ${items.at(-1)?.page} pages`, () => {
      // A report of one or two tests needs its number of rows in expected.json.
      const { report, rows } = checkReport(sample, expected[name]?.rows ?? 7);
      assert.equal(rows.filter((r) => !r.entry).length, 0, 'no unrecognized rows');
      assert.equal(rows.filter((r) => r.issues.length).map((r) => `${idOf(r)}: ${r.issues}`).join('; '), '', 'no rows with an issue');
      // Function adds the lab's own report as an appendix.
      assert.equal(report.copies, /\bAppendix 1\b/.test(report.pdfText) ? 2 : 1, 'number of copies');
      if (report.copies === 2) checkCopies(report);

      if (!expected[name]) return;
      const { copies, rows: count, values } = expected[name];
      assert.equal(report.copies, copies, 'copies in expected.json');
      assert.equal(rows.length, count, 'rows in expected.json');
      for (const [loinc, text] of Object.entries(values)) {
        assert.ok(rows.some((r) => r.entry && codeFor(r.entry, r.unit) === loinc && r.value?.text === text), `${loinc} has the value in expected.json`);
      }
    });
  }
});

// Quest publishes these reports, so their values may be named.
const PUBLIC = {
  'vit-d-in-range.pdf': { collected: '2022-09-23T12:06:00-04:00', tests: [['vitamin-d', '36', 'ng/mL', '30-100', null]] },
  'vit-d-out-of-range.pdf': { collected: '2022-09-23T12:08:00-04:00', tests: [['vitamin-d', '21', 'ng/mL', '30-100', 'L']] },
  'drpws-sample.pdf': {
    collected: '2014-04-28T10:00:00-04:00',
    tests: [['glucose', '115', 'mg/dL', '65-99', 'H'], ['hemoglobin-a1c', '6.1', '%', '<5.7', 'H'], ['hdl-cholesterol', '81', 'mg/dL', '> OR = 46', null]],
  },
};

test('public samples', async (t) => {
  const samples = await loadSamples('public');
  if (!samples.length) return t.skip('no samples');
  for (const name of Object.keys(PUBLIC)) assert.ok(samples.some((s) => s.name === name), `${name} is there`);
  for (const sample of samples) {
    const { name } = sample;
    await t.test(name, () => {
      const { report, rows } = checkReport(sample, 1);
      if (!PUBLIC[name]) return;
      const { collected, tests } = PUBLIC[name];
      assert.equal(report.collected, collected);
      for (const expected of tests) {
        assert.deepEqual(rows.filter((r) => idOf(r) === expected[0]).map((r) => [idOf(r), r.value.text, r.unit, r.range?.text, r.flag]), [expected]);
      }
    });
  }
});
