// node --test src/tempScene.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempSceneOf, stepInside, TEMP_SCENE_MAX } from './tempScene.js';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// the saved frames of FH3 18X chunk 72 around the findings at 23:45 on 2026-12-17 (the scratch copy of
// tests/browser/annotate_check_scene.py)
const SAVED = new Set([...range(1024530, 1024557), ...range(1024578, 1024600), ...range(1027037, 1027052)]);

test('the finding at 1024553 (wrong until 1024577): frames 1024553-1024557', () => {
  const t = tempSceneOf({ frame: 1024553, before: 1024552, until: 1024577, flies: [11, 16], sig: 'a' }, SAVED);
  assert.deepEqual([t.start, t.start + t.length - 1], [1024553, 1024557]);
  assert.equal(t.frame, 1024553);
});

test('the finding at 1027051 (wrong to the chunk end): frames 1027051-1027052', () => {
  const t = tempSceneOf({ frame: 1027051, before: 1027050, until: 1029297 }, SAVED);
  assert.deepEqual([t.start, t.start + t.length - 1], [1027051, 1027052]);
});

test('the finding at 1027052: that frame only', () => {
  const t = tempSceneOf({ frame: 1027052, before: 1027051, until: 1029297 }, SAVED);
  assert.deepEqual([t.start, t.length], [1027052, 1]);
});

test('a function for the saved frames works too', () => {
  const t = tempSceneOf({ frame: 1024553, before: 1024552, until: 1024577 }, (fn) => SAVED.has(fn));
  assert.deepEqual([t.start, t.length], [1024553, 5]);
});

test('no saved frame in the stretch, or no saved set: the frame alone', () => {
  assert.deepEqual(Object.values((({ start, length }) => ({ start, length }))(tempSceneOf({ frame: 2000, before: 1999, until: 2500 }, SAVED))), [2000, 1]);
  assert.equal(tempSceneOf({ frame: 40, until: 90 }).length, 1);
});

test('cut to TEMP_SCENE_MAX frames', () => {
  const t = tempSceneOf({ frame: 10, before: 9, until: 9000 }, new Set([10, 9000]));
  assert.equal(t.length, TEMP_SCENE_MAX);
  assert.equal(t.cut, true);
});

test('F / D stay inside, Shift goes to its ends', () => {
  const t = tempSceneOf({ frame: 1024553, before: 1024552, until: 1024577 }, SAVED);
  assert.equal(stepInside(t, 1024553, 1), 1024554);
  assert.equal(stepInside(t, 1024557, 1), null);
  assert.equal(stepInside(t, 1024553, -1), null);
  assert.equal(stepInside(t, 1024555, 1, true), 1024557);
  assert.equal(stepInside(t, 1024555, -1, true), 1024553);
});
