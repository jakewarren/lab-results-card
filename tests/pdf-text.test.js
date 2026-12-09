import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractItems } from '../site/lib/pdf-text.js';

const failing = (destroyError) => {
  const calls = { destroy: 0 };
  const loadError = new Error('load failed');
  return {
    calls, loadError,
    pdfjs: {
      getDocument: () => ({
        promise: Promise.reject(loadError),
        destroy: async () => { calls.destroy++; if (destroyError) throw destroyError; },
      }),
    },
  };
};

test('a failed load rejects with its own error and releases the task', async () => {
  const { pdfjs, calls, loadError } = failing();
  await assert.rejects(extractItems(new Uint8Array(), pdfjs), (e) => e === loadError);
  assert.equal(calls.destroy, 1);
});

test('a failing destroy does not hide the load error', async () => {
  const { pdfjs, calls, loadError } = failing(new Error('destroy failed'));
  await assert.rejects(extractItems(new Uint8Array(), pdfjs), (e) => e === loadError);
  assert.equal(calls.destroy, 1);
});

test('pages without text are listed', async () => {
  const item = (str) => ({ str, transform: [1, 0, 0, 1, 40, 700], width: 30, height: 8 });
  const pages = [[item('GLUCOSE')], [], [item('TSH')], [item(''), item('  ')]];
  const doc = {
    numPages: pages.length,
    getPage: async (n) => ({ getViewport: () => ({ height: 792 }), getTextContent: async () => ({ items: pages[n - 1] }) }),
  };
  const pdfjs = { getDocument: () => ({ promise: Promise.resolve(doc), destroy: async () => {} }) };
  const { items, emptyPages } = await extractItems(new Uint8Array(), pdfjs);
  assert.deepEqual(items.filter((i) => i.str.trim()).map((i) => [i.page, i.x, i.y, i.str]), [[1, 40, 92, 'GLUCOSE'], [3, 40, 92, 'TSH']]);
  assert.deepEqual(emptyPages, [2, 4]);
});
