import test from 'node:test';
import assert from 'node:assert/strict';
import { chunksChanged, endsDiffer, mergeFound, notReady, regionOf } from './staleRepair.js';

const frames = [10, 90];

test('both frames have to be checked before a preview', () => {
  const names = [{ 5: '9', 6: '12' }, { 5: '9', 6: '12' }];
  assert.match(notReady(names, [false, false], frames), /Check frame 10 and frame 90 first/);
  assert.match(notReady(names, [true, false], frames), /Check frame 90 first/);
  assert.equal(notReady(names, [true, true], frames), null);
});

test('no preview when the two frames disagree, whatever was ticked', () => {
  const names = [{ 5: '9', 6: '12' }, { 5: '12', 6: '9' }];
  assert.deepEqual(endsDiffer(...names), [['5', '9', '12'], ['6', '12', '9']]);
  assert.match(notReady(names, [true, true], frames), /different names \(9 \/ 12, 12 \/ 9\)/);
});

test('no preview without a name, with one name twice, or with changes not saved', () => {
  assert.match(notReady([{ 5: '' }, { 5: '9' }], [true, true], frames), /Name every fly in frame 10/);
  assert.match(notReady([{ 5: '9', 6: '9' }, { 5: '9', 6: '9' }], [true, true], frames), /same name in frame 10/);
  assert.match(notReady([{ 5: '9' }, { 5: '9' }], [true, true], frames, true), /not saved/);
  assert.match(notReady([{}, {}], [true, true], frames), /Name every fly/);
});

test('the part of the frame shown holds the flies and stays inside it', () => {
  const r = regionOf([[100, 100, 180, 180], [400, 300, 480, 380]], [2100, 2100]);
  assert.ok(r.x <= 100 && r.y <= 100 && r.x + r.w >= 480 && r.y + r.h >= 380 && r.x >= 0 && r.y >= 0);
  const corner = regionOf([[2050, 2050, 2100, 2100]], [2100, 2100]);
  assert.deepEqual(corner, { x: 1600, y: 1600, w: 500, h: 500 });
  assert.deepEqual(regionOf([], [2100, 1000]), { x: 0, y: 0, w: 2100, h: 1000 });
  const all = regionOf([[0, 0, 2100, 2100]], [2100, 2100]);
  assert.deepEqual(all, { x: 0, y: 0, w: 2100, h: 2100 });
});

test('only the chunks saved since are asked about again', () => {
  const a = [{ frame_number: 5, updated: 1 }, { frame_number: 1005, updated: 1 }];
  const first = chunksChanged(a, 1000, null);
  assert.deepEqual(first.chunks, [0, 1]);
  assert.deepEqual(chunksChanged(a, 1000, first.seen).chunks, []);
  assert.deepEqual(chunksChanged([a[0], { frame_number: 1005, updated: 2 }], 1000, first.seen).chunks, [1]);
  assert.deepEqual(chunksChanged([a[0]], 1000, first.seen).chunks, [1]);      // unsaved: asked too
});

test('what was found replaces the stretches of the chunks asked about', () => {
  const known = [{ chunk: 0, first: 5 }, { chunk: 1, first: 1005 }];
  assert.deepEqual(mergeFound(known, [1], []), [known[0]]);
  assert.deepEqual(mergeFound(known, [0], [{ chunk: 0, first: 7 }]), [{ chunk: 0, first: 7 }, known[1]]);
});
