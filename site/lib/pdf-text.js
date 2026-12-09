/** @typedef {import('./lines.js').Item} Item */

/**
 * @param {Uint8Array} data
 * @param {any} pdfjs the imported pdf.js module (caller sets GlobalWorkerOptions.workerSrc)
 * @param {{verbosity?:number}} [opts]
 * @returns {Promise<{items:Item[], emptyPages:number[]}>} emptyPages = pages without text, such as scans
 */
export async function extractItems(data, pdfjs, opts = {}) {
  const task = pdfjs.getDocument({ data, isEvalSupported: false, ...opts });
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
