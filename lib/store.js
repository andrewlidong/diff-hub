/**
 * Persistence for shared diffs — step 4 of the challenge.
 *
 * Deliberately the simplest thing that works: one JSON file per share in
 * data/, named by its ID. No database to install, and you can inspect what
 * "the backend stored" with `cat`. The interface (save/load) is the part
 * that matters — swapping the body for SQLite or Redis later wouldn't touch
 * the server routes.
 *
 * We store the two INPUT texts, not the computed diff. The diff is cheap to
 * recompute and deriving it on demand means stored shares automatically
 * benefit from any future engine improvements.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const DATA_DIR = fileURLToPath(new URL('../data/', import.meta.url));

// IDs are 8 chars of base64url (48 random bits) — short enough for a URL,
// large enough that guessing another person's share ID is impractical.
// A share link is a capability: whoever has the URL can read the texts.
const ID_PATTERN = /^[A-Za-z0-9_-]{8}$/;

export async function saveShare(left, right) {
  const id = randomBytes(6).toString('base64url');
  await mkdir(DATA_DIR, { recursive: true });
  const record = { left, right, createdAt: new Date().toISOString() };
  await writeFile(path.join(DATA_DIR, `${id}.json`), JSON.stringify(record));
  return id;
}

/** Returns the stored record, or null if the ID is unknown (or malformed). */
export async function loadShare(id) {
  // Validating the ID's shape before touching the filesystem closes the
  // path-traversal hole: without it, an id like "../../etc/passwd" would be
  // joined straight into the file path.
  if (!ID_PATTERN.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(DATA_DIR, `${id}.json`), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}
