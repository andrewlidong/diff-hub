import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diff, diffChars, splitLines, computeDiff } from '../lib/diff.js';

// Helper: rebuild the left/right texts from an op list. Any correct diff,
// minimal or not, must satisfy these two identities — the single most useful
// property to test a diff engine against.
function leftOf(ops) {
  return ops.filter((o) => o.type !== 'insert').map((o) => o.value);
}
function rightOf(ops) {
  return ops.filter((o) => o.type !== 'delete').map((o) => o.value);
}

test('identical inputs produce only equal ops', () => {
  const ops = diff(['a', 'b', 'c'], ['a', 'b', 'c']);
  assert.deepEqual(ops, [
    { type: 'equal', value: 'a' },
    { type: 'equal', value: 'b' },
    { type: 'equal', value: 'c' },
  ]);
});

test('empty left means everything is inserted', () => {
  const ops = diff([], ['a', 'b']);
  assert.deepEqual(ops, [
    { type: 'insert', value: 'a' },
    { type: 'insert', value: 'b' },
  ]);
});

test('empty right means everything is deleted', () => {
  const ops = diff(['a', 'b'], []);
  assert.deepEqual(ops, [
    { type: 'delete', value: 'a' },
    { type: 'delete', value: 'b' },
  ]);
});

test('a changed line in the middle becomes delete + insert', () => {
  const ops = diff(['a', 'b', 'c'], ['a', 'x', 'c']);
  assert.deepEqual(ops, [
    { type: 'equal', value: 'a' },
    { type: 'delete', value: 'b' },
    { type: 'insert', value: 'x' },
    { type: 'equal', value: 'c' },
  ]);
});

test('deletions are reported before insertions within a hunk', () => {
  const ops = diff(['a', 'b', 'd'], ['a', 'c', 'd']);
  const types = ops.map((o) => o.type);
  assert.deepEqual(types, ['equal', 'delete', 'insert', 'equal']);
});

test('diff finds the LCS, not just positional matches', () => {
  // 'b' and 'c' survive even though they shift position — a naive
  // line-by-line comparison would report every line as changed.
  const ops = diff(['a', 'b', 'c'], ['b', 'c', 'd']);
  assert.deepEqual(ops, [
    { type: 'delete', value: 'a' },
    { type: 'equal', value: 'b' },
    { type: 'equal', value: 'c' },
    { type: 'insert', value: 'd' },
  ]);
});

test('round-trip: ops reconstruct both inputs exactly', () => {
  const a = ['x', 'a', 'b', 'c', 'y', 'z'];
  const b = ['a', 'q', 'c', 'z', 'w'];
  const ops = diff(a, b);
  assert.deepEqual(leftOf(ops), a);
  assert.deepEqual(rightOf(ops), b);
});

test('round-trip holds on pseudo-random inputs', () => {
  // Deterministic PRNG so failures are reproducible.
  let seed = 42;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let trial = 0; trial < 25; trial++) {
    const a = Array.from({ length: Math.floor(rand() * 40) }, () =>
      String(Math.floor(rand() * 8)),
    );
    const b = Array.from({ length: Math.floor(rand() * 40) }, () =>
      String(Math.floor(rand() * 8)),
    );
    const ops = diff(a, b);
    assert.deepEqual(leftOf(ops), a, `left mismatch, trial ${trial}`);
    assert.deepEqual(rightOf(ops), b, `right mismatch, trial ${trial}`);
  }
});

test('splitLines normalizes Windows line endings', () => {
  assert.deepEqual(splitLines('a\r\nb\nc'), ['a', 'b', 'c']);
});

test('diffChars merges runs and keeps emoji intact', () => {
  const segs = diffChars('the cat 🐈', 'the hat 🐈');
  // 'c' -> 'h', everything else (including the multi-byte emoji) equal.
  assert.deepEqual(segs, [
    { type: 'equal', text: 'the ' },
    { type: 'delete', text: 'c' },
    { type: 'insert', text: 'h' },
    { type: 'equal', text: 'at 🐈' },
  ]);
});

test('computeDiff pairs a modified line into one change row', () => {
  const { rows, stats } = computeDiff('hello world\nsame', 'hello there\nsame');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].type, 'change');
  assert.equal(rows[0].left.num, 1);
  assert.equal(rows[0].right.num, 1);
  // Char-level segments exist on both sides and reconstruct the line text.
  assert.equal(rows[0].left.segments.map((s) => s.text).join(''), 'hello world');
  assert.equal(rows[0].right.segments.map((s) => s.text).join(''), 'hello there');
  assert.equal(rows[1].type, 'equal');
  assert.deepEqual(stats, { added: 1, removed: 1, unchanged: 1 });
});

test('computeDiff aligns unpaired lines against spacer cells', () => {
  const { rows } = computeDiff('a', 'a\nb\nc');
  assert.equal(rows[0].type, 'equal');
  assert.equal(rows[1].type, 'insert');
  assert.equal(rows[1].left, null);
  assert.equal(rows[1].right.text, 'b');
  assert.equal(rows[2].right.num, 3);
});

test('computeDiff line numbers count independently per side', () => {
  const { rows } = computeDiff('a\nb\nc', 'b\nc\nd');
  const last = rows[rows.length - 1];
  assert.equal(last.type, 'insert');
  assert.equal(last.right.num, 3); // 'd' is line 3 on the right
  const first = rows[0];
  assert.equal(first.type, 'delete');
  assert.equal(first.left.num, 1); // 'a' was line 1 on the left
});
