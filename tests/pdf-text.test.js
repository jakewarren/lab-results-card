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

test("Inter's own codes for digits and signs are read as what they show, and no other font's", async () => {
  const pdfjsWith = (name, ...strs) => {
    const pageWith = ({ fontExtraProperties }) => {
      const page = {
        getViewport: () => ({ height: 792 }),
        getTextContent: async () => ({ items: strs.map((str) => ({ str, fontName: 'f1', transform: [1, 0, 0, 1, 40, 700], width: 30, height: 8 })) }),
        // As in pdf.js, the fonts come with the drawing steps, and have a name only if asked for.
        getOperatorList: async () => { page.commonObjs = { has: (id) => id === 'f1', get: () => (fontExtraProperties ? { name } : {}) }; },
        commonObjs: { has: () => false, get: () => { throw new Error('not loaded'); } },
      };
      return page;
    };
    return { getDocument: (opts) => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => pageWith(opts) }), destroy: async () => {} }) };
  };
  const read = async (name, ...strs) => (await extractItems(new Uint8Array(), pdfjsWith(name, ...strs))).items.map((i) => i.str);
  const printed = ['\ue071\ue072\ue073\ue074\ue075\ue076\ue077\ue078\ue079\ue07a', 'HLA\uee55B\ue073\ue078\0Antigen', '\uee64\ue072\ue094\ue076', '\uee48%\uee49', '\ue06b\ue07b\ue080\ue0a4\uee47\uee56\uee63\uee71'];
  const shown = ['0123456789', 'HLA-B27 Antigen', '<1.5', '(%)', '009*:<**'];
  for (const name of ['AAAAAA+Inter-Bold', 'Inter', 'InterVariable', 'BAAAAA+InterDisplay-Light']) assert.deepEqual(await read(name, ...printed), shown, name);
  // In an icon font, the same code is a picture.
  for (const name of ['AAAAAA+MaterialIcons-Regular', 'Interstate-Bold', undefined]) assert.deepEqual(await read(name, ...printed), printed, String(name));
});
