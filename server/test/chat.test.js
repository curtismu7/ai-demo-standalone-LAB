import test from 'node:test';
import assert from 'node:assert/strict';
import { withServer } from './helpers.js';
import { turn as realAgentTurn } from '../src/chatAgent.js';

const post = (url, body) => fetch(`${url}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify(body) });

test('GET /api/chat/meta never returns an agent key and reports an unconfigured optional agent', async () => {
  await withServer(async (url) => {
    const j = await (await fetch(`${url}/api/chat/meta`)).json();
    assert.equal(j.agent.configured, false);
    assert.equal(j.mode, 'mock');
    assert.equal(Object.hasOwn(j.agent, 'apiKey'), false);
    assert.equal(Object.hasOwn(j.agent, 'key'), false);
    assert.ok(!JSON.stringify(j).includes('sk-'));
  });
});

test('Mock chat uses the existing scenario executor and records the run; no Real agent config is needed', async () => {
  await withServer(async (url) => {
    const r = await post(url, { message: 'Check my balance', history: [] });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.mode, 'mock');
    assert.equal(j.reply, j.turn.reply.text);
    assert.equal(j.run.decision, 'PERMIT');
    assert.equal(j.turn.handling, 'in-app');
    assert.equal(j.turn.run.decision, 'PERMIT');
    assert.ok(j.obs?.id);
    assert.equal(j.turn.obs.id, j.obs.id);
  });
});

test('Mock keeps redirect and honest unknown behavior', async () => {
  await withServer(async (url) => {
    const redirected = await (await post(url, { message: 'A token replay attack' })).json();
    assert.equal(redirected.turn.handling, 'redirect');
    assert.equal(redirected.run, null);
    assert.match(redirected.reply, /stolen-token-lab/);
    const unknown = await (await post(url, { message: 'xyzzy nothing matching' })).json();
    assert.equal(unknown.turn.handling, 'unknown');
    assert.equal(unknown.run, null);
    assert.match(unknown.reply, /could not match/);
  });
});

test('Real chat refuses without a key; Mock never falls through to the model', async () => {
  await withServer(async (url) => {
    const r = await post(url, { message: 'Check my balance' });
    assert.equal(r.status, 503);
    const j = await r.json();
    assert.equal(j.error, 'agent_not_configured');
    assert.equal(j.message.includes('AIDEMOLAB_ANTHROPIC_API_KEY'), true);
    assert.equal(j.key, undefined);
  }, { env: { MODE: 'real', AIDEMOLAB_REAL_URL: 'https://example.invalid/token', AIDEMOLAB_REAL_CLIENT_ID: 'test', AIDEMOLAB_REAL_CLIENT_SECRET: 'test' }, modelPermit: async (fn) => fn() });
});

test('the shared Real agent invokes the lab tool and returns its nested run, without exposing the key', async () => {
  let calls = 0;
  class FakeAnthropic {
    constructor({ apiKey }) { assert.equal(apiKey, 'test-key-never-returned'); this.messages = { create: async ({ messages }) => {
      calls += 1;
      if (calls === 1) return { content: [{ type: 'tool_use', id: 'call-1', name: 'lab_scenario', input: { message: 'balance' } }] };
      assert.match(JSON.stringify(messages.at(-1)), /PERMIT/);
      return { content: [{ type: 'text', text: 'The actual policy result was PERMIT.' }] };
    } }; }
  }
  const result = await realAgentTurn({ message: 'balance', history: [] }, {
    env: { AIDEMOLAB_ANTHROPIC_API_KEY: 'test-key-never-returned' }, envPrefix: 'AIDEMOLAB', sdk: FakeAnthropic,
    runTool: { name: 'lab_scenario', input_schema: {}, run: async () => ({ decision: 'PERMIT', obs: { id: 'run-fake' } }) },
  });
  assert.equal(result.reply, 'The actual policy result was PERMIT.');
  assert.equal(result.steps[0].run.decision, 'PERMIT');
  assert.equal(result.steps[0].run.obs.id, 'run-fake');
  assert.equal(JSON.stringify(result).includes('test-key-never-returned'), false);
});

test('chat input validation has the same limits in both modes', async () => {
  await withServer(async (url) => {
    assert.equal((await post(url, { message: '' })).status, 400);
    assert.equal((await post(url, { message: 'x'.repeat(2001) })).status, 400);
    const legacy = await fetch(`${url}/api/assistant/turn`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ message: 'x'.repeat(2001) }) });
    assert.equal(legacy.status, 400, 'the legacy dashboard route enforces the same input boundary');
    const r = await post(url, { message: 'Check my balance', history: Array.from({ length: 50 }, () => ({ role: 'user', text: 'history' })) });
    assert.equal(r.status, 200);
  });
});
