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
const inputError = document.getElementById('input-error');
const statsEl = document.getElementById('stats');
const outputEl = document.getElementById('diff-output');

diffButton.addEventListener('click', async () => {
  inputError.hidden = true;
  diffButton.disabled = true;
  try {
    const res = await fetch('/api/diff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ left: leftInput.value, right: rightInput.value }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Server error (${res.status})`);
    }
    showResult(await res.json());
  } catch (err) {
    inputError.textContent = err.message;
    inputError.hidden = false;
  } finally {
    diffButton.disabled = false;
  }
});

editButton.addEventListener('click', () => {
  resultView.hidden = true;
  inputView.hidden = false;
});

function showResult({ rows, stats }) {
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
