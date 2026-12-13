import { askFor } from './ai-view.js';
import { normalizeName } from './dictionary.js';
import { unitText } from './values.js';
import {
  statusOf, needsAttention, isMissing, valueText, rangeText, editRow, confirmRow, excludeRow, includeRow, excludeUnread, addRow, editCollected, canCreateCard,
} from './review-state.js';

/** @typedef {import('./results.js').Row} Row */
/** @typedef {import('./dictionary.js').DictEntry} DictEntry */
/** @typedef {{rows:Row[], patient:import('./report.js').Patient|null, collected:string|null}} State */

const ISSUES = {
  'not-in-pdf': "This number isn't in your PDF",
  'unit-unexpected': 'Unexpected unit — check it',
  'copies-disagree': 'The two copies in your PDF disagree',
  'flag-vs-range': "The high/low flag doesn't match the range",
  duplicate: 'This test appears twice',
  'unclear-layout': 'This could be read more than one way — check the test, the result and the date',
  'not-read': "We couldn't read this result",
  'check-ai': 'Your AI read this — check the test, the result, the unit and the date against your report',
};
const ERRORS = {
  'Not a value': ['value-error', 'Enter only the result, like 95, <10 or NEGATIVE. The unit goes in its own field.'],
  'Not a range': ['range-error', 'Enter numbers, with the low end below the high end.'],
  'No test': ['name-error', "Enter the test's name."],
};
const FLAGS = { H: 'High', L: 'Low', A: 'Abnormal' };
const ORIGINS = { edited: 'edited by you', added: 'added by you', ai: 'read by your AI' };

/** Text from the PDF only ever becomes text nodes and attribute values. */
function el(tag, attributes, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** The date as printed, in any timezone. @param {string|null} collected */
const dateText = (collected) => (collected
  ? [new Date(`${collected.slice(0, 10)}T00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' }), collected.slice(11, 16)].filter(Boolean).join(', ')
  : 'No date yet');

/** @param {Row} row @returns {[string, string][]} an icon and words each */
function statusLines(row) {
  // The variation selector keeps the sign from becoming an emoji, which would ignore the text's colour.
  const warn = (text) => ['⚠\uFE0E', text];
  const issues = row.issues.map((issue) => warn(ISSUES[issue]));
  return {
    attention: issues,
    unrecognized: [warn("We don't know this test"), ...issues],
    skipped: [['–', 'No result from the lab']],
    excluded: [['✕', 'Left out']],
    ok: [['✓', ['Ready', row.confirmed && 'checked by you', ORIGINS[row.origin]].filter(Boolean).join(', ')]],
  }[statusOf(row)];
}

/** @param {Row} row @param {string|null} [reportDate] the report's date, given when the rows show their dates */
function rowElement(row, reportDate) {
  const { id, name, entry, value, unit, range, flag } = row;
  const status = statusOf(row);
  const button = (label, control) => el('button', {
    type: 'button', 'data-key': `${control} ${id}`, 'aria-label': `${label}: ${name}`, ...(needsAttention(row) && { 'aria-describedby': `result-${id} status-${id}` }),
  }, label);
  const test = el('th', { role: 'rowheader', scope: 'row' }, name);
  // The card carries the code of this test, so the member has to see which one it is.
  if (entry && normalizeName(entry.name) !== normalizeName(name)) test.append(el('span', { class: 'detail' }, entry.name));
  if (reportDate !== undefined) test.append(el('span', { class: row.collected ? 'detail' : 'detail report-date' }, dateText(row.collected ?? reportDate)));
  const result = el('td', { role: 'cell', class: 'result', id: `result-${id}` }, value?.text ?? '—');
  if (value && unit) result.append(' ', el('span', { class: 'unit' }, unitText(unit)));
  if (value && flag) result.append(' ', el('span', { class: 'flag' }, FLAGS[flag]));

  const lines = statusLines(row).map(([icon, text]) => el('p', {}, el('span', { 'aria-hidden': 'true' }, `${icon} `), text));
  const cell = el('td', { role: 'cell', class: 'status' }, el('div', { id: `status-${id}` }, ...lines));
  if (isMissing(row) && status !== 'excluded' && row.rawText) cell.append(el('p', { class: 'detail' }, 'Your PDF shows:'), el('p', { class: 'raw' }, row.rawText));
  const buttons = [];
  if (status === 'excluded') buttons.push(button('Include again', 'toggle'));
  else {
    buttons.push(button(isMissing(row) ? 'Add to card' : 'Edit', 'edit'));
    if (status === 'attention' && !isMissing(row)) buttons.push(button('I checked this', 'confirm'));
    if (status !== 'skipped') buttons.push(button('Leave out', 'toggle'));
  }
  cell.append(el('div', { class: 'buttons' }, ...buttons));
  return el('tr', { role: 'row', class: status }, test, result, el('td', { role: 'cell', class: 'range' }, range?.text ?? '—'), cell);
}

/**
 * Shows the review of one report and keeps it up to date. A second call replaces the first.
 * @param {HTMLElement} container the review section of index.html
 * @param {State} state
 * @param {ReturnType<typeof import('./dictionary.js').createDictionary>} dict
 * @param {(state:State)=>void} onChange called with the state as shown, at the start and after every change
 * @param {(rows:Row[], done:(rows:Row[], changed:string[])=>void)=>void} ask opens the dialog about these rows; changed = ids of the rows the AI filled in or found
 * @returns {()=>void} asks the member's AI, as the review's own button does
 */
export function renderReview(container, state, dict, onChange, ask) {
  const $ = (id) => container.querySelector(`#${id}`);
  const focusOn = (key) => container.querySelector(`[data-key="${key}"]`).focus();
  const printed = state.collected;

  function drawRows() {
    const { rows, collected } = state;
    const reportDate = rows.some((r) => r.collected) ? collected : undefined;
    const needs = rows.filter(needsAttention);
    const others = rows.filter((r) => !needsAttention(r));
    $('attention-title').textContent = needs.length === 1 ? '1 result needs attention' : `${needs.length} results need attention`;
    $('others-title').textContent = `${needs.length ? 'Other results' : 'Results'} (${others.length})`;
    for (const [id, list] of [['attention', needs], ['others', others]]) {
      $(id).hidden = !list.length;
      $(id).querySelector('tbody').replaceChildren(...list.map((row) => rowElement(row, reportDate)));
    }
    container.querySelector('[data-key=unread]').hidden = excludeUnread(rows).every((r, i) => r.excluded === rows[i].excluded);
    const { isWhole, rows: asked } = askFor(rows);
    const ai = container.querySelector('[data-key=ai]');
    ai.hidden = !asked.length;
    ai.textContent = isWhole ? 'Ask your own AI to read this report' : `Ask your own AI about ${asked.length} ${asked.length === 1 ? 'result' : 'results'}`;
  }

  function drawCreate() {
    const { ok, reason } = canCreateCard(state);
    $('create').disabled = !ok;
    $('reason').textContent = reason ?? '';
  }

  /** Focus stays on the control that was pressed. Once its row is settled, it moves to the next one that needs attention.
   *  After the AI, it goes to the first row the AI changed that needs attention. @param {string[]} [changed] ids */
  function changeRows(rows, key, changed = []) {
    const before = state.rows.filter(needsAttention);
    const left = rows.filter(needsAttention);
    const settled = before.findIndex(({ id }) => !left.some((r) => r.id === id));
    const asked = left.find((r) => changed.includes(r.id));
    state = { ...state, rows };
    drawRows();
    drawCreate();
    onChange(state);
    if (asked) focusOn(`edit ${asked.id}`);
    else if (settled < 0 && !changed.length) focusOn(key);
    else if (left.length) focusOn(`edit ${(left[settled] ?? left[0]).id}`);
    else $('others-title').focus();
  }

  /** The state holds what the fields show: a date the browser can't show is no date. */
  function readFields() {
    const read = (id) => ($(id).validity.valid ? $(id).value.trim() : '');
    state = {
      ...state,
      patient: { family: read('family'), given: read('given').split(/\s+/).filter(Boolean), birthDate: read('birth') },
      collected: editCollected(printed, read('date'), read('time')),
    };
    // Drawing the rows again here would take away the button that the member leaves the field with.
    for (const date of container.querySelectorAll('.report-date')) date.textContent = dateText(state.collected);
    drawCreate();
    onChange(state);
  }

  /** @param {Row|undefined} row none to add a missed result @param {string} key of the button that opened it */
  function openEditor(row, key) {
    const dialog = $('editor');
    /** undefined until a test is chosen, null for one that isn't in the list @type {DictEntry|null|undefined} */
    let entry;
    const isNew = !row || isMissing(row);

    function choose(next) {
      entry = next;
      dialog.dataset.step = 'result';
      $('result').hidden = false;
      $('chosen').textContent = entry?.name ?? "A test that isn't in the list";
      $('name-field').hidden = entry !== null;
      $('units').replaceChildren(...Object.keys(entry?.codes ?? {}).map((unit) => {
        const button = el('button', { type: 'button' }, unit || 'No unit');
        button.onclick = () => { $('unit').value = unit; };
        return button;
      }));
      (entry ? $('chosen') : $('name')).focus();
    }

    const testButton = (test) => {
      const button = el('button', { type: 'button' }, test.name);
      button.onclick = () => choose(test);
      return button;
    };

    function listTests() {
      const query = $('search').value.trim();
      const tests = dict.search(query, Infinity);
      $('found').textContent = !query ? '' : tests.length ? `${tests.length} found` : 'No test found. Try another name for it.';
      const categories = [...new Set(tests.map((t) => t.category))].sort();
      $('tests').replaceChildren(...(query ? tests.map(testButton) : categories.map((category) => (
        el('details', {}, el('summary', {}, category), ...tests.filter((t) => t.category === category).map(testButton))))));
    }

    function showError(id, text) {
      for (const error of $('result').querySelectorAll('.error')) error.textContent = error.id === id ? text : '';
      const inputs = [...$('result').querySelectorAll('input')];
      for (const input of inputs) input.ariaInvalid = String(input.matches(`[aria-describedby~="${id}"]`));
      inputs.find((input) => input.ariaInvalid === 'true')?.focus();
    }

    $('editor-title').textContent = !row ? 'Add a missed result' : `${isNew ? 'Add to card' : 'Edit'}: ${row.name}`;
    $('printed').hidden = !row?.rawText;
    $('printed').querySelector('.raw').textContent = row?.rawText ?? '';
    $('save').textContent = isNew ? 'Add to card' : 'Save';
    const { low, high, text } = row?.range ?? {};
    for (const [id, value] of Object.entries({
      search: '', name: row?.name ?? '', value: row ? valueText(row) : '', unit: row?.unit ?? '', low: low ?? '', high: high ?? '',
    })) $(id).value = $(id).defaultValue = value;
    // The two fields can't show "NEGATIVE", nor whether "<100" leaves 100 out.
    const isShown = !text || (low !== undefined && high !== undefined);
    $('range-note').textContent = isShown ? '' : `The range stays ${text} unless you change it here.`;
    showError();
    listTests();

    $('search').oninput = listTests;
    $('own').onclick = () => choose(null);
    $('back').onclick = () => {
      dialog.dataset.step = 'pick';
      $('editor-title').focus();
    };
    $('cancel').onclick = () => dialog.close();
    dialog.onclose = () => focusOn(key);
    $('result').onsubmit = (event) => {
      event.preventDefault();
      const isRangeKept = row && ['low', 'high'].every((id) => $(id).value === $(id).defaultValue);
      const fields = {
        entry, value: $('value').value, unit: $('unit').value,
        ...(!isRangeKept && { range: rangeText($('low').value, $('high').value) }), ...(!entry && { name: $('name').value }),
      };
      let rows;
      try {
        rows = row ? state.rows.map((r) => (r === row ? editRow(row, fields) : r)) : addRow(state.rows, fields);
      } catch (error) {
        if (!Object.hasOwn(ERRORS, error.message)) throw error;
        return showError(...ERRORS[error.message]);
      }
      dialog.onclose = null;
      dialog.close();
      changeRows(rows, key);
    };

    $('result').hidden = true;
    dialog.dataset.step = 'pick';
    dialog.showModal();
    $('pick').scrollTop = 0;
    $('editor-title').focus();
    // A row without a test that isn't as the PDF gave it has one the member named.
    if (row?.entry || (row && row.origin !== 'parser')) choose(row.entry);
  }

  const askAi = () => ask(state.rows, (rows, changed) => changeRows(rows, 'ai', changed));

  container.onclick = ({ target }) => {
    const key = target.closest('[data-key]')?.dataset.key;
    if (!key) return;
    const [control, id] = key.split(' ');
    const row = state.rows.find((r) => r.id === id);
    const replace = (change) => changeRows(state.rows.map((r) => (r === row ? change(r) : r)), key);
    if (control === 'confirm') replace(confirmRow);
    else if (control === 'toggle') replace(row.excluded ? includeRow : excludeRow);
    else if (control === 'unread') changeRows(excludeUnread(state.rows), key);
    else if (control === 'ai') {
      // Safari doesn't focus a button that is clicked, and the dialog gives the focus back to it.
      focusOn(key);
      askAi();
    } else openEditor(row, key);
  };

  const { patient, collected } = state;
  const shown = {
    family: patient?.family ?? '', given: patient?.given.join(' ') ?? '', birth: patient?.birthDate ?? '',
    date: collected?.slice(0, 10) ?? '', time: collected?.slice(11, 16) ?? '',
  };
  for (const [id, value] of Object.entries(shown)) {
    $(id).value = value;
    $(id).onchange = readFields;
  }
  drawRows();
  readFields();
  return askAi;
}
