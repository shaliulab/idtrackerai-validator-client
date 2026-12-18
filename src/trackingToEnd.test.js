// node --test src/trackingToEnd.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { trackingPlan, trackingConfirm } from './trackingToEnd.js';

const scene = { start: 100, length: 10 };       // frames 100-109

test('the frames after the open one to the end of the scene, the open one and those before never', () => {
  const p = trackingPlan(103, scene, new Set([101, 103, 105, 109, 120]), new Map([[104, {}], [102, {}]]));
  assert.deepEqual(p.frames, [104, 105, 106, 107, 108, 109]);
  assert.deepEqual([p.first, p.last, p.saved, p.carried], [104, 109, 2, 1]);
});

test('nothing after the last frame, outside the scene or without one', () => {
  assert.equal(trackingPlan(109, scene, new Set(), null), null);
  assert.equal(trackingPlan(99, scene, new Set(), null), null);
  assert.equal(trackingPlan(103, null, new Set(), null), null);
  assert.equal(trackingPlan(null, scene, new Set(), null), null);
  assert.deepEqual(trackingPlan(108, scene, (f) => f === 109, null).frames, [109]);
});

test('the confirmation gives the counts', () => {
  const p = trackingPlan(103, scene, new Set([105, 109]), new Set([104]));
  const t = trackingConfirm(103, p, { saveHere: true });
  assert.match(t, /the 6 frames after frame 103 \(104–109, to the end of the scene\)/);
  assert.match(t, /2 of them are already saved \(human edits\): their boxes will be overwritten/);
  assert.match(t, /1 has changes carried here/);
  assert.match(t, /Frame 103 and the frames before it are not changed \(your changes to it are saved first/);
  const one = trackingConfirm(108, trackingPlan(108, scene, new Set(), null), { temp: true });
  assert.match(one, /the 1 frame after frame 108 \(109–109, to the end of the Check labels scene\)/);
  assert.match(one, /0 of them are already saved \(human edits\): none is overwritten/);
  assert.doesNotMatch(one, /carried/);
});
