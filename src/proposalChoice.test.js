// node --test src/proposalChoice.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalMode, proposalNote } from './proposalChoice.js';

test('a browser that never chose: Continuity v2 with merged flies split, nothing to say', () => {
  assert.deepEqual(proposalMode({}), { cont: 2, split: true });
  assert.equal(proposalNote({}), null);
});

test('the server\'s own defaults win over the built-in ones', () => {
  assert.deepEqual(proposalMode({ contDefault: 1, splitDefault: true }), { cont: 1, split: false });
  assert.deepEqual(proposalMode({ contDefault: 2, splitDefault: false }), { cont: 2, split: false });
  assert.equal(proposalNote({ contDefault: 1, splitDefault: false }), null);
  assert.equal(proposalNote({ contDefault: 2, splitDefault: false }), null);
});

test('v1 chosen in this browser is kept, and said', () => {
  assert.deepEqual(proposalMode({ choice: 1 }), { cont: 1, split: false });
  assert.match(proposalNote({ choice: 1 }), /v1/);
  assert.match(proposalNote({ choice: 1, pick: true }), /v1/);
});

test('split turned off in this browser is kept, and said', () => {
  assert.deepEqual(proposalMode({ pick: false }), { cont: 2, split: false });
  assert.match(proposalNote({ pick: false }), /merged flies/);
  assert.deepEqual(proposalMode({ choice: 2, pick: null }), { cont: 2, split: true });
  assert.equal(proposalNote({ choice: 2, pick: true }), null);
});

test('more than the default is nothing to warn about', () => {
  assert.equal(proposalNote({ choice: 2, pick: true, contDefault: 1, splitDefault: false }), null);
});
