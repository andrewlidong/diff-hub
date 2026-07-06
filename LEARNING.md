# How the diff engine works

This is the companion guide to [`lib/diff.js`](lib/diff.js). It explains the
ideas in the order you should learn them.

## 1. A diff is "everything that isn't common"

The key reframing: instead of asking *"what changed?"*, ask *"what stayed the
same?"*. If you know the **Longest Common Subsequence** (LCS) of the two
texts' lines — the longest sequence of lines appearing in both, in the same
order (not necessarily adjacent) — then the diff falls out for free:

- a left line not in the LCS was **deleted**
- a right line not in the LCS was **inserted**
- lines in the LCS are **unchanged**

Why *longest*? Any common subsequence gives a *valid* diff, but the longest
one gives the *smallest* diff. (The empty subsequence is common to any two
texts — it yields the useless "delete everything, insert everything" diff.)

## 2. Solving LCS with dynamic programming

Comparing suffixes gives a recurrence. Let `L(i, j)` = length of the LCS of
`a[i..]` and `b[j..]`:

```
L(i, j) = 0                            if either suffix is empty
L(i, j) = 1 + L(i+1, j+1)              if a[i] == b[j]
L(i, j) = max(L(i+1, j), L(i, j+1))    otherwise
```

Read the two interesting cases as decisions: if the first lines match, pair
them up and recurse on the rest; if they don't, one of the two must be
skipped — try both, keep the better.

A naive recursion recomputes the same `(i, j)` pairs exponentially many
times, but there are only `(n+1) × (m+1)` distinct ones — so fill them into a
table, bottom-up. That's the whole dynamic program: **O(n·m)** time and space.

### A worked example

`a = [x, A, B]`, `b = [A, B, y]`. The table of `L(i, j)` (row `i`, col `j`,
plus the all-zero boundary row/column for empty suffixes):

```
            j=0 (A)  j=1 (B)  j=2 (y)  j=3 ()
i=0 (x)       2        1        0        0
i=1 (A)       2        1        0        0
i=2 (B)       1        1        0        0
i=3 ()        0        0        0        0
```

Check `i=1, j=0`: `a[1]=A` equals `b[0]=A`, so `L = 1 + L(2,1) = 1 + 1 = 2`.
Top-left corner says the LCS has length 2 (`A, B`) — so the minimal diff has
`3-2 = 1` deletion and `3-2 = 1` insertion.

## 3. Backtracking: from table to edit script

The table stores lengths, not the answer. To get the operations, walk from
`(0,0)` replaying the decisions the table encodes:

- `a[i] == b[j]` → emit **equal**, move diagonally
- else if `L(i+1, j) >= L(i, j+1)` → emit **delete a[i]**, move down
- else → emit **insert b[j]**, move right

On the example: `x` vs `A` differ, `L(1,0)=2 ≥ L(0,1)=1` → `delete x`; then
`A=A` → equal, `B=B` → equal; left side exhausted → `insert y`. Diff:
`-x, A, B, +y`. 

Two details in the code worth noticing:

- We built the table over **suffixes** so this walk moves *forward* and emits
  ops in natural order. The textbook prefix formulation works too, but you
  backtrack from the far corner and must reverse the output at the end.
- The `>=` tie-break prefers deletions, so mixed hunks always come out as
  "deletes, then inserts" — same convention as `git diff`, and it's what lets
  the row-shaping step pair them up (next section).

## 4. Reusing the algorithm at two levels

`diff()` doesn't know about lines — it compares arrays of tokens. The app
calls it twice:

1. **tokens = lines** → which lines changed
2. for each deleted line paired with an inserted line, **tokens =
   characters** → what changed *within* the line (the dark red/green
   highlights)

The pairing heuristic in `computeDiff()` is simple: within one hunk (a run of
deletes followed by a run of inserts), the k-th deleted line and the k-th
inserted line are treated as "the same line, modified".

## 5. The optimizations that matter

- **Common prefix/suffix trimming.** Real edits touch a tiny fraction of a
  file. Peeling off the shared head and tail in O(n) before the O(n·m) DP
  often shrinks the table by orders of magnitude. Every production diff does
  this.
- **A flat typed array** (`Uint32Array`) instead of an array of arrays: one
  contiguous allocation, no pointer chasing, much friendlier to the CPU
  cache.
- **A memory guard.** O(n·m) space is the DP's real weakness. Past a cell
  budget the engine falls back to "delete all + insert all" — a *valid* but
  non-minimal diff — instead of exhausting memory.

## 6. Where to go next

- **Myers' O(ND) algorithm** — what git and GNU diff actually use. `N` is
  the total input length, `D` the number of differences, so it's near-linear
  when the texts are similar (the common case) and needs only linear space.
  Paper: Eugene Myers, *"An O(ND) Difference Algorithm and Its Variations"*
  (1986). Try replacing `lcsOps()` with it — the rest of the app won't change,
  which is the payoff of keeping the algorithm behind a small interface.
- **Word-level intra-line diff.** Our char-level highlights sometimes keep
  odd single characters (watch `world → there` keep the `r`). Diffing on word
  boundaries (`split(/\b/)`) reads better for prose. This is one line to
  change in `diffChars()` — try it.
- **Smarter line pairing.** We pair the k-th delete with the k-th insert;
  diffchecker only pairs lines that are actually similar. Idea: compute a
  similarity score (e.g. LCS length / max length, reusing `diff()`!) and only
  pair above a threshold.
- **Ops hygiene for the server.** Share expiry (delete old `data/` files),
  rate limiting `POST /api/share`, and a `redis`/SQLite store are the
  "productionize it" extensions the challenge hints at.

## 7. Test-writing lesson

The most valuable test in `test/diff.test.js` is the **round-trip property**:
for *any* inputs, keeping the equal+delete ops must reconstruct the left
text, and equal+insert ops the right text. It doesn't pin down one "correct"
diff — it verifies the invariant every correct diff must satisfy, and random
inputs then explore corners you'd never hand-write. When an algorithm has an
invariant like this, test the invariant, not just examples.
