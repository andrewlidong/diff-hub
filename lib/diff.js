/**
 * The diff engine — the heart of this challenge.
 *
 * Everything here is built on one idea: the Longest Common Subsequence (LCS).
 * If you know which lines the two texts have IN COMMON (in order), then by
 * definition everything else was either deleted from the left text or
 * inserted into the right text. So "computing a diff" reduces to "finding
 * the LCS and reporting everything that isn't part of it".
 *
 * We solve LCS with dynamic programming in O(N*M) time and space. Real-world
 * tools (git, GNU diff) use the Myers O(ND) algorithm instead, which is much
 * faster when the two texts are similar — see LEARNING.md for the comparison.
 * The DP version is the one to learn first because you can see the whole
 * structure of the problem laid out in a table.
 *
 * The same generic diff works at two granularities:
 *   - line level:  tokens are lines        -> the overall diff
 *   - char level:  tokens are characters   -> highlights inside changed lines
 */

/**
 * Diff two arrays of tokens (strings). Returns a flat list of operations,
 * one per token, in order:
 *   { type: 'equal',  value }  token present in both
 *   { type: 'delete', value }  token only in `a` (the left/original text)
 *   { type: 'insert', value }  token only in `b` (the right/new text)
 */
export function diff(a, b) {
  // Optimization 1: peel off the common prefix and suffix before running the
  // expensive O(N*M) part. Two versions of a file usually share almost
  // everything, so this alone often shrinks the DP table by orders of
  // magnitude. (Every serious diff implementation does this.)
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++;
  }
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ type: 'equal', value: a[i] });
  ops.push(...lcsOps(a.slice(start, endA), b.slice(start, endB)));
  for (let i = endA; i < a.length; i++) ops.push({ type: 'equal', value: a[i] });
  return ops;
}

// Safety valve: the DP table needs (N+1)*(M+1) cells. Beyond this many cells
// (~200MB as a Uint32Array) we fall back to a coarse "replace everything"
// diff rather than exhausting memory. Prefix/suffix trimming means normal
// inputs never get anywhere near this.
const MAX_DP_CELLS = 50_000_000;

/**
 * The core LCS dynamic program + backtrack, on the "middle" section that
 * remains after prefix/suffix trimming.
 */
function lcsOps(a, b) {
  const n = a.length;
  const m = b.length;

  // Trivial cases: one side empty means everything on the other side is an
  // insertion/deletion. (Also what the fallback below relies on.)
  if (n === 0) return b.map((value) => ({ type: 'insert', value }));
  if (m === 0) return a.map((value) => ({ type: 'delete', value }));

  if ((n + 1) * (m + 1) > MAX_DP_CELLS) {
    // Coarse fallback: report the whole middle as delete-all + insert-all.
    // Correct (it IS a valid edit script), just not minimal.
    return [
      ...a.map((value) => ({ type: 'delete', value })),
      ...b.map((value) => ({ type: 'insert', value })),
    ];
  }

  // table[i][j] = length of the LCS of the SUFFIXES a[i..] and b[j..],
  // stored in a flat typed array (row i, column j -> i * (m+1) + j).
  //
  // Why suffixes instead of the textbook "prefixes" formulation? Both work,
  // but with suffixes the backtrack below walks FORWARD from (0,0), so it
  // emits operations in natural first-to-last order with no reversing step.
  //
  // The recurrence (read it as "what can I do with a[i] and b[j]?"):
  //   a[i] === b[j] -> they can pair up:      table[i][j] = 1 + table[i+1][j+1]
  //   otherwise     -> skip one or the other: table[i][j] = max(table[i+1][j],
  //                                                            table[i][j+1])
  // Row n and column m stay 0: an empty suffix has nothing in common.
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] === b[j]
          ? 1 + table[(i + 1) * width + (j + 1)]
          : Math.max(table[(i + 1) * width + j], table[i * width + (j + 1)]);
    }
  }

  // Backtrack: replay the same decisions the table encodes, emitting an op
  // for each token. At (i, j):
  //   - if a[i] === b[j], the tokens pair up -> 'equal', advance both
  //   - else move in whichever direction preserves the LCS length; that
  //     direction's token is not in the LCS -> 'delete' or 'insert'.
  // On ties we prefer 'delete' so deletions come before insertions, matching
  // the convention of `diff`/git output.
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: 'equal', value: a[i] });
      i++;
      j++;
    } else if (table[(i + 1) * width + j] >= table[i * width + (j + 1)]) {
      ops.push({ type: 'delete', value: a[i] });
      i++;
    } else {
      ops.push({ type: 'insert', value: b[j] });
      j++;
    }
  }
  // One side ran out; drain the other.
  while (i < n) ops.push({ type: 'delete', value: a[i++] });
  while (j < m) ops.push({ type: 'insert', value: b[j++] });
  return ops;
}

/** Split text into lines. \r\n is normalized so Windows pastes diff cleanly. */
export function splitLines(text) {
  return text.replace(/\r\n/g, '\n').split('\n');
}

/**
 * Character-level diff of two strings, merged into runs ("segments") so the
 * renderer gets [{type, text}, ...] instead of one op per character.
 * Array.from splits by Unicode code point, so emoji don't get torn in half.
 */
export function diffChars(a, b) {
  const ops = diff(Array.from(a), Array.from(b));
  const segments = [];
  for (const op of ops) {
    const last = segments[segments.length - 1];
    if (last && last.type === op.type) {
      last.text += op.value;
    } else {
      segments.push({ type: op.type, text: op.value });
    }
  }
  return segments;
}

/**
 * The full pipeline the web app uses: diff two texts and shape the result
 * into side-by-side rows ready for rendering.
 *
 * Returns { rows, stats } where each row is:
 *   { type: 'equal'|'change'|'delete'|'insert',
 *     left:  { num, text, segments? } | null,
 *     right: { num, text, segments? } | null }
 *
 * The interesting part is turning the flat op list into rows. Consecutive
 * deletes followed by consecutive inserts form one "hunk" (that's the shape
 * the backtrack produces, since we prefer deletes on ties). Within a hunk we
 * pair the k-th deleted line with the k-th inserted line and run the
 * CHARACTER-level diff on the pair — that's what produces the word-level
 * highlights you see on diffchecker.com.
 */
export function computeDiff(leftText, rightText) {
  const ops = diff(splitLines(leftText), splitLines(rightText));

  const rows = [];
  const stats = { added: 0, removed: 0, unchanged: 0 };
  let leftNum = 1;
  let rightNum = 1;

  let k = 0;
  while (k < ops.length) {
    const op = ops[k];

    if (op.type === 'equal') {
      rows.push({
        type: 'equal',
        left: { num: leftNum++, text: op.value },
        right: { num: rightNum++, text: op.value },
      });
      stats.unchanged++;
      k++;
      continue;
    }

    // Collect the whole hunk: a run of deletes then a run of inserts.
    const deletes = [];
    while (k < ops.length && ops[k].type === 'delete') deletes.push(ops[k++].value);
    const inserts = [];
    while (k < ops.length && ops[k].type === 'insert') inserts.push(ops[k++].value);
    stats.removed += deletes.length;
    stats.added += inserts.length;

    const paired = Math.min(deletes.length, inserts.length);
    for (let p = 0; p < paired; p++) {
      // A delete + insert at the same position is really a MODIFIED line:
      // show them on one row with char-level highlights.
      const segments = diffChars(deletes[p], inserts[p]);
      rows.push({
        type: 'change',
        left: {
          num: leftNum++,
          text: deletes[p],
          segments: segments.filter((s) => s.type !== 'insert'),
        },
        right: {
          num: rightNum++,
          text: inserts[p],
          segments: segments.filter((s) => s.type !== 'delete'),
        },
      });
    }
    for (let p = paired; p < deletes.length; p++) {
      rows.push({
        type: 'delete',
        left: { num: leftNum++, text: deletes[p] },
        right: null, // spacer cell on the right keeps the sides aligned
      });
    }
    for (let p = paired; p < inserts.length; p++) {
      rows.push({
        type: 'insert',
        left: null,
        right: { num: rightNum++, text: inserts[p] },
      });
    }
  }

  return { rows, stats };
}
