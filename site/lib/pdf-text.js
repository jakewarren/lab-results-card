/** @typedef {import('./lines.js').Item} Item */

const PRIVATE = /[\0\ue000-\uf8ff]/;
const inRow = (first, shown) => [...shown].map((c, i) => [String.fromCharCode(first + i), c]);
// The Inter font has codes of its own for digits and signs of equal width, and browsers write those into a PDF instead of the digits.
// From the character table of Inter 4.001; in 3.x the codes it has are the same. Its space of that width has no code at all.
const INTER = new Map([
  ['\0', ' '],
  ...inRow(0xe06b, '0134690123456789013469()[]{}@-–‒—•◦⁃‣⁌⁍:,.:;<>≤≥=≠+−×÷±≈~*'),
  ...inRow(0xee47, ':(){}[](){}[]--<>≤≥=≠+−×÷±≈~*<>≤≥=≠+−×÷±≈~*'),
]);

/**
 * @param {Uint8Array} data
 * @param {any} pdfjs the imported pdf.js module (caller sets GlobalWorkerOptions.workerSrc)
 * @param {{verbosity?:number}} [opts]
 * @returns {Promise<{items:Item[], emptyPages:number[]}>} emptyPages = pages without text, such as scans
 */
export async function extractItems(data, pdfjs, opts = {}) {
  const task = pdfjs.getDocument({ data, isEvalSupported: false, fontExtraProperties: true, ...opts });
  try {
    const doc = await task.promise;
    /** @type {Item[]} */
    const items = [];
    /** @type {number[]} */
    const emptyPages = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const p = await doc.getPage(page);
      const { height } = p.getViewport({ scale: 1 });
      const texts = (await p.getTextContent()).items;
      // pdf.js gives a page its fonts only with its drawing steps, and their names only with fontExtraProperties. Another font may have pictures at these codes.
      if (texts.some((t) => PRIVATE.test(t.str))) await p.getOperatorList();
      for (const t of texts) {
        if (!PRIVATE.test(t.str) || !p.commonObjs.has(t.fontName) || !/(^|\+)Inter(?![a-z])/.test(p.commonObjs.get(t.fontName).name)) continue;
        t.str = [...t.str].map((c) => INTER.get(c) ?? c).join('');
      }
      if (!texts.some((t) => t.str.trim())) emptyPages.push(page);
      for (const t of texts) {
        if (t.str === '') continue;
        items.push({ page, x: t.transform[4], y: height - t.transform[5], w: t.width, h: t.height, str: t.str });
      }
    }
    return { items, emptyPages };
  } finally {
    // A failing destroy must not replace the load error the caller reports.
    await task.destroy().catch(() => {});
  }
}
