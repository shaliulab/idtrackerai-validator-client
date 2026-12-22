// node --test src/fragmentBatches.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { isResolvedBatch, batchTitle } from './fragmentBatches.js';

const when = () => 'T';
// the four swap batches of FlyHostel1_3X_2026-11-22_17-00-00 (chunks 121, 138) as the server lists them on
// 2026-12-22: each completion withdrawn by the next batch once the person saved boxes on the fragment
const FH1 = [
  { id: 4, kind: 'swap', n: 1, chunks: [138], note: 'swap completion, chunk 138', t: 0, author: 'a', undone: null, status: 'resolved', in_force: 0,
    why: ['fragment 10: overridden by saved boxes; label withdrawn (the exchange it completed is gone)'] },
  { id: 3, kind: 'swap', n: 1, chunks: [138], note: 'swap completion, chunk 138', t: 0, author: 'a', undone: null, status: 'resolved', in_force: 0,
    why: ['fragment 10: overridden by saved boxes; withdrawn by batch 4 (the exchange it completed is gone)'] },
];

test('withdrawn swap batches read as resolved, with why in the tooltip', () => {
  for (const b of FH1) {
    assert.equal(isResolvedBatch(b), true);
    const t = batchTitle(b, when);
    assert.match(t, /^Resolved \(no longer in force\): fragment 10: overridden by saved boxes/);
    assert.match(t, /swap completion, chunk 138 · T · a$/);
  }
});

test('a swap still in force keeps the warning look', () => {
  const b = { id: 5, kind: 'swap', n: 1, chunks: [0], note: 'swap completion, chunk 0', t: 0, author: 'a', undone: null, status: 'in_force', in_force: 1, why: [] };
  assert.equal(isResolvedBatch(b), false);
  assert.equal(batchTitle(b, when), 'swap completion, chunk 0 · T · a');
});

test('partly in force: says how many', () => {
  const b = { id: 6, kind: 'solver', n: 3, chunks: [1], t: 0, author: 'a', status: 'in_force', in_force: 2, why: ['fragment 4: overridden by saved boxes'] };
  assert.equal(isResolvedBatch(b), false);
  assert.match(batchTitle(b, when), /^2 of 3 labels in force; the others: fragment 4: overridden by saved boxes/);
});

test('an older server without status: as before', () => {
  const b = { id: 7, kind: 'swap', n: 1, chunks: [0], note: 'x', t: 0, author: 'a', undone: null };
  assert.equal(isResolvedBatch(b), false);
  assert.equal(batchTitle(b, when), 'x · T · a');
  assert.equal(isResolvedBatch({ ...b, status: 'resolved', undone: 12 }), false);
});
