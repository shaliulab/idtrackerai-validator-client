// node --test src/overviewLoading.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { phaseText, slowText, loadingText, SLOW_AFTER_S } from './overviewLoading.js';

test('loading text counts whole seconds', () => {
  assert.equal(loadingText(12.7, false), 'Loading metadata… 12 s');
  assert.equal(loadingText(0.2, true), 'Re-reading metadata… 0 s');
});

test('phase: databases read so far, then the other steps', () => {
  assert.equal(phaseText({ running: true, phase: 'databases', done: 340, total: 812 }), '340 of 812 databases');
  assert.match(phaseText({ running: true, phase: 'deg' }), /DEG labels/);
  assert.equal(phaseText({ running: false, phase: null, done: 812, total: 812 }), null);
  assert.equal(phaseText(null), null);
});

test('slow only after SLOW_AFTER_S, busy when the load is above the cores', () => {
  const busy = { load: [85.2, 60, 40], cpus: 64 };
  assert.equal(slowText(SLOW_AFTER_S - 1, busy), null);
  assert.equal(slowText(SLOW_AFTER_S, busy), 'slow: server busy (load 85 on 64 cores)');
  assert.match(slowText(30, { load: [3, 3, 3], cpus: 64 }), /^slow \(server load 3 on 64 cores/);
  assert.equal(slowText(30, null), null);                       // older server: no progress endpoint
  assert.equal(slowText(30, { load: null, cpus: 8 }), null);     // no load average
});
