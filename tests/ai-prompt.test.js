import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { linesPrompt, reportPrompt } from '../site/lib/ai-prompt.js';
import { loadDict } from './helpers.js';

let dict;
before(async () => { dict = await loadDict(); });

const row = (o) => ({
  id: '0:1', name: 'X', entry: dict.entries[0], value: { kind: 'quantity', number: 1, text: '1' }, unit: '', range: null, flag: null,
  collected: null, copy: 0, rawText: 'CLEAN  1', issues: [], origin: 'parser', confirmed: false, excluded: false, ...o,
});

test('only the lines that weren\'t read are in the text', () => {
  const rows = [
    row({ id: '0:10' }),
    row({ id: '0:12', entry: null, rawText: 'ZORBLAX INDEX  6.1  5.0-9.0 %' }),
    row({ id: '0:13', value: null, issues: ['not-read'], rawText: 'FOO\nBAR  3' }),
    row({ id: '0:14', value: null, rawText: 'SKIPPED  SEE NOTE' }),
    row({ id: '0:15', entry: null, excluded: true, rawText: 'LEFT OUT  2' }),
  ];
  const text = linesPrompt(rows, dict);
  assert.match(text, /^\[0:12\] ZORBLAX INDEX  6\.1  5\.0-9\.0 %$/m);
  assert.match(text, /^\[0:13\] FOO\nBAR  3$/m);
  for (const gone of ['CLEAN', 'SKIPPED', 'LEFT OUT']) assert.ok(!text.includes(gone));
});

test('the text lists every test by its name', () => {
  for (const text of [linesPrompt([], dict), reportPrompt('GLUCOSE  88', dict)]) {
    const lines = new Set(text.split('\n'));
    for (const e of dict.entries) assert.ok(lines.has(e.name), e.name);
  }
});

test('a scan is attached, not pasted', () => {
  const scan = reportPrompt('', dict);
  assert.match(scan, /attached to this message/);
  assert.ok(!scan.includes('REPORT:'));
  assert.ok(reportPrompt('GLUCOSE  88', dict).endsWith('REPORT:\nGLUCOSE  88'));
});
