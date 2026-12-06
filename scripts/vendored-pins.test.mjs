import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const [folder, pin] of [
  ['web/src/agent-run', 'agent-run.sha256'],
  ['web/src/chat-agent', 'chat-agent.sha256'],
  ['web/src/top-menu', 'top-menu.sha256'],
]) {
  test(`${folder} matches its canonical checksum manifest`, () => {
    for (const line of fs.readFileSync(path.join(root, folder, pin), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const [hash, name] = line.trim().split(/\s+/, 2);
      if (!/^[a-f0-9]{64}$/.test(hash)) continue;
      const file = folder === 'web/src/chat-agent' && name === 'chatAgent.js' ? 'server/src/chatAgent.js' : path.join(folder, name);
      assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex'), hash, file);
    }
  });
}

test('the server shared chatAgent bytes match the pinned client manifest', () => {
  const manifest = fs.readFileSync(path.join(root, 'web/src/chat-agent/chat-agent.sha256'), 'utf8');
  const hash = /([a-f0-9]{64})\s+chatAgent\.js/.exec(manifest)?.[1];
  assert.ok(hash);
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, 'server/src/chatAgent.js'))).digest('hex'), hash);
});
