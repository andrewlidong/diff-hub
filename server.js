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
import { computeDiff } from './lib/diff.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Texts arrive as JSON: { left: "...", right: "..." }. The limit caps how
// much a client can make us hold in memory (and how big the DP input gets).
app.use(express.json({ limit: '2mb' }));

app.use(express.static('public'));

app.post('/api/diff', (req, res) => {
  const { left, right } = req.body ?? {};
  if (typeof left !== 'string' || typeof right !== 'string') {
    return res
      .status(400)
      .json({ error: 'Body must be JSON with string fields "left" and "right".' });
  }
  res.json(computeDiff(left, right));
});

app.listen(PORT, () => {
  console.log(`diff-hub listening on http://localhost:${PORT}`);
});
