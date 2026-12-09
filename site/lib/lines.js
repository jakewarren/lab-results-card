/** @typedef {{page:number, x:number, y:number, w:number, h:number, str:string}} Item  // y measured down from top of page, PDF points */
/** @typedef {{x:number, x2:number, text:string}} Cell */
/** @typedef {{page:number, y:number, cells:Cell[], text:string}} Line  // text = cell texts joined by "  " */

/** @param {Item[]} items @returns {Line[]} sorted by page, y, x */
export function buildLines(items) {
  // Whitespace-only items are layout padding (some can be 100s of points wide); the real gap shows between text items.
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  /** @type {{page:number, y:number, items:Item[]}[]} */
  const groups = [];
  for (const item of sorted) {
    const g = groups.at(-1);
    if (g && g.page === item.page && Math.abs(item.y - g.y) <= Math.max(2, 0.4 * item.h)) g.items.push(item);
    else groups.push({ page: item.page, y: item.y, items: [item] });
  }
  return groups.map((g) => {
    /** @type {Cell[]} */
    const cells = [];
    let prev = null;
    for (const item of g.items.sort((a, b) => a.x - b.x)) {
      // Some PDFs print bold by drawing the same text again, a fraction of a point to the right.
      if (prev && item.str === prev.str && item.x - prev.x < prev.w / 2) continue;
      const gap = prev ? item.x - (prev.x + prev.w) : Infinity;
      if (prev && gap < Math.max(3, 0.7 * item.h)) {
        const c = cells.at(-1);
        c.text += (gap > 0.15 * item.h ? ' ' : '') + item.str;
        c.x2 = item.x + item.w;
      } else cells.push({ x: item.x, x2: item.x + item.w, text: item.str });
      prev = item;
    }
    return { page: g.page, y: g.y, cells, text: cells.map((c) => c.text).join('  ') };
  });
}
