// node --test src/prepareList.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, isPreparing, jobOf, jobProgress, jobText, sizesOf } from './prepareList.js';

const running = (items) => ({ id: '1', status: 'running', items });
const A = { experiment: 'FlyHostel1_2X_2026-01-01_12-00-00', n_animals: 2, job: null };
const B = { experiment: 'FlyHostel2_12X_2026-02-01_12-00-00', n_animals: 12, job: running([]) };
const C = { experiment: 'FlyHostel3_2X_2025-02-01_12-00-00_arena1', n_animals: 2, job: { id: '3', status: 'failed', error: 'exit code 1' } };

test('only the experiment with a running job is preparing', () => {
  assert.deepEqual([A, B, C].map((it) => isPreparing(it, {}, new Set())), [false, true, false]);
  assert.deepEqual([A, B, C].map((it) => isPreparing(it, { [A.experiment]: running([]) }, new Set([C.experiment]))), [true, true, true]);
});

test('a job started here wins over an earlier one of the list, not over the list\'s newer state of it', () => {
  assert.equal(jobOf(C, { [C.experiment]: B.job }), B.job);
  assert.equal(jobOf(B, { [B.experiment]: running([{ name: 'make-identogram' }]) }), B.job);
  assert.equal(jobOf(C), C.job);
});

test('what a job is doing', () => {
  assert.equal(jobText(running([{ name: 'make-identogram', status: 'pending' }])), 'starting…');
  assert.equal(jobText(running([{ name: 'make-identogram', status: 'running', stage: 'waiting: 3 other experiments' }])), 'waiting for a free slot');
  const second = running([{ name: 'make-identogram', status: 'done', progress: 1 }, { name: 'auto-annotate-qc', status: 'running', progress: 0.5 }]);
  assert.equal(jobText(second), 'auto-annotate-qc 50 % (step 2 of 2)');
  assert.equal(jobProgress(second), 0.75);
  assert.equal(jobText(C.job), 'failed: exit code 1');
  assert.equal(jobProgress(null), 0);
});

test('filters', () => {
  assert.deepEqual(sizesOf([B, A, C]), [[2, 2], [12, 1]]);
  assert.deepEqual(filterItems([A, B, C], { size: '2' }), [A, C]);
  assert.deepEqual(filterItems([A, B, C], { text: 'flyhostel3 ARENA' }), [C]);
  assert.deepEqual(filterItems([A, B, C]), [A, B, C]);
});
