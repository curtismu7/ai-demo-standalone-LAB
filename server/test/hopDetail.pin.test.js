// Exact shared/hop-detail bytes; the old server/src/vendor fork is gone. The canonical test is
// relocated to server/test, with exactly its implementation/catalog/lanes/README paths adjusted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.join(here, '..', 'src', 'hop-detail');
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// This derives from the pinned original bytes above, not from the relocated working file.
const canonicalTest = fs.readFileSync(path.join(vendor, 'hopDetail.test.mjs'), 'utf8');
const relocatedTest = canonicalTest
  .replace("from './hopDetail.mjs'", "from '../src/hop-detail/hopDetail.mjs'")
  .replace("path.join(here, 'hop-catalog.json')", "path.join(here, '..', 'src', 'hop-detail', 'hop-catalog.json')")
  .replace("path.join(here, '..', 'evidence', 'lanes.js')", "path.join(here, '..', '..', 'web', 'src', 'evidence', 'lanes.js')")
  .replace("path.join(here, 'README.md')", "path.join(here, '..', 'src', 'hop-detail', 'README.md')");

test('hop-detail implementation, catalog and canonical test match their immutable snapshot hashes', () => {
  const pins = {
    'hop-catalog.json': 'e571d0a26994d84a7f05e49bf35036014d4d254933fed0409af220f0014d24a1',
    'hopDetail.mjs': '2d4f72c6a66dfa80f830d38e0c4a8353d08b275492b951316253bfe5a5e5acca',
    'hopDetail.test.mjs': '5d709f7bb4cca73cdbf0f10741e180906f6cdadd50b807e71395898e9a3f2dd8',
  };
  for (const [file, expected] of Object.entries(pins)) assert.equal(sha(path.join(vendor, file)), expected, file);
  assert.equal(fs.readFileSync(path.join(here, 'hopDetail.test.mjs'), 'utf8'), relocatedTest, 'relocated canonical test; only four paths adjusted');
});

test('the suite has one hop-detail test and no duplicate implementation', async () => {
  assert.equal(fs.existsSync(path.join(here, 'hopDetail.test.js')), false);
  assert.equal(fs.existsSync(path.join(here, '..', 'src', 'vendor')), false);
  const source = await import('../src/hops.js');
  assert.equal(typeof source.buildDemoHops, 'function');
});
