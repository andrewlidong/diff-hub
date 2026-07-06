# Diff Hub

An online diff tool — a small [diffchecker.com](https://www.diffchecker.com/)
clone built for [Coding Challenge #125](https://codingchallenges.fyi)
(John Crickett's Coding Challenges).

Paste two texts, hit **Find Difference**, and get a side-by-side view with
removed lines in red, added lines in green, character-level highlights inside
changed lines, and a **Share** button that produces a permanent link to the
diff.

The diff algorithm is written from scratch (no diff library) — that's the
point of the challenge. If you're here to learn how it works, start with
**[LEARNING.md](LEARNING.md)**, then read [`lib/diff.js`](lib/diff.js) top to
bottom; it's heavily commented.

## Running it

```sh
npm install
npm start          # http://localhost:3000
```

`npm run dev` restarts the server on file changes; `npm test` runs the diff
engine's test suite (plain `node:test`, no test framework).

## How it's put together

```
lib/diff.js       the diff engine: LCS diff + row shaping (all the logic)
lib/store.js      persistence for shared diffs (one JSON file per share)
server.js         Express: static files + 3 small JSON routes
public/           the frontend: index.html, style.css, app.js (no framework)
test/diff.test.js engine tests, including round-trip property tests
data/             created at runtime; holds shared diffs (gitignored)
```

The layering rule: **all diffing happens on the server, in one module**. The
frontend posts two strings and renders the row structure it gets back — it
never computes anything.

## API

| Route                | What it does                                          |
| -------------------- | ----------------------------------------------------- |
| `POST /api/diff`     | `{left, right}` → `{rows, stats}` (the computed diff) |
| `POST /api/share`    | `{left, right}` → `{id, url}` (persists the texts)    |
| `GET /api/share/:id` | → `{left, right}` (the stored texts)                  |
| `GET /share/:id`     | Serves the app; it loads the share and renders it     |

A share stores the *inputs*, not the computed diff — diffs are cheap to
recompute, and stored shares automatically pick up engine improvements.

## The challenge steps, mapped to commits

Each step of the challenge is one commit on this branch, so you can replay
the build with `git log --reverse -p`:

1. **Step 1** — the LCS diff engine with tests
2. **Steps 2 & 3** — the Express API and the side-by-side UI
3. **Step 4** — shareable links
