import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLines } from '../site/lib/lines.js';

const it = (str, x, y, w = 30, h = 8, page = 1) => ({ page, x, y, w, h, str });

test('same baseline joins', () => {
  assert.equal(buildLines([it('A', 40, 100), it('B', 200, 101.2)]).length, 1);
});

test('separate lines', () => {
  assert.equal(buildLines([it('A', 40, 100), it('B', 40, 112)]).length, 2);
});

test('small gap joins a cell', () => {
  const [line] = buildLines([it('IRON,', 40, 100, 22), it('TOTAL', 64, 100, 30)]);
  assert.equal(line.cells.length, 1);
  assert.equal(line.cells[0].text, 'IRON, TOTAL');
});

test('big gap splits cells', () => {
  const [line] = buildLines([it('GGT', 40, 100, 20), it('31', 200, 100, 10)]);
  assert.equal(line.cells.length, 2);
  assert.equal(line.text, 'GGT  31');
});

test('bold by overstrike is one text', () => {
  const texts = (str, w, ...xs) => buildLines(xs.map((x) => it(str, x, 100, w))).map((l) => l.text);
  assert.deepEqual(texts('131', 15, 200, 200.4), ['131']);
  assert.deepEqual(texts('131', 15, 200, 200.4, 200.8), ['131']);
  assert.deepEqual(texts('1', 5, 200, 205), ['11']);
  assert.deepEqual(texts('1', 5, 200, 200.4, 205, 205.4), ['11']);
});

test('pages stay apart', () => {
  assert.equal(buildLines([it('A', 40, 100, 30, 8, 1), it('A', 40, 100, 30, 8, 2)]).length, 2);
});

test('spacer items and tight word gaps in one row', () => {
  const t = (str, x, w) => it(str, x, 100, w, 10);
  const sp = (x, w) => it(' ', x, 100, w, 0);
  const lines = buildLines([
    t('!', 72, 4), sp(76, 2), t('RHEUMATOID', 82, 60), sp(142, 4), t('FACTOR', 148, 36),
    sp(184, 270), // wide enough to overlap the next text item
    t('31', 300, 12), sp(312, 2), t('IU/ML', 318, 30), sp(348, 100), t('<14', 460, 18),
  ]);
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0].cells.map((c) => c.text), ['! RHEUMATOID FACTOR', '31 IU/ML', '<14']);
});
