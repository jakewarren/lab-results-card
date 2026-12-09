import { readFile, readdir } from 'node:fs/promises';
import { createDictionary } from '../site/lib/dictionary.js';
import { extractItems } from '../site/lib/pdf-text.js';

/** Test line: L(y, [[x, text], ...], page). Cells get x2 = x + 6 per char. */
export const L = (y, cells, page = 1) => ({
  page, y,
  cells: cells.map(([x, text]) => ({ x, x2: x + text.length * 6, text })),
  text: cells.map(([, t]) => t).join('  '),
});

const root = new URL('../', import.meta.url);

export async function loadDict() {
  return createDictionary(JSON.parse(await readFile(new URL('site/data/dictionary.json', root), 'utf8')));
}

/** Every PDF in samples/<folder>/, none when the folder is missing, as in CI. Never print a private one's name or text.
 *  @returns {Promise<{name:string, items:import('../site/lib/lines.js').Item[], emptyPages:number[]}[]>} */
export async function loadSamples(folder) {
  const dir = new URL(`samples/${folder}/`, root);
  const names = (await readdir(dir).catch(() => [])).filter((n) => n.toLowerCase().endsWith('.pdf')).sort();
  if (!names.length) return [];
  // pdf.js warns about the optional canvas package while it loads, before any verbosity option can apply.
  const warn = console.warn;
  console.warn = () => {};
  const pdfjs = await import('../site/vendor/pdfjs/pdf.min.mjs').finally(() => { console.warn = warn; });
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('site/vendor/pdfjs/pdf.worker.min.mjs', root).href;
  return Promise.all(names.map(async (name) => {
    // The error of readFile has the file's name in it.
    const data = await readFile(new URL(encodeURIComponent(name), dir)).catch(() => { throw new Error(`a file in samples/${folder}/ can't be read`); });
    return { name, ...await extractItems(new Uint8Array(data), pdfjs, { verbosity: 0 }) };
  }));
}
