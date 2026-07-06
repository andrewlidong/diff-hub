/**
 * The web server. Deliberately small: one static directory and a JSON API.
 *
 * The design split to notice: ALL diff logic lives in lib/diff.js and runs
 * on the server. The frontend never computes a diff — it just posts two
 * texts and renders the row structure it gets back. That keeps the
 * algorithm in one place and is what makes shareable links (step 4)
 * possible: the server can reproduce any diff from the stored inputs.
 */
import express from 'express';
import { fileURLToPath } from 'node:url';
import { computeDiff } from './lib/diff.js';
import { saveShare, loadShare } from './lib/store.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Texts arrive as JSON: { left: "...", right: "..." }. The limit caps how
// much a client can make us hold in memory (and how big the DP input gets).
app.use(express.json({ limit: '2mb' }));

// Resolve public/ relative to this file, not the process's cwd, so
// `node /path/to/server.js` works from any directory.
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
app.use(express.static(PUBLIC_DIR));

app.post('/api/diff', (req, res) => {
  const { left, right } = req.body ?? {};
  if (typeof left !== 'string' || typeof right !== 'string') {
    return res
      .status(400)
      .json({ error: 'Body must be JSON with string fields "left" and "right".' });
  }
  res.json(computeDiff(left, right));
});

// --- Step 4: shareable links ------------------------------------------------
// Sharing is split across three routes with distinct jobs:
//   POST /api/share      store the two texts, hand back an ID
//   GET  /share/:id      serve the normal app shell (a human clicked a link)
//   GET  /api/share/:id  hand the stored texts to the app, which then diffs
//                        them through the same path as a fresh paste

app.post('/api/share', async (req, res, next) => {
  const { left, right } = req.body ?? {};
  if (typeof left !== 'string' || typeof right !== 'string') {
    return res
      .status(400)
      .json({ error: 'Body must be JSON with string fields "left" and "right".' });
  }
  try {
    const id = await saveShare(left, right);
    res.status(201).json({ id, url: `/share/${id}` });
  } catch (err) {
    next(err);
  }
});

app.get('/api/share/:id', async (req, res, next) => {
  try {
    const record = await loadShare(req.params.id);
    if (!record) return res.status(404).json({ error: 'No such shared diff.' });
    res.json({ left: record.left, right: record.right });
  } catch (err) {
    next(err);
  }
});

app.get('/share/:id', (req, res) => {
  res.sendFile('index.html', { root: PUBLIC_DIR });
});

app.listen(PORT, () => {
  console.log(`diff-hub listening on http://localhost:${PORT}`);
});
