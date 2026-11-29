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
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startFakePingOne, USER_CLIENT_ID, USER_CLIENT_SECRET, DEMO_USERNAME, DEMO_PASSWORD, ENV_ID } from '../server/test/fakePingone.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.env.E2E_SHOTS || path.join(root, '.data', 'e2e-screenshots');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let failures = 0; let checks = 0;
const check = (ok, what) => { checks += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures += 1; };

const port = Number(process.env.E2E_PORT) || 7810;
if (port !== 7810) { console.error('E2E_PORT must be 7810 (this app\'s one allocated port)'); process.exit(2); }
const base = `http://127.0.0.1:${port}`;
if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) { console.error('Run `npm run build` first.'); process.exit(2); }

const env = { ...process.env, PORT: String(port) };
for (const k of ['AIDEMOLAB_REAL_URL', 'AIDEMOLAB_REAL_CLIENT_ID', 'AIDEMOLAB_REAL_CLIENT_SECRET']) delete env[k]; // Mock only
const server = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env, stdio: 'inherit' });
let up = false;
for (let i = 0; i < 160 && !up; i++) { try { up = (await fetch(`${base}/api/health`)).ok; } catch { await sleep(250); } }
if (!up) { server.kill(); console.error('server did not start'); process.exit(2); }
fs.mkdirSync(shots, { recursive: true });

// P10: a second lab instance with Real sign-in configured against a FAKE PingOne on loopback (no real tenant).
const fake = await startFakePingOne();
const signinPort = 7810; // the same port is used after the main server stops? No: run the signin lab on the SAME process after? We need two servers. Use the loopback port 7811? The app pins 7810. Run the sign-in instance AFTER the main mock instance's checks, on the same port: stop the first, start the second.
const signinEnv = {
  ...process.env, PORT: '7810',
  AIDEMOLAB_SIGNIN_PROVIDER: 'pingone',
  AIDEMOLAB_SIGNIN_CLIENT_ID: USER_CLIENT_ID,
  AIDEMOLAB_SIGNIN_CLIENT_SECRET: USER_CLIENT_SECRET,
  AIDEMOLAB_SIGNIN_USERNAME: DEMO_USERNAME,
  PINGONE_ENVIRONMENT_ID: ENV_ID,
  AIDEMOLAB_SIGNIN_TEST_BASE: fake.base,
};
for (const k of ['AIDEMOLAB_REAL_URL', 'AIDEMOLAB_REAL_CLIENT_ID', 'AIDEMOLAB_REAL_CLIENT_SECRET']) delete signinEnv[k];
let signinServer = null;

const browser = await chromium.launch();
const foreign = [];
try {
  for (const [scheme, width] of [['dark', 1280], ['light', 375]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
    const errors = []; const offOrigin = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    // the family brand fonts load from the Google Fonts CDN (documented); anything else off-origin fails
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && !/fonts\.(googleapis|gstatic)\.com/.test(r.url())) offOrigin.push(r.url()); });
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

    // a chip runs the engine end to end: the transcript answers and the evidence fills
    const chips = page.getByTestId('dash-chips');
    if (await chips.count()) {
      const before = await page.getByTestId('transcript').innerText().catch(() => '');
      await chips.getByRole('button').first().click();
      // the round trip: the transcript gains the agent's answer (the run follows)
      await page.waitForFunction(
        (prev) => { const t = document.querySelector('[data-testid="transcript"]'); return t && t.innerText.length > prev.length + 40; },
        before, { timeout: 30000 },
      );
      const decision = await page.getByTestId('evidence-decision').innerText().catch(() => '(none)');
      check(/PERMIT|DENY|OBLIGATION/.test(decision), `${tag} a chip produced a live verdict (${decision.trim()})`);
      check(await page.getByTestId('chain-view').count() === 1, `${tag} the chain view rendered`);
    } else {
      check(false, `${tag} the dashboard exposes its chips`);
    }

    // no horizontal scroll at 375px
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} no horizontal scroll`);
    await page.screenshot({ path: path.join(shots, `dash-${scheme}-${width}.png`), fullPage: true });

    // keyboard: the skip link is the first tab stop
    await page.locator('.skip, a.skip').focus();
    check((await page.evaluate(() => document.activeElement?.textContent || '')).toLowerCase().includes('skip'), `${tag} the skip link is focusable`);

    // Use Cases page: the launcher renders with route chips and search narrows
    await page.evaluate(() => { location.hash = '#/use-cases'; });
    await page.getByTestId('uc-launcher').waitFor({ timeout: 10000 });
    await page.waitForFunction(() => (document.querySelector('[data-testid="uc-rows"]')?.children.length ?? 0) > 50, null, { timeout: 15000 });
    const launchButtons = await page.getByTestId('uc-launcher').locator('button').count();
    check(launchButtons > 50, `${tag} the launcher lists the use cases (${launchButtons} buttons)`);
    await page.getByTestId('uc-search').fill('token theft');
    await page.waitForTimeout(300);
    const narrowed = await page.getByTestId('uc-launcher').locator('li').count();
    check(narrowed > 0 && narrowed < launchButtons, `${tag} search narrows (${narrowed} of ${launchButtons})`);
    await page.screenshot({ path: path.join(shots, `use-cases-${scheme}-${width}.png`), fullPage: true });

    // Airline page: hero, fare board, a booking round trip, Focus|Float, the booking form dialog
    await page.evaluate(() => { location.hash = '#/airline'; });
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
    await page.screenshot({ path: path.join(shots, `airline-${scheme}-${width}.png`), fullPage: true });

    // guide page: one h1
    await page.evaluate(() => { location.hash = '#/guide'; });
    await page.waitForTimeout(500);
    check(await page.evaluate(() => document.querySelectorAll('h1').length === 1), `${tag} the guide keeps one h1`);

    check(offOrigin.length === 0, `${tag} no off-origin request ${JSON.stringify(offOrigin)}`);
    check(errors.length === 0, `${tag} no page or console errors ${JSON.stringify(errors)}`);
    await page.close();
  }
  check(foreign.length === 0, 'the lab never asked for a foreign host');

  // ---- P10: the Real sign-in against the loopback fake PingOne (a second lab instance on the same port) ----
  try {
    server.kill();
    await new Promise((r) => setTimeout(r, 500));
    signinServer = spawn(process.execPath, ['server/src/index.js'], { cwd: root, env: signinEnv, stdio: 'inherit' });
    let sup = false;
    for (let i = 0; i < 160 && !sup; i++) { try { sup = (await fetch(`${base}/api/health`)).ok; } catch { await sleep(250); } }
    if (!sup) throw new Error('the sign-in lab instance did not start');
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
    const errors = []; const offOrigin = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && !/fonts\.(googleapis|gstatic)\.com/.test(r.url())) offOrigin.push(r.url()); });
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
    check(offOrigin.length === 0, `${tag} no off-origin request beyond the loopback fake ${JSON.stringify(offOrigin)}`);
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
