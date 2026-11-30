// AirGuard Airlines is the default story (fleet decision 2026-11-28): the vertical id is `airlines`, the brand
// is AirGuard Airlines, the earlier id `airline` is an alias, and nothing from an earlier brand reaches the run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { withServer } from './helpers.js';
import { DEFAULT_CAST, DEFAULT_VERTICAL, VERTICALS, loadCast, unfilled, verticalFrom } from '../src/cast.js';
import { rawStory } from '../src/story.js';
import { matchTurn } from '../src/assistant.js';
import { agentCard } from '../src/a2a.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => fs.readFileSync(here(p), 'utf8');

// Brands the airline run must never show: the earlier airline brand and the retired brands of the other packs.
const RETIRED = /meridian|northwind|fabrikam|contoso|harbor|vellum|skyline|tessera|aeroguard/i;

const post = (url, p, body, ws) => fetch(`${url}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: url, 'x-workspace': ws }, body: JSON.stringify(body) });

test('the default vertical is airlines and its cast is AirGuard Airlines', () => {
  assert.equal(DEFAULT_VERTICAL, 'airlines');
  assert.deepEqual(DEFAULT_CAST, VERTICALS.airlines);
  assert.equal(DEFAULT_CAST.castBrand, 'AirGuard Airlines');
  assert.equal(DEFAULT_CAST.castHost, 'airguard');
  assert.deepEqual(Object.keys(VERTICALS), ['airlines']);
});

test('the earlier id airline is an alias, and an unknown or saved vertical falls back to the airline default without crashing', () => {
  assert.equal(verticalFrom('airlines'), 'airlines');
  assert.equal(verticalFrom('airline'), 'airlines');
  for (const id of ['finance', 'retail', 'health', 'nope', '', undefined, null, '__proto__', 'constructor']) assert.equal(verticalFrom(id), 'airlines', String(id));
  assert.equal(loadCast(null, 'finance').castBrand, 'AirGuard Airlines');
  assert.equal(loadCast('/nonexistent/customer.config.json', 'airline').castBrand, 'AirGuard Airlines');
});

test('the pack is complete: no undefined token, and a token the pack does not define is reported', () => {
  const text = JSON.stringify(rawStory());
  assert.deepEqual(unfilled(text, DEFAULT_CAST), []);
  for (const [id, cast] of Object.entries(VERTICALS)) assert.deepEqual(unfilled(text, cast), [], id);
  assert.deepEqual(unfilled('call {{castRefundTool}} for {{castBrand}}', DEFAULT_CAST), ['castRefundTool']);
});

test('the config example brands the lab AirGuard Airlines', () => {
  const cast = JSON.parse(read('../../customer.config.example.json')).cast;
  assert.equal(cast.brand, 'AirGuard Airlines');
  assert.equal(cast.host, 'airguard');
});

test('a fresh run (no config) shows AirGuard Airlines on the story, the bookings desk and the agent card; ?vertical= cannot change it', async () => {
  await withServer(async (url) => {
    for (const q of ['', '?vertical=airlines', '?vertical=airline', '?vertical=finance', '?vertical=retail']) {
      const s = await (await fetch(`${url}/api/scenarios${q}`)).json();
      assert.deepEqual(s.verticals, ['airlines']);
      assert.equal(s.cast.castBrand, 'AirGuard Airlines', q);
      assert.match(s.title, /AirGuard Airlines/);
      const b = await (await fetch(`${url}/api/bookings${q}`, { headers: { 'x-workspace': 'ag-fresh' } })).json();
      assert.equal(b.brand, 'AirGuard Airlines', q);
    }
    const card = await (await fetch(`${url}/api/a2a/agent-card`)).json();
    assert.match(card.url, /agents\.airguard\.example/);
  });
});

test('a saved customer config still overrides the brand', async () => {
  const f = `${process.env.TMPDIR || '/tmp'}/airguard-cast-${process.pid}.json`;
  fs.writeFileSync(f, JSON.stringify({ cast: { brand: 'Test Carrier', host: 'carrier' } }));
  try {
    await withServer(async (url) => {
      const s = await (await fetch(`${url}/api/scenarios`)).json();
      assert.equal(s.cast.castBrand, 'Test Carrier');
      assert.equal(s.cast.castHost, 'carrier');
    }, { configFile: f });
  } finally { fs.rmSync(f, { force: true }); }
});

test('the airline run carries no earlier brand: story, every dashboard chip answer, the agent card, bookings and the generated files', async () => {
  const chips = [...read('../../web/src/pages/DashboardPage.jsx').matchAll(/prompt: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(chips.length >= 25, `found the dashboard chips (${chips.length})`);
  const texts = { talkTrack: read('../../docs/talk-track.md'), contentPack: read('../../content-pack.json'), config: read('../../customer.config.example.json'), card: JSON.stringify(agentCard()) };
  await withServer(async (url) => {
    texts.story = JSON.stringify(await (await fetch(`${url}/api/scenarios`)).json());
    texts.diagram = JSON.stringify(await (await fetch(`${url}/api/diagram`)).json());
    texts.bookings = JSON.stringify(await (await fetch(`${url}/api/bookings`, { headers: { 'x-workspace': 'ag-sweep' } })).json());
    for (const [i, message] of chips.entries()) {
      const r = await post(url, '/api/assistant/turn', { message }, `ag-sweep-${i}`);
      assert.equal(r.status, 200, message);
      texts[`chip ${message}`] = JSON.stringify(await r.json());
    }
  });
  for (const [where, text] of Object.entries(texts)) assert.doesNotMatch(text, RETIRED, `${where} shows an earlier brand`);
});

test('every dashboard chip reaches the scenario its ucId names (none falls to the generic reply)', () => {
  const chips = [...read('../../web/src/pages/DashboardPage.jsx').matchAll(/prompt: "([^"]+)", label: "[^"]+", ucId: "([^"]+)"/g)].map((m) => ({ prompt: m[1], ucId: m[2] }));
  assert.ok(chips.length >= 25, `found the dashboard chips (${chips.length})`);
  for (const c of chips) {
    const m = matchTurn(c.prompt);
    assert.equal(m.handling, 'in-app', c.prompt);
    assert.equal(m.ucId, c.ucId, c.prompt);
  }
});

test('airline phrasing hits the same scenarios as the earlier phrasing, and an off-topic question still misses', () => {
  const pairs = [
    ['who can approve a refund? human in the loop', 'uc8-hitl'], ['who can approve a transfer of 100?', 'uc8-hitl'],
    ['can the agent use the premium refund tool?', 'uc21-tool'], ['can I use the premium wire?', 'uc21-tool'],
    ['show my loyalty statement', 'uc33-mortgage'], ['show my mortgage', 'uc33-mortgage'],
    ['what are the airport lounge hours? browse the public catalog', 'uc24-public'], ['what are the branch hours? the public catalog', 'uc24-public'],
  ];
  for (const [said, id] of pairs) assert.equal(matchTurn(said).scenarioId, id, said);
  assert.equal(matchTurn('what is the weather in Lisbon').handling, 'unknown');
  assert.equal(matchTurn('how much is a hotel in Oslo').handling, 'unknown');
});
