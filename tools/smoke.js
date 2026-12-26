#!/usr/bin/env node
// Smoke test for the arcade menu and every game, on a phone-sized screen.
// Tug of Vows, Last Slice and Bouquet Bomb are played against the computer and, locally, between phones.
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

// A stand-in for the Firebase database that connects the phones in Tug of Vows, Last Slice and Bouquet Bomb:
// reads, writes and the live feed, without the access rules.
function fakeDatabase() {
  let data = {};
  const feeds = new Set();
  const stamp = (v) => (v && v['.sv'] ? Date.now() : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stamp(x)])) : v);
  const get = (keys) => keys.reduce((at, k) => (at && at[k] !== undefined ? at[k] : null), data);
  const set = (keys, v) => { let at = data; for (const k of keys.slice(0, -1)) at = at[k] || (at[k] = {}); at[keys[keys.length - 1]] = v; };
  const event = (res, kind, path, v) => res.write(`event: ${kind}\ndata: ${JSON.stringify({ path, data: v })}\n\n`);
  const server = http.createServer((req, res) => {
    const keys = req.url.split('?')[0].replace(/\.json$/, '').split('/').filter(Boolean);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,PATCH' };
    if (req.method === 'OPTIONS') { res.writeHead(200, cors); res.end(); return; }
    if ((req.headers.accept || '').includes('event-stream')) {
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
      event(res, 'put', '/', get(keys));
      const feed = { res, room: keys.join('/') };
      feeds.add(feed); req.on('close', () => feeds.delete(feed));
      return;
    }
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      let out = get(keys);
      if (req.method !== 'GET') {
        out = stamp(JSON.parse(body));
        if (req.method === 'PATCH') for (const [k, v] of Object.entries(out)) set([...keys, k], v); else set(keys, out);
        for (const f of feeds) {
          if (keys.slice(0, 2).join('/') === f.room) event(f.res, req.method.toLowerCase(), `/${keys.slice(2).join('/')}`, out);
        }
      }
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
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
    for (const [key, folder] of [['tug', 'tug-of-vows'], ['slice', 'last-slice'], ['bomb', 'bouquet-bomb']]) {
      await page.click(`[data-game="${key}"]`);
      await page.waitForURL(`**/wedding-arcade/${folder}/`);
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

  const tugUrl = `${base}/wedding-arcade/tug-of-vows/`;
  const isOver = (page) => page.waitForSelector('#over:not(.hidden)', { timeout: 45000 });
  checks.push(check('tug-of-vows against the computer', async (page, calls) => {
    await page.goto(tugUrl);
    await page.fill('#nameInput', 'Smoke');
    await page.click('#practise');
    await page.waitForFunction(() => document.querySelector('#timer').textContent === '13', null, { timeout: 15000 });
    for (let i = 0; i < 5; i++) await page.touchscreen.tap(195, 780);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'tug-of-vows-playing.png') });
    await isOver(page);
    if (!/you [1-9]/.test(await page.textContent('#overDetail'))) throw new Error('taps were not counted');
    if (calls.length) throw new Error('playing the computer used the database');
  }));

  const sliceUrl = `${base}/wedding-arcade/last-slice/`;
  const sliceOver = (page) => page.waitForSelector('#over:not(.hidden)', { timeout: 120000 });
  // Grabs this many milliseconds after "Cake!" goes up, and leaves the fakes alone.
  const grabCake = (page, delay) => page.evaluate((ms) => {
    let up = false;
    new MutationObserver(() => {
      const cake = document.querySelector('#bubble').className === 'word' && document.querySelector('#says').textContent === 'Cake!';
      if (cake && !up) setTimeout(() => document.querySelector('#c').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), ms);
      up = cake;
    }).observe(document.querySelector('#bubble'), { attributes: true, subtree: true, childList: true });
  }, delay);
  const slicePoints = (page) => page.$$eval('.result', (rows) => rows.map((r) => `${r.dataset.seat} ${r.querySelector('.pts').textContent}`).join(', '));
  checks.push(check('last-slice against the computer', async (page, calls) => {
    await page.goto(sliceUrl);
    await page.fill('#nameInput', 'Smoke');
    await grabCake(page, 200);                    // quicker than the computer ever is
    await page.click('#practise');
    await page.waitForSelector('#bubble.good', { timeout: 30000 });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'last-slice-playing.png') });
    await sliceOver(page);
    if (!(await slicePoints(page)).startsWith('a 10')) throw new Error(`the quickest player did not win every slice: ${await slicePoints(page)}`);
    if (calls.length) throw new Error('playing the computer used the database');
  }));

  const bombUrl = `${base}/wedding-arcade/bouquet-bomb/`;
  // Swipes up the screen this many milliseconds after each catch, for the first few catches.
  const throwBouquet = (page, delay, times) => page.evaluate(([ms, most]) => {
    let had = false, thrown = 0;
    const touch = (type, y) => document.querySelector('#c').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, clientX: 190, clientY: y }));
    new MutationObserver(() => {
      const has = document.querySelector('#says').textContent.startsWith('Flick');
      if (has && !had && thrown++ < most) setTimeout(() => { touch('pointerdown', 600); touch('pointermove', 540); touch('pointerup', 530); }, ms);
      had = has;
    }).observe(document.querySelector('#say'), { attributes: true, subtree: true, childList: true });
  }, [delay, times]);
  const bombTable = (page) => page.$$eval('.result', (rows) => rows.map((r) => `${r.dataset.seat} ${r.querySelector('.best').textContent.split(',')[0]}`).join(', '));
  checks.push(check('bouquet-bomb against the computer', async (page, calls) => {
    await page.goto(bombUrl);
    await page.fill('#nameInput', 'Smoke');
    await throwBouquet(page, 200, 1);              // throws once, then holds on until it's out
    await page.click('#practise');
    await page.waitForSelector('#say.hot', { timeout: 60000 });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bouquet-bomb-playing.png') });
    await page.waitForSelector('#over:not(.hidden)', { timeout: 120000 });
    if (!/a 1 throw$/.test(await bombTable(page))) throw new Error(`the throw was not counted: ${await bombTable(page)}`);
    if (calls.length) throw new Error('playing the computer used the database');
  }));
  let db = null;
  if (!LIVE) {
    db = await fakeDatabase();
    const query = `?db=http://127.0.0.1:${db.address().port}`;
    checks.push(check('tug-of-vows on two phones', async (one) => {
      const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
      try {
        const two = await context.newPage();
        await one.goto(tugUrl + query);
        await one.fill('#nameInput', 'One');
        await one.click('#create');
        await one.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#code').textContent));
        await two.goto(`${tugUrl}${query}&join=${await one.textContent('#code')}`);
        await two.fill('#nameInput', 'Two');
        await two.click('#create');
        for (const page of [one, two]) await page.click('#ready');
        await one.waitForFunction(() => document.querySelector('#timer').textContent === '13', null, { timeout: 15000 });
        for (let i = 0; i < 5; i++) await one.touchscreen.tap(195, 780);       // only the first phone pulls
        await Promise.all([isOver(one), isOver(two)]);
        const scores = [await one.textContent('#overTally'), await two.textContent('#overTally')].join(', ');
        if (scores !== '1 – 0, 0 – 1') throw new Error(`the phones disagree about who won: ${scores}`);
      } finally { await context.close(); }
    }));
    checks.push(check('tug-of-vows in teams, two against one', async (one) => {
      const phones = await Promise.all([1, 2].map(() => browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })));
      try {
        const [two, three] = await Promise.all(phones.map((c) => c.newPage()));
        await one.goto(tugUrl + query);
        await one.fill('#nameInput', 'One');
        await one.click('#createTeam');
        await one.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#code').textContent));
        const code = await one.textContent('#code');
        for (const [page, name] of [[two, 'Two'], [three, 'Three']]) {
          await page.goto(`${tugUrl}${query}&join=${code}`);
          await page.fill('#nameInput', name);
          await page.click('#create');
          await page.waitForSelector('#teams:not(.hidden)');       // one at a time: the stand-in database can't refuse a taken seat
        }
        for (const [page, side] of [[one, 'a'], [two, 'a'], [three, 'b']]) {
          await page.click(`.side[data-side="${side}"] button`);
          await page.click('#ready');
        }
        await one.waitForFunction(() => document.querySelector('#timer').textContent === '13', null, { timeout: 15000 });
        // Two people tapping 4 times each average 4, which loses to one person tapping 5 times.
        const tap = (page, n) => page.evaluate(async (times) => {
          for (let i = 0; i < times; i++) {
            document.querySelector('#c').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            await new Promise((ok) => setTimeout(ok, 120));
          }
        }, n);
        await Promise.all([tap(one, 4), tap(two, 4), tap(three, 5)]);
        await Promise.all([one, two, three].map(isOver));
        const scores = [];
        for (const page of [one, two, three]) scores.push(await page.textContent('#overTally'));
        if (scores.join(', ') !== '0 – 1, 0 – 1, 1 – 0') throw new Error(`wrong team result: ${scores.join(', ')}`);
      } finally { await Promise.all(phones.map((c) => c.close())); }
    }));
    checks.push(check('last-slice on three phones', async (one) => {
      const phones = await Promise.all([1, 2].map(() => browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })));
      try {
        const [two, three] = await Promise.all(phones.map((c) => c.newPage()));
        await one.goto(sliceUrl + query);
        await one.fill('#nameInput', 'One');
        await one.click('#create');
        await one.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#code').textContent));
        const code = await one.textContent('#code');
        for (const [page, name] of [[two, 'Two'], [three, 'Three']]) {
          await page.goto(`${sliceUrl}${query}&join=${code}`);
          await page.fill('#nameInput', name);
          await page.click('#create');
          await page.waitForSelector('#lobby:not(.hidden)');       // one at a time: the stand-in database can't refuse a taken seat
        }
        await one.waitForFunction(() => document.querySelectorAll('.slot:not(.empty)').length === 3);
        await grabCake(one, 900); await grabCake(two, 300);        // the third never grabs
        for (const page of [one, two, three]) await page.click('#ready');
        await Promise.all([one, two, three].map(sliceOver));
        for (const page of [one, two, three]) {
          const points = await slicePoints(page);
          if (points !== 'b 10, a 0, c 0') throw new Error(`wrong result: ${points}`);
        }
      } finally { await Promise.all(phones.map((c) => c.close())); }
    }));
    checks.push(check('bouquet-bomb on two phones', async (one) => {
      const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
      try {
        const two = await context.newPage();
        await one.goto(bombUrl + query);
        await one.fill('#nameInput', 'One');
        await one.click('#create');
        await one.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#code').textContent));
        await two.goto(`${bombUrl}${query}&join=${await one.textContent('#code')}`);
        await two.fill('#nameInput', 'Two');
        await two.click('#create');
        await throwBouquet(one, 200, 99);          // the second phone never throws
        for (const page of [one, two]) await page.click('#ready');
        for (const page of [one, two]) await page.waitForSelector('#over:not(.hidden)', { timeout: 90000 });
        for (const page of [one, two]) {
          if (!/^a (\d+ throws?|no throws), b no throws$/.test(await bombTable(page))) throw new Error(`wrong result: ${await bombTable(page)}`);
        }
        if (await bombTable(one) !== await bombTable(two)) throw new Error('the phones disagree about the game');
      } finally { await context.close(); }
    }));
  }
  await Promise.all(checks);

  await browser.close();
  if (server) server.close();
  if (db) db.close();
  console.log(failed ? `${failed} failed` : 'All good');
  process.exit(failed ? 1 : 0);
})();
