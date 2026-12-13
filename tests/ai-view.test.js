import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askFor } from '../site/lib/ai-view.js';

const glucose = { id: 'glucose', name: 'Glucose', category: 'x', codes: { 'mg/dL': '2345-7' }, aliases: [] };
const row = (o = {}) => ({
  id: 'r1', name: 'GLUCOSE', entry: glucose, value: { kind: 'quantity', number: 88, text: '88' }, unit: 'mg/dL',
  range: null, flag: null, collected: null, copy: 0, rawText: 'GLUCOSE  88  mg/dL', issues: [], origin: 'parser', confirmed: false, excluded: false, ...o,
});
const unread = (id, o = {}) => row({ id, name: 'ZORBLAX', value: null, rawText: `ZORBLAX ${id}`, issues: ['not-read'], ...o });
const unknown = (id, o = {}) => row({ id, name: 'ZORBLAX', entry: null, rawText: `ZORBLAX 5 ${id}`, ...o });
const ids = ({ isWhole, rows }) => ({ isWhole, ids: rows.map((r) => r.id) });

test('askFor: the lines that weren\'t read, once the page read a value of the report\'s', () => {
  assert.deepEqual(ids(askFor([row(), unread('a'), unknown('b'), unread('c', { excluded: true })])), { isWhole: false, ids: ['a', 'b'] });
  assert.deepEqual(ids(askFor([row(), unread('a', { confirmed: true }), row({ id: 'd', issues: ['duplicate'] })])), { isWhole: false, ids: ['a'] });
  // Nothing to ask, so the button is hidden.
  assert.deepEqual(ids(askFor([row(), row({ id: 'd', value: null })])), { isWhole: false, ids: [] });
  // A result the AI found that the PDF's text doesn't show has no line to copy.
  assert.deepEqual(ids(askFor([row({ origin: 'ai' }), unknown('ai:1', { rawText: '' })])), { isWhole: false, ids: [] });
});

test('askFor: the whole report, when the page read no value of the report\'s', () => {
  assert.deepEqual(ids(askFor([unread('a'), row({ id: 'd', value: null })])), { isWhole: true, ids: ['a'] });
  // A result the member added isn't the report's.
  assert.deepEqual(ids(askFor([unread('a'), row({ id: 'added-2', origin: 'added' })])), { isWhole: true, ids: ['a'] });
  assert.deepEqual(ids(askFor([])), { isWhole: true, ids: [] });
});
