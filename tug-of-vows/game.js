(() => {
'use strict';

/* ───────────────────────── Edit me ───────────────────────── */
const ART = '../../aisle-be-there/assets/';       // the faces are shared with Aisle Be There
const CONFIG = {
  title: 'Tug of Vows',
  couple: 'Jenny & Caleb',
  // The happy couple on the end of the rope.
  players: {
    jenny: { name: 'Jenny', role: 'bride', face: ART + 'jenny.png' },
    caleb: { name: 'Caleb', role: 'groom', face: ART + 'caleb.png' },
  },
  // Guests to pick as captain. The rest pull behind them or cheer from the lawn.
  // outfit: 'suit' or 'dress'.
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
  // The Firebase Realtime Database that connects the two phones, and the path the matches live under.
  // Its rules are in leap-of-love/database.rules.json. They must agree with TICK, LAST and CAP below.
  database: { url: 'https://leap-of-love-2f1f30-default-rtdb.asia-southeast1.firebasedatabase.app', path: 'tug' },
  seconds: 15,           // length of a round
  toWin: 26,             // how many taps ahead pulls the couple right over the line
  computer: 6.2,         // how fast the computer taps, per second
  sides: { a: "Bride's side", b: "Groom's side" },     // the two teams in a team game
  wins: ['To have and to haul!', 'You tied the knot!', 'Heave-ho-ly matrimony!', 'I do… win!'],
  losses: ['Swept off your feet!', 'Jilted at the rope!', 'Dragged down the aisle!', 'So close to happily ever after!'],
};
/* ─────────────────────────────────────────────────────────── */

const W = 392;                                    // world width in game units; height follows the screen
const TICK = 250, ROUND = CONFIG.seconds * 4;     // taps are counted in quarter-second slices
const LAST = ROUND + 40, EXTRA = ROUND + 4;       // a tied round goes to sudden death from EXTRA until LAST
const CAP = 5;                                    // most taps counted per slice (20 a second)
const HEAVE = 8, FINALE = 12;                     // slices where taps count double: a surprise one, and the end
const COUNTDOWN = 3800, QUIET = 12000;            // how long without a word before a phone counts as gone
const SIDE_MAX = 3, SEATS = ['a', 'b', 'c', 'd', 'e', 'f'];     // a team game is up to three a side
const GONE = 16;                                  // slices behind before a team plays on without someone
const TEAM = { a: '#e8839b', b: '#6aa583' }, TEAM_LIGHT = { a: '#ffd6de', b: '#d6ebd3' };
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
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const show = (id, on) => $(id).classList.toggle('hidden', !on);
const maker = (area) => ({
  get(k, d) { try { const v = area().getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { area().setItem(k, v); } catch { /* private mode */ } },
});
const store = maker(() => localStorage);
const session = maker(() => sessionStorage);      // per tab, so a reloaded page gets its seat back

let H = 700, scale = 1, dpr = 1, time = 0;
let state = 'menu';                               // menu | lobby | count | playing | ending | over
let playerName = (store.get('tug-name', '') || store.get('aisle-name', '') || store.get('leap-name', '') || store.get('tiers-name', '')).slice(0, 16);
let captain = +store.get('tug-who', -1);
if (!CONFIG.guests[captain]) captain = (Math.random() * CONFIG.guests.length) | 0;
let muted = store.get('tug-muted', store.get('aisle-muted', store.get('leap-muted', '0'))) === '1';
let myId = session.get('tug-id', '');
if (!myId) {
  myId = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`;
  session.set('tug-id', myId);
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
const DRESSES = ['#b9a6d9', '#f0c078', '#8fbcd4', '#e58c7a'];
/** How a guest is dressed. Pullers wear their team's colour. */
function guestLook(id, team) {
  const dress = (CONFIG.guests[id] || {}).outfit === 'dress';
  return {
    face: faces[id], outfit: dress ? 'dress' : 'suit', accent: team ? TEAM[team] : '#e8839b',
    color: dress ? (team ? TEAM[team] : DRESSES[id % DRESSES.length]) : SUITS[id % SUITS.length],
  };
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
  tug: (n, double) => beep((double ? 250 : 180) + (n % 4) * 18, 95, 0.09, 'triangle', 0.13),
  join: () => { beep(660, 0, 0.12, 'sine', 0.1); beep(990, 0, 0.25, 'sine', 0.1, 0.1); },
  count: () => beep(440, 0, 0.16, 'triangle', 0.14),
  go: () => { beep(880, 0, 0.35, 'triangle', 0.14); beep(1320, 0, 0.35, 'sine', 0.08); },
  heave: () => { for (let i = 0; i < 3; i++) beep(1500, 1900, 0.09, 'square', 0.035, i * 0.13); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0, 0.24, 'triangle', 0.1, i * 0.09)),
  lose: () => { beep(400, 90, 0.4, 'sawtooth', 0.07); beep(390, 0, 0.18, 'sine', 0.1, 0.3); beep(260, 0, 0.4, 'sine', 0.1, 0.46); },
};
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

/* ───────────────────────── The shared match ─────────────────────────
   Every phone reads and writes one small record, tug/<code>:
     t   when it was made
     max 3 in a team game (up to three a side); missing in a 1 v 1
     p   the seats: a (who started it) and b, or a to f in a team game. Each has id, name,
         who (captain), hb (last sign of life), ready (the round they're ready for), left,
         and in a team game, team (a or b, once they've chosen a side)
     r   the current round: n (its number) and at (when it starts, in server time). A team
         game adds a and b (the seats on each side, like "ace") and wa and wb (rounds won so far)
     k   taps: k/r<round>/<seat>/t<slice> = taps in that quarter second, or -1 if they'd dropped out
   No phone decides who won. Each works it out from the same taps, so they
   always agree, and a slow connection never costs anyone a tap.                     */
const STAMP = { '.sv': 'timestamp' };             // the server fills in its own time
let room = null, link = null, code = '';
let mySeat = 'a', side = 'a';                     // where we sit, and which side we pull for (the same thing in a 1 v 1)
let clockOff = 0, bestRtt = Infinity;             // server time minus this phone's time
const now = () => Date.now() + clockOff;
const other = () => (side === 'a' ? 'b' : 'a');
const seat = (s) => (room && room.p && room.p[s]) || null;
const isTeams = () => !!room && room.max === SIDE_MAX;
const taken = () => SEATS.filter((s) => seat(s) && !seat(s).left);
const onSide = (t) => SEATS.filter((s) => isHere(s) && seat(s).team === t);      // a phone that's gone quiet doesn't hold its place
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

/** The connection to the other phone: a live feed of the record, plus writes to it. */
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

/** The same thing for a match against the computer, all on this phone. */
class Practice {
  constructor() {
    let who; do who = (Math.random() * CONFIG.guests.length) | 0; while (who === captain);
    room = { t: Date.now(), p: { a: { id: myId, name: playerName || 'You', who: captain, hb: 0, ready: 0 }, b: { id: 'computer', name: 'Computer', who, hb: 0, ready: 1 } } };
    this.done = -1; this.owed = 0; this.pace = 1;
  }
  async patch(path, data) { merge(path, data, true); }
  async put(path, data) { merge(path, data); }
  think() {                                       // the computer's turn to tap
    room.p.b.ready = nextRound();
    if (!round || !room.r || (state !== 'playing' && state !== 'count')) return;
    if (this.round !== round.n) { this.round = round.n; this.done = -1; this.owed = 0; }
    const upto = Math.min(LAST, Math.floor((now() - room.r.at) / TICK)) - 1;
    while (this.done < upto) {
      this.done++;
      if (this.done % 4 === 0) this.pace = rand(0.75, 1.25);
      // It eases off when it's well ahead and digs in when it's behind, to keep things close.
      this.owed += CONFIG.computer * this.pace * (TICK / 1000) * (1 + clamp(shown / CONFIG.toWin, -0.5, 0.5) * 0.35);
      const n = clamp(Math.floor(this.owed), 0, CAP); this.owed -= n;
      merge(`k/r${round.n}/b/t${this.done}`, n);
    }
  }
  close() {}
}

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';           // no vowels, so a code never spells anything
const newCode = () => Array.from({ length: 4 }, () => pick([...LETTERS])).join('');
const OFFLINE = "Couldn't reach the other phone. Check your signal and try again.";
const me = () => ({ id: myId, name: playerName, who: captain, hb: STAMP, ready: 0 });
function setClock(serverTime, t0) { const rtt = Date.now() - t0; bestRtt = rtt; clockOff = serverTime - (t0 + rtt / 2); }

async function createGame(teamGame) {
  const off = teamGame ? "Team games aren't switched on yet. You can still play 1 v 1." : "Two-phone games aren't switched on yet. You can still play the computer.";
  for (let tries = 0; tries < 4; tries++) {
    const c = newCode(), t0 = Date.now();
    try {
      const made = await call('PUT', c, { t: STAMP, p: { a: me() }, ...(teamGame ? { max: SIDE_MAX } : {}) });
      setClock(made.t, t0);
      enter(c, 'a', made);
      return;
    } catch (e) {
      if (!(e instanceof Refused)) throw new Error(OFFLINE);
      // Refused: either someone is using that code, or the database rules for this aren't published.
      const there = await call('GET', c).catch((err) => { throw new Error(err instanceof Refused ? off : OFFLINE); });
      if (!there) throw new Error(off);
    }
  }
  throw new Error('Something went wrong. Please try again.');
}
async function joinGame(c) {
  const lost = "Can't find that game. Check the code and try again.";
  if (!/^[A-Z]{4}$/.test(c)) throw new Error('The code is four letters.');
  let found;
  try { found = await call('GET', c); } catch (e) { throw new Error(e instanceof Refused ? "Two-phone games aren't switched on yet." : OFFLINE); }
  if (!found || !found.p || !found.p.a) throw new Error(lost);
  const old = SEATS.find((s) => found.p[s] && found.p[s].id === myId), t0 = Date.now();
  let s = old, sat = null;
  try {
    // Coming back to a seat keeps it. Otherwise take an empty one; the database refuses any that's in use.
    if (old) sat = { ...found.p[old], ...await call('PATCH', `${c}/p/${old}`, { hb: STAMP, left: false }) };
    else {
      const free = (x) => (!found.p[x] || found.p[x].left ? 1 : 0);
      const seats = (found.max === SIDE_MAX ? SEATS : ['a', 'b']).slice(1).sort((x, y) => free(y) - free(x));
      for (s of seats) {
        sat = await call('PUT', `${c}/p/${s}`, me()).catch((e) => { if (e instanceof Refused) return null; throw e; });
        if (sat) break;
      }
    }
  } catch { throw new Error(OFFLINE); }
  if (!sat) throw new Error(found.max === SIDE_MAX ? 'That game is full.' : 'That game already has two players.');
  setClock(sat.hb, t0);
  found.p[s] = sat;
  if (s !== 'a' && (found.p.a.left || now() - found.p.a.hb > 120000)) throw new Error('That game has finished. Ask for a new code.');
  enter(c, s, found);
}
function enter(c, s, record) {
  code = c; mySeat = side = s; room = record; round = null; since = 1; oppId = ''; seen = {}; company = -1;
  const saved = session.get('tug-room', '').split('|');
  if (isTeams()) session.set('tug-room', `${c}||`);
  else if (saved[0] === c) { oppId = saved[1]; since = +saved[2] || 1; }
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
  session.set('tug-room', '');
  if (awake) { awake.release().catch(() => {}); awake = null; }
  idleScene();
  setState('menu');
  menuError(message);
}
let awake = null;
async function keepAwake() {                      // so the phone doesn't lock while you wait
  try { if (navigator.wakeLock && !document.hidden) awake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
}

/* ───────────────────────── Rounds ───────────────────────── */
let round = null;       // { n, heaveAt, mine: taps per slice, live: taps in the slice now, sent, … }
let since = 1;          // the first round against this opponent; the running score starts there
let oppId = '', asked = 0;
let seen = {};          // seat → its last sign of life, and when we noticed it
let company = -1;       // how many people were in the team game last time we looked

/** The surprise "Heave!" is at the same moment on both phones, because both get it from the code. */
function heaveSlice(n) {
  let h = n * 17 + 3;
  for (const ch of code) h = h * 31 + ch.charCodeAt(0);
  return 14 + Math.floor(hash(h % 9973) * (ROUND - FINALE - HEAVE - 18));
}
const weight = (k, heaveAt) => (k >= ROUND ? (k < EXTRA ? 0 : 1) : k >= ROUND - FINALE || (k >= heaveAt && k < heaveAt + HEAVE) ? 2 : 1);
/** The seats pulling on each side in a round. */
const lineUp = (r) => (r && r.a && r.b ? { a: [...r.a], b: [...r.b] } : { a: ['a'], b: ['b'] });
const tapsOf = (n, s) => (room && room.k && room.k[`r${n}`] && room.k[`r${n}`][s]) || {};
/**
 * Adds up both sides' taps in order. Each side pulls with the average of the players it
 * still has, so three against two is fair and nobody is let down by a flat battery.
 * pos > 0 means side a is ahead. power is each side's total, with the double taps counted twice.
 */
function judge(n, line) {
  // Counted in sixths of a tap, so that halves and thirds stay whole numbers.
  const heaveAt = heaveSlice(n), goal = CONFIG.toWin * 6, power = { a: 0, b: 0 };
  let pos = 0;
  for (let k = 0; k < LAST; k++) {
    const pull = { a: 0, b: 0 };
    for (const t of ['a', 'b']) {
      let sum = 0, here = 0;
      for (const s of line[t]) {
        const v = tapsOf(n, s)[`t${k}`];
        if (v === undefined) return { done: false, k, pos: pos / 6, power };
        if (v >= 0) { sum += v; here++; }
      }
      pull[t] = here ? sum * 6 / here : 0;
      power[t] += weight(k, heaveAt) * pull[t] / 6;
    }
    pos += weight(k, heaveAt) * (pull.a - pull.b);
    if (Math.abs(pos) >= goal || (k >= ROUND - 1 && pos)) return { done: true, k: k + 1, pos: pos / 6, power, winner: pos > 0 ? 'a' : 'b' };
  }
  return { done: true, k: LAST, pos: 0, power, winner: '' };
}
function tally() {
  const won = { a: 0, b: 0 }, r = room && room.r;
  if (isTeams()) { won.a = (r && r.wa) || 0; won.b = (r && r.wb) || 0; }     // the last rounds' line-ups are gone, so the score is kept
  for (let n = isTeams() ? Math.max(1, nextRound() - 1) : since; n < nextRound(); n++) {
    const v = judge(n, lineUp(r)); if (v.done && v.winner) won[v.winner]++;
  }
  return won;
}
function isHere(s) {
  const p = seat(s);
  return !!p && !p.left && (s === mySeat || link instanceof Practice || (!!seen[s] && Date.now() - seen[s].at < QUIET));
}
const sideName = (t) => (isTeams() ? CONFIG.sides[t] : (seat(t) || { name: '' }).name);
const oppHere = () => isHere(other());
/** The line-up for the next round of a team game, once everybody here has chosen a side and is ready. */
function teamsReady(n) {
  const here = SEATS.filter(isHere);
  if (!here.every((s) => seat(s).team && seat(s).ready >= n)) return null;
  const line = {};
  for (const t of ['a', 'b']) {
    line[t] = here.filter((s) => seat(s).team === t).slice(0, SIDE_MAX).join('');
    if (!line[t]) return null;
  }
  return line;
}

/** Works out what this phone should be doing from the shared record. Runs on every change and every frame. */
function sync() {
  if (!link || !room) return;
  if (link instanceof Practice) link.think();
  const mine = seat(mySeat), host = seat('a'), n = nextRound();
  if (!mine || (mySeat !== 'a' && mine.id !== myId)) return leaveGame('You lost your place in that game. Start a new one!');
  if (mySeat !== 'a' && host && host.left) return leaveGame(`${host.name} ended the game.`);
  for (const s of taken()) if (!seen[s] || seen[s].hb !== seat(s).hb) seen[s] = { hb: seat(s).hb, at: Date.now() };
  let start = null;
  if (isTeams()) {
    side = (state === 'count' || state === 'playing' || state === 'ending' || state === 'over') && round ? round.side : mine.team || 'a';
    const count = taken().length;
    if (company >= 0 && count > company) sfx.join();
    company = count;
    // Two people can take the last place on a side at once. The later seat gives it back.
    if (mine.team && onSide(mine.team).indexOf(mySeat) >= SIDE_MAX) chooseSide(null);
    const line = mySeat === 'a' && teamsReady(n), won = line && tally();
    if (line) start = { ...line, wa: won.a, wb: won.b };
  } else {
    const opp = seat(other());
    if (opp && !opp.left && opp.id !== oppId) {     // somebody new sat down
      if (oppId) { since = n; round = null; }
      oppId = opp.id; session.set('tug-room', `${code}|${oppId}|${since}`);
      if (state !== 'menu') { sfx.join(); toLobby(); }
    }
    if ((!opp || opp.left) && state !== 'lobby') { round = null; toLobby(); }
    if (mySeat === 'a' && opp && oppHere() && mine.ready >= n && opp.ready >= n) start = {};
  }
  // The phone that started the match starts each round, once everyone is ready.
  if (start && Date.now() - asked > 2500) {
    asked = Date.now();
    link.put('r', { n, at: Math.round(now() + COUNTDOWN), ...start }).catch(() => { /* asks again shortly */ });
  }
  const r = room.r, line = lineUp(r);
  if (r && (!round || r.n > round.n) && mine.ready >= r.n && [...line.a, ...line.b].includes(mySeat) && now() < r.at + LAST * TICK && !judge(r.n, line).done) beginRound(r, line);
}
/** Joins one side of a team game, or neither. */
function chooseSide(team) {
  const mine = seat(mySeat);
  if (!mine || mine.team === team || (team && onSide(team).length >= SIDE_MAX)) return;
  initAudio(); sfx.tap();
  if (team) mine.team = team; else delete mine.team;
  mine.ready = 0;
  const send = () => {
    const at = seat(mySeat);
    if (link && at && (at.team || null) === team) link.patch(`p/${mySeat}`, { team, ready: at.ready, hb: STAMP }).catch(() => setTimeout(send, 800));
  };
  send();
}
function getReady() {
  const n = nextRound();
  initAudio(); sfx.tap();
  merge(`p/${mySeat}/ready`, n);
  const send = () => link && nextRound() === n && link.patch(`p/${mySeat}`, { ready: n, hb: STAMP }).catch(() => setTimeout(send, 800));
  if (link instanceof Online) send();
  sync();
}
function beginRound(r, line) {
  if (isTeams()) side = line.a.includes(mySeat) ? 'a' : 'b';
  round = { n: r.n, line, side, at: r.at, heaveAt: heaveSlice(r.n), mine: { ...tapsOf(r.n, mySeat) }, live: 0, total: 0, unsent: {}, filled: {}, busy: false, over: null, said: {}, beat: 4 };
  round.next = Object.keys(round.mine).length;
  for (const v of Object.values(round.mine)) round.total += Math.max(0, v);
  shown = 0; endT = 0; particles = []; oppPull = myPull = 0;
  castTeams();
  setState('count');
}
/** Files away the slices that have finished, and sends them. */
function closeSlices() {
  const upto = Math.min(LAST, Math.floor((now() - round.at) / TICK));
  while (round.next < upto) {
    const n = Math.min(CAP, round.live); round.live = 0;
    round.mine[`t${round.next}`] = round.unsent[`t${round.next}`] = n;
    round.next++;
  }
  sendTaps();
}
async function sendTaps() {
  const rd = round, batch = rd.unsent;
  if (rd.busy || !Object.keys(batch).length) return;
  rd.busy = true; rd.unsent = {};
  const wait = () => new Promise((ok) => setTimeout(ok, 250));
  try { await link.patch(`k/r${rd.n}/${mySeat}`, batch); }
  catch (e) {
    await wait();
    if (e instanceof Refused) {
      // We were away so long that some of these were filled in without us. Send the rest.
      const had = tapsOf(rd.n, mySeat), left = Object.entries(batch).filter(([k]) => had[k] === undefined);
      if (left.length < Object.keys(batch).length) rd.unsent = { ...Object.fromEntries(left), ...rd.unsent };
    } else rd.unsent = { ...batch, ...rd.unsent };
  }
  rd.busy = false;
}
function tug() {
  if (state !== 'playing' || !round || round.over || now() < round.at || now() >= round.at + LAST * TICK) return;
  closeSlices();
  if (round.live < CAP) { round.live++; round.total++; }
  const double = weight(round.next, round.heaveAt) === 2;
  myPull = 1; press = 1;
  sfx.tug(round.total, double); buzz(8);
  const y = spot(side, 0).y;
  if (Math.random() < 0.5) burst(W / 2 + rand(-34, 34), y, double ? 3 : 1, double ? 'heart' : 'dust', double ? GOLDS : DUST, 90);
}
/** In a team game, marks anyone who has dropped out as gone, so that the others can play on. */
function fillGaps() {
  if (!isTeams() || link instanceof Practice) return;
  const at = Math.floor((now() - round.at) / TICK), all = [...round.line.a, ...round.line.b];
  // Everyone keeps watch in case the phone that started the match is the one that's gone, but they take turns.
  const patience = GONE + all.indexOf(mySeat) * 5;
  for (const s of all) {
    if (s === mySeat || (round.filled[s] && Date.now() - round.filled[s] < 1500)) continue;
    const had = tapsOf(round.n, s), gaps = {};
    let k = 0;
    while (had[`t${k}`] !== undefined) k++;
    const p = seat(s);
    if (at - k < (p && !p.left ? patience : 3)) continue;
    for (; k < Math.min(at - 2, LAST); k++) if (had[`t${k}`] === undefined) gaps[`t${k}`] = -1;
    if (!Object.keys(gaps).length) continue;
    round.filled[s] = Date.now();
    link.patch(`k/r${round.n}/${s}`, gaps).catch(() => { /* they're back, or someone else did it */ });
  }
}
/** How far the couple have moved towards us, guessing the last moment the other phones haven't sent yet. */
function estimate() {
  const part = clamp((now() - round.at) / TICK - round.next, 0, 1), players = {};
  round.behind = 0;
  for (const s of [...round.line.a, ...round.line.b]) {
    const list = s === mySeat ? round.mine : tapsOf(round.n, s);
    let known = 0, sum = 0, n = 0;
    while (known < round.next && list[`t${known}`] !== undefined) known++;
    for (let j = known - 1; j >= 0 && n < 6; j--, n++) sum += list[`t${j}`];
    const late = round.next - known;
    if (late > round.behind) round.behind = late;
    players[s] = { list, known, rate: late > 12 ? 0 : n ? Math.max(0, sum / n) : 1.4 };
  }
  const pull = (t, k) => {
    let sum = 0, here = 0;
    for (const s of round.line[t]) {
      const p = players[s], v = k < p.known ? p.list[`t${k}`] : s === mySeat ? Math.min(CAP, round.live) : p.rate * (k === round.next ? part : 1);
      if (v >= 0) { sum += v; here++; }
    }
    return here ? sum / here : 0;
  };
  const them = side === 'a' ? 'b' : 'a', rate = (t) => round.line[t].reduce((sum, s) => sum + players[s].rate, 0) / round.line[t].length;
  round.oppRate = rate(them); round.ourRate = rate(side);
  let pos = 0;
  for (let k = 0; k <= Math.min(round.next, LAST - 1); k++) pos += weight(k, round.heaveAt) * (pull(side, k) - pull(them, k));
  return clamp(pos, -CONFIG.toWin * 0.96, CONFIG.toWin * 0.96);
}
function playRound(dt) {
  const t = now() - round.at;
  if (t < 0) {
    const left = Math.ceil(-t / 1000);
    if (left < round.beat && left <= 3) { round.beat = left; showBanner(String(left)); sfx.count(); }
    return;
  }
  if (state === 'count') { setState('playing'); if (t < 1500) { showBanner('Pull!'); sfx.go(); buzz(60); } }
  if (DEMO && !QS.has('nobot') && Math.random() < dt * 7) tug();
  closeSlices();
  fillGaps();
  const say = (key, when, text) => {
    if (round.said[key] || round.next < when) return;
    round.said[key] = true;
    if (round.next < when + 6) { showBanner(text); sfx.heave(); buzz(80); cheer = 1.4; }
  };
  say('heave', round.heaveAt, 'Heave! ×2');
  say('finale', ROUND - FINALE, 'Last pull! ×2');
  // Only taps that have reached the database count, our own included, so every phone
  // sees the same round end the same way.
  const v = judge(round.n, round.line);
  if (v.done) return endRound(v);
  if (v.k >= ROUND) say('extra', ROUND, 'Sudden death!');
  shown += (estimate() - shown) * Math.min(1, dt * 9);
  myPull = Math.max(0, myPull - dt * 7);
  oppPull = Math.max(0, oppPull - dt * 7);
  if (Math.random() < dt * 4 * round.oppRate) oppPull = 1;
  if (round.line[side].length > 1 && Math.random() < dt * 3 * round.ourRate) myPull = 1;
  if (t > (LAST + 28) * TICK || (!isTeams() && round.behind > 48 && !oppHere())) endRound(null);
}
function endRound(v) {
  round.over = v || { lost: true }; endT = 0;
  if (!v) { setState('over'); return; }
  const won = v.winner === side;
  if (v.winner) { showBanner(won ? 'You win!' : `${sideName(other())} wins!`); (won ? sfx.win : sfx.lose)(); } else showBanner("It's a tie!");
  buzz(won ? [60, 60, 120] : 200); cheer = 3;
  setState('ending');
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
function flowers(g, x, y, list) {
  for (const [fx, fy, c, r] of list) {
    g.fillStyle = c; dot(g, x + fx, y + fy, r);
    g.fillStyle = '#f6d77a'; dot(g, x + fx, y + fy, r * 0.3);
  }
}
function drawProp(g, kind, x, y, seed) {
  // x = centre, y = just below its feet
  shadow(g, x, y - 7, 20);
  if (kind === 'urn') {               // flowers on a pedestal
    g.fillStyle = '#fff'; rr(g, x - 9, y - 26, 18, 19, 3); g.fill();
    g.fillStyle = '#ece3e6'; rr(g, x - 12, y - 11, 24, 5, 2); g.fill(); rr(g, x - 11, y - 29, 22, 5, 2); g.fill();
    g.fillStyle = '#86ad84'; g.beginPath(); g.ellipse(x - 17, y - 36, 8, 4, 0.6, 0, 6.3); g.ellipse(x + 17, y - 36, 8, 4, -0.6, 0, 6.3); g.fill();
    const alt = hash(seed) < 0.5;
    g.fillStyle = alt ? '#ffd6de' : '#fff'; dot(g, x - 4, y - 32, 7); dot(g, x + 9, y - 33, 6.5);
    flowers(g, x, y, [[-10, -40, alt ? '#f8b4c4' : '#e8839b', 8], [9, -42, alt ? '#e8839b' : '#f8b4c4', 7.5], [0, -49, '#fff', 7], [2, -37, alt ? '#fff' : '#ffd6de', 6]]);
  } else {                            // a ceremony chair with a bow
    g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 11, y - 8); g.lineTo(x - 11, y - 40); g.quadraticCurveTo(x, y - 47, x + 11, y - 40); g.lineTo(x + 11, y - 8); g.stroke();
    g.lineWidth = 2; g.beginPath();
    for (const dx of [-4, 4]) { g.moveTo(x + dx, y - 42); g.lineTo(x + dx, y - 22); }
    g.stroke();
    g.fillStyle = '#fff'; rr(g, x - 14, y - 24, 28, 7, 3); g.fill();
    g.fillStyle = '#f1e6e9'; rr(g, x - 14, y - 19, 28, 3, 1.5); g.fill();
    g.fillStyle = '#f8b4c4'; g.beginPath(); g.ellipse(x - 5, y - 44, 5.5, 3.6, -0.5, 0, 6.3); g.ellipse(x + 5, y - 44, 5.5, 3.6, 0.5, 0, 6.3); g.fill();
    g.fillStyle = '#e8839b'; dot(g, x, y - 44, 2.4);
  }
}

/* ───────────────────────── The scene ───────────────────────── */
const PINKS = ['#f8b4c4', '#e8839b', '#ffd6de', '#fff'], GOLDS = ['#f6d77a', '#fff', '#e9b949'], DUST = ['#e6d2bd', '#f3e5d6', '#dcc6b0'];
let shown = 0;                    // how many taps ahead we look: + pulls the couple down towards us
let myPull = 0, oppPull = 0, press = 0, cheer = 0, endT = 0, particles = [];
let teams = { a: [], b: [] }, tags = { a: [], b: [] }, crowd = [];     // guests on each side, front first, and their name tags

function castTeams() {
  // Every phone picks the same helpers, because they all shuffle from the same code and captains.
  const line = round ? round.line : { a: ['a'], b: ['b'] }, ids = CONFIG.guests.map((_, i) => i), a = seat('a'), b = seat('b');
  let seed = a && b ? a.who * 31 + b.who * 7 + (code ? code.charCodeAt(0) + code.charCodeAt(3) * 3 : 0) : 5;
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(hash(++seed) * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  for (const t of ['a', 'b']) {
    // You're always at the front of your own team.
    const seats = [...line[t]].sort((x, y) => (y === mySeat) - (x === mySeat));
    teams[t] = seats.map((s) => (seat(s) ? seat(s).who : t === 'a' ? captain : ids.find((i) => i !== captain)));
    tags[t] = seats.map((s) => (s === mySeat ? 'You' : (seat(s) || { name: '' }).name));
  }
  const rest = ids.filter((i) => !teams.a.includes(i) && !teams.b.includes(i));
  // In a team game everyone on the rope is a real player. Otherwise two helpers fill out each side.
  if (!isTeams()) { teams.a.push(rest.pop(), rest.pop()); teams.b.push(rest.pop(), rest.pop()); }
  crowd = rest.slice(0, 8).map((id, i) => ({ id, x: (i % 2 ? W - 36 : 36) + (hash(i * 3) - 0.5) * 22, row: i >> 1, phase: hash(i) * 6.28 }));
}
function idleScene() { shown = 0; mySeat = side = 'a'; particles = []; round = null; castTeams(); }

const size = () => clamp(H / 760, 0.82, 1.18);
const midY = () => H * 0.47, travel = () => H * 0.125;
const coupleY = () => midY() + (shown / CONFIG.toWin) * travel() * (state === 'ending' || state === 'over' ? 1.12 : 1);
/** Where the i-th puller of a seat stands. The captain, 0, is always the one nearest the bottom of their team. */
function spot(s, i) {
  const mine = s === side, u = H / 848, p = shown / CONFIG.toWin * travel(), ahead = mine ? p > 0 : p < 0;
  // The side that's winning digs in and hauls the rope past; the side that's losing gets dragged.
  const slide = p * (ahead ? 0.22 : 0.8), kick = (mine ? myPull : -oppPull) * 5;
  const base = mine ? midY() + (258 - i * 44) * u : midY() - (128 + i * 44) * u;
  return { x: W / 2 + (i % 2 ? 25 : -25), y: base + slide + kick * (1 - i * 0.2) };
}
function burst(x, y, n, kind, colors, speed = 170) {
  for (let i = 0; i < n && particles.length < 160; i++) {
    particles.push({
      x, y, vx: rand(-1, 1) * speed, vy: rand(-1.3, -0.1) * speed, life: 0, max: rand(0.4, 1.0) * (kind === 'dust' ? 0.6 : 1.4),
      kind, color: pick(colors), size: rand(4, 8), rot: rand(0, 6.28), vr: rand(-6, 6),
    });
  }
}

// The lawn, the aisle and the flowers never move, so they're drawn once.
const backdrop = document.createElement('canvas');
function paintBackdrop() {
  backdrop.width = canvas.width; backdrop.height = canvas.height;
  const g = backdrop.getContext('2d'), L = W / 2 - 84, R = W / 2 + 84;
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  for (let i = 0; i * 56 < H; i++) {
    g.fillStyle = i & 1 ? '#c1e0b4' : '#cce8c0'; g.fillRect(0, i * 56, W, 57);
    for (let c = 0; c < 7; c++) {
      const h = hash(i * 31 + c * 7), x = c * 56 + 10 + hash(i * 17 + c) * 36, y = i * 56 + 12 + hash(i * 5 + c * 3) * 34;
      if (h < 0.35) {
        g.strokeStyle = 'rgba(40,80,50,.16)'; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath();
        g.moveTo(x - 4, y); g.lineTo(x - 5.5, y - 5); g.moveTo(x, y); g.lineTo(x, y - 7); g.moveTo(x + 4, y); g.lineTo(x + 5.5, y - 5); g.stroke();
      } else if (h < 0.55) {
        for (let k = 0; k < 4; k++) { g.fillStyle = h < 0.45 ? '#fff' : '#f8b4c4'; dot(g, x + Math.cos(k * 1.57) * 2.6, y + Math.sin(k * 1.57) * 2.6, 2); }
        g.fillStyle = '#f6d77a'; dot(g, x, y, 1.5);
      }
    }
  }
  g.fillStyle = 'rgba(60,40,60,.1)'; g.fillRect(L - 5, 0, R - L + 10, H);
  g.fillStyle = '#fdf1e8'; g.fillRect(L, 0, R - L, H);
  g.fillStyle = '#f7e5d9';
  for (let y = 0; y * 28 < H; y++) for (let x = 0; x < 6; x++) if ((x + y) & 1) g.fillRect(L + x * 28, y * 28, 28, 28);
  g.fillStyle = '#e9c46a'; g.fillRect(L + 4, 0, 2.5, H); g.fillRect(R - 6.5, 0, 2.5, H);
  for (let y = 26; y < H; y += 74) for (const x of [L - 1, R + 1]) flowers(g, x, y, [[-5, 0, '#f8b4c4', 5.5], [5, 1, '#fff', 5], [0, -6, '#e8839b', 5]]);
}
/** The garland across the aisle that the couple have to be pulled over. */
function drawLine(g, y, team, close) {
  const L = W / 2 - 80, glow = close ? 0.35 + 0.25 * Math.sin(time * 14) : 0;
  if (glow) { g.fillStyle = `rgba(246,200,90,${glow})`; g.fillRect(L - 4, y - 13, 168, 26); }
  g.fillStyle = TEAM_LIGHT[team]; g.fillRect(L - 4, y - 5, 168, 10);
  for (let k = 0; k <= 8; k++) {
    g.fillStyle = k % 2 ? '#fff' : TEAM[team]; dot(g, L + k * 20, y, k % 2 ? 5 : 6);
    g.fillStyle = '#f6d77a'; dot(g, L + k * 20, y, 1.8);
  }
}
function drawRope(g, y0, y1, team) {
  const x = W / 2, sway = Math.sin(time * 9) * (state === 'playing' ? 1.2 : 0.4);
  const path = () => { g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + sway * 2, (y0 + y1) / 2, x, y1); };
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(60,40,60,.14)'; g.lineWidth = 8; g.save(); g.translate(5, 6); path(); g.stroke(); g.restore();
  g.strokeStyle = TEAM[team]; g.lineWidth = 8; path(); g.stroke();
  g.strokeStyle = '#fff'; g.globalAlpha = 0.75; g.lineWidth = 3; g.setLineDash([5, 10]); g.lineDashOffset = -coupleY(); path(); g.stroke();
  g.setLineDash([]); g.globalAlpha = 1;
}
function drawTeam(g, s) {
  const sz = size() * 1.04, pull = s === side ? myPull : oppPull, winner = (state === 'ending' || state === 'over') && round && round.over.winner;
  const won = winner === s, lost = !!winner && !won;
  const list = teams[s].map((_, i) => ({ i, ...spot(s, i) })).reverse();      // furthest first
  for (const m of list) {
    const inward = m.x < W / 2 ? 1 : -1, dx = (W / 2 - m.x) / sz, look = guestLook(teams[s][m.i], s);
    let y = m.y, rot = 0, up = false, hands = [[dx - inward * 2, -17], [dx + inward * 1, -24]];
    let lean = inward * 0.06 + (state === 'playing' ? Math.sin(time * 11 + m.i) * 0.03 : Math.sin(time * 2 + m.i) * 0.02);
    if (inward < 0) hands.reverse();
    if (won) { y -= Math.abs(Math.sin(endT * 8 + m.i)) * 13; up = true; hands = null; lean = 0; }
    if (lost) { rot = clamp(endT * 5 - m.i * 0.4, 0, 1) * 1.35 * -inward; hands = null; up = true; }
    shadow(g, m.x, m.y, 15 * sz);
    drawPerson(g, m.x, y, { ...look, s: sz, squash: hands ? pull * 0.55 : 0, lean, rot, up, hands });
  }
}
function drawCouple(g) {
  const y = coupleY(), sz = size() * 1.04, speed = state === 'playing' ? 1 : 0, finished = state === 'ending' || state === 'over';
  const wob = Math.sin(time * 10) * 0.07 * speed + clamp((myPull - oppPull) * 0.04, -0.05, 0.05);
  Object.keys(CONFIG.players).slice(0, 2).forEach((id, i) => {
    const x = W / 2 + (i ? 23 : -23), hop = finished ? Math.abs(Math.sin(time * 7 + i)) * 9 : 0;
    shadow(g, x, y, 15 * sz);
    drawPerson(g, x, y - hop, { ...coupleLook(id), s: sz, lean: wob * (i ? 1 : -1) + Math.sin(time * 2 + i) * 0.02, up: finished || Math.abs(shown) > CONFIG.toWin * 0.6 });
  });
  // the bow that ties them to the rope
  const by = y - 17 * sz, x = W / 2;
  g.fillStyle = '#e9b949'; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
  for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, by); g.quadraticCurveTo(x + d * 12, by - 13, x + d * 17, by - 3); g.quadraticCurveTo(x + d * 14, by + 9, x, by); g.fill(); g.stroke(); }
  heartPath(g, x, by, 6); g.fillStyle = '#e8839b'; g.fill(); g.stroke();
}
/** A name tag. towards is -1 to hang it out to the left, 1 to the right, and 0 to centre it. */
function drawTag(g, text, x, y, team, towards = 0) {
  g.font = '800 13px ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.max(44, g.measureText(text).width + 20);
  if (towards) x += towards * (w / 2 - 20);
  x = clamp(x, w / 2 + 6, W - w / 2 - 6);
  g.fillStyle = TEAM[team]; rr(g, x - w / 2, y - 11, w, 22, 11); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.fillText(text, x, y + 0.5);
}
function drawPullButton(g) {
  const t = round ? now() - round.at : -1, live = state === 'playing' && t < ROUND * TICK + 8000;
  const double = live && round && weight(round.next, round.heaveAt) === 2, u = clamp(H / 848, 0.8, 1.1);
  const x = W / 2, y = H - 56 * u + press * 4, w = 246, h = 62 * u, pulse = double ? 1 + Math.sin(time * 18) * 0.025 : 1;
  g.save(); g.translate(x, y); g.scale(pulse, pulse); g.globalAlpha = live ? 1 : 0.6;
  g.fillStyle = double ? '#b98722' : '#c9647d'; rr(g, -w / 2, -h / 2 + 7 - press * 4, w, h, h / 2); g.fill();
  g.fillStyle = double ? '#e9b949' : '#e8839b'; rr(g, -w / 2, -h / 2, w, h, h / 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.25)'; rr(g, -w / 2 + 14, -h / 2 + 6, w - 28, h * 0.28, h * 0.14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${28 * u}px ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(double ? 'HEAVE! ×2' : live ? 'TAP TAP TAP!' : 'Get ready…', 0, 2);
  g.restore();
}
function render() {
  const g = ctx, opp = other();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(backdrop, 0, 0);
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  const off = shown / CONFIG.toWin;
  drawLine(g, midY() - travel(), opp, off < -0.55 && state === 'playing');
  drawLine(g, midY() + travel(), side, off > 0.55 && state === 'playing');

  for (const m of crowd) {
    const y = H * (0.24 + m.row * 0.155) + 20, wild = cheer > 0 ? 1 : state === 'playing' ? 0.45 : 0.12, beat = Math.abs(Math.sin(time * 7 + m.phase));
    if (m.row < 3) drawProp(g, m.row % 2 ? 'chair' : 'urn', m.x < W / 2 ? 78 : W - 78, y + 48, m.row + (m.x < W / 2 ? 0 : 9));
    shadow(g, m.x, y, 13);
    drawPerson(g, m.x, y - beat * 11 * wild, { ...guestLook(m.id), s: size() * 0.9, up: wild > 0.3 && beat > 0.35, lean: Math.sin(time * 1.4 + m.phase) * 0.04 });
  }
  const bow = coupleY() - 17 * size();
  drawTeam(g, opp);
  drawRope(g, spot(opp, teams[opp].length - 1).y - 40, bow, opp);
  drawRope(g, bow, spot(side, 0).y + 6, side);
  drawCouple(g);
  drawTeam(g, side);
  for (const q of particles) {
    g.globalAlpha = 1 - q.life / q.max; g.fillStyle = q.color;
    if (q.kind === 'heart') { heartPath(g, q.x, q.y, q.size); g.fill(); }
    else if (q.kind === 'confetti') { g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillRect(-q.size / 2, -q.size / 4, q.size, q.size / 2); g.restore(); }
    else dot(g, q.x, q.y, q.size * 0.6);
  }
  g.globalAlpha = 1;
  if (state === 'count' || state === 'playing' || state === 'ending') {
    for (const t of [opp, side]) tags[t].forEach((name, i) => {
      const at = spot(t, i);
      drawTag(g, name, at.x, at.y + (isTeams() ? 6 : 13), t, isTeams() ? Math.sign(at.x - W / 2) : 0);
    });
    if (state !== 'ending') drawPullButton(g);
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
  for (const el of document.querySelectorAll('.side')) el.querySelector('.who').textContent = CONFIG.sides[el.dataset.side];
  CONFIG.guests.forEach((gst, i) => {
    const b = document.createElement('button'), img = document.createElement('img');
    b.className = 'face'; b.setAttribute('aria-label', `Guest ${i + 1}`);
    img.src = gst.face; img.alt = ''; b.append(img);
    b.addEventListener('click', () => { captain = i; store.set('tug-who', i); markFace(); castTeams(); initAudio(); sfx.tap(); });
    $('faces').append(b);
  });
  markFace();
  const input = $('nameInput');
  input.value = playerName;
  input.addEventListener('input', () => { playerName = input.value.trim().slice(0, 16); store.set('tug-name', playerName); });
}
function markFace() { [...$('faces').children].forEach((b, i) => { b.classList.toggle('sel', i === captain); b.setAttribute('aria-pressed', i === captain); }); }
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
  $('create').textContent = invited ? `Join game ${invited}` : '1 v 1';
  show('createTeam', !invited);
  $('openJoin').textContent = invited ? 'Start my own game' : 'Join with a code';
}
const joinLink = () => `${location.origin}${location.pathname}?join=${code}`;
function startPractice() {
  code = ''; mySeat = side = 'a'; since = 1; round = null; oppId = 'computer'; clockOff = 0;
  link = new Practice();
  getReady();
}
$('create').addEventListener('click', () => {
  initAudio();
  if (needName()) return;
  menuError('');
  if (invited) working($('create'), 'Joining…', () => joinGame(invited), menuError).then(() => { invited = ''; markInvite(); });
  else working($('create'), 'Setting up…', () => createGame(false), menuError);
});
$('createTeam').addEventListener('click', () => {
  initAudio();
  if (needName()) return;
  menuError('');
  working($('createTeam'), 'Setting up…', () => createGame(true), menuError);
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
for (const b of document.querySelectorAll('.side button')) b.addEventListener('click', () => chooseSide(b.closest('.side').dataset.side));
$('swap').addEventListener('click', () => { if (isTeams()) { round = null; toLobby(); } });
$('overLeave').addEventListener('click', () => leaveGame());
$('mute').addEventListener('click', () => { muted = !muted; store.set('tug-muted', muted ? '1' : '0'); setMuteIcon(); });

function toLobby() {
  $('lobby').classList.toggle('teams', isTeams());
  setState('lobby');
  $('code').textContent = code;
  window.drawQR($('qr'), joinLink(), '#5b3a4a');
}
const setText = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
/** What the other player is up to, for the lobby and rematch screens. */
function readyLine() {
  if (isTeams()) return teamLine();
  const opp = seat(other()), mine = seat(mySeat), n = nextRound();
  if (!opp || !mine) return '';
  if (!oppHere()) return `${opp.name}'s phone has gone quiet…`;
  if (mine.ready >= n) return opp.ready >= n ? 'Here we go!' : `Waiting for ${opp.name}…`;
  return opp.ready >= n ? `${opp.name} is ready!` : '';
}
function teamLine() {
  const n = nextRound(), mine = seat(mySeat), others = SEATS.filter((s) => s !== mySeat && isHere(s));
  const names = (list) => (list.length > 2 ? `${list.length} players` : list.map((s) => seat(s).name).join(' and '));
  if (!mine) return '';
  // Joined, or came back, while the others are still pulling.
  const r = room.r, busyRound = r && now() < r.at + ROUND * TICK && !judge(r.n, lineUp(r)).done;
  if (busyRound && state === 'lobby') return "They're pulling now. You're in the next round!";
  if (!mine.team) return 'Choose your side!';
  for (const t of ['a', 'b']) if (!onSide(t).length) return `Waiting for someone on the ${CONFIG.sides[t].toLowerCase()}…`;
  const undecided = others.filter((s) => !seat(s).team), slow = others.filter((s) => !(seat(s).ready >= n));
  if (undecided.length) return `Waiting for ${names(undecided)} to choose a side…`;
  if (mine.ready >= n) return slow.length ? `Waiting for ${names(slow)}…` : 'Here we go!';
  return others.length && !slow.length ? 'Everyone else is ready!' : '';
}
function updateTeams() {
  const mine = seat(mySeat), n = nextRound();
  if (!mine) return;
  show('versus', false); show('teams', true); show('ready', true);
  show('invite', SEATS.filter(isHere).length < SEATS.length);
  setText('lobbyTitle', mine.team ? 'Ready to pull?' : 'Choose your side');
  setText('lobbyStatus', teamLine());
  $('ready').disabled = !mine.team || mine.ready >= n;
  for (const el of document.querySelectorAll('.side')) {
    const t = el.dataset.side, seats = onSide(t), quiet = taken().filter((s) => seat(s).team === t && !isHere(s)), slots = el.querySelector('.slots'), button = el.querySelector('button');
    // Only rebuilt when something changes, so that taps on the page always land.
    const key = JSON.stringify([[...seats, ...quiet].map((s) => [s, seat(s).name, seat(s).who, seat(s).ready >= n, isHere(s)]), mine.team]);
    if (el.dataset.key === key) continue;
    el.dataset.key = key;
    slots.textContent = '';
    for (let i = 0; i < SIDE_MAX; i++) {
      const at = [...seats, ...quiet][i], p = at && seat(at), row = document.createElement('div'), name = document.createElement('span');
      row.className = 'slot';
      if (p) {
        const img = document.createElement('img');
        img.src = (CONFIG.guests[p.who] || CONFIG.guests[0]).face; img.alt = '';
        row.classList.toggle('ready', p.ready >= n); row.classList.toggle('quiet', !isHere(at));
        name.textContent = at === mySeat ? 'You' : p.name;
        row.append(img, name);
      } else { row.classList.add('empty'); name.textContent = 'Free'; row.append(name); }
      slots.append(row);
    }
    button.disabled = mine.team === t || seats.length >= SIDE_MAX;
    button.textContent = mine.team === t ? 'Your side' : seats.length >= SIDE_MAX ? 'Full' : mine.team ? 'Swap here' : 'Join';
  }
}
function updateLobby() {
  if (isTeams()) return updateTeams();
  show('teams', false);
  const opp = seat(other()), here = !!opp && !opp.left, n = nextRound(), mine = seat(mySeat);
  show('invite', !here); show('versus', here); show('ready', here);
  setText('lobbyTitle', here ? 'Ready to pull?' : 'Scan to join');
  setText('lobbyStatus', here ? readyLine() : 'Waiting for player two…');
  if (!here || !mine) return;
  $('ready').disabled = mine.ready >= n;
  for (const [id, s] of [['cardMe', side], ['cardOpp', other()]]) {
    const el = $(id), p = seat(s), ok = p.ready >= n, g = el.querySelector('canvas').getContext('2d');
    el.classList.toggle('ready', ok);
    el.querySelector('.nm').textContent = p.name; el.querySelector('.st').textContent = ok ? 'Ready!' : s === side ? 'You' : 'Getting ready';
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 212, 236);
    drawPerson(g, 53, 110 - (ok ? Math.abs(Math.sin(time * 5)) * 8 : 0), { ...guestLook(p.who, s), s: 1.42, up: ok });
  }
}
function fillOver() {
  const v = round.over, won = v.winner === side, lines = won ? CONFIG.wins : CONFIG.losses;
  $('overMsg').textContent = v.lost ? 'The rope went slack!' : !v.winner ? 'A perfect tie!' : lines[round.n % lines.length];
}
function updateOver() {
  const mine = seat(mySeat), won = tally(), n = nextRound(), opp = other();
  if (!mine || !round || (!isTeams() && !seat(opp))) return;
  const count = (s) => { let sum = 0; for (let k = 0; k < round.over.k; k++) sum += Math.max(0, tapsOf(round.n, s)[`t${k}`] || 0); return sum; };
  setText('overNames', isTeams() ? `${CONFIG.sides[side]} vs ${CONFIG.sides[opp].toLowerCase()}` : `You vs ${seat(opp).name}`);
  setText('overTally', `${won[side]} – ${won[opp]}`);
  let detail = "We lost touch with the other phone, so that round doesn't count.";
  if (!round.over.lost && isTeams()) {
    const best = [...round.line.a, ...round.line.b].map((s) => ({ s, taps: count(s) })).sort((x, y) => y.taps - x.taps)[0], power = round.over.power;
    detail = `Pulling power: your side ${power[side].toFixed(1)}, theirs ${power[opp].toFixed(1)}`;
    if (best.taps && seat(best.s)) detail += `\n⚡ Fastest: ${best.s === mySeat ? 'you' : seat(best.s).name}, ${best.taps} taps`;
  } else if (!round.over.lost) detail = `Pulling power: you ${round.over.power[side]}, ${seat(opp).name} ${round.over.power[opp]}`;
  setText('overDetail', detail);
  show('swap', isTeams());
  setText('overStatus', readyLine());
  $('again').disabled = mine.ready >= n;
  const g = $('winner').getContext('2d'), w = round.over.winner, beat = Math.sin(time * 7);
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 220, 130);
  const cast = w ? teams[w] : [teams.a[0], teams.b[0]];
  cast.map((id, i) => ({ id, i })).reverse().forEach(({ id, i }) => {
    const x = cast.length === 2 ? [70, 150][i] : [110, 48, 172][i];
    drawPerson(g, x, 122 - Math.abs(Math.sin(time * 6 + i)) * 8, { ...guestLook(id, w || (i ? 'b' : 'a')), s: w && i ? 1.2 : 1.5, up: true, lean: beat * 0.05 });
  });
}
function updateHud() {
  const t = clamp((now() - round.at) / 1000, 0, CONFIG.seconds), left = Math.ceil(CONFIG.seconds - t), won = tally();
  setText('score', `${won[side]} – ${won[other()]}`);
  setText('timer', round.next >= ROUND && state === 'playing' ? '…' : String(left));
  $('timer').classList.toggle('hurry', state === 'playing' && left <= FINALE / 4);
}
function drawHero() {
  const g = $('hero').getContext('2d'), pull = Math.sin(time * 4) * 5;
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 230, 128);
  g.lineCap = 'round'; g.strokeStyle = TEAM.a; g.lineWidth = 7; g.beginPath(); g.moveTo(24 + pull, 90); g.lineTo(150 + pull, 90); g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.setLineDash([4, 9]); g.beginPath(); g.moveTo(24 + pull, 90); g.lineTo(150 + pull, 90); g.stroke(); g.setLineDash([]);
  drawPerson(g, 142 + pull, 120, { ...coupleLook('caleb'), s: 1.35, lean: 0.05 });
  drawPerson(g, 188 + pull, 120, { ...coupleLook('jenny'), s: 1.35, lean: 0.05 });
  drawPerson(g, 52 + pull * 0.6, 120, { ...guestLook(captain, 'a'), s: 1.5, lean: -0.14 + pull * 0.008, hands: [[12, -17], [22, -20]] });
}

/* ───────────────────────── Input ───────────────────────── */
// Any touch anywhere counts, so two thumbs are twice as quick.
stage.addEventListener('pointerdown', (e) => { if (!e.target.closest('button, input, a, .overlay')) tug(); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'nameInput') e.target.blur();
  else if (e.key === 'Enter' && e.target.id === 'codeInput') $('joinGo').click();
  else if (e.key === ' ' && state === 'playing') { e.preventDefault(); if (!e.repeat) tug(); }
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
  paintBackdrop();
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
  time += dt; press = Math.max(0, press - dt * 8); cheer = Math.max(0, cheer - dt);
  sync();
  if (state === 'count' || state === 'playing') playRound(dt);
  if (state === 'ending') {
    endT += dt; myPull = oppPull = 0;
    const goal = !round.over.winner ? 0 : (round.over.winner === side ? 1 : -1) * CONFIG.toWin;
    shown += (goal - shown) * Math.min(1, dt * 7);
    if (round.over.winner && Math.random() < dt * 14) burst(rand(30, W - 30), rand(H * 0.1, H * 0.5), 5, pick(['heart', 'confetti', 'confetti']), [...PINKS, ...GOLDS, TEAM.b], 160);
    if (endT > 2.6) setState('over');
  }
  for (const q of particles) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; q.vy += (q.kind === 'dust' ? 60 : 300) * dt; }
  particles = particles.filter((q) => q.life < q.max);
  if (state === 'menu') drawHero();
  else if (state === 'lobby') updateLobby();
  else if (state === 'over') updateOver();
  else updateHud();
  render();
}

castTeams();
buildMenu();
markInvite();
setMuteIcon();
resize();
checkRotate();
if (DEMO) {
  window.__tug = { get state() { return state; }, get round() { return round; }, get shown() { return shown; }, get over() { return round && round.over; } };
  startPractice();
} else {
  // The page was reloaded in the middle of a match: go back to the same seat.
  const [was] = session.get('tug-room', '').split('|');
  if (was && playerName && (!invited || invited === was)) joinGame(was).then(() => { invited = ''; markInvite(); }, () => session.set('tug-room', ''));
}
requestAnimationFrame(frame);
})();
