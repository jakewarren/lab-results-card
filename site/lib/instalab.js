import { isOtherTable, readColumns } from './results.js';
import { normalizeUnit, UCUM_UNITS } from './values.js';

/** @typedef {import('./lines.js').Line} Line */

const SAME_END = 2; // right-aligned cells in one column

/** Instalab prints "Biomarker  Goal  01/20/26" below a title and a line "3 markers · 1 timepoint". This gives those tables the layout
 *  that findResults knows: the date beside the title, a value column, and the unit in a cell of its own. Each line keeps its printed text.
 *  Goals are Instalab's own targets, "tighter than standard laboratory reference ranges", so they are left out, and so are the H and L that
 *  compare with them. A table with several dates stays as it is: its results are listed as not read.
 *  @param {Line[]} lines @returns {Line[]} */
export function readGoalTables(lines) {
  let title = '';
  /** @type {import('./lines.js').Cell|null} the label of the goals, in a table with one date */
  let goal = null;
  return lines.flatMap((line, i) => {
    const [name, label, ...dates] = line.cells;
    if (/^\d+ markers?\b/.test(line.text)) {
      title = lines[i - 1]?.text ?? '';
      goal = null;
      return [line];
    }
    if (/^biomarker$/i.test(name.text) && /^goal$/i.test(label?.text)) {
      const [, day, year] = (dates.length === 1 && dates[0].text.match(/^(\d{1,2}\/\d{1,2}\/)(\d{2})$/)) || [];
      goal = day ? label : null;
      if (!goal) return [line];
      const text = `${title} Collected: ${day}20${year}`;
      return [{ ...line, text, cells: [{ ...name, text }] }, { ...line, cells: [name, { ...dates[0], x: label.x2, text: 'Value' }] }];
    }
    // Another report may follow: on a new page, the table only goes on below its header.
    if (line.page !== lines[i - 1]?.page || readColumns(line) || isOtherTable(line)) goal = null;
    if (!goal || line.cells.length < 2) return [line];
    const values = line.cells.filter((c) => c.x >= goal.x2).map((c) => ({ ...c, text: c.text.replace(/(^|\s)[HL](?=\s|$)/g, '').trim() })).filter((c) => c.text);
    // Any other cell left of the values is a part of the name.
    const printed = line.cells.filter((c, n) => !n || (c.x < goal.x2 && Math.abs(c.x2 - goal.x2) > SAME_END)).map((c) => c.text).join(' ');
    const [, bare, unit] = printed.match(/^(.*\S)\s*\(([^()]+)\)$/) ?? [];
    const hasUnit = values.length > 0 && UCUM_UNITS.has(normalizeUnit(unit ?? ''));
    return [{ ...line, cells: [
      { ...name, text: hasUnit ? bare : printed }, ...values, ...(hasUnit ? [{ x: values.at(-1).x2 + 1, x2: values.at(-1).x2 + 1, text: unit }] : []),
    ] }];
  });
}
