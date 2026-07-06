/**
 * Frontend logic. Note what is NOT here: any diffing. The client's only jobs
 * are (1) post the two texts to the server and (2) turn the returned row
 * structure into DOM.
 *
 * Rendering rule worth internalizing: user text goes into the page ONLY via
 * document.createTextNode / textContent, never innerHTML. Anyone can paste
 * "<img onerror=...>" into a diff pane — with textContent it renders as
 * harmless text instead of executing (XSS).
 */

const inputView = document.getElementById('input-view');
const resultView = document.getElementById('result-view');
const leftInput = document.getElementById('left-input');
const rightInput = document.getElementById('right-input');
const diffButton = document.getElementById('diff-button');
const editButton = document.getElementById('edit-button');
const shareButton = document.getElementById('share-button');
const shareUrl = document.getElementById('share-url');
const inputError = document.getElementById('input-error');
const statsEl = document.getElementById('stats');
const outputEl = document.getElementById('diff-output');

/** Tiny fetch helper: JSON in, JSON out, server errors become exceptions. */
async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Server error (${res.status})`);
  }
  return res.json();
}

async function runDiff() {
  inputError.hidden = true;
  diffButton.disabled = true;
  try {
    const result = await postJson('/api/diff', {
      left: leftInput.value,
      right: rightInput.value,
    });
    showResult(result);
  } catch (err) {
    inputError.textContent = err.message;
    inputError.hidden = false;
  } finally {
    diffButton.disabled = false;
  }
}

diffButton.addEventListener('click', runDiff);

editButton.addEventListener('click', () => {
  resultView.hidden = true;
  inputView.hidden = false;
});

shareButton.addEventListener('click', async () => {
  shareButton.disabled = true;
  try {
    const { url } = await postJson('/api/share', {
      left: leftInput.value,
      right: rightInput.value,
    });
    // location.origin makes the relative /share/<id> a full, pasteable URL.
    shareUrl.value = new URL(url, location.origin).href;
    shareUrl.hidden = false;
    shareUrl.select();
    // Clipboard access can be denied (permissions, non-HTTPS) — the visible,
    // pre-selected input is the fallback that always works.
    try {
      await navigator.clipboard.writeText(shareUrl.value);
      shareButton.textContent = 'Copied!';
    } catch {
      shareButton.textContent = 'Copy manually';
    }
  } catch (err) {
    shareButton.textContent = err.message;
  } finally {
    shareButton.disabled = false;
  }
});

/**
 * Deep-link support: opening /share/<id> serves this same page, so on load
 * we check the path, pull the stored texts from the API, and run them
 * through the exact same diff flow as a fresh paste.
 */
async function loadSharedDiff() {
  const match = location.pathname.match(/^\/share\/([A-Za-z0-9_-]+)$/);
  if (!match) return;
  try {
    const res = await fetch(`/api/share/${match[1]}`);
    if (!res.ok) throw new Error('This shared diff does not exist (or expired).');
    const { left, right } = await res.json();
    leftInput.value = left;
    rightInput.value = right;
    await runDiff();
  } catch (err) {
    inputError.textContent = err.message;
    inputError.hidden = false;
  }
}

loadSharedDiff();

function showResult({ rows, stats }) {
  // A fresh diff invalidates any previously generated share link.
  shareUrl.hidden = true;
  shareButton.textContent = 'Share';
  renderStats(stats);
  renderRows(rows);
  inputView.hidden = true;
  resultView.hidden = false;
}

function renderStats(stats) {
  statsEl.replaceChildren(
    badge('removed', `−${stats.removed} removed`),
    badge('added', `+${stats.added} added`),
    badge('same', `${stats.unchanged} unchanged`),
  );
}

function badge(kind, text) {
  const span = document.createElement('span');
  span.className = `stat ${kind}`;
  span.textContent = text;
  return span;
}

function renderRows(rows) {
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const rowEl = document.createElement('div');
    rowEl.className = 'diff-row';
    rowEl.append(
      renderSide(row.left, row.type, 'del'),
      renderSide(row.right, row.type, 'ins'),
    );
    fragment.append(rowEl);
  }
  // One appendChild for thousands of rows: building into a fragment first
  // means the browser re-lays-out the page once, not once per row.
  outputEl.replaceChildren(fragment);
}

/**
 * One half of a row. `side` is null for the spacer opposite an unpaired
 * insert/delete — rendered as a hatched cell so the two columns stay
 * vertically aligned line-for-line.
 */
function renderSide(side, rowType, kind) {
  const sideEl = document.createElement('div');
  const num = document.createElement('div');
  num.className = 'line-num';
  const text = document.createElement('div');
  text.className = 'line-text';

  if (side === null) {
    sideEl.className = 'diff-side spacer';
  } else {
    const changed = rowType !== 'equal';
    sideEl.className = `diff-side${changed ? ' ' + kind : ''}`;
    num.textContent = side.num;
    if (side.segments) {
      // 'change' row: paint the char-level segments, <mark>-ing the parts
      // unique to this side.
      for (const seg of side.segments) {
        if (seg.type === 'equal') {
          text.append(document.createTextNode(seg.text));
        } else {
          const mark = document.createElement('mark');
          mark.className = kind;
          mark.textContent = seg.text;
          text.append(mark);
        }
      }
    } else {
      text.textContent = side.text;
    }
  }

  sideEl.append(num, text);
  return sideEl;
}
