// node --test src/carryLabels.test.js (also run by the server repo's tests/test_carry_labels_client.py)
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteLabel, sessionLabel } from './carryLabels.js';

// FlyHostel3_18X_2026-11-23_17-00-00, chunk 72, the evening of 2026-12-17: fragment 61 (the walking fly) given 18 at
// 1024539 and 1027039 (23:19-23:20), then 17 at 1024538 and 1024578 (23:26). Frames 1024554-1024557 and 1027052, not
// saved, were saved by Save all at 23:27 with the label carried into them.
test('the label given last wins, not the one at the nearest frame before', () => {
  const byFrag = new Map();
  noteLabel(byFrag, 61, 1024539, '18');
  noteLabel(byFrag, 61, 1027039, '18');
  noteLabel(byFrag, 61, 1024538, '17');
  noteLabel(byFrag, 61, 1024578, '17');
  for (const fn of [1024554, 1024555, 1024556, 1024557, 1027052, 1024540, 1029299]) {
    assert.equal(sessionLabel(byFrag.get(61), fn)[1], '17', `frame ${fn}`);
  }
});

test('a later relabel at an earlier frame also wins', () => {
  const byFrag = new Map();
  noteLabel(byFrag, 67, 1024578, '18');
  noteLabel(byFrag, 67, 1024539, '17');
  assert.deepEqual(sessionLabel(byFrag.get(67), 1024600).slice(0, 2), [1024539, '17']);
});

test('the frame itself is left out; relabelling a frame again replaces its entry', () => {
  const byFrag = new Map();
  noteLabel(byFrag, 5, 100, '3');
  assert.equal(sessionLabel(byFrag.get(5), 100), null);
  noteLabel(byFrag, 5, 200, '4');
  noteLabel(byFrag, 5, 100, '6');
  assert.equal(byFrag.get(5).length, 2);
  assert.equal(sessionLabel(byFrag.get(5), 150)[1], '6');
  assert.equal(sessionLabel(byFrag.get(5), 100)[1], '4');
  assert.equal(sessionLabel(undefined, 1), null);
});
