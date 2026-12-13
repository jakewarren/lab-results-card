import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../site/${p}`, import.meta.url), 'utf8');
const html = read('index.html');

test("every id the scripts name in $('…') or read('…') is on the page", () => {
  for (const file of ['app.js', 'lib/review-view.js', 'lib/ai-view.js']) {
    for (const [, id] of read(file).matchAll(/\b(?:\$|read)\('([\w-]+)'\)/g)) {
      assert.ok(html.includes(`id="${id}"`), `${file} looks up #${id}`);
    }
  }
});

test('the page has no inline styles', () => {
  assert.doesNotMatch(html, /\sstyle=/);
  assert.doesNotMatch(html, /<style[\s>]/);
});

test('the steps are numbered in order', () => {
  const steps = [...html.matchAll(/<h2\b[^>]*\bclass="step"[^>]*>([\s\S]*?)<\/h2>/g)]
    .map((m) => m[1].replace(/<[^>]*>/g, '').trim());
  assert.deepEqual(steps, ['Choose your report', 'Check the results', 'Create the card', 'Add it to Apple Health']);
});
