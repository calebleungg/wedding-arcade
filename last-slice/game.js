(() => {
'use strict';

/* ───────────────────────── Edit me ───────────────────────── */
const ART = '../../aisle-be-there/assets/';       // the faces are shared with Aisle Be There
const CONFIG = {
  title: 'Last Slice',
  couple: 'Jenny & Caleb',
  // The happy couple, who call out the words.
  players: {
    jenny: { name: 'Jenny', role: 'bride', face: ART + 'jenny.png' },
    caleb: { name: 'Caleb', role: 'groom', face: ART + 'caleb.png' },
  },
  // Guests to pick from. outfit: 'suit' or 'dress'.
  guests: [
    { face: ART + 'guests/guest01.png', outfit: 'suit' },
    { face: ART + 'guests/guest02.png', outfit: 'suit' },
    { face: ART + 'guests/guest03.png', outfit: 'suit' },
    { face: ART + 'guests/guest04.png', outfit: 'dress' },
    { face: ART + 'guests/guest05.png', outfit: 'dress' },
    { face: ART + 'guests/guest06.png', outfit: 'suit' },
    { face: ART + 'guests/guest07.png', outfit: 'suit' },
    { face: ART + 'guests/guest08.png', outfit: 'dress' },
    { face: ART + 'guests/guest09.png', outfit: 'suit' },
    { face: ART + 'guests/guest10.png', outfit: 'dress' },
    { face: ART + 'guests/guest11.png', outfit: 'dress' },
    { face: ART + 'guests/guest12.png', outfit: 'dress' },
    { face: ART + 'guests/guest13.png', outfit: 'dress' },
  ],
  // The Firebase Realtime Database that connects the phones, and the path the games live under.
  // Its rules are in leap-of-love/database.rules.json.
  database: { url: 'https://leap-of-love-2f1f30-default-rtdb.asia-southeast1.firebasedatabase.app', path: 'slice' },
  word: 'Cake!',
  // Grabbing on one of these costs a point. There must be at least 12.
  fakes: ['Cape!', 'Cane!', 'Cage!', 'Cave!', 'Case!', 'Care!', 'Rake!', 'Lake!', 'Bake!', 'Fake!', 'Wake!', 'Take!',
    'Snake!', 'Shake!', 'Flake!', 'Quake!', 'Kale!', 'Coke!', 'Cute!', 'Caleb!'],
  lastSlice: 3,          // points for the last slice; the others are worth one
  computers: 3,          // how many computer players you practise against, up to five
  wins: ['You take the cake!', 'Sweet, sweet victory!', 'That was a piece of cake!', 'Icing on the cake!'],
  losses: ['Not even a crumb!', 'Dessert-ed!', 'You got your just desserts!', 'Too slow for seconds!'],
};
/* ─────────────────────────────────────────────────────────── */

const W = 392;                                    // world width in game units; height follows the screen
const SEATS = ['a', 'b', 'c', 'd', 'e', 'f'];
const COLORS = { a: '#e8839b', b: '#6aa583', c: '#6a9ec4', d: '#d3a03a', e: '#9b82c9', f: '#de8260' };
const DECOYS = [0, 1, 1, 1, 2, 2, 2, 3];          // fakes before each slice, in a different order every game
const SLICES = DECOYS.length;
const GRAB = 1500, FAKE = 1100;                   // how long "Cake!" and the fakes stay up (all times are in ms)
const RESULT = 2200, DRUMROLL = 2000;             // time to show who got a slice, and to announce the last one
const TOO_SOON = 120;                             // nobody reads and reacts faster than this, so it was a guess
const SAT_OUT = -1, GONE = -2;                    // reports from a player who jumped the gun, or dropped out
const COUNTDOWN = 3800, QUIET = 12000;            // how long without a word before a phone counts as gone
const PATIENCE = 5000;                            // how long the others wait for a missing report
const QS = new URLSearchParams(location.search);
// Testing: ?demo plays the computer by itself and never touches the database. Add &nobot to tap by hand.
const DEMO = QS.has('demo');
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// Testing, local copies only: ?db=http://127.0.0.1:9000 uses another database.
const DB = ((LOCAL && QS.get('db')) || CONFIG.database.url).replace(/\/+$/, '');

const $ = (id) => document.getElementById(id);
const stage = $('stage'), canvas = $('c'), ctx = canvas.getContext('2d');
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const maker = (area) => ({
  get(k, d) { try { const v = area().getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { area().setItem(k, v); } catch { /* private mode */ } },
});
const store = maker(() => localStorage);
const session = maker(() => sessionStorage);      // per tab, so a reloaded page gets its seat back

let H = 700, scale = 1, dpr = 1, time = 0;
let state = 'menu';                               // menu | lobby | count | playing | ending | over
let playerName = (store.get('slice-name', '') || store.get('tug-name', '') || store.get('aisle-name', '') || store.get('leap-name', '') || store.get('tiers-name', '')).slice(0, 16);
let guest = +store.get('slice-who', store.get('tug-who', -1));
if (!CONFIG.guests[guest]) guest = (Math.random() * CONFIG.guests.length) | 0;
let muted = store.get('slice-muted', store.get('tug-muted', store.get('aisle-muted', store.get('leap-muted', '0')))) === '1';
let myId = session.get('slice-id', '');
if (!myId) {
  myId = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`;
  session.set('slice-id', myId);
}

/* ───────────────────────── Faces ───────────────────────── */
const faces = {};                                 // player id or guest index → loaded Image
function loadFace(key, src) {
  const img = new Image();
  img.onload = () => { faces[key] = img; };
  img.src = src;
}
for (const [id, cfg] of Object.entries(CONFIG.players)) loadFace(id, cfg.face);
CONFIG.guests.forEach((gst, i) => loadFace(i, gst.face));
const SUITS = ['#3a4a63', '#4b5d52', '#5a4a5e', '#6b5a4c', '#2f3247'];
/** How a guest is dressed. Everyone wears their seat's colour. */
function guestLook(id, s) {
  const dress = (CONFIG.guests[id] || {}).outfit === 'dress';
  return { face: faces[id], outfit: dress ? 'dress' : 'suit', accent: COLORS[s], color: dress ? COLORS[s] : SUITS[id % SUITS.length] };
}
function coupleLook(id) {
  const bride = CONFIG.players[id].role === 'bride';
  return { face: faces[id], outfit: bride ? 'dress' : 'suit', color: bride ? '#fff' : '#2f3247', veil: bride };
}

/* ───────────────────────── Sound ───────────────────────── */
let actx = null;
function initAudio() {
  if (actx) { if (actx.state !== 'running') actx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) actx = new AC();
}
function beep(f0, f1, dur, type = 'sine', vol = 0.12, delay = 0) {
  if (!actx || muted) return;
  const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  tap: () => beep(520, 760, 0.07, 'sine', 0.08),
  join: () => { beep(660, 0, 0.12, 'sine', 0.1); beep(990, 0, 0.25, 'sine', 0.1, 0.1); },
  count: () => beep(440, 0, 0.16, 'triangle', 0.14),
  go: () => { beep(880, 0, 0.35, 'triangle', 0.14); beep(1320, 0, 0.35, 'sine', 0.08); },
  word: () => beep(620, 740, 0.09, 'triangle', 0.12),      // the same for every word, so it gives nothing away
  grab: () => beep(300, 620, 0.1, 'triangle', 0.12),
  splat: () => { beep(260, 60, 0.22, 'sawtooth', 0.07); beep(140, 50, 0.3, 'triangle', 0.14); },
  soon: () => { beep(230, 0, 0.13, 'square', 0.05); beep(180, 0, 0.2, 'square', 0.05, 0.14); },
  slice: () => [784, 1047, 1319].forEach((f, i) => beep(f, 0, 0.16, 'triangle', 0.1, i * 0.07)),
  missed: () => { beep(420, 0, 0.12, 'sine', 0.09); beep(330, 0, 0.22, 'sine', 0.09, 0.12); },
  last: () => { for (let i = 0; i < 8; i++) beep(150 + i * 12, 0, 0.07, 'triangle', 0.1, i * 0.09); beep(880, 0, 0.4, 'triangle', 0.12, 0.76); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0, 0.24, 'triangle', 0.1, i * 0.09)),
  lose: () => { beep(390, 0, 0.18, 'sine', 0.1); beep(330, 0, 0.18, 'sine', 0.1, 0.16); beep(260, 0, 0.4, 'sine', 0.1, 0.32); },
};
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

/* ───────────────────────── The shared game ─────────────────────────
   Every phone reads and writes one small record, slice/<code>:
     t   when it was made
     p   the seats, a to f. Each has id, name, who (which guest), hb (last sign of life),
         ready (the game they're ready for), won (games won so far) and left
     r   the current game: n (its number), at (when it starts, in server time) and
         who (the seats playing, like "abd")
     k   reports: k/r<game>/<seat>/c<call> = what that player did at each word: how many
         ms they took to grab, 0 if they didn't, or SAT_OUT or GONE
   The words and their timing come from the code and the game number, so every phone
   shows the same ones. Each phone times its own player from the moment the word
   appears on its own screen, so a slow connection never costs anyone a slice. No phone
   decides who won: each works it out from the same reports.                          */
const STAMP = { '.sv': 'timestamp' };             // the server fills in its own time
let room = null, link = null, code = '';
let mySeat = 'a';
let clockOff = 0, bestRtt = Infinity;             // server time minus this phone's time
const now = () => Date.now() + clockOff;
const seat = (s) => (room && room.p && room.p[s]) || null;
const taken = () => SEATS.filter((s) => seat(s) && !seat(s).left);
const here = () => SEATS.filter(isHere);
const nextRound = () => ((room && room.r && room.r.n) || 0) + 1;

function merge(path, data, patch) {
  const keys = path.split('/').filter(Boolean);
  if (patch) { for (const [k, v] of Object.entries(data)) merge(`${path}/${k}`, v); return; }
  if (!keys.length) { room = data; return; }
  if (!room) room = {};
  let at = room;
  for (const k of keys.slice(0, -1)) at = at[k] && typeof at[k] === 'object' ? at[k] : (at[k] = {});
  if (data === null) delete at[keys[keys.length - 1]]; else at[keys[keys.length - 1]] = data;
}
class Refused extends Error {}
async function call(method, path, body) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(`${DB}/${CONFIG.database.path}/${path}.json`, {
      method, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', signal: ctl.signal,
    });
    if (res.status === 401 || res.status === 403) throw new Refused();
    if (!res.ok) throw new Error(`database ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** The connection to the other phones: a live feed of the record, plus writes to it. */
class Online {
  constructor() { this.dead = false; this.heard = Date.now(); this.open(); this.beat(); this.beats = setInterval(() => this.beat(), 4000); }
  open() {
    if (this.feed) this.feed.close();
    if (this.dead) return;
    this.heard = Date.now();
    const feed = this.feed = new EventSource(`${DB}/${CONFIG.database.path}/${code}.json`);
    const take = (patch) => (e) => {
      if (this.feed !== feed || this.dead) return;
      this.heard = Date.now();
      const { path, data } = JSON.parse(e.data);
      merge(path, data, patch);
      sync();
    };
    feed.addEventListener('put', take(false));
    feed.addEventListener('patch', take(true));
  }
  // A sign of life, which also measures how far this phone's clock is from the server's.
  async beat() {
    // Our own beats come back down the feed, so silence means the feed has died.
    if (Date.now() - this.heard > 11000) this.open();
    const t0 = Date.now();
    try {
      const at = await call('PUT', `${code}/p/${mySeat}/hb`, STAMP), rtt = Date.now() - t0;
      if (!this.dead && typeof at === 'number' && rtt < bestRtt) { bestRtt = rtt; clockOff = at - (t0 + rtt / 2); }
    } catch { /* the next beat tries again */ }
  }
  patch(path, data) { return call('PATCH', `${code}/${path}`, data); }
  put(path, data) { return call('PUT', `${code}/${path}`, data); }
  close() { this.dead = true; clearInterval(this.beats); if (this.feed) this.feed.close(); }
}

/** The same thing for a game against the computer, all on this phone. */
class Practice {
  constructor() {
    const others = CONFIG.guests.map((_, i) => i).filter((i) => i !== guest).sort(() => Math.random() - 0.5);
    room = { t: Date.now(), p: { a: { id: myId, name: playerName || 'You', who: guest, hb: 0, ready: 0, won: 0 } } };
    this.bots = SEATS.slice(1, 1 + CONFIG.computers);
    this.bots.forEach((s, i) => { room.p[s] = { id: s, name: `Robot ${i + 1}`, who: others[i], hb: 0, ready: 1, won: 0 }; });
  }
  async patch(path, data) { merge(path, data, true); }
  async put(path, data) { merge(path, data); }
  think() {                                       // the computers' turn to grab
    for (const s of this.bots) room.p[s].ready = nextRound();
    if (!round || !room.r) return;
    if (this.round !== round.n) { this.round = round.n; this.plans = {}; }
    const t = now() - round.at;
    round.calls.forEach((call, c) => {
      if (t < call.t) return;
      for (const s of this.bots) {
        const key = `${s}/c${c}`;
        if (this.plans[key] === undefined) this.plans[key] = Math.random() < (call.real ? 0.92 : 0.1) ? Math.round(rand(480, 1050)) : 0;
        const ms = this.plans[key];
        if (t >= (ms ? call.t + ms : call.end) && reportsOf(round.n, s)[`c${c}`] === undefined) merge(`k/r${round.n}/${key}`, ms);
      }
    });
  }
  close() {}
}

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';           // no vowels, so a code never spells anything
const newCode = () => Array.from({ length: 4 }, () => pick([...LETTERS])).join('');
const OFFLINE = "Couldn't reach the game. Check your signal and try again.";
const OFF = "Games between phones aren't switched on yet. You can still play the computer.";
const me = () => ({ id: myId, name: playerName, who: guest, hb: STAMP, ready: 0, won: 0 });
function setClock(serverTime, t0) { const rtt = Date.now() - t0; bestRtt = rtt; clockOff = serverTime - (t0 + rtt / 2); }


async function createGame() {
  for (let tries = 0; tries < 4; tries++) {
    const c = newCode(), t0 = Date.now();
    try {
      const made = await call('PUT', c, { t: STAMP, p: { a: me() } });
      setClock(made.t, t0);
      enter(c, 'a', made);
      return;
    } catch (e) {
      if (!(e instanceof Refused)) throw new Error(OFFLINE);
      // Refused: either someone is using that code, or the database rules for this aren't published.
      const there = await call('GET', c).catch((err) => { throw new Error(err instanceof Refused ? OFF : OFFLINE); });
      if (!there) throw new Error(OFF);
    }
  }
  throw new Error('Something went wrong. Please try again.');
}
async function joinGame(c) {
  if (!/^[A-Z]{4}$/.test(c)) throw new Error('The code is four letters.');
  let found;
  try { found = await call('GET', c); } catch (e) { throw new Error(e instanceof Refused ? OFF : OFFLINE); }
  if (!found || !found.p) throw new Error("Can't find that game. Check the code and try again.");
  const old = SEATS.find((s) => found.p[s] && found.p[s].id === myId);
  const inUse = (s) => !!found.p[s] && !found.p[s].left;
  const others = SEATS.filter((s) => s !== old && inUse(s));
  let s = old, sat = null, t0 = Date.now();
  try {
    // Coming back to a seat keeps it. Otherwise take an empty one; the database refuses any that's in use.
    if (old) sat = { ...found.p[old], ...await call('PATCH', `${c}/p/${old}`, { hb: STAMP, left: false }) };
    else {
      for (s of [...SEATS].sort((x, y) => inUse(x) - inUse(y))) {
        t0 = Date.now();
        sat = await call('PUT', `${c}/p/${s}`, me()).catch((e) => { if (e instanceof Refused) return null; throw e; });
        if (sat) break;
      }
    }
  } catch { throw new Error(OFFLINE); }
  if (!sat) throw new Error('That game is full. Six can play at once.');
  setClock(sat.hb, t0);
  found.p[s] = sat;
  if (!old && !others.some((x) => now() - found.p[x].hb < 120000)) {
    call('PATCH', `${c}/p/${s}`, { left: true }).catch(() => {});
    throw new Error('That game has finished. Ask for a new code.');
  }
  enter(c, s, found);
}
function enter(c, s, record) {
  code = c; mySeat = s; room = record; round = null; seen = {}; company = -1; asked = 0;
  session.set('slice-room', c);
  link = new Online();
  history.replaceState(null, '', location.pathname + (LOCAL ? location.search.replace(/([?&])join=[^&]*&?/, '$1') : ''));
  keepAwake();
  toLobby();
  sync();
}
function leaveGame(message) {
  if (link) {
    if (link instanceof Online && !message) call('PATCH', `${code}/p/${mySeat}`, { left: true }).catch(() => {});
    link.close();
  }
  link = null; room = null; round = null; code = ''; bestRtt = Infinity; clockOff = 0;
  session.set('slice-room', '');
  if (awake) { awake.release().catch(() => {}); awake = null; }
  idleScene();
  setState('menu');
  menuError(message);
}
let awake = null;
async function keepAwake() {                      // so the phone doesn't lock while you wait
  try { if (navigator.wakeLock && !document.hidden) awake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
}

/* ───────────────────────── The words ───────────────────────── */
/** Everything the couple will call out in a game. Every phone works out the same list. */
function script(n) {
  let x = n * 7919 + 17;
  for (const ch of code || 'CAKE') x = (Math.imul(x, 31) + ch.charCodeAt(0)) | 0;
  if (!code) x = (x + room.t) | 0;                // practice games have no code, so they'd all be the same
  const next = () => {                            // whole-number arithmetic, so it's identical on every phone
    x = (x + 0x6d2b79f5) | 0;
    let v = Math.imul(x ^ (x >>> 15), 1 | x);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return (v ^ (v >>> 14)) >>> 0;
  };
  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const j = next() % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  const fakes = shuffled(CONFIG.fakes), calls = [];
  let t = 700;
  shuffled(DECOYS).forEach((count, slice) => {
    const last = slice === SLICES - 1;
    if (last) t += DRUMROLL;
    for (let i = 0; i <= count; i++) {
      const real = i === count, stays = real ? GRAB : FAKE;
      t += 700 + next() % 1600;
      calls.push({ t, end: t + stays, real, slice, worth: real && last ? CONFIG.lastSlice : 1, word: real ? CONFIG.word : fakes.pop() });
      t += stays + (real ? RESULT : 0);
    }
  });
  return calls;
}

/* ───────────────────────── Playing ───────────────────────── */
let round = null;       // { n, at, who, calls, cast, mine: our reports, cur: the latest word, shownAt, … }
let asked = 0, readyAt = 0;
let seen = {};          // seat → its last sign of life, and when we noticed it
let company = -1;       // how many people were in the game last time we looked

const reportsOf = (n, s) => (room && room.k && room.k[`r${n}`] && room.k[`r${n}`][s]) || {};
/** What a player did at a word, or undefined if we haven't heard yet. Ours counts for us straight away. */
function report(c, s) {
  const v = reportsOf(round.n, s)[`c${c}`];
  return v === undefined && s === mySeat ? round.mine[`c${c}`] : v;
}
/** Who got the cake at a word, once everyone has reported: { ms, winners }. */
function outcome(c) {
  const all = round.who.map((s) => [s, report(c, s)]);
  if (all.some(([, v]) => v === undefined)) return null;
  const grabs = all.filter(([, v]) => v > 0), ms = Math.min(...grabs.map(([, v]) => v));
  return { ms, winners: grabs.filter(([, v]) => v === ms).map(([s]) => s) };
}
/** Everybody's points so far, best first. A draw goes to whoever made the fastest grab. */
function standings() {
  const rows = round.who.map((s) => ({ s, points: 0, best: Infinity })), row = Object.fromEntries(rows.map((r) => [r.s, r]));
  let done = true;
  round.calls.forEach((call, c) => {
    // The end waits for the shared record, our own reports included, so every phone ends on the same result.
    if (round.who.some((s) => reportsOf(round.n, s)[`c${c}`] === undefined)) done = false;
    const got = outcome(c);
    if (!got) return;
    for (const s of round.who) {
      const v = report(c, s);
      if (v <= 0) continue;
      if (call.real) row[s].best = Math.min(row[s].best, v); else row[s].points--;
    }
    if (call.real) for (const s of got.winners) row[s].points += call.worth;
  });
  rows.sort((x, y) => y.points - x.points || (x.best === y.best ? 0 : x.best - y.best) || (x.s < y.s ? -1 : 1));
  const top = rows[0];
  return { done, rows, winners: top.points > 0 ? rows.filter((r) => r.points === top.points && r.best === top.best).map((r) => r.s) : [] };
}
function isHere(s) {
  const p = seat(s);
  return !!p && !p.left && (s === mySeat || link instanceof Practice || (!!seen[s] && Date.now() - seen[s].at < QUIET));
}
const nameOf = (s) => (s === mySeat ? 'You' : (round && round.cast[s] ? round.cast[s].name : (seat(s) || { name: '' }).name));

/** Works out what this phone should be doing from the shared record. Runs on every change and every frame. */
function sync() {
  if (!link || !room) return;
  if (link instanceof Practice) link.think();
  const mine = seat(mySeat), n = nextRound();
  if (!mine || mine.id !== myId) return leaveGame('You lost your place in that game. Start a new one!');
  for (const s of taken()) {
    const hb = seat(s).hb;
    if (!seen[s]) seen[s] = { hb, at: Date.now() - Math.max(0, now() - hb) };
    else if (seen[s].hb !== hb) seen[s] = { hb, at: Date.now() };
  }
  const count = taken().length;
  if (company >= 0 && count > company && state !== 'playing') sfx.join();
  company = count;
  // The first player still here starts the game once everyone is ready, so it goes on even if whoever set it up leaves.
  const all = here();
  if (all[0] === mySeat && all.length > 1 && all.every((s) => seat(s).ready >= n)) start(all);
  const r = room.r;
  if (r && (!round || r.n > round.n) && mine.ready >= r.n && r.who.includes(mySeat) && (!round || round.over)) beginRound(r);
}
function start(who) {
  if (Date.now() - asked < 2500) return;
  asked = Date.now();
  // The database only takes one start for each game, so it doesn't matter if two phones ask.
  link.put('r', { n: nextRound(), at: Math.round(now() + COUNTDOWN), who: who.join('') }).catch(() => { /* asks again shortly */ });
}
/** Everyone who's ready, once they've waited a while for someone who isn't. */
function impatient() {
  const n = nextRound(), ready = here().filter((s) => seat(s).ready >= n);
  return ready.includes(mySeat) && ready.length > 1 && ready.length < here().length && Date.now() - readyAt > 8000 && !playingWithout() ? ready : null;
}
/** Whether the others are in the middle of a game that we're not in. */
function playingWithout() {
  const r = room && room.r;
  if (!r || (round && round.n === r.n)) return false;
  const calls = script(r.n);
  return now() < r.at + calls[calls.length - 1].end + RESULT;
}
function getReady() {
  const n = nextRound();
  initAudio(); sfx.tap();
  readyAt = Date.now();
  merge(`p/${mySeat}/ready`, n);
  const send = () => link && nextRound() === n && link.patch(`p/${mySeat}`, { ready: n, hb: STAMP }).catch(() => setTimeout(send, 800));
  if (link instanceof Online) send();
  sync();
}
function beginRound(r) {
  const calls = script(r.n);
  if (now() > r.at + calls[calls.length - 1].end + 15000) return;       // it finished without us
  round = {
    n: r.n, at: r.at, who: [...r.who], calls, cast: {}, mine: { ...reportsOf(r.n, mySeat) }, unsent: {}, busy: false, filled: {},
    cur: -1, up: -1, shownAt: 0, out: -1, known: {}, eaten: new Set(), over: null, beat: 4, drum: false,
  };
  for (const s of round.who) { const p = seat(s) || { name: '', who: 0 }; round.cast[s] = { name: p.name, who: p.who }; }
  particles = []; flying = []; floats = []; splats = {}; reach = {}; endT = 0;
  placeGuests();
  setState('count');
}
/** Files our report for a word. The first one for each word is final. */
function file(c, v) {
  if (round.mine[`c${c}`] !== undefined) return;
  round.mine[`c${c}`] = round.unsent[`c${c}`] = v;
  send();
}
async function send() {
  const rd = round, batch = rd.unsent;
  if (rd.busy || !link || !Object.keys(batch).length) return;
  rd.busy = true; rd.unsent = {};
  try { await link.patch(`k/r${rd.n}/${mySeat}`, batch); }
  catch (e) {
    await new Promise((ok) => setTimeout(ok, 250));
    if (e instanceof Refused) {
      // We were away so long that some of these were filled in without us. Send the rest.
      const had = reportsOf(rd.n, mySeat), left = Object.entries(batch).filter(([k]) => had[k] === undefined);
      if (left.length < Object.keys(batch).length) rd.unsent = { ...Object.fromEntries(left), ...rd.unsent };
    } else rd.unsent = { ...batch, ...rd.unsent };
  }
  rd.busy = false;
}
/** Marks anyone who has dropped out as gone, so that the others can play on. */
function fillGaps(t) {
  if (link instanceof Practice) return;
  // Everyone keeps watch, but they take turns so that they don't all write at once.
  const turn = round.who.indexOf(mySeat) * 1200;
  for (const s of round.who) {
    if (s === mySeat || (round.filled[s] && Date.now() - round.filled[s] < 1500)) continue;
    const had = reportsOf(round.n, s), p = seat(s), wait = !p || p.left ? 1500 : PATIENCE + turn;
    const missing = round.calls.map((_, c) => c).filter((c) => had[`c${c}`] === undefined && t > round.calls[c].end + 1500);
    if (!missing.length || t < round.calls[missing[0]].end + wait) continue;
    round.filled[s] = Date.now();
    link.patch(`k/r${round.n}/${s}`, Object.fromEntries(missing.map((c) => [`c${c}`, GONE]))).catch(() => { /* they're back, or someone else did it */ });
  }
}
/** A tap anywhere. when is the moment the finger landed, on the same clock as shownAt. */
function grab(when) {
  if (state !== 'playing' || !round || round.over) return;
  const t = now() - round.at, c = round.up;
  press = 1;
  if (c >= 0) {
    if (round.mine[`c${c}`] !== undefined) return;
    const ms = Math.round(when - round.shownAt);
    if (ms < TOO_SOON) { file(c, SAT_OUT); round.jumped = c; sfx.soon(); buzz(120); return; }
    file(c, Math.min(ms, 3000));
    reach[mySeat] = time;
    if (round.calls[c].real) { sfx.grab(); buzz(20); }
    return;
  }
  // No word is up. Forgive a tap that's a little late for the last one; otherwise they jumped the gun.
  const last = round.calls[round.cur], next = round.cur + 1;
  if (t < 0 || !round.calls[next] || round.out === next || (last && t < last.end + (last.real ? RESULT : 400))) return;
  round.out = next;
  sfx.soon(); buzz(120);
}
function playRound(dt) {
  const t = now() - round.at, calls = round.calls;
  if (t < 0) {
    const left = Math.ceil(-t / 1000);
    if (left < round.beat && left <= 3) { round.beat = left; showBanner(String(left)); sfx.count(); }
    return;
  }
  if (state === 'count') { setState('playing'); if (t < 1500) sfx.go(); }
  while (round.cur + 1 < calls.length && t >= calls[round.cur + 1].t) {
    round.cur++;
    if (t >= calls[round.cur].end) continue;
    // The word goes up in this very frame, so this is when our player's clock starts.
    round.up = round.cur; round.shownAt = performance.now();
    sfx.word();
    if (round.out === round.cur) file(round.cur, SAT_OUT);
    if (DEMO && !QS.has('nobot') && Math.random() < (calls[round.cur].real ? 0.95 : 0.15)) setTimeout(() => grab(performance.now()), rand(450, 850));
  }
  if (round.up >= 0 && t >= calls[round.up].end) round.up = -1;
  for (let c = 0; c <= round.cur; c++) if (t >= calls[c].end) file(c, 0);
  const lastAt = calls.findIndex((call) => call.slice === SLICES - 1);
  if (!round.drum && t > calls[lastAt - 1].end + RESULT) { round.drum = true; if (t < calls[lastAt].t) { sfx.last(); buzz([40, 40, 40, 40, 120]); } }
  send();
  fillGaps(t);
  notice(t);
  round.table = standings();
  const end = calls[calls.length - 1].end;
  if (round.table.done && t > end + 1700) endRound(round.table);
  else if (t > end + 20000) endRound(null);
}
/** Acts out what the reports say: hands going in, cake in faces, and slices going to their winners. */
function notice(t) {
  for (let c = 0; c <= round.cur; c++) {
    const call = round.calls[c], fresh = t < call.end + 6000;
    // What the others did stays hidden until our own player has had their go.
    if (t < call.end && round.mine[`c${c}`] === undefined) continue;
    for (const s of round.who) {
      const v = report(c, s);
      if (v === undefined || round.known[`${s}${c}`]) continue;
      round.known[`${s}${c}`] = true;
      if (!fresh || v <= 0) continue;
      if (s !== mySeat) reach[s] = time;
      if (call.real) continue;
      splats[s] = time;
      const at = places[s];
      sfx.splat(); if (s === mySeat) buzz([60, 40, 60]);
      burst(at.x, at.y - 44 * at.s, 14, 'crumb', CREAM, 120);
      floats.push({ text: '−1', x: at.x, y: at.y - 84 * at.s, life: 0, color: '#b3405c' });
    }
    if (!call.real || round.eaten.has(call.slice)) continue;
    const got = outcome(c);
    if (!got) continue;
    round.eaten.add(call.slice);
    if (!fresh) continue;
    const from = slicePoint(call.slice);
    for (const s of got.winners) {
      flying.push({ s, from, life: 0, last: call.worth > 1 });
      floats.push({ text: `+${call.worth}`, x: places[s].x, y: places[s].y - 84 * places[s].s, life: -0.5, color: '#4d8566' });
    }
    if (!got.winners.length) flying.push({ s: '', from, life: 0 });
    if (got.winners.includes(mySeat)) { sfx.slice(); buzz([30, 30, 60]); } else sfx.missed();
  }
}
function endRound(v) {
  round.over = v || { lost: true, rows: [], winners: [] }; round.up = -1; endT = 0;
  if (!v) { setState('over'); return; }
  const won = v.winners.includes(mySeat), names = v.winners.map(nameOf);
  if (won && link) {
    const total = Math.min(99, (seat(mySeat).won || 0) + 1);
    merge(`p/${mySeat}/won`, total);
    link.patch(`p/${mySeat}`, { won: total }).catch(() => { /* just the crown count */ });
  }
  showBanner(!names.length ? 'No cake for anyone!' : names.length > 1 ? `${names.join(' and ')} share it!` : won ? 'You win!' : `${names[0]} wins!`);
  (won ? sfx.win : sfx.lose)();
  buzz(won ? [60, 60, 120] : 200);
  setState('ending');
}
const secs = (ms) => (ms < 100 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`);
/** What the couple's speech bubble says right now: [style, text, small print]. */
function speech() {
  const t = now() - round.at, c = round.cur, call = round.calls[c], v = round.mine[`c${c}`];
  if (state !== 'playing') return null;
  if (call && t < call.end && v === undefined) return ['word', call.word, ''];
  if (call && t < call.end && v === SAT_OUT) return ['word out', call.word, round.jumped === c ? 'Too soon! No guessing' : 'You sit this one out'];
  if (call && !call.real && v > 0 && t < call.end + 500) return ['bad', `“${call.word}”?!`, 'Oops! That cost you a point'];
  if (call && call.real && t < call.end + RESULT) {
    const got = outcome(c);
    if (!got) return v > 0 ? ['good', secs(v), 'Did anyone beat that?'] : ['dots', '…', ''];
    if (!got.winners.length) return ['info', 'Nobody grabbed it!', `So ${CONFIG.couple} ate it`];
    const others = round.who.filter((s) => s !== mySeat && report(c, s) > 0).sort((x, y) => report(c, x) - report(c, y));
    if (got.winners.length > 1) return ['good', got.winners.includes(mySeat) ? 'A dead heat!' : 'They tied!', `${got.winners.map(nameOf).join(' and ')} each get it`];
    if (got.winners[0] === mySeat) return ['good', "It's yours!", others.length ? `${secs(got.ms)}, ${secs(report(c, others[0]) - got.ms)} ahead of ${nameOf(others[0])}` : secs(got.ms)];
    return ['info', `${nameOf(got.winners[0])} got it!`, v > 0 ? `You were ${secs(v - got.ms)} behind` : `In ${secs(got.ms)}`];
  }
  if (round.out > c) return ['bad', 'Too soon!', 'You miss the next word'];
  const next = round.calls[c + 1];
  if (next && next.slice === SLICES - 1 && call && call.slice === SLICES - 2 && t < call.end + RESULT + DRUMROLL) return ['good', 'The last slice!', `Worth ${CONFIG.lastSlice} points`];
  return next ? ['dots', '…', ''] : ['dots', '…', 'Adding it all up'];
}

/* ───────────────────────── Drawing: people and things ───────────────────────── */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function heartPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y + s * 0.7);
  g.bezierCurveTo(x - s * 1.3, y - s * 0.2, x - s * 0.6, y - s * 1.1, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.6, y - s * 1.1, x + s * 1.3, y - s * 0.2, x, y + s * 0.7);
  g.closePath();
}
function dot(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); }
function shadow(g, x, y, w = 15) {
  g.fillStyle = 'rgba(60,40,60,.16)'; g.beginPath(); g.ellipse(x, y + 1, w, w * 0.36, 0, 0, 6.3); g.fill();
}

/** Draws a bobble-head wedding guest with feet at (x, y). */
function drawPerson(g, x, y, o) {
  const { s = 1, squash = 0, lean = 0, rot = 0, up = false, outfit = 'suit', color = '#3a4a63', face = null, veil = false, hands = null, accent = '#e8839b' } = o;
  const SKIN = '#f3cdb4', HH = 48, HB = -19;      // head height, and where its chin sits
  g.save(); g.translate(x, y);
  if (rot) { g.translate(0, -30 * s); g.rotate(rot); g.translate(0, 30 * s); }
  g.scale(s * (1 + squash * 0.2), s * (1 - squash * 0.2));
  if (lean) g.rotate(lean);
  g.lineCap = 'round'; g.lineJoin = 'round';
  // Where the hands are: by the sides, in the air, or wherever hands says ([[x, y], [x, y]]).
  const reach = outfit === 'dress' ? 12.5 : 13.5, [L, R] = hands || [[-reach, up ? -30 : -12], [reach, up ? -30 : -12]];

  if (veil) {
    g.fillStyle = 'rgba(255,255,255,.75)'; g.strokeStyle = 'rgba(243,196,208,.9)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -70); g.quadraticCurveTo(-31, -48, -21, -4); g.lineTo(21, -4); g.quadraticCurveTo(31, -48, 0, -70); g.fill(); g.stroke();
  }
  if (outfit === 'dress') {
    g.strokeStyle = SKIN; g.lineWidth = 3.6; g.beginPath();
    g.moveTo(-6, -22); g.lineTo(...L); g.moveTo(6, -22); g.lineTo(...R); g.stroke();
    g.fillStyle = veil ? '#f2c4d0' : 'rgba(60,40,60,.55)'; dot(g, -5, -0.6, 2.7); dot(g, 5, -0.6, 2.7);
    g.fillStyle = color; g.beginPath();
    g.moveTo(-6, -20); g.quadraticCurveTo(-14, -14, -15.5, -2.5); g.quadraticCurveTo(0, 2, 15.5, -2.5); g.quadraticCurveTo(14, -14, 6, -20); g.closePath(); g.fill();
    if (veil) { g.strokeStyle = '#f2c4d0'; g.lineWidth = 1; g.stroke(); }
    rr(g, -6.5, -27, 13, 9, 3.5); g.fill();
    g.strokeStyle = veil ? accent : 'rgba(255,255,255,.75)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-6, -18.8); g.lineTo(6, -18.8); g.stroke();
  } else {
    g.fillStyle = '#23253a'; rr(g, -7, -8, 5.6, 8, 2); g.fill(); rr(g, 1.4, -8, 5.6, 8, 2); g.fill();
    g.strokeStyle = color; g.lineWidth = 4.6; g.beginPath();
    g.moveTo(-8, -21); g.lineTo(...L); g.moveTo(8, -21); g.lineTo(...R); g.stroke();
    g.fillStyle = SKIN; dot(g, ...L, 2.6); dot(g, ...R, 2.6);
    g.fillStyle = color; rr(g, -9.5, -27, 19, 21, 6); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-4.2, -27); g.lineTo(4.2, -27); g.lineTo(0, -14.5); g.closePath(); g.fill();
    g.fillStyle = accent; g.beginPath();
    g.moveTo(0, -17.5); g.lineTo(-4.4, -20); g.lineTo(-4.4, -15); g.closePath(); g.moveTo(0, -17.5); g.lineTo(4.4, -20); g.lineTo(4.4, -15); g.closePath(); g.fill();
  }

  if (face) {
    const ww = HH * (face.width / face.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(face, -ww / 2, HB - HH, ww, HH);
  } else {
    // Placeholder until (or instead of) a photo.
    const cy = HB - 21, RAD = 20, HAIR = '#3a2a24';
    if (outfit === 'dress') { g.fillStyle = HAIR; g.beginPath(); g.ellipse(0, cy + 4, RAD + 3, RAD + 6, 0, 0, 6.3); g.fill(); }
    g.fillStyle = SKIN; dot(g, 0, cy, RAD);
    g.save(); g.beginPath(); g.arc(0, cy, RAD, 0, 6.3); g.clip();
    g.fillStyle = HAIR; g.beginPath(); g.ellipse(outfit === 'dress' ? -6 : 0, cy - 20, 25, 14, outfit === 'dress' ? -0.25 : 0, 0, 6.3); g.fill(); g.restore();
    g.fillStyle = '#3a2a2a'; dot(g, -7, cy + 3, 2.2); dot(g, 7, cy + 3, 2.2);
    g.fillStyle = 'rgba(240,120,140,.45)'; dot(g, -12, cy + 9, 3.6); dot(g, 12, cy + 9, 3.6);
    g.strokeStyle = '#3a2a2a'; g.lineWidth = 1.8; g.beginPath(); g.arc(0, cy + 6, 5, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  }
  g.restore();
}

/* ───────────────────────── The scene ───────────────────────── */
const PINKS = ['#f8b4c4', '#e8839b', '#ffd6de', '#fff'], GOLDS = ['#f6d77a', '#fff', '#e9b949'], CREAM = ['#fff', '#fff8ee', '#ffd6de'];
let press = 0, endT = 0, particles = [], flying = [], floats = [];
let splats = {}, reach = {};                      // seat → when they last got cake in the face, or went for the cake
let places = {};                                  // seat → where they stand: { x, y, s }

const size = () => clamp(H / 760, 0.8, 1.18);
const table = () => ({ x: W / 2, y: H * 0.57, rx: 112, ry: H * 0.105 });
const cake = () => { const t = table(), r = 66 * size(); return { x: t.x, y: t.y - 4, rx: r, ry: r * 0.6, h: 30 * size() }; };
const coupleY = () => table().y - table().ry * 0.72;
/** We're always at the front, with everyone else down the two sides. */
function placeGuests() {
  places = {};
  const who = round ? round.who : ['a'], others = who.filter((s) => s !== mySeat), s = size(), left = Math.ceil(others.length / 2);
  const rows = [[], [0.59], [0.5, 0.68], [0.44, 0.59, 0.74]];
  others.forEach((o, i) => {
    const onLeft = i < left, list = rows[onLeft ? left : others.length - left];
    places[o] = { x: onLeft ? 38 : W - 38, y: H * list[onLeft ? i : i - left], s: s * 1.05 };
  });
  places[mySeat] = { x: W / 2, y: H * 0.815, s: s * 1.3 };
}
function idleScene() { mySeat = 'a'; round = null; particles = []; flying = []; floats = []; splats = {}; reach = {}; placeGuests(); }
function burst(x, y, n, kind, colors, speed = 170) {
  for (let i = 0; i < n && particles.length < 160; i++) {
    particles.push({
      x, y, vx: rand(-1, 1) * speed, vy: rand(-1.3, -0.1) * speed, life: 0, max: rand(0.5, 1.3),
      kind, color: pick(colors), size: rand(4, 8), rot: rand(0, 6.28), vr: rand(-6, 6),
    });
  }
}

// The room never changes, so it's drawn once.
const backdrop = document.createElement('canvas');
function paintBackdrop() {
  backdrop.width = canvas.width; backdrop.height = canvas.height;
  const g = backdrop.getContext('2d'), floor = H * 0.36, t = table();
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  // the marquee
  const wall = g.createLinearGradient(0, 0, 0, floor);
  wall.addColorStop(0, '#f9cfd9'); wall.addColorStop(1, '#fdeef1');
  g.fillStyle = wall; g.fillRect(0, 0, W, floor);
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.08)'; g.beginPath(); g.moveTo(W / 2, -60); g.lineTo(i * 56 - 56, floor); g.lineTo(i * 56, floor); g.fill(); }
  for (const [y, dip] of [[10, 34], [2, 62]]) {   // fairy lights
    const at = (k) => [k * W, y + dip * Math.sin(Math.PI * ((k * 2) % 1))];
    g.strokeStyle = 'rgba(91,58,74,.28)'; g.lineWidth = 1.3; g.beginPath();
    for (let k = 0; k <= 40; k++) g.lineTo(...at(k / 40));
    g.stroke();
    for (let k = 1; k < 20; k++) { const [x, ly] = at(k / 20); g.fillStyle = 'rgba(246,205,100,.3)'; dot(g, x, ly + 3, 7); g.fillStyle = '#fbe3a0'; dot(g, x, ly + 3, 3.2); }
  }
  // the dance floor
  g.fillStyle = '#fdf1e8'; g.fillRect(0, floor, W, H - floor);
  g.fillStyle = '#f7e5d9';
  for (let y = 0; floor + y * 28 < H; y++) for (let x = 0; x < 14; x++) if ((x + y) & 1) g.fillRect(x * 28, floor + y * 28, 28, 28);
  g.fillStyle = '#e9c46a'; g.fillRect(0, floor - 2, W, 3);
  // the table
  g.fillStyle = 'rgba(60,40,60,.13)'; g.beginPath(); g.ellipse(t.x, t.y + 34, t.rx + 10, t.ry + 8, 0, 0, 6.3); g.fill();
  g.fillStyle = '#f4dfe5'; g.beginPath(); g.ellipse(t.x, t.y, t.rx, t.ry, 0, Math.PI, 0); g.lineTo(t.x + t.rx, t.y + 26);
  for (let i = 0; i < 8; i++) {                   // the cloth's scalloped hem
    const a0 = (i / 8) * Math.PI, a1 = ((i + 1) / 8) * Math.PI, am = (a0 + a1) / 2;
    g.quadraticCurveTo(t.x + Math.cos(am) * (t.rx + 9), t.y + 26 + Math.sin(am) * (t.ry + 13), t.x + Math.cos(a1) * t.rx, t.y + 26 + Math.sin(a1) * t.ry);
  }
  g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(t.x, t.y, t.rx, t.ry, 0, 0, 6.3); g.fill();
  g.strokeStyle = '#f6cfd8'; g.lineWidth = 2; g.beginPath(); g.ellipse(t.x, t.y, t.rx - 8, t.ry - 6, 0, 0, 6.3); g.stroke();
}

const STEP = (Math.PI * 2) / SLICES, FRONT = Math.PI / 2;
const sliceAngle = (i) => FRONT - STEP / 2 + (i + 0.5) * STEP;        // the first to go is at the front, then round to its left
function slicePoint(i) { const c = cake(), a = sliceAngle(i); return { x: c.x + Math.cos(a) * c.rx * 0.55, y: c.y - c.h + Math.sin(a) * c.ry * 0.55 }; }
/** One wedge of a round cake whose centre is at (x, y) on the plate. */
function drawWedge(g, x, y, rx, ry, h, a0, a1, gold) {
  const at = (a, up) => [x + Math.cos(a) * rx, y + Math.sin(a) * ry - up];
  const arc = (up, back) => { for (let k = 0; k <= 6; k++) g.lineTo(...at(a0 + (a1 - a0) * (back ? 6 - k : k) / 6, up)); };
  const cutFace = (a) => () => {
    g.fillStyle = gold ? '#f8e2a4' : '#fbe3c4'; g.beginPath(); g.moveTo(x, y); g.lineTo(...at(a, 0)); g.lineTo(...at(a, h)); g.lineTo(x, y - h); g.fill();
    g.strokeStyle = '#e8839b'; g.lineWidth = h * 0.12; g.beginPath(); g.moveTo(x, y - h * 0.48); g.lineTo(...at(a, h * 0.48)); g.stroke();
  };
  const wall = () => { g.fillStyle = gold ? '#eebf4e' : '#f8b4c4'; g.beginPath(); arc(0, false); arc(h, true); g.fill(); };
  // Furthest side first, so that the nearer ones cover it.
  [[Math.sin(a0) / 2, cutFace(a0)], [Math.sin(a1) / 2, cutFace(a1)], [Math.sin((a0 + a1) / 2), wall]].sort((p, q) => p[0] - q[0]).forEach(([, paint]) => paint());
  g.fillStyle = gold ? '#fbdc85' : '#fff6f8'; g.beginPath(); g.moveTo(x, y - h); arc(h, false); g.closePath(); g.fill();
  g.strokeStyle = gold ? '#e9b949' : '#f6cfd8'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.stroke();
  const am = (a0 + a1) / 2, bx = x + Math.cos(am) * rx * 0.76, by = y + Math.sin(am) * ry * 0.76 - h, r = rx * 0.105;
  g.fillStyle = '#fff'; dot(g, bx, by, r * 1.5);
  g.fillStyle = '#d9486a'; dot(g, bx, by - r * 0.9, r);
  g.fillStyle = 'rgba(255,255,255,.7)'; dot(g, bx - r * 0.35, by - r * 1.25, r * 0.28);
}
function drawCake(g) {
  const c = cake(), eaten = round ? round.eaten : new Set(), left = SLICES - eaten.size;
  g.fillStyle = 'rgba(60,40,60,.12)'; g.beginPath(); g.ellipse(c.x, c.y + 9, c.rx + 15, c.ry + 10, 0, 0, 6.3); g.fill();
  g.fillStyle = '#e4bb5a'; g.beginPath(); g.ellipse(c.x, c.y + 5, c.rx + 12, c.ry + 8, 0, 0, 6.3); g.fill();
  g.fillStyle = '#fdf3dc'; g.beginPath(); g.ellipse(c.x, c.y + 2, c.rx + 11, c.ry + 7, 0, 0, 6.3); g.fill();
  const gold = left === 1;
  if (gold) {
    g.fillStyle = `rgba(246,205,100,${0.3 + 0.18 * Math.sin(time * 6)})`;
    const p = slicePoint(SLICES - 1); g.beginPath(); g.ellipse(p.x, p.y + c.h * 0.6, c.rx * 0.8, c.ry * 0.9, 0, 0, 6.3); g.fill();
  }
  Array.from({ length: SLICES }, (_, i) => i).filter((i) => !eaten.has(i)).sort((a, b) => Math.sin(sliceAngle(a)) - Math.sin(sliceAngle(b)))
    .forEach((i) => drawWedge(g, c.x, c.y, c.rx, c.ry, c.h, sliceAngle(i) - STEP / 2, sliceAngle(i) + STEP / 2, gold));
}
function drawTag(g, name, points, x, y, color, strong) {
  const F = 'ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif';
  g.font = `800 13px ${F}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  let label = name;
  while (label.length > 1 && g.measureText(label).width > 62) label = `${label.replace(/…$/, '').slice(0, -1)}…`;
  const nw = g.measureText(label).width;
  g.font = `900 15px ${F}`;
  const score = String(points).replace('-', '−'), sw = Math.max(20, g.measureText(score).width + 10), w = nw + sw + 16;
  x = clamp(x, w / 2 + 5, W - w / 2 - 5);
  g.fillStyle = color; rr(g, x - w / 2, y - 12, w, 24, 12); g.fill();
  g.strokeStyle = strong ? '#f6cd64' : '#fff'; g.lineWidth = strong ? 3 : 2; g.stroke();
  g.fillStyle = '#fff'; rr(g, x + w / 2 - sw - 3, y - 9, sw, 18, 9); g.fill();
  g.fillStyle = '#5b3a4a'; g.textAlign = 'center'; g.fillText(score, x + w / 2 - 3 - sw / 2, y + 0.5);
  g.font = `800 13px ${F}`; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText(label, x - w / 2 + 9, y + 0.5);
}
function drawSplat(g, p, y, age) {
  const s = p.s, cy = y - 43 * s, fade = clamp((2.6 - age) * 2, 0, 1), drip = Math.min(age, 1.4) * 7;
  g.globalAlpha = fade;
  g.fillStyle = '#fff'; g.strokeStyle = '#f6cfd8'; g.lineWidth = 1;
  const blobs = [[0, 2, 14], [-11, -5, 8], [11, -4, 8.5], [-8, 11 + drip * 0.5, 7], [8, 12 + drip, 6], [2, -12, 8]];
  g.beginPath(); for (const [dx, dy, r] of blobs) { g.moveTo(p.x + (dx + r) * s, cy + dy * s); g.arc(p.x + dx * s, cy + dy * s, r * s, 0, 6.3); } g.stroke(); g.fill();
  g.fillStyle = '#d9486a'; dot(g, p.x + 2 * s, cy - 11 * s, 4 * s);
  g.fillStyle = '#fbe3c4'; dot(g, p.x - 6 * s, cy + 3 * s, 3 * s); dot(g, p.x + 7 * s, cy + 5 * s, 2.4 * s);
  g.globalAlpha = 1;
}
function drawGuest(g, s) {
  const p = places[s], c = cake(), ending = state === 'ending' || state === 'over', won = ending && round.over && round.over.winners.includes(s);
  const phase = SEATS.indexOf(s) * 1.7, inward = Math.sign(W / 2 - p.x);
  const since = time - (reach[s] === undefined ? -9 : reach[s]), out = since < 0.75 ? Math.sin(Math.min(1, since / 0.75) * Math.PI) : 0;
  const age = time - (splats[s] === undefined ? -9 : splats[s]), out2 = round && round.out > round.cur && s === mySeat;
  let hands = null;
  if (out) {                                      // one arm goes for the cake
    const from = [inward < 0 ? -13 : 13, -12], to = [(c.x + (p.x - c.x) * 0.22 - p.x) / p.s, (c.y - c.h * 0.6 + (s === mySeat ? c.ry : 0) - p.y) / p.s];
    const arm = [from[0] + (to[0] - from[0]) * out, from[1] + (to[1] - from[1]) * out];
    hands = inward < 0 ? [arm, [13, -12]] : [[-13, -12], arm];
  }
  const y = p.y - (won ? Math.abs(Math.sin(time * 8 + phase)) * 13 : 0), who = round ? round.cast[s].who : guest;
  shadow(g, p.x, p.y, 15 * p.s);
  drawPerson(g, p.x, y, { ...guestLook(who, s), s: p.s, up: won, hands, lean: inward * out * 0.12 + Math.sin(time * 2 + phase) * 0.025 + (out2 ? Math.sin(time * 30) * 0.03 : 0) });
  if (age < 2.6) drawSplat(g, p, y, age);
}
function drawCouple(g) {
  const y = coupleY(), s = size() * 1.12, calling = round && round.up >= 0, wild = state === 'ending' || state === 'over';
  Object.keys(CONFIG.players).slice(0, 2).forEach((id, i) => {
    const hop = calling ? Math.abs(Math.sin((performance.now() - round.shownAt) / 90)) * 4 * (performance.now() - round.shownAt < 300) : wild ? Math.abs(Math.sin(time * 7 + i)) * 8 : 0;
    drawPerson(g, W / 2 + (i ? 27 : -27), y - hop, { ...coupleLook(id), s, up: calling || wild, lean: Math.sin(time * 2 + i) * 0.03 });
  });
}
function drawGrabButton(g) {
  const live = state === 'playing' && round && !(round.out > round.cur) && round.mine[`c${round.up}`] !== SAT_OUT, u = clamp(H / 848, 0.8, 1.1);
  const x = W / 2, y = H - 54 * u + press * 4, w = 246, h = 62 * u;
  g.save(); g.translate(x, y); g.globalAlpha = live ? 1 : 0.6;
  g.fillStyle = '#c9647d'; rr(g, -w / 2, -h / 2 + 7 - press * 4, w, h, h / 2); g.fill();
  g.fillStyle = '#e8839b'; rr(g, -w / 2, -h / 2, w, h, h / 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)'; rr(g, -w / 2 + 14, -h / 2 + 6, w - 28, h * 0.28, h * 0.14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${28 * u}px ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(state === 'count' ? 'Get ready…' : live ? 'GRAB!' : 'Hands off…', 0, 2);
  g.restore();
}
function render() {
  const g = ctx, c = cake();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(backdrop, 0, 0);
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  // The couple stand behind the table, so the table is painted over them.
  drawCouple(g);
  const t = table(), k = dpr * scale;
  g.save(); g.beginPath(); g.ellipse(t.x, t.y, t.rx, t.ry, 0, 0, 6.3); g.clip();
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(backdrop, 0, 0); g.setTransform(k, 0, 0, k, 0, 0); g.restore();
  drawCake(g);
  const order = Object.keys(places).sort((a, b) => places[a].y - places[b].y);
  for (const s of order) drawGuest(g, s);
  for (const f of flying) {
    const u = clamp(f.life / 0.7, 0, 1), e = u * u * (3 - 2 * u), to = f.s ? { x: places[f.s].x, y: places[f.s].y - 72 * places[f.s].s } : { x: W / 2, y: coupleY() - 40 };
    const x = f.from.x + (to.x - f.from.x) * e, y = f.from.y + (to.y - f.from.y) * e - Math.sin(u * Math.PI) * 60, z = 1 - 0.25 * e;
    g.globalAlpha = clamp((1.5 - f.life) * 3, 0, 1);
    g.save(); g.translate(x, y); g.scale(z, z); drawWedge(g, 0, -10, c.rx * 0.8, c.ry * 0.95, c.h * 0.85, FRONT - STEP / 2, FRONT + STEP / 2, f.last); g.restore();
    g.globalAlpha = 1;
  }
  for (const q of particles) {
    g.globalAlpha = 1 - q.life / q.max; g.fillStyle = q.color;
    if (q.kind === 'heart') { heartPath(g, q.x, q.y, q.size); g.fill(); }
    else if (q.kind === 'confetti') { g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2); g.restore(); }
    else dot(g, q.x, q.y, q.size * 0.6);
  }
  g.globalAlpha = 1;
  if (state === 'count' || state === 'playing' || state === 'ending') {
    const rows = (round.table || standings()).rows, top = rows[0].points;
    for (const r of rows) drawTag(g, nameOf(r.s), r.points, places[r.s].x, places[r.s].y + 14, COLORS[r.s], top > 0 && r.points === top);
    for (const f of floats) {
      if (f.life < 0) continue;
      g.globalAlpha = clamp((1.4 - f.life) * 2, 0, 1);
      g.font = '900 30px ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineJoin = 'round';
      g.strokeText(f.text, f.x, f.y - f.life * 26); g.fillStyle = f.color; g.fillText(f.text, f.x, f.y - f.life * 26);
      g.globalAlpha = 1;
    }
    if (state !== 'ending') drawGrabButton(g);
  }
}

/* ───────────────────────── Screens ───────────────────────── */
const PANELS = { menu: 'menu', lobby: 'lobby', over: 'over' };
function setState(next) {
  state = next;
  for (const [s, id] of Object.entries(PANELS)) show(id, s === next);
  show('join', false);
  show('hud', next === 'count' || next === 'playing' || next === 'ending');
  if (next === 'over') fillOver();
}
function showBanner(text) {
  const b = $('banner');
  b.textContent = text; b.classList.toggle('number', text.length === 1); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}
function menuError(text) { $('menuError').textContent = text || ''; show('menuError', !!text); show('menuHint', !text); }
function setMuteIcon() { $('mute').textContent = muted ? '🔇' : '🔊'; }

function buildMenu() {
  $('title').textContent = CONFIG.title; $('coupleName').textContent = CONFIG.couple;
  document.title = `${CONFIG.title} · ${CONFIG.couple}`;
  CONFIG.guests.forEach((gst, i) => {
    const b = document.createElement('button'), img = document.createElement('img');
    b.className = 'face'; b.setAttribute('aria-label', `Guest ${i + 1}`);
    img.src = gst.face; img.alt = ''; b.append(img);
    b.addEventListener('click', () => { guest = i; store.set('slice-who', i); markFace(); initAudio(); sfx.tap(); });
    $('faces').append(b);
  });
  markFace();
  const input = $('nameInput');
  input.value = playerName;
  input.addEventListener('input', () => { playerName = input.value.trim().slice(0, 16); store.set('slice-name', playerName); });
}
function markFace() { [...$('faces').children].forEach((b, i) => { b.classList.toggle('sel', i === guest); b.setAttribute('aria-pressed', i === guest); }); }
function needName() {
  const input = $('nameInput');
  if (playerName) { input.blur(); return false; }
  input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake'); input.focus();
  return true;
}
/** Runs something slow from a button: one at a time, with the button saying what's happening. */
let busy = false;
async function working(button, label, run, fail) {
  if (busy) return;
  const was = button.textContent;
  busy = true; button.disabled = true; button.textContent = label;
  try { await run(); } catch (e) { fail(e.message); }
  busy = false; button.disabled = false; button.textContent = was;
}

let invited = (QS.get('join') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);     // opened from a QR code or link
if (invited.length !== 4) invited = '';
function markInvite() {
  $('create').textContent = invited ? `Join game ${invited}` : 'Start a game';
  $('openJoin').textContent = invited ? 'Start my own game' : 'Join with a code';
}
const joinLink = () => `${location.origin}${location.pathname}?join=${code}`;
function startPractice() {
  code = ''; mySeat = 'a'; round = null; seen = {}; company = -1; asked = 0; clockOff = 0;
  link = new Practice();
  getReady();
}
$('create').addEventListener('click', () => {
  initAudio();
  if (needName()) return;
  menuError('');
  if (invited) working($('create'), 'Joining…', () => joinGame(invited), menuError).then(() => { invited = ''; markInvite(); });
  else working($('create'), 'Setting up…', () => createGame(), menuError);
});
$('openJoin').addEventListener('click', () => {
  initAudio();
  if (invited) { invited = ''; markInvite(); return; }
  if (needName()) return;
  show('joinError', false); $('codeInput').value = '';
  show('menu', false); show('join', true);
  $('codeInput').focus();
});
$('joinBack').addEventListener('click', () => { if (!busy) setState('menu'); });
$('codeInput').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('joinGo').addEventListener('click', () => {
  initAudio(); show('joinError', false);
  working($('joinGo'), 'Joining…', () => joinGame($('codeInput').value), (msg) => { $('joinError').textContent = msg; show('joinError', true); });
});
$('practise').addEventListener('click', () => { initAudio(); $('nameInput').blur(); menuError(''); if (!busy) startPractice(); });
$('share').addEventListener('click', async () => {
  const url = joinLink();
  try {
    if (navigator.share) { await navigator.share({ title: CONFIG.title, text: `Play ${CONFIG.title} with me! The code is ${code}.`, url }); return; }
    await navigator.clipboard.writeText(url);
    $('share').textContent = 'Link copied!';
    setTimeout(() => { $('share').textContent = 'Send a link'; }, 1800);
  } catch { /* they closed the share sheet */ }
});
$('ready').addEventListener('click', getReady);
$('again').addEventListener('click', getReady);
$('lobbyLeave').addEventListener('click', () => leaveGame());
for (const id of ['without', 'overWithout']) $(id).addEventListener('click', () => { const ready = impatient(); if (ready) start(ready); });
$('invite2').addEventListener('click', () => { if (link instanceof Online) { round = null; toLobby(); } });
$('overLeave').addEventListener('click', () => leaveGame());
$('mute').addEventListener('click', () => { muted = !muted; store.set('slice-muted', muted ? '1' : '0'); setMuteIcon(); });


function toLobby() {
  setState('lobby');
  $('code').textContent = code;
  window.drawQR($('qr'), joinLink(), '#5b3a4a');
}
const setText = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
/** What everyone else is up to, for the lobby and the result. */
function readyLine() {
  const n = nextRound(), mine = seat(mySeat), others = here().filter((s) => s !== mySeat), slow = others.filter((s) => !(seat(s).ready >= n));
  const names = (list) => (list.length > 2 ? `${list.length} players` : list.map((s) => seat(s).name).join(' and '));
  if (!mine) return '';
  if (playingWithout()) return "They're playing now. You're in the next game!";
  if (!others.length) return state === 'over' ? 'Everyone else has gone…' : 'Waiting for more players…';
  if (mine.ready >= n) return slow.length ? `Waiting for ${names(slow)}…` : 'Here we go!';
  return slow.length ? '' : others.length > 1 ? 'Everyone else is ready!' : `${names(others)} is ready!`;
}
function updateLobby() {
  const mine = seat(mySeat), n = nextRound(), all = [...here(), ...taken().filter((s) => !isHere(s))];
  if (!mine) return;
  show('invite', here().length < SEATS.length);
  setText('lobbyTitle', here().length > 1 ? 'Ready for cake?' : 'Scan to join');
  setText('lobbyStatus', readyLine());
  $('ready').disabled = mine.ready >= n;
  show('without', !!impatient());
  // Only rebuilt when something changes, so that taps on the page always land.
  const el = $('guests'), key = JSON.stringify(all.map((s) => [s, seat(s).name, seat(s).who, seat(s).won, seat(s).ready >= n, isHere(s)]));
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.textContent = '';
  for (let i = 0; i < SEATS.length; i++) {
    const s = all[i], row = document.createElement('div'), name = document.createElement('span');
    row.className = 'slot';
    if (s) {
      const p = seat(s);
      row.style.setProperty('--seat', COLORS[s]);
      row.classList.toggle('ready', p.ready >= n); row.classList.toggle('quiet', !isHere(s));
      name.textContent = `${s === mySeat ? 'You' : p.name}${p.won ? ` 👑${p.won}` : ''}`;
      row.append(faceImage(p.who), name);
    } else { row.classList.add('empty'); name.textContent = 'Free'; row.append(name); }
    el.append(row);
  }
}
function faceImage(who) {
  const img = document.createElement('img');
  img.src = (CONFIG.guests[who] || CONFIG.guests[0]).face; img.alt = '';
  return img;
}
function fillOver() {
  const v = round.over, won = v.winners.includes(mySeat), lines = won ? CONFIG.wins : CONFIG.losses;
  $('overMsg').textContent = v.lost ? 'We lost touch!' : !v.winners.length ? 'No cake for anyone!' : lines[round.n % lines.length];
  show('overNote', !!v.lost);
  show('winner', !v.lost);
  const el = $('results'); el.textContent = '';
  v.rows.forEach((r, i) => {
    const row = document.createElement('div'), p = seat(r.s);
    const cell = (cls, text) => { const c = document.createElement('span'); c.className = cls; c.textContent = text; return c; };
    row.className = 'result'; row.classList.toggle('me', r.s === mySeat); row.dataset.seat = r.s;
    row.append(cell('place', v.winners.includes(r.s) ? '🍰' : String(i + 1)), faceImage(round.cast[r.s].who), cell('nm', nameOf(r.s)));
    if (p && p.won) row.append(cell('crown', `👑${p.won}`));
    row.append(cell('best', r.best < Infinity ? secs(r.best) : ''), cell('pts', String(r.points).replace('-', '−')));
    el.append(row);
  });
}
function updateOver() {
  const mine = seat(mySeat), v = round && round.over;
  if (!mine || !v) return;
  // The winner's phone adds to its own crowns, which can arrive after we've drawn the table.
  const crowns = JSON.stringify(round.who.map((s) => (seat(s) || {}).won));
  if (round.crowns !== crowns) { round.crowns = crowns; fillOver(); }
  setText('overStatus', readyLine());
  $('again').disabled = mine.ready >= nextRound();
  show('overWithout', !!impatient());
  show('invite2', link instanceof Online && here().length < SEATS.length);
  const g = $('winner').getContext('2d'), cast = v.winners.slice(0, 3);
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 220, 120);
  if (!cast.length) Object.keys(CONFIG.players).forEach((id, i) => drawPerson(g, 80 + i * 60, 114 - Math.abs(Math.sin(time * 6 + i)) * 6, { ...coupleLook(id), s: 1.4, up: true }));
  cast.forEach((s, i) => {
    const x = 110 + (i - (cast.length - 1) / 2) * 66, y = 114 - Math.abs(Math.sin(time * 6 + i)) * 8;
    drawPerson(g, x, y, { ...guestLook(round.cast[s].who, s), s: 1.4, up: true, lean: Math.sin(time * 7) * 0.05 });
  });
  if (cast.length === 1) for (const d of [-1, 1]) drawWedge(g, 110 + d * 66, 74 + Math.sin(time * 5 + d) * 5, 46, 34, 20, FRONT - STEP / 2, FRONT + STEP / 2, true);
}
function updateHud() {
  setText('score', `🍰 ${SLICES - round.eaten.size} left`);
  const say = speech(), key = JSON.stringify(say), el = $('bubble');
  if (el.dataset.key === key) return;
  const fresh = say && (say[0] !== 'word out' || !el.className.includes('word'));
  el.dataset.key = key;
  el.className = say ? say[0] : 'hidden';
  if (!say) return;
  setText('says', say[1]); setText('small', say[2]);
  $('says').style.setProperty('--long', String(Math.max(1, say[1].length / (say[0].startsWith('word') ? 6 : 12))));
  if (fresh) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
}
function drawHero() {
  const g = $('hero').getContext('2d'), eager = Math.max(0, Math.sin(time * 1.6)) ** 6;
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 230, 128);
  g.fillStyle = '#e4bb5a'; g.beginPath(); g.ellipse(152, 104, 62, 20, 0, 0, 6.3); g.fill();
  g.fillStyle = '#fdf3dc'; g.beginPath(); g.ellipse(152, 101, 61, 19, 0, 0, 6.3); g.fill();
  drawWedge(g, 134, 74, 74, 50, 32, FRONT - STEP * 0.95, FRONT - STEP * 0.05, true);
  drawPerson(g, 48, 122, { ...guestLook(guest, 'a'), s: 1.5, lean: eager * 0.16, hands: [[-13, -12], [13 + eager * 24, -12 - eager * 14]] });
}

/* ───────────────────────── Input ───────────────────────── */
// Any touch anywhere counts. It's timed by when the finger landed, not when the page got round to it.
const landed = (e) => { const t = performance.now(); return e.timeStamp > 0 && e.timeStamp <= t && t - e.timeStamp < 1000 ? e.timeStamp : t; };
stage.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input, a, .overlay')) grab(landed(e)); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'nameInput') e.target.blur();
  else if (e.key === 'Enter' && e.target.id === 'codeInput') $('joinGo').click();
  else if (e.key === ' ' && state === 'playing') { e.preventDefault(); if (!e.repeat) grab(landed(e)); }
});
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* ───────────────────────── Loop ───────────────────────── */
function resize() {
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  scale = r.width / W; H = r.height / scale;
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  paintBackdrop(); placeGuests();
  // The speech bubble fills the space above the couple's heads.
  const top = 58 * scale, bottom = (coupleY() - 84 * size()) * scale - 14;
  $('bubble').style.bottom = `${r.height - bottom}px`;
  $('bubble').style.setProperty('--room', `${Math.min(132, bottom - top)}px`);
}
// "Turn your phone upright" notice, from the phone's real orientation: the page's
// own shape is no guide, because an open keyboard makes it wider than tall.
function checkRotate() {
  const type = screen.orientation && screen.orientation.type;
  const sideways = type ? type.startsWith('landscape') : Math.abs(window.orientation || 0) === 90;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  $('rotate').classList.toggle('show', sideways && phone);
}
window.addEventListener('resize', () => { resize(); checkRotate(); });
window.addEventListener('orientationchange', () => { resize(); checkRotate(); });
document.addEventListener('visibilitychange', () => {
  // Phones cut the connection of a page in the background, so pick it up again.
  if (document.hidden || !(link instanceof Online)) return;
  link.open(); link.beat(); keepAwake();
});

let last = 0;
function frame(t) {
  requestAnimationFrame(frame);          // queued first, so one bad frame can never freeze the game
  const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
  time += dt; press = Math.max(0, press - dt * 6);
  sync();
  if (state === 'count' || state === 'playing') playRound(dt);
  if (state === 'ending') {
    endT += dt;
    if (round.over.winners.length && Math.random() < dt * 14) burst(rand(30, W - 30), rand(H * 0.1, H * 0.5), 5, pick(['heart', 'confetti', 'confetti']), [...PINKS, ...GOLDS, COLORS.b], 160);
    if (endT > 2.8) setState('over');
  }
  for (const q of particles) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; q.vy += 300 * dt; }
  particles = particles.filter((q) => q.life < q.max);
  for (const f of flying) f.life += dt;
  flying = flying.filter((f) => f.life < 1.5);
  for (const f of floats) f.life += dt;
  floats = floats.filter((f) => f.life < 1.4);
  if (state === 'menu') drawHero();
  else if (state === 'lobby') updateLobby();
  else if (state === 'over') updateOver();
  else updateHud();
  render();
}

buildMenu();
markInvite();
setMuteIcon();
resize();
checkRotate();
if (DEMO) startPractice();
else {
  // The page was reloaded in the middle of a game: go back to the same seat.
  const was = session.get('slice-room', '');
  if (was && playerName && (!invited || invited === was)) joinGame(was).then(() => { invited = ''; markInvite(); }, () => session.set('slice-room', ''));
}
requestAnimationFrame(frame);
})();
