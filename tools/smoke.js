#!/usr/bin/env node
// Smoke test for the arcade menu and all three games, on a phone-sized screen.
//
//   node tools/smoke.js                     test the local checkouts (the four repos side by side)
//   node tools/smoke.js --live              test the deployed site
//   node tools/smoke.js --shots /tmp/shots  also save screenshots there
//
// Needs Playwright with Chromium. The leaderboard is always faked, so a test
// run can never read from or write to the real one.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const LIVE = process.argv.includes('--live');
const shotsAt = process.argv.indexOf('--shots');
const SHOTS = shotsAt > 0 ? process.argv[shotsAt + 1] : '';
const ROOT = path.resolve(__dirname, '../..');
const REPOS = ['wedding-arcade', 'leap-of-love', 'aisle-be-there', 'tiers-of-joy'];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
const GAMES = [
  // demo: the test link. lose: the key that, pressed blindly, ends a run.
  { repo: 'leap-of-love', key: 'leap', path: 'scores', demo: '?demo&nobot', lose: 'ArrowRight' },
  { repo: 'aisle-be-there', key: 'aisle', path: 'aisle', demo: '?demo', lose: 'ArrowUp' },
  { repo: 'tiers-of-joy', key: 'tiers', path: 'tiers', demo: '?demo&miss=2', lose: 'ArrowDown' },
];
const BOARD = { test1: { name: 'Smoke Test', score: 1234, who: 'jenny', t: 1 } };

// Keeps pressing the key until the game-over screen, with its scores, is up.
// The timing varies because a steady rhythm can bounce between the same platforms forever.
async function gameOver(page, key) {
  const end = Date.now() + 40000;
  while (Date.now() < end) {
    if (await page.$('#over:not(.hidden) #overBoard >> text=Smoke Test')) return;
    await page.keyboard.down(key);
    await page.waitForTimeout(50 + Math.random() * 450);
    await page.keyboard.up(key);
    await page.waitForTimeout(Math.random() * 300);
  }
  throw new Error('never reached the game-over screen');
}

// Serves the repos the way GitHub Pages does: each one is a folder under the same site.
function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(ROOT, path.normalize(decodeURIComponent(req.url.split('?')[0])));
    if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
    const known = REPOS.some((r) => file.startsWith(path.join(ROOT, r) + path.sep));
    if (!known || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

(async () => {
  const server = LIVE ? null : await serve();
  const base = LIVE ? 'https://calebleungg.github.io' : `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  let failed = 0;

  async function check(name, run) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const problems = [], calls = [];
    await context.route(/firebasedatabase\.app/, (route) => {
      const req = route.request();
      calls.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.fulfill({ json: req.method() === 'GET' ? BOARD : {} });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) problems.push(`${r.status()} ${r.url()}`); });
    page.on('requestfailed', (r) => { if (!/ERR_ABORTED/.test(r.failure().errorText)) problems.push(`failed ${r.url()}`); });
    try { await run(page, calls); } catch (e) { problems.push(e.message.split('\n')[0]); }
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name.replace(/\W+/g, '-')}.png`) }); }
    await context.close();
    if (problems.length) failed++;
    console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name}${problems.map((p) => `\n       ${p}`).join('')}`);
  }

  const checks = [];
  checks.push(check('menu', async (page) => {
    await page.goto(`${base}/wedding-arcade/`);
    await page.waitForFunction(() => document.querySelectorAll('.champ:not(.hidden)').length === 3, null, { timeout: 10000 });
    for (const game of GAMES) {
      await page.click(`[data-game="${game.key}"]`);
      await page.waitForURL(`**/${game.repo}/`);
      await page.click('.home');
      await page.waitForURL('**/wedding-arcade/');
    }
  }));

  for (const game of GAMES) {
    const savedScore = (page) => page.addInitScript((k) => {
      localStorage.setItem(`${k}-best`, '7'); localStorage.setItem(`${k}-name`, 'Smoke');
    }, game.key);
    checks.push(check(`${game.repo} demo mode`, async (page, calls) => {
      // ?demo starts straight away, for testing. It must never send a score.
      await savedScore(page);
      await page.goto(`${base}/${game.repo}/${game.demo}`);
      await page.waitForFunction(() => parseInt(document.querySelector('#score').textContent.replace(/\D/g, ''), 10) > 0, null, { timeout: 20000 });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${game.repo}-playing.png`) });
      await gameOver(page, game.lose);
      if (calls.some((c) => c.startsWith('PUT'))) throw new Error('?demo sent a score to the leaderboard');
    }));
    checks.push(check(`${game.repo} by hand`, async (page, calls) => {
      // Play from the menu until the game is lost: the phone's best score is sent and the board shows.
      await savedScore(page);
      await page.goto(`${base}/${game.repo}/`);
      await page.click('#play');
      await gameOver(page, game.lose);
      if (!calls.some((c) => c.startsWith(`PUT /${game.path}/`))) throw new Error(`did not send the score to /${game.path}`);
      await page.click('#overOpenBoard');
      await page.waitForSelector('#boardList >> text=Smoke Test');
      if (!calls.includes(`GET /${game.path}.json`)) throw new Error(`did not read /${game.path}`);
    }));
  }
  await Promise.all(checks);

  await browser.close();
  if (server) server.close();
  console.log(failed ? `${failed} failed` : 'All good');
  process.exit(failed ? 1 : 0);
})();
