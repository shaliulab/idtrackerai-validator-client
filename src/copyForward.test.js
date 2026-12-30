// node --test src/copyForward.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { forwardPlan, forwardWhere, FORWARD_MAX } from './copyForward.js';

const SCENE = { start: 100, length: 30 };      // frames 100-129

test('enough room in the scene: the N frames asked', () => {
  const p = forwardPlan(110, SCENE, 10);
  assert.deepEqual([p.first, p.last, p.frames, p.cut, p.outside], [111, 120, 10, false, false]);
  assert.equal(forwardWhere(p), '');
});

test('stops at the last frame of the scene, and says so', () => {
  const p = forwardPlan(125, SCENE, 300);
  assert.deepEqual([p.first, p.last, p.frames, p.cut], [126, 129, 4, true]);
  assert.equal(forwardWhere(p), ', the end of the scene (300 asked)');
  assert.equal(forwardWhere(p, { temp: true }), ', the end of the Check labels scene (300 asked)');
});

test('exactly to the end is not cut', () => {
  const p = forwardPlan(119, SCENE, 10);
  assert.deepEqual([p.last, p.cut], [129, false]);
});

test('on the last frame of the scene nothing is copied', () => {
  const p = forwardPlan(129, SCENE, 10);
  assert.deepEqual([p.frames, p.cut], [0, true]);
});

test('a frame in no scene: the N frames asked', () => {
  for (const scene of [null, undefined, SCENE]) {
    const p = forwardPlan(130, scene, 10);
    assert.deepEqual([p.first, p.last, p.frames, p.cut, p.outside], [131, 140, 10, false, true]);
  }
  assert.match(forwardWhere(forwardPlan(130, null, 10)), /no scene/);
});

test('N is a whole number of frames between 1 and the maximum', () => {
  const long = { start: 0, length: 5000 };
  assert.equal(forwardPlan(0, long, '').frames, 1);
  assert.equal(forwardPlan(0, long, -3).frames, 1);
  assert.equal(forwardPlan(0, long, 2.6).frames, 3);
  assert.equal(forwardPlan(0, long, 1e6).frames, FORWARD_MAX);
});
