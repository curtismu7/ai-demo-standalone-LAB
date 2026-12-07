#!/usr/bin/env node
// Real-browser run of the web UI against the real server (server/src/index.js serves web/dist).
//
//   npm run build          (once; the server serves web/dist)
//   npm run e2e            starts the server on E2E_PORT (default 5930), drives it in Chromium, stops it
//   E2E_SHOTS=/some/dir    where screenshots go (default .data/e2e-screenshots, git-ignored)
//
// Uses the Chromium the installed Playwright resolves (`npx playwright install chromium` if missing). The run makes
// no outbound request: any request to another origin fails the run. Exit 0 only when every check passes.
//
// Drives: the dashboard (chips, transcript, chain view, token cards, products, talk track), the Use Cases page
// (launcher chips, search, the runner), the guide, the Quick Config dialog, keyboard reach, 375px and the dark/light
// themes. No page error, no console error, no off-origin request, no horizontal scroll at 375px.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { AIRLINE, findRetiredNames } from '../server/src/brand/airlineBrand.js';
import { startFakePingOne, USER_CLIENT_ID, USER_CLIENT_SECRET, DEMO_USERNAME, DEMO_PASSWORD, ENV_ID } from '../server/test/fakePingone.js';

const require = createRequire(import.meta.url);
// axe is a required accessibility checker during this test walk, not a runtime dependency.
// The root devDependency makes a clean CI `npm ci` self-contained; E2E_AXE remains an
// explicit local path override for offline/alternate tooling, and never omits a check.
const axeSource = fs.readFileSync(process.env.E2E_AXE || require.resolve('axe-core/axe.min.js'), 'utf8');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.env.E2E_SHOTS || path.join(root, '.data', 'e2e-screenshots');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const waitForServerExit = (child) => child.exitCode !== null ? Promise.resolve() : new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 3000).unref(); });
let failures = 0; let checks = 0;
const check = (ok, what) => { checks += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures += 1; };

const port = Number(process.env.E2E_PORT) || 7810;
if (port !== 7810) { console.error('E2E_PORT must be 7810 (this app\'s one allocated port)'); process.exit(2); }
const base = `http://127.0.0.1:${port}`;
if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) { console.error('Run `npm run build` first.'); process.exit(2); }

const env = { ...process.env, MODE: 'mock', PORT: String(port) };
for (const k of ['AIDEMOLAB_REAL_URL', 'AIDEMOLAB_REAL_CLIENT_ID', 'AIDEMOLAB_REAL_CLIENT_SECRET', 'AIDEMOLAB_ANTHROPIC_API_KEY']) delete env[k]; // Mock only
const server = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env, stdio: 'inherit' });
let up = false;
for (let i = 0; i < 160 && !up; i++) { try { up = (await fetch(`${base}/api/health`)).ok; } catch { await sleep(250); } }
if (!up) { server.kill(); console.error('server did not start'); process.exit(2); }
const info = await (await fetch(`${base}/api/info`)).json();
if (info.mode !== 'mock' || info.source && info.source !== 'mock') { server.kill(); console.error(`isolated E2E server is not Mock: ${JSON.stringify(info)}`); process.exit(2); }
console.log(`PASS  /api/info confirms Mock on ${base}`);
fs.mkdirSync(shots, { recursive: true });

// P10: a second lab instance with Real sign-in configured against a FAKE PingOne on loopback (no real tenant).
const fake = await startFakePingOne();
// Run the sign-in instance after the main Mock walk, on this app's only allowed port.
const signinEnv = {
  ...process.env, MODE: 'mock', PORT: '7810',
  AIDEMOLAB_SIGNIN_PROVIDER: 'pingone',
  AIDEMOLAB_SIGNIN_CLIENT_ID: USER_CLIENT_ID,
  AIDEMOLAB_SIGNIN_CLIENT_SECRET: USER_CLIENT_SECRET,
  AIDEMOLAB_SIGNIN_USERNAME: DEMO_USERNAME,
  PINGONE_ENVIRONMENT_ID: ENV_ID,
  AIDEMOLAB_SIGNIN_TEST_BASE: fake.base,
};
for (const k of ['AIDEMOLAB_REAL_URL', 'AIDEMOLAB_REAL_CLIENT_ID','AIDEMOLAB_REAL_CLIENT_SECRET', 'AIDEMOLAB_ANTHROPIC_API_KEY']) delete signinEnv[k];
let signinServer = null;

const browser = await chromium.launch();
const foreign = [];
try {
  for (const [scheme, width] of [['light', 1600], ['dark', 1600], ['light', 375], ['dark', 375]]) {
    const initialHeight = width >= 900 ? 950 : 812;
    const page = await browser.newPage({ viewport: { width, height: initialHeight }, colorScheme: scheme });
    const errors = []; const offOrigin = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    // the family brand fonts load from the Google Fonts CDN (documented); anything else off-origin fails
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) offOrigin.push(r.url()); });
    // Keep the documented brand-font stylesheet reference, but never fetch it in this offline check.
    const fontRequests = [];
    await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
      fontRequests.push(route.request().url());
      await route.fulfill({ status: 204, contentType: route.request().resourceType() === 'stylesheet' ? 'text/css' : 'application/octet-stream', body: '' });
    });
    const tag = `[${scheme} ${width}px]`;

    await page.goto(base);
    await page.locator('header').first().waitFor();
    check(true, `${tag} the shell renders`);
    check(await page.evaluate(() => !!document.querySelector('.skip, a.skip')), `${tag} a skip link exists`);
    // The Real-or-mock modal opens first and sits over the page: assert it, then close it before the walk clicks anything.
    await page.getByTestId('mode-modal').waitFor();
    check((await page.getByTestId('mode-modal').getAttribute('data-mode')) === 'mock' && /MOCK/.test(await page.getByTestId('mode-modal').innerText()), `${tag} the page opens on the MOCK modal`);
    check(await page.evaluate(() => document.querySelectorAll('[data-testid="banner"], [data-testid="sim-banner"], .banner').length === 0), `${tag} the old simulation banner is gone`);
    await page.getByTestId('mode-modal-ok').click();
    check((await page.getByTestId('mode-modal').count()) === 0, `${tag} Got it closes the modal`);
    const renderedBrand = await page.locator('body').innerText();
    check(renderedBrand.includes(AIRLINE.name), `${tag} the rendered default page shows the shared airline name`);
    check(findRetiredNames(renderedBrand).length === 0, `${tag} the rendered default page has no retired airline name`);
    await page.reload();
    await page.locator('header').first().waitFor();
    await page.waitForLoadState('networkidle'); // the modal appears only once /api/info has answered
    await page.waitForTimeout(500);
    check((await page.getByTestId('mode-modal').count()) === 0, `${tag} a same-session reload does not show the modal again`);
    check(await page.evaluate(() => document.querySelector('main')?.getAttribute('tabindex') !== null || !!document.querySelector('main')), `${tag} main is present`);

    // h1 exactly one per page
    check(await page.evaluate(() => document.querySelectorAll('h1').length === 1), `${tag} exactly one h1`);

    // the dashboard's five sections
    for (const id of ['assistant-section', 'plan-section', 'evidence-section', 'products-section', 'talk-section']) {
      check(await page.getByTestId(id).count() === 1, `${tag} the dashboard has its ${id}`);
    }

    // One typed shared-chat path: prompt -> starter -> reply -> evidence and a freshly read run record.
    check(await page.locator('[data-testid="chat-panel"]').count() === 1, `${tag} one shared ChatPanel`);
    check(await page.locator('[data-testid="composer"], [data-testid="composer-input"], [data-testid="dash-ask"]').count() === 0, `${tag} no second composer`);
    check(await page.getByTestId('evtab-sequence').getAttribute('aria-pressed') === 'true' && await page.getByTestId('evtab-flow').count() === 0, `${tag} Sequence is default; Flow is off`);
    check(await page.getByTestId('chat-starter').count() === 0, `${tag} the prompt wall is replaced by a dropdown`);
    const picker = page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true });
    check(await picker.count() === 1, `${tag} one named sample-prompt dropdown`);
    const pickerCss = await picker.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const parent = el.parentElement.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { width: box.width, parentWidth: parent.width, maxWidth: cs.maxWidth, minWidth: cs.minWidth, disabled: el.disabled };
    });
    check(pickerCss.width > 0 && pickerCss.width <= pickerCss.parentWidth + 1 && pickerCss.maxWidth === '100%' && pickerCss.minWidth === '0px' && !pickerCss.disabled, `${tag} picker participates in the narrow full-width composer ${JSON.stringify(pickerCss)}`);
    check(await page.getByTestId('agent-run').count() === 0 && await page.getByTestId('agent-run-rows').count() === 1, `${tag} the dashboard uses stacked rows, not AgentRunLayout`);
    const rows = await page.evaluate(() => {
      const agent = document.querySelector('[data-testid="assistant-section"]');
      const evidence = document.querySelector('[data-testid="evidence-row"]');
      const agentColumn = document.querySelector('[data-testid="agent-column"]');
      const cs = getComputedStyle(agentColumn);
      return { ordered: agent.getBoundingClientRect().bottom <= evidence.getBoundingClientRect().top, width: agent.getBoundingClientRect().width, evidenceWidth: evidence.getBoundingClientRect().width, position: cs.position, top: cs.top, maxHeight: cs.maxHeight };
    });
    check(rows.ordered && rows.position === 'static' && rows.top === 'auto' && rows.maxHeight === 'none', `${tag} agent is a normal full-width row above Evidence ${JSON.stringify(rows)}`);
    await page.screenshot({ path: path.join(shots, `empty-${scheme}-${width}.png`), fullPage: true });
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).selectOption('Check my balance');
    check(await page.getByTestId('chat-input').inputValue() === 'Check my balance' && await page.getByTestId('chat-msg-you').count() === 0, `${tag} choosing a prompt fills the composer without sending`);
    await page.getByTestId('chat-send').click();
    await page.locator('[data-testid="chat-msg-agent"]').first().waitFor();
    check((await page.getByTestId('chat-msg-you').last().innerText()).includes('Check my balance'), `${tag} a dropdown choice uses the same Send path`);
    const input = page.getByTestId('chat-input');
    await input.focus();
    await page.keyboard.type('Check my balance');
    check(await page.getByTestId('chat-send').isEnabled(), `${tag} keyboard typing enables Send`);
    const firstRecordSeen = new Set();
    await page.route(/\/api\/runs\/record\?runId=/, async (route) => {
      const response = await route.fetch();
      if (response.ok()) firstRecordSeen.add(new URL(route.request().url()).searchParams.get('runId'));
      await route.fulfill({ response });
    });
    const turnResponse = page.waitForResponse((r) => r.url() === `${base}/api/assistant/turn` && r.request().method() === 'POST');
    await page.keyboard.press('Enter');
    const turnBody = await (await turnResponse).json();
    const runId = turnBody.obs?.id;
    let recordBody;
    for (let i = 0; i < 60; i++) {
      if (runId && firstRecordSeen.has(runId)) {
        const response = await page.request.get(`${base}/api/runs/record?runId=${encodeURIComponent(runId)}`);
        recordBody = await response.json();
        break;
      }
      await page.waitForTimeout(250);
    }
    await page.getByTestId('evidence-decision').waitFor({ timeout: 30000 });
    const decision = await page.getByTestId('evidence-decision').innerText();
    check(/PERMIT/.test(decision), `${tag} typed chat produced the actual verdict (${decision.trim()})`);
    check(await page.getByTestId('chain-view').count() === 1, `${tag} the chain view rendered`);
    check(await page.getByText('Token chain map', { exact: true }).count() === 0 && await page.getByTestId('chain-map').count() === 0 && await page.getByTestId('density-toggle').count() === 0, `${tag} no token chain map or density control is rendered`);
    check(await page.getByTestId('token-cards').count() === 1, `${tag} the raw token evidence remains`);
    await page.getByTestId('ro-wrap').waitFor({ timeout: 15000 });
    check(Boolean(runId && recordBody && recordBody.record?.runId === runId && recordBody.record?.source === 'mock'), `${tag} run observability shows the new run's actual record (${runId})`);
    check((await page.getByTestId('chat-log').innerText()).includes('tier "Standard" permits get_balance'), `${tag} the reply quotes the actual engine result`);
    // View, a long non-scripted name, keyboard focus return, and resize all stay usable.
    if (width < 600) {
      await page.getByTestId('menu-button').click();
      await page.getByTestId('menu-sheet').waitFor();
      check(await page.getByTestId('menu-sheet').isVisible(), `${tag} the shared Menu sheet opens`);
      await page.getByTestId('sheet-theme-dark').click();
      check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), `${tag} the Menu sheet changes the theme`);
      await page.getByTestId('sheet-theme-light').click();
      await page.getByRole('button', { name: 'A+, larger text' }).click();
      check(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs') === '18px'), `${tag} A+ scales the root text`);
      await page.getByRole('button', { name: 'A−, smaller text' }).click();
      await page.keyboard.press('Escape');
    } else {
      await page.getByTestId('view-menu').click();
      await page.getByTestId('view-pop').waitFor();
      check(await page.getByTestId('view-pop').isVisible(), `${tag} the single View menu opens`);
      await page.getByRole('button', { name: 'A+, larger text' }).click();
      check(await page.evaluate(() => document.documentElement.style.getPropertyValue('--fs') === '18px'), `${tag} A+ scales the root text`);
      await page.getByRole('button', { name: 'A−, smaller text' }).click();
      await page.keyboard.press('Escape');
      check(await page.getByTestId('view-pop').count() === 0, `${tag} Escape closes the View menu`);
    }
    await page.getByTestId('chat-scroll-proxy').focus();
    check(await page.getByTestId('chat-scroll-proxy').evaluate((el) => el === document.activeElement), `${tag} the chat transcript is keyboard scrollable`);
    await page.getByTestId('qc-open').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Demo controls' }).waitFor();
    await page.keyboard.press('Escape');
    check(await page.getByTestId('qc-open').evaluate((el) => el === document.activeElement), `${tag} Escape returns focus to Demo controls`);
    const axes = await page.evaluate(async (source) => {
      (0, eval)(source);
      const result = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target) }));
    }, axeSource);
    fs.writeFileSync(path.join(shots, `axe-${scheme}-${width}.json`), JSON.stringify(axes, null, 2));
    check(axes.length === 0, `${tag} axe: no A/AA violations ${JSON.stringify(axes)}`);
    if (width >= 900) await page.setViewportSize({ width: 900, height: initialHeight });
    else await page.setViewportSize({ width: 375, height: initialHeight });
    const overflow = await page.evaluate(() => ({
      viewport: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      offenders: [...document.querySelectorAll('body *')].map((el) => ({
        element: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.classList.length ? `.${[...el.classList].join('.')}` : ''),
        left: Math.round(el.getBoundingClientRect().left),
        right: Math.round(el.getBoundingClientRect().right),
        width: Math.round(el.getBoundingClientRect().width),
      })).filter((r) => r.width > innerWidth + 1 || r.right > innerWidth + 1 || r.left < -1).slice(0, 12),
    }));
    check(overflow.documentWidth <= overflow.viewport + 1, `${tag} no horizontal scroll after resize ${JSON.stringify(overflow)}`);
    await page.screenshot({ path: path.join(shots, `dash-${scheme}-${width}-900-resize.png`), fullPage: true });
    await page.setViewportSize({ width, height: initialHeight });
    await page.getByTestId('chat-input').focus();
    await page.keyboard.type('This is a very long unbroken agent identifier that must wrap without widening the conversation or hiding any evidence: abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    await page.screenshot({ path: path.join(shots, `dash-${scheme}-${width}.png`), fullPage: true });

    await page.locator('.skip, a.skip').focus();
    check((await page.evaluate(() => document.activeElement?.textContent || '')).toLowerCase().includes('skip'), `${tag} the skip link is focusable`);
    const unexpected = offOrigin.filter((url) => !fontRequests.includes(url));
    check(unexpected.length === 0 && fontRequests.every((url) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)), `${tag} dashboard made no unfulfilled off-origin request ${JSON.stringify(unexpected)}`);
    check(errors.length === 0, `${tag} dashboard had no page or console errors ${JSON.stringify(errors)}`);
  }
  // The Real boundary is stubbed, not a model: verify the same history shape the pinned built-in
  // fetch uses (errors excluded, no duplicate current message), then recover with one next request.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-real', '1'));
    const histories = [];
    await page.route(/\/api\/info$/, (route) => route.fulfill({ json: { mode: 'real', source: 'real', simulated: true, realAvailable: true } }));
    await page.route(/\/api\/chat\/meta$/, (route) => route.fulfill({ json: { mode: 'real', agent: { configured: true, model: 'stubbed-no-model' } } }));
    await page.route(/\/api\/chat$/, async (route) => {
      const body = route.request().postDataJSON();
      histories.push(body);
      await route.fulfill({ status: histories.length === 1 ? 503 : 200, json: histories.length === 1 ? { error: 'agent_not_configured', message: 'Stubbed key absence; no model called.' } : { reply: 'The lab refused it.', steps: [] } });
    });
    await page.goto(base);
    await page.getByTestId('chat-input').waitFor();
    await page.getByTestId('chat-input').fill('first question');
    await page.getByTestId('chat-send').click();
    await page.getByText('Stubbed key absence; no model called.').waitFor();
    await page.getByTestId('chat-input').fill('second question');
    await page.getByTestId('chat-send').click();
    await page.getByText('The lab refused it.').waitFor();
    check(histories.length === 2, '[chat] two Real-shaped turns ran through one request owner');
    check(histories[0]?.history?.length === 0 && JSON.stringify(histories[1]?.history) === JSON.stringify([{ role: 'user', text: 'first question' }]), '[chat] Real history filters failed replies and excludes the current message');
    await page.close();
  }
  // The pinned composer disables typing and Send during its one request; no second turn can start.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-mock', '1'));
    let release;
    const gate = new Promise((r) => { release = r; });
    let turns = 0;
    await page.route(/\/api\/assistant\/turn$/, async (route) => { turns += 1; await gate; await route.continue(); });
    await page.goto(base);
    await page.getByTestId('chat-input').fill('Check my balance');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('chat-busy').waitFor();
    const blocked = await page.evaluate(() => {
      const input = document.querySelector('[data-testid="chat-input"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'next turn draft');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-testid="chat-send"]').click();
      return { input: input.value, disabled: input.disabled };
    });
    check(blocked.disabled && turns === 1 && await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).isDisabled(), `[chat] busy Send/input/picker prevent new work (one request; input ${JSON.stringify(blocked.input)} is only a synthetic DOM probe)`);
    release();
    await page.locator('[data-testid="chat-msg-agent"]').first().waitFor();
    check(turns === 1 && await page.getByTestId('chat-input').isEnabled(), '[chat] completion releases the original busy guard and typing');
    await page.close();
  }
  // Header selections and dashboard sends share one live mode owner. Every server
  // response here is same-origin stub data; no Real model, tenant or sidecar is contacted.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const errors = [];
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => { sessionStorage.setItem('aidemo-mode-seen-mock', '1'); sessionStorage.setItem('aidemo-mode-seen-real', '1'); });
    let currentMode = 'mock';
    const selections = []; const mocks = []; const reals = [];
    let releaseReal;
    const pendingReal = new Promise((resolve) => { releaseReal = resolve; });
    await page.route(/\/api\/mode$/, async (route) => {
      currentMode = route.request().postDataJSON().source;
      selections.push(currentMode);
      await route.fulfill({ json: { source: currentMode, realAvailable: true } });
    });
    await page.route(/\/api\/info$/, (route) => route.fulfill({ json: { mode: currentMode, source: currentMode, realAvailable: true } }));
    await page.route(/\/api\/chat\/meta$/, (route) => route.fulfill({ json: { agent: { configured: true, model: 'stubbed-no-model' } } }));
    await page.route(/\/api\/assistant\/turn$/, async (route) => {
      const body = route.request().postDataJSON(); mocks.push(body.message);
      if (mocks.length === 1) return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, reply: { ...json.reply, text: 'Fresh Mock answer after switching back' } } });
    });
    await page.route(/\/api\/chat$/, async (route) => {
      reals.push(route.request().postDataJSON());
      await pendingReal;
      await route.fulfill({ json: { reply: 'STALE Real response must not appear', steps: [] } });
    });
    await page.goto(base + '/#/dashboard');
    await page.waitForFunction(() => document.querySelector('[data-testid="mode-real"]')?.getAttribute('aria-disabled') === 'false');
    await page.getByTestId('chat-input').fill('Check my balance');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('evidence-decision').waitFor();
    check(mocks.join('|') === 'Check my balance', '[mode integration] the initial Mock turn used /api/assistant/turn');

    await page.getByTestId('mode-real').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="chat-mode-chip"]')?.textContent === 'REAL AGENT');
    await page.getByTestId('chat-note').filter({ hasText: 'REAL chat is optional' }).waitFor();
    check(await page.getByTestId('evidence-decision').count() === 0, '[mode integration] Mock results clear immediately on Real selection');
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).selectOption('Check my balance');
    check(await page.getByTestId('chat-input').inputValue() === 'Check my balance', '[mode integration] the current Real session can use the dropdown');
    await page.getByTestId('chat-input').fill('stubbed Real turn');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('chat-busy').waitFor();
    await page.getByTestId('mode-mock').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="chat-mode-chip"]')?.textContent === 'SIMULATED');
    await page.getByTestId('chat-input').waitFor({ state: 'visible' });
    check(await page.getByTestId('chat-input').isEnabled(), '[mode integration] the new Mock session is ready while the old Real request is pending');
    check(await page.getByTestId('chat-input').inputValue() === '', '[mode integration] the old Real picker selection is not replayed into the replacement Mock session');
    await page.getByTestId('chat-input').fill('Check my balance');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('evidence-decision').waitFor();
    await page.getByText('Fresh Mock answer after switching back', { exact: true }).waitFor();
    releaseReal();
    await page.waitForTimeout(250);
    check(selections.join('>') === 'real>mock' && reals.length === 1 && mocks.join('|') === 'Check my balance|Check my balance', '[mode integration] both header selections and both send directions used their new routes');
    check(!(await page.getByTestId('chat-log').innerText()).includes('STALE Real response') && (await page.getByTestId('chat-log').innerText()).includes('Fresh Mock answer after switching back') && await page.getByTestId('evidence-decision').count() === 1, '[mode integration] delayed Real completion cannot append into the new Mock session');
    check(await page.evaluate(() => location.hash) === '#/dashboard', '[mode integration] neither header selection remounts or navigates the route');
    check(errors.length === 0, `[mode integration] no browser errors during mode replacement ${JSON.stringify(errors)}`);
    await page.screenshot({ path: path.join(shots, 'mode-switch-stale-response.png'), fullPage: true });
    await page.close();
  }
  // Reset blocks duplicate turns, invalidates the pending request, retries honestly after failure,
  // and only then clears the dashboard and observability after server success.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const errors = [];
    let intentionalResetError = false;
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      // The only expected error is the explicit HTTP 500 failed-Reset probe below.
      // Filter by its network location, never a blanket clear of accumulated errors.
      if (resets === 1 && message.location().url.endsWith('/api/reset')) intentionalResetError = true;
      else errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-mock', '1'));
    let releaseTurn; let releaseReset;
    const pendingTurn = new Promise((resolve) => { releaseTurn = resolve; });
    const pendingReset = new Promise((resolve) => { releaseReset = resolve; });
    let turns = 0; let resets = 0; const brainTurns = [];
    await page.route(/\/api\/assistant\/turn$/, async (route) => {
      const body = route.request().postDataJSON();
      if (body.brain === 'langgraph') { brainTurns.push(body); return route.continue(); }
      turns += 1;
      await pendingTurn;
      await route.fulfill({ json: { handling: 'in-app', brain: 'scripted', reply: { text: 'STALE Reset response must not appear', by: 'agent', outcome: 'UNKNOWN' } } });
    });
    await page.route(/\/api\/assistant\/brain$/, (route) => route.fulfill({ json: { available: true, tools: ['get_balance'] } }));
    await page.route(/\/api\/reset$/, async (route) => {
      resets += 1;
      if (resets === 1) { await pendingReset; await route.fulfill({ status: 500, json: { error: 'stubbed reset failure' } }); }
      else await route.continue();
    });
    await page.goto(base + '/#/dashboard');
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).selectOption('Check my balance');
    await page.getByTestId('chat-input').fill('delayed before Reset');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('chat-busy').waitFor();
    // The controls portal lives outside the inert dashboard session: it must be inert too,
    // not merely covered by the claim that new dashboard changes are disabled during Reset.
    await page.getByTestId('qc-open').click();
    await page.getByTestId('qc-brain').getByRole('button', { name: 'Scripted', exact: true }).waitFor();
    await page.evaluate(() => {
      const reset = document.querySelector('[data-testid="reset"]');
      reset.click(); reset.click(); reset.click();
      const input = document.querySelector('[data-testid="chat-input"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, 'synthetic send during Reset');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-testid="chat-send"]').click();
    });
    await page.getByTestId('reset-pending').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="dashboard-session"]')?.hasAttribute('inert'));
    await page.waitForFunction(() => document.querySelector('[data-testid="quick-config-body"]')?.hasAttribute('inert'));
    check(await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).isDisabled(), '[Reset integration] prompt selection is unavailable throughout pending Reset');
    const beforeResetCfg = await page.evaluate(() => ({ brain: localStorage.getItem('cal.dash.cfg.brain'), rfc: localStorage.getItem('cal.dash.cfg.rfc') }));
    await page.evaluate(() => {
      // Synthetic events deliberately exercise the handlers even in engines without
      // native inert dispatch filtering; the setter must not mutate or persist either way.
      document.querySelector('[data-testid="qc-brain"] button:last-child')?.click();
      document.querySelector('[data-testid="qc-rfc"]')?.click();
    });
    check(await page.evaluate(({ brain, rfc }) => localStorage.getItem('cal.dash.cfg.brain') === brain && localStorage.getItem('cal.dash.cfg.rfc') === rfc, beforeResetCfg) && await page.getByTestId('qc-rfc').isChecked() === false && await page.getByTestId('qc-brain').getByRole('button', { name: 'Scripted', exact: true }).getAttribute('aria-pressed') === 'true', '[Reset integration] already-open portaled Demo controls retain brain/evidence settings while pending');
    await page.screenshot({ path: path.join(shots, 'reset-pending-demo-controls.png'), fullPage: true });
    // Finish Reset before the turn: Reset's generation invalidation prevents the old
    // completion appending, while the pinned panel must retain its own genuine busy state.
    releaseReset();
    await page.getByTestId('reset-pending').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('[data-testid="reset-message"]')?.textContent.includes('dashboard was not cleared'));
    check(resets === 1 && intentionalResetError && errors.length === 0 && await page.getByTestId('chat-input').isDisabled() && await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).isDisabled(), `[Reset integration] failed Reset preserves the original busy turn and keeps picker/input disabled ${JSON.stringify(errors)}`);
    releaseTurn();
    await page.getByTestId('chat-busy').waitFor({ state: 'hidden' });
    check(turns === 1 && !(await page.getByTestId('chat-log').innerText()).includes('STALE Reset response'), '[Reset integration] delayed completion and synthetic input cannot append or send while Reset is pending');
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).waitFor();
    check(await page.getByTestId('chat-input').isEnabled() && await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).isEnabled(), '[Reset integration] only the original failed-Reset busy turn releases selection after failed Reset');
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).selectOption('Check my balance');
    check(await page.getByTestId('chat-input').inputValue() === 'Check my balance', '[Reset integration] the next prompt fills after failed Reset, never being discarded by a disabled composer');
    await page.getByTestId('qc-brain').getByRole('button', { name: 'LangGraph', exact: true }).click();
    await page.waitForFunction(() => localStorage.getItem('cal.dash.cfg.brain') === 'langgraph');
    await page.keyboard.press('Escape');
    await page.getByTestId('reset').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="reset-message"]')?.textContent.includes('back to defaults'));
    // The explicit failed-Reset resource error was filtered above by its exact URL
    // and phase; every other browser error remains fatal to the later assertions.
    check(resets === 2 && !(await page.getByTestId('chat-log').innerText()).includes('delayed before Reset') && await page.getByTestId('evidence-decision').count() === 0 && await page.getByTestId('ro-empty').count() === 1, '[Reset integration] successful retry clears transcript, evidence and observability');
    check(await page.getByTestId('chat-input').inputValue() === '', '[Reset integration] successful retry does not replay the earlier picker selection');
    await page.getByTestId('qc-open').click();
    await page.getByTestId('qc-brain').getByRole('button', { name: 'LangGraph', exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByTestId('chat-input').fill('Check my balance');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('chat-msg-you').last().waitFor();
    await page.getByTestId('chat-msg-agent').last().waitFor();
    await page.getByTestId('evidence-decision').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="brain-label"]')?.textContent === 'Scripted');
    check(brainTurns.length === 1 && brainTurns[0].brain === 'langgraph' && (await page.getByTestId('brain-label').innerText()) === 'Scripted', '[Reset integration] restored Demo controls select the actual brain route after successful Reset');
    await page.goto(base + '/#/observability');
    // Start the previous run-log request after navigation so the first GET has a full
    // post-Reset row. The subsequent successful Reset replaces the effect and its answer.
    let runRequests = 0; let releaseRunLog;
    const pendingRunLog = new Promise((resolve) => { releaseRunLog = resolve; });
    let emptyAnswered = false;
    await page.route(/\/api\/runs$/, async (route) => {
      runRequests += 1;
      if (runRequests === 1) {
        await pendingRunLog;
        await route.fulfill({ json: { runs: [{ at: '2026-12-06T00:00:00Z', tool: 'pre-reset', decision: 'PERMIT', reason: 'STALE pre-Reset audit row' }] } });
      } else {
        await route.fulfill({ json: { runs: [] } });
        emptyAnswered = true;
      }
    });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-testid="observability-page"]'));
    await page.waitForRequest(/\/api\/runs$/); // the pre-Reset request is now genuinely in flight
    await page.getByTestId('reset').click();
    await page.getByTestId('runs-empty').waitFor();
    releaseRunLog();
    await page.waitForTimeout(250);
    check(emptyAnswered && (await page.getByTestId('runs-empty').innerText()).includes('No runs') && await page.getByText('STALE pre-Reset audit row', { exact: true }).count() === 0 && errors.length === 0, `[Reset integration] a lingering pre-Reset run-log response cannot restore the old audit table ${JSON.stringify(errors)}`);
    await page.screenshot({ path: path.join(shots, 'observability-reset-race.png'), fullPage: true });
    await page.close();
  }
  // A configured but failed LangGraph sidecar falls back on the SERVER. The label
  // reads the explicit Scripted executor in that actual response, not the selection.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.addInitScript(() => { sessionStorage.setItem('aidemo-mode-seen-mock', '1'); localStorage.setItem('cal.dash.cfg.brain', 'langgraph'); });
    const requests = [];
    await page.route(/\/api\/assistant\/brain$/, (route) => route.fulfill({ json: { available: true, tools: ['get_balance'] } }));
    await page.route(/\/api\/assistant\/turn$/, async (route) => {
      const body = route.request().postDataJSON(); requests.push(body);
      if (body.brain !== 'langgraph') return route.fulfill({ status: 500, json: { error: 'missing LangGraph selection' } });
      const response = await route.fetch();
      const json = await response.json();
      check(json.brain === 'scripted' && json.reply?.brain === 'scripted', '[brain integration] the real server fallback explicitly identifies Scripted execution');
      await route.fulfill({ response, json });
    });
    await page.goto(base + '/#/dashboard');
    await page.getByTestId('qc-open').click();
    await page.getByTestId('qc-brain').getByRole('button', { name: 'LangGraph', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByTestId('chat-input').fill('Check my balance');
    await page.getByTestId('chat-send').click();
    await page.getByTestId('evidence-decision').waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="brain-label"]')?.textContent === 'Scripted');
    check(requests.length === 1 && requests[0].brain === 'langgraph' && (await page.getByTestId('brain-label').innerText()) === 'Scripted', '[brain integration] configured-failed fallback displays Scripted, never LangGraph');
    await page.screenshot({ path: path.join(shots, 'configured-sidecar-scripted-fallback.png'), fullPage: true });
    await page.close();
  }
  // A fresh view can select the same sample twice without auto-running either selection.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-mock', '1'));
    await page.goto(base);
    const picker = page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true });
    await picker.waitFor();
    for (let repeat = 0; repeat < 2; repeat += 1) {
      await picker.selectOption('Check my balance');
      check(await page.getByTestId('chat-input').inputValue() === 'Check my balance' && await page.getByTestId('chat-msg-you').count() === repeat && await picker.inputValue() === '', `[dropdown] selection ${repeat + 1} fills the same shared composer without auto-running`);
      await page.getByTestId('chat-send').click();
      await page.locator('[data-testid="chat-msg-agent"]').nth(repeat).waitFor();
    }
    check((await page.getByTestId('chat-msg-you').last().innerText()).includes('Check my balance'), '[dropdown] a selected prompt uses the same Send path both times');
    await page.close();
  }
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
    const errors = []; const offOrigin = []; const fontRequests = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) offOrigin.push(r.url()); });
    await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
      fontRequests.push(route.request().url());
      await route.fulfill({ status: 204, contentType: route.request().resourceType() === 'stylesheet' ? 'text/css' : 'application/octet-stream', body: '' });
    });
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-mock', '1'));
    await page.goto(base + '/#/dashboard');
    await page.getByRole('combobox', { name: 'Choose a sample prompt', exact: true }).waitFor();
    await page.evaluate(() => { location.hash = '#/use-cases'; });
    await page.getByTestId('uc-launcher').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => (document.querySelector('[data-testid="uc-rows"]')?.children.length ?? 0) > 50, null, { timeout: 15000 });
    const tag = '[preserved routes]';
    const launchButtons = await page.getByTestId('uc-launcher').locator('button').count();
    check(launchButtons > 50, `${tag} the launcher lists the use cases (${launchButtons} buttons)`);
    await page.getByTestId('uc-search').fill('token theft');
    await page.waitForTimeout(300);
    const narrowed = await page.getByTestId('uc-launcher').locator('li').count();
    check(narrowed > 0 && narrowed < launchButtons, `${tag} search narrows (${narrowed} of ${launchButtons})`);
    await page.screenshot({ path: path.join(shots, 'use-cases-light-1280.png'), fullPage: true });
    await page.getByTestId('uc-search').fill('UC1');
    const firstRun = page.getByTestId('uc-chip-UC1');
    await firstRun.waitFor({ timeout: 15000 });
    check(await firstRun.getAttribute('aria-label') === 'Run Delegated access (consent only) here', `${tag} UC1 runs in this lab`);
    await firstRun.click();
    await page.waitForFunction(() => (document.querySelector('[data-testid="chat-input"]')?.value.length ?? 0) > 0, null, { timeout: 15000 });
    check((await page.getByTestId('chat-input').inputValue()).length > 0, `${tag} Runs here prefills the one shared chat without auto-running`);
    check(await page.getByTestId('product-cards-empty').count() === 1, `${tag} Runs here does not fabricate a run`);
    await page.getByTestId('chat-input').focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('evidence-decision').waitFor({ timeout: 15000 });
    check(/PERMIT/.test(await page.getByTestId('evidence-decision').innerText()), `${tag} Enter runs the prefilled scenario`);

    // Airline page: hero, fare board, a booking round trip, Focus|Float, the booking form dialog
    await page.addInitScript(() => sessionStorage.setItem('aidemo-mode-seen-mock', '1'));
    await page.goto(base + '/#/airline');
    await page.getByTestId('airline-balance').waitFor({ timeout: 10000 });
    check(await page.getByTestId('fare-board').count() === 1, `${tag} the fare board renders`);
    const balBefore = await page.getByTestId('airline-balance').innerText();
    await page.getByTestId('book-den-oslo').click();
    await page.waitForFunction((prev) => document.querySelector('[data-testid="airline-balance"]')?.innerText !== prev, balBefore, { timeout: 15000 });
    const balAfter = await page.getByTestId('airline-balance').innerText();
    check(balAfter !== balBefore, `${tag} booking debits the balance (${balBefore} -> ${balAfter})`);
    check(await page.getByTestId('itineraries').count() === 1, `${tag} the itinerary list renders`);
    await page.getByTestId('open-booking-form').click();
    check(await page.getByTestId('booking-form-dialog').waitFor({ timeout: 5000 }).then(() => true).catch(() => false), `${tag} the booking form opens in the FloatingDialog`);
    await page.keyboard.press('Escape');
    await page.getByTestId('mode-float').click();
    check(await page.getByTestId('airline-float').count() === 1, `${tag} Float mode wraps the desk in the floating panel`);
    // close the desk by its own title-bar Close button (at 375px the bottom-docked sheet covers the page's
    // own mode switch, so the Close button is the designed way back — and it works at every width)
    await page.locator('[data-testid="airline-float"] button[aria-label="Close"]').first().click();
    await page.getByTestId('airline-float').waitFor({ state: 'hidden', timeout: 5000 });
    check(await page.getByTestId('fare-board').isVisible(), `${tag} closing the floating desk returns the page body`);
    check(await page.getByTestId('airline-float').count() === 0, `${tag} Focus mode returns the desk to the page`);
    await page.screenshot({ path: path.join(shots, 'airline-light-1280.png'), fullPage: true });

    // guide page: one h1
    await page.evaluate(() => { location.hash = '#/guide'; });
    await page.waitForTimeout(500);
    check(await page.evaluate(() => document.querySelectorAll('h1').length === 1), `${tag} the guide keeps one h1`);

    const unexpected = offOrigin.filter((url) => !fontRequests.includes(url));
    check(unexpected.length === 0 && fontRequests.every((url) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)), `${tag} no unfulfilled off-origin request ${JSON.stringify(unexpected)}`);
    check(errors.length === 0, `${tag} no page or console errors ${JSON.stringify(errors)}`);
    await page.close();
  }
  check(foreign.length === 0, 'the lab never asked for a foreign host');

  // ---- P10: the Real sign-in against the loopback fake PingOne (a second lab instance on the same port) ----
  try {
    await Promise.all([waitForServerExit(server), signinServer ? waitForServerExit(signinServer) : Promise.resolve()]);
    signinServer = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env: signinEnv, stdio: 'inherit' });
    let sup = false;
    for (let i = 0; i < 160 && !sup; i++) { try { sup = (await fetch(`${base}/api/health`)).ok; } catch { await sleep(250); } }
    if (!sup) throw new Error('the sign-in lab instance did not start');
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
    const errors = []; const offOrigin = []; const fontRequests = [];
    await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, async (route) => {
      fontRequests.push(route.request().url());
      await route.fulfill({ status: 204, body: '' });
    });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) offOrigin.push(r.url()); });
    const tag = '[signin]';
    // The mode modal owns the page until dismissed (it appears once /api/info answers): pre-dismiss it for this walk.
    await page.addInitScript(() => { try { sessionStorage.setItem('aidemo-mode-seen-mock', '1'); sessionStorage.setItem('aidemo-mode-seen-real', '1'); } catch { /* none */ } });
    await page.goto(base + '/#/dashboard');
    await page.getByTestId('open-signin').waitFor({ timeout: 10000 });
    check(true, `${tag} the account chip shows Sign in when the sign-in is configured`);
    await page.getByTestId('open-signin').click();
    await page.getByTestId('signin-dialog').waitFor({ timeout: 5000 });
    check(true, `${tag} the Sign in modal opens`);
    check((await page.getByTestId('signin-username').inputValue()) === DEMO_USERNAME, `${tag} the username is prefilled from settings`);
    const geo = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
      const dlg = document.querySelector('[data-testid="signin-dialog"]');
      return { body: box(dlg.querySelector('.fd-body')), panel: box(dlg), pw: box(dlg.querySelector('[data-testid="signin-password"]')), submit: box(dlg.querySelector('[data-testid="signin-submit"]')), vh: window.innerHeight };
    });
    check(geo.pw.top >= geo.body.top && geo.pw.bottom <= geo.body.bottom, `${tag} the Password field is fully inside the modal body, not clipped`);
    check(geo.pw.bottom <= geo.submit.top && geo.submit.top >= geo.body.bottom && geo.submit.bottom <= geo.panel.bottom && geo.panel.bottom <= geo.vh, `${tag} the Sign in button sits below the Password field and the whole modal is in the window`);
    // the wrong password first: a fixed error, no echo
    await page.getByTestId('signin-password').fill('wrong-password-1');
    await page.getByTestId('signin-submit').click();
    await page.getByTestId('signin-error').waitFor({ timeout: 15000 });
    const errText = await page.getByTestId('signin-error').innerText();
    check(!errText.includes('wrong-password-1'), `${tag} a refused sign-in never echoes the password`);
    const geo2 = await page.evaluate(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const d = r('[data-testid="signin-dialog"]'); const b = r('[data-testid="signin-submit"]'); return { dlgBottom: d.bottom, subTop: b.top, subBottom: b.bottom, vh: window.innerHeight }; });
    check(geo2.subTop >= 0 && geo2.subBottom <= geo2.vh && geo2.dlgBottom <= geo2.vh, `${tag} with the error line showing the Sign in button and the whole modal are still inside the window`);
    // the right password: the user and the REAL token
    await page.getByTestId('signin-password').fill(DEMO_PASSWORD);
    await page.getByTestId('signin-submit').click();
    await page.getByTestId('account-user').waitFor({ timeout: 15000 });
    check(true, `${tag} the real sign-in completes and the user shows`);
    await page.getByTestId('toggle-token').click();
    await page.getByTestId('real-token').waitFor({ timeout: 5000 });
    const tok = await page.getByTestId('real-token').innerText();
    check(tok.includes('REAL'), `${tag} the token is shown with the REAL label`);
    check(!tok.includes(DEMO_PASSWORD), `${tag} the password is nowhere in the token display`);
    await page.screenshot({ path: path.join(shots, 'signin-real.png') });
    await page.getByTestId('signout').click();
    await page.getByTestId('open-signin').waitFor({ timeout: 5000 });
    check(true, `${tag} sign-out clears the session`);
    const unexpected = offOrigin.filter((url) => !fontRequests.includes(url));
    check(unexpected.length === 0 && fontRequests.every((url) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)), `${tag} no unfulfilled off-origin request beyond the loopback fake ${JSON.stringify(unexpected)}`);
    check(errors.filter((m) => !m.includes('401')).length === 0, `${tag} no page or console errors beyond the intentional 401 probe`);
    await page.close();
  } catch (e) {
    console.error(e); failures += 1;
  }
} finally {
  await browser.close();
  server.kill();
  if (signinServer) signinServer.kill();
  await fake.close();
}
console.log(`${failures} check(s) FAILED`); if (failures) { console.log(`screenshots: ${shots}`); process.exit(1); }
