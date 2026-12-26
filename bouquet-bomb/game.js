(() => {
'use strict';

/* ───────────────────────── Edit me ───────────────────────── */
const ART = '../../aisle-be-there/assets/';       // the faces are shared with Aisle Be There
const CONFIG = {
  title: 'Bouquet Bomb',
  couple: 'Jenny & Caleb',
  // The happy couple, who throw the bouquet in.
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
  database: { url: 'https://leap-of-love-2f1f30-default-rtdb.asia-southeast1.firebasedatabase.app', path: 'bomb' },
  hearts: { 2: 3, 3: 2, 4: 2, 5: 1, 6: 1 },       // how many hearts everyone starts with, by number of players
  fuse: [2500, 7500],    // how long it can be held in all, by everyone together, before it goes off (ms)
  computers: 3,          // how many computer players you practise against, up to five
  wins: ['Blooming marvellous!', 'You came up smelling of roses!', 'Last guest standing!', "You're the pick of the bunch!"],
  losses: ['Petal to the metal!', 'Oopsy daisy!', 'Nipped in the bud!', 'You had a blooming bad time!'],
};
/* ─────────────────────────────────────────────────────────── */

const W = 392;                                    // world width in game units; height follows the screen
const SEATS = ['a', 'b', 'c', 'd', 'e', 'f'];
const COLORS = { a: '#e8839b', b: '#6aa583', c: '#6a9ec4', d: '#d3a03a', e: '#9b82c9', f: '#de8260' };
const FLIGHT = 420, TOSS = 1000, BANG = 2500;     // how long a throw, the couple's throw and an explosion take to show (all times are in ms)
const CHANCE = 500;                               // however short the fuse, a catch always leaves this long to throw
const LEAST = 150;                                // every throw burns at least this much fuse
const COUNTDOWN = 3800, QUIET = 12000;            // how long without a word before a phone counts as gone
const PATIENCE = 4000;                            // how long after the bang is due the others wait to hear about it
const FLICK = 24, FAR = 120;                      // how far a finger moves to throw, and how far throws without letting go
const QS = new URLSearchParams(location.search);
// Testing: ?demo plays the computer by itself and never touches the database. Add &nobot to play by hand.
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
let playerName = (store.get('bomb-name', '') || store.get('slice-name', '') || store.get('tug-name', '') || store.get('aisle-name', '') || store.get('leap-name', '') || store.get('tiers-name', '')).slice(0, 16);
let guest = +store.get('bomb-who', store.get('slice-who', store.get('tug-who', -1)));
if (!CONFIG.guests[guest]) guest = (Math.random() * CONFIG.guests.length) | 0;
let muted = store.get('bomb-muted', store.get('slice-muted', store.get('tug-muted', store.get('aisle-muted', store.get('leap-muted', '0'))))) === '1';
let myId = session.get('bomb-id', '');
if (!myId) {
  myId = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(36).slice(2)}`;
  session.set('bomb-id', myId);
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
/** A burst of static that fades, for the explosion. */
function noise(dur, vol) {
  if (!actx || muted) return;
  const buf = actx.createBuffer(1, Math.ceil(actx.sampleRate * dur), actx.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = actx.createBufferSource(), g = actx.createGain();
  src.buffer = buf; g.gain.value = vol; src.connect(g); g.connect(actx.destination); src.start();
}
const sfx = {
  tap: () => beep(520, 760, 0.07, 'sine', 0.08),
  join: () => { beep(660, 0, 0.12, 'sine', 0.1); beep(990, 0, 0.25, 'sine', 0.1, 0.1); },
  count: () => beep(440, 0, 0.16, 'triangle', 0.14),
  go: () => { beep(880, 0, 0.35, 'triangle', 0.14); beep(1320, 0, 0.35, 'sine', 0.08); },
  tick: (hot) => beep(1050 + hot * 500, 0, 0.035, 'square', 0.035 + hot * 0.03),
  throw: () => beep(320, 900, 0.16, 'sine', 0.1),
  catch: () => { beep(520, 300, 0.09, 'triangle', 0.14); },
  oops: () => beep(230, 170, 0.14, 'square', 0.05),
  bang: () => { noise(0.55, 0.32); beep(170, 32, 0.55, 'sawtooth', 0.13); beep(90, 28, 0.7, 'sine', 0.2); },
  gone: () => { beep(420, 0, 0.12, 'sine', 0.09); beep(330, 0, 0.22, 'sine', 0.09, 0.12); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0, 0.24, 'triangle', 0.1, i * 0.09)),
  lose: () => { beep(390, 0, 0.18, 'sine', 0.1); beep(330, 0, 0.18, 'sine', 0.1, 0.16); beep(260, 0, 0.4, 'sine', 0.1, 0.32); },
};
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };

/* ───────────────────────── The shared game ─────────────────────────
   Every phone reads and writes one small record, bomb/<code>:
     t   when it was made
     p   the seats, a to f. Each has id, name, who (which guest), hb (last sign of life),
         ready (the game they're ready for), won (games won so far) and left
     r   the current game: n (its number), at (when it starts, in server time) and
         who (the seats playing, like "abd")
     k   what happened: k/r<game>/x<step>, one after another. Each is one of
           "c640"   whoever had the bouquet threw it to seat c after holding it for 640 ms
           "!640"   it went off in their hands after 640 ms
           "-"      their phone dropped out, so they're out of the game
   Only whoever has the bouquet writes the next step, and a step can never be changed, so
   the phones can't disagree about who has it. The fuse burns only while someone is
   holding the bouquet, timed on their own phone from when it lands on their own screen,
   so a slow connection never costs anyone. The fuses come from the code and the game
   number, and every phone works out the rest by replaying the steps: see replay().      */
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
  constructor() { this.dead = false; this.heard = this.last = Date.now(); this.open(); this.beat(); this.beats = setInterval(() => this.beat(), 4000); }
  open() {
    if (this.feed) this.feed.close();
    if (this.dead) return;
    this.heard = Date.now();
    const feed = this.feed = new EventSource(`${DB}/${CONFIG.database.path}/${code}.json`);
    const take = (patch) => (e) => {
      if (this.feed !== feed || this.dead) return;
      this.heard = this.last = Date.now();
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
  think() { for (const s of this.bots) room.p[s].ready = nextRound(); }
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
  session.set('bomb-room', c);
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
  session.set('bomb-room', '');
  if (awake) { awake.release().catch(() => {}); awake = null; }
  idleScene();
  setState('menu');
  menuError(message);
}
let awake = null;
async function keepAwake() {                      // so the phone doesn't lock while you wait
  try { if (navigator.wakeLock && !document.hidden) awake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
}

/* ───────────────────────── The rules ───────────────────────── */
/** Every fuse in a game, and who's thrown the bouquet first. Every phone works out the same list. */
function script(n) {
  let x = n * 7919 + 17;
  for (const ch of code || 'BOOM') x = (Math.imul(x, 31) + ch.charCodeAt(0)) | 0;
  if (!code) x = (x + room.t) | 0;                // practice games have no code, so they'd all be the same
  const next = () => {                            // whole-number arithmetic, so it's identical on every phone
    x = (x + 0x6d2b79f5) | 0;
    let v = Math.imul(x ^ (x >>> 15), 1 | x);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return (v ^ (v >>> 14)) >>> 0;
  };
  const [min, max] = CONFIG.fuse;
  return Array.from({ length: 20 }, () => ({ fuse: min + next() % (max - min), pick: next() }));
}
/** What happened at a step, or undefined if we haven't heard yet. Ours counts for us straight away. */
function stepAt(n, i) {
  const v = ((room && room.k && room.k[`r${n}`]) || {})[`x${i}`];
  return typeof v === 'string' ? v : round && round.n === n ? round.mine[i] : undefined;
}
/** Plays a game through from the start, for as many steps as we have or the first few. Says where that leaves everyone. */
function replay(r, upTo = Infinity) {
  const fuses = script(r.n), who = [...r.who], full = CONFIG.hearts[who.length] || 1;
  const st = { i: 0, who, full, hearts: {}, throws: {}, best: {}, out: [], bangs: 0, burned: 0, fuse: 0, holder: '', over: false };
  for (const s of who) { st.hearts[s] = full; st.throws[s] = 0; st.best[s] = Infinity; }
  const deal = () => {                            // the couple throw in a new bouquet
    const alive = aliveIn(st), f = fuses[st.bangs % fuses.length];
    st.fuse = f.fuse; st.burned = 0; st.holder = alive[f.pick % alive.length];
  };
  deal();
  for (; st.i < upTo && !st.over; st.i++) {
    const v = stepAt(r.n, st.i), h = st.holder;
    if (v === undefined) break;
    const ms = +v.slice(1);
    if (v[0] === '!' || v[0] === '-') {
      st.hearts[h] = v[0] === '-' ? 0 : st.hearts[h] - 1;
      if (!st.hearts[h]) st.out.push(h);
      st.bangs++;
      // Nobody wants to watch robots, so a practice game stops once the player is out.
      st.over = aliveIn(st).length < 2 || (link instanceof Practice && !st.hearts[mySeat]);
      if (!st.over) deal();
    } else {
      st.burned += Math.max(ms, LEAST); st.throws[h]++; st.best[h] = Math.min(st.best[h], ms);
      if (st.hearts[v[0]]) st.holder = v[0];
    }
  }
  return st;
}
const aliveIn = (st) => st.who.filter((s) => st.hearts[s] > 0);
/** How long the holder has, from catching it. */
const chance = (st) => Math.max(st.fuse - st.burned, CHANCE);
/** The final table, best first. */
function standings(st) {
  const left = aliveIn(st).sort((x, y) => st.hearts[y] - st.hearts[x] || (x < y ? -1 : 1));
  return { winners: left, rows: [...left, ...[...st.out].reverse()].map((s) => ({ s, throws: st.throws[s], best: st.best[s] })) };
}

/* ───────────────────────── Playing ───────────────────────── */
let round = null;       // { n, at, who, cast, mine: our steps, st: the game so far as shown, phase, since, … }
let asked = 0, readyAt = 0;
let seen = {};          // seat → its last sign of life, and when we noticed it
let company = -1;       // how many people were in the game last time we looked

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
  return !replay(r).over && [...r.who].some((x) => x !== mySeat && isHere(x));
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
  const st = replay(r);
  if (st.over) return;                            // it finished without us
  round = {
    n: r.n, at: r.at, who: [...r.who], cast: {}, mine: {}, st, phase: 'wait', since: 0, from: '', path: '',
    over: null, beat: 4, burnt: 0, tick: 0, oops: '', oopsAt: -9, filled: 0, bang: null, plan: null,
  };
  for (const s of round.who) { const p = seat(s) || { name: '', who: 0 }; round.cast[s] = { name: p.name, who: p.who }; }
  particles = []; floats = []; sooty = {}; endT = 0; finger = null;
  catchUp();
  placeGuests();
  setState('count');
}
/** Goes straight to where the game has got to, without acting it out. */
function catchUp() {
  round.st = replay(round); round.path = pathOf(round.st.i);
  round.phase = 'wait'; round.bang = null;
}
const pathOf = (n) => { let p = ''; for (let i = 0; i < n; i++) p += `${stepAt(round.n, i)} `; return p; };
function phase(name, from = '') {
  round.phase = name; round.since = performance.now(); round.from = from;
  if (name === 'held') round.plan = null;
}
/** Files the next step. Only the first one is kept, whoever it's from. */
function file(i, v) {
  if (stepAt(round.n, i) !== undefined) return;
  round.mine[i] = v;
  send(round, i, v);
}
async function send(rd, i, v) {
  if (link instanceof Practice) { link.put(`k/r${rd.n}/x${i}`, v); return; }
  while (link && round === rd && rd.mine[i] === v) {
    try { await link.put(`k/r${rd.n}/x${i}`, v); return; }
    catch (e) {
      // Refused means that step is already taken: by us, if only the answer got lost, or by the others if they gave up on us.
      if (e instanceof Refused) {
        const all = await call('GET', `${code}/k/r${rd.n}`).catch(() => null);
        if (all && all[`x${i}`]) { if (round === rd && link) { merge(`k/r${rd.n}`, all); delete rd.mine[i]; } return; }
      }
      await new Promise((ok) => setTimeout(ok, 400));
    }
  }
}
/** Whether everyone has the whole game, not only this phone. */
const settled = () => { const k = (room.k && room.k[`r${round.n}`]) || {}; for (let i = 0; i < round.st.i; i++) if (!k[`x${i}`]) return false; return true; };
const holding = () => state === 'playing' && round && round.phase === 'held' && round.st.holder === mySeat;

/** Takes over for someone whose phone has gone quiet, so that the others can play on. */
function coverFor(s, held) {
  if (link instanceof Practice || Date.now() - round.filled < 3000) return;
  // Everyone keeps watch, but they take turns so that they don't all write at once.
  const turn = round.who.filter((x) => x !== s).indexOf(mySeat) * 1000, gone = !isHere(s);
  if (held < (gone ? 1500 : chance(round.st) + PATIENCE) + turn) return;
  round.filled = Date.now();
  const i = round.st.i, v = gone ? '-' : `!${Math.round(chance(round.st))}`;
  link.put(`k/r${round.n}/x${i}`, v).then(() => merge(`k/r${round.n}/x${i}`, v)).catch(() => { /* they're back, or someone else did it */ });
}
/** Throws the bouquet from s to another seat. */
function throwTo(s, to) {
  const held = performance.now() - round.since;
  if (held >= chance(round.st)) return;           // too late: it's going off
  file(round.st.i, `${to}${Math.max(1, Math.round(held))}`);
}
/** Who we can throw to. Anyone who has dropped out is skipped, unless there's nobody else. */
function targets(s) {
  const others = aliveIn(round.st).filter((x) => x !== s), about = others.filter(isHere);
  return about.length ? about : others;
}
function playRound() {
  const t = now() - round.at, clock = performance.now();
  if (t < 0) {
    const left = Math.ceil(-t / 1000);
    if (left < round.beat && left <= 3) { round.beat = left; showBanner(String(left)); sfx.count(); }
    return;
  }
  if (state === 'count') { setState('playing'); if (t < 1500) sfx.go(); }
  // The steps we've shown should never change. If they do, the others gave up on us while we were offline.
  if (pathOf(round.st.i) !== round.path) catchUp();
  if (round.phase === 'wait') { if (round.st.over) round.phase = 'done'; else phase('fly'); }

  const st = round.st, spent = clock - round.since, step = stepAt(round.n, st.i);
  const late = stepAt(round.n, st.i + (round.phase === 'fly' ? 0 : 1)) !== undefined && st.holder !== mySeat;      // we're behind, so hurry
  if (round.phase === 'fly' && spent >= (round.from ? FLIGHT : TOSS) * (late ? 0.4 : 1)) {
    // It lands in this very frame, so this is when the holder's clock starts.
    phase('held');
    if (st.holder === mySeat) { sfx.catch(); buzz(40); if (finger) { finger.x0 = finger.x; finger.y0 = finger.y; } }
  } else if (round.phase === 'held') {
    if (step !== undefined) act(step);
    else if (st.holder === mySeat && spent >= chance(st)) file(st.i, `!${Math.round(chance(st))}`);
    else if (link instanceof Practice && (st.holder !== mySeat || (DEMO && !QS.has('nobot')))) {
      if (round.plan === null) round.plan = rand(420, 1150);
      if (spent >= chance(st)) file(st.i, `!${Math.round(chance(st))}`);
      else if (spent >= round.plan) throwTo(st.holder, pick(targets(st.holder)));
    } else if (st.holder !== mySeat) coverFor(st.holder, spent);
  } else if (round.phase === 'bang' && spent >= BANG * (late ? 0.5 : 1)) {
    round.bang = null;
    if (st.over) round.phase = 'done'; else phase('fly');
  }
  if (round.phase === 'done' && settled()) { endRound(standings(st)); return; }
  if (link instanceof Online && Date.now() - link.last > 25000) { endRound(null); return; }
  tickAway(clock);
}
/** Acts out one step. */
function act(v) {
  const from = round.st.holder;
  round.st = replay(round, round.st.i + 1); round.path += `${v} `;
  if (v[0] !== '!' && v[0] !== '-') { phase('fly', from); sfx.throw(); return; }
  const p = places[from], s = p.s, gone = v[0] === '-';
  round.bang = { s: from, gone, hearts: round.st.hearts[from] };
  phase('bang');
  if (gone) { sfx.gone(); return; }
  sooty[from] = time; flash = 1; shake = 1;
  sfx.bang(); buzz(from === mySeat ? [220, 60, 120] : 90);
  burst(p.x, p.y - 34 * s, 46, 'petal', [...PINKS, '#d9486a', '#c9a7e8'], 300);
  burst(p.x, p.y - 34 * s, 14, 'leaf', ['#86b58c', '#6aa583'], 230);
  burst(p.x, p.y - 40 * s, 12, 'smoke', ['#8d7a86', '#b7a8b1', '#6d5b67'], 90);
  floats.push({ text: '−1 ❤️', x: p.x, y: p.y - 88 * s, life: -0.25, color: '#b3405c' });
}
/** How far through the longest possible fuse we are, from 0 to 1. It says nothing about where this fuse ends. */
function heat() {
  if (!round || state !== 'playing' || (round.phase !== 'held' && round.phase !== 'fly')) return 0;
  const held = round.phase === 'held' ? Math.min(performance.now() - round.since, chance(round.st)) : 0;
  return clamp((round.st.burned + held) / CONFIG.fuse[1], 0, 1);
}
function tickAway(clock) {
  if (round.phase !== 'held' && round.phase !== 'fly') return;
  const h = heat();
  if (clock < round.tick) return;
  round.tick = clock + 520 - 400 * h; pulse = 1;
  sfx.tick(h);
  if (holding()) buzz(12);
}
function endRound(v) {
  round.over = v || { lost: true, rows: [], winners: [] }; round.phase = 'done'; endT = 0; finger = null;
  if (!v) { setState('over'); return; }
  const won = v.winners.includes(mySeat), last = v.winners.length === 1;
  if (won && link) {
    const total = Math.min(99, (seat(mySeat).won || 0) + 1);
    merge(`p/${mySeat}/won`, total);
    link.patch(`p/${mySeat}`, { won: total }).catch(() => { /* just the crown count */ });
  }
  showBanner(won ? 'You win!' : last ? `${nameOf(v.winners[0])} wins!` : 'You’re out!');
  (won ? sfx.win : sfx.lose)();
  buzz(won ? [60, 60, 120] : 200);
  setState('ending');
}
/** The line at the bottom of the screen: [style, text, small print]. */
function speech() {
  const st = round.st, mine = st.holder === mySeat, out = !st.hearts[mySeat];
  if (state === 'count') return ['', 'Get ready…', st.full > 1 ? `${st.full} hearts each. Last one standing wins` : 'One bang and you’re out!'];
  if (state !== 'playing') return ['', '', ''];
  if (round.bang) {
    const b = round.bang, me = b.s === mySeat, left = b.hearts;
    if (b.gone) return ['', `${nameOf(b.s)} had to go`, 'Their phone dropped out'];
    if (me) return ['bad', left ? 'It got you!' : 'You’re out!', left ? `${left} heart${left > 1 ? 's' : ''} left` : ''];
    return ['', left ? `It got ${nameOf(b.s)}!` : `${nameOf(b.s)} is out!`, ''];
  }
  const note = out ? 'You’re out, but keep watching!' : '';
  if (round.phase === 'fly') return mine ? ['hot', 'Catch!', ''] : ['', round.from ? '' : 'Here it comes…', note];
  if (round.phase !== 'held') return ['', '', note];
  if (!mine) return ['', `${nameOf(st.holder)} has it!`, note];
  return ['hot', 'Flick it away!', time - round.oopsAt < 1.2 ? round.oops : targets(mySeat).length > 1 ? 'Swipe towards someone' : `Swipe towards ${nameOf(targets(mySeat)[0])}`];
}

/* ───────────────────────── Throwing ───────────────────────── */
let finger = null;                                // { id, x0, y0, x, y } in game units, while one is down
/** Who a swipe is aimed at: whoever is closest to its direction. */
function aim() {
  if (!finger || !holding()) return '';
  const dx = finger.x - finger.x0, dy = finger.y - finger.y0;
  if (Math.hypot(dx, dy) < FLICK) return '';
  const me = places[mySeat], list = targets(mySeat), way = Math.atan2(dy, dx);
  const off = (s) => { const d = Math.abs(way - Math.atan2(places[s].y - me.y, places[s].x - me.x)); return Math.min(d, Math.PI * 2 - d); };
  const best = list.sort((p, q) => off(p) - off(q))[0];
  return best && off(best) < (list.length > 1 ? 0.8 : 1.3) ? best : '';
}
function letGo() {
  if (holding()) {
    const to = aim();
    if (to) throwTo(mySeat, to);
    else { round.oops = Math.hypot(finger.x - finger.x0, finger.y - finger.y0) < FLICK ? 'Swipe, don’t tap!' : 'Swipe towards someone!'; round.oopsAt = time; sfx.oops(); }
  }
  finger = null;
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
const PINKS = ['#f8b4c4', '#e8839b', '#ffd6de', '#fff'], GOLDS = ['#f6d77a', '#fff', '#e9b949'];
let endT = 0, particles = [], floats = [];
let flash = 0, shake = 0, pulse = 0;              // set to 1 by a bang or a tick, and fading
let sooty = {};                                   // seat → when it last went off on them
let places = {};                                  // seat → where they stand: { x, y, s }

const size = () => clamp(H / 760, 0.8, 1.18);
const coupleAt = () => ({ x: W / 2, y: H * 0.215, s: size() * 0.85 });
// Where everyone else stands, by how many there are: across, then down the screen.
const SPOTS = [
  [], [[0.5, 0.44]], [[0.22, 0.47], [0.78, 0.47]], [[0.14, 0.58], [0.5, 0.4], [0.86, 0.58]],
  [[0.13, 0.62], [0.27, 0.41], [0.73, 0.41], [0.87, 0.62]],
  [[0.13, 0.64], [0.15, 0.43], [0.5, 0.38], [0.85, 0.43], [0.87, 0.64]],
];
/** We're always at the front, with everyone else round us in the same order on every phone. */
function placeGuests() {
  places = {};
  const who = round ? round.who : ['a'], k = Math.max(0, who.indexOf(mySeat)), others = [...who.slice(k + 1), ...who.slice(0, k)], s = size();
  others.forEach((o, i) => { const [x, y] = SPOTS[others.length][i]; places[o] = { x: W * x, y: H * y, s: s * (others.length > 3 ? 1.02 : 1.15) }; });
  places[mySeat] = { x: W / 2, y: H * 0.82, s: s * 1.45 };
}
function idleScene() { mySeat = 'a'; round = null; particles = []; floats = []; sooty = {}; finger = null; placeGuests(); }
function burst(x, y, n, kind, colors, speed = 170) {
  for (let i = 0; i < n && particles.length < 200; i++) {
    const a = rand(0, 6.28), v = speed * Math.sqrt(Math.random());
    particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.35, life: 0, max: kind === 'smoke' ? rand(0.6, 1.2) : rand(0.8, 2),
      kind, color: pick(colors), size: kind === 'smoke' ? rand(12, 24) : rand(5, 10), rot: rand(0, 6.28), vr: rand(-6, 6),
    });
  }
}

// The garden never changes, so it's drawn once.
const backdrop = document.createElement('canvas');
function flower(g, x, y, r, color, heart = '#f6d77a') {
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) dot(g, x + Math.cos(i * 1.257 - 1.57) * r * 0.62, y + Math.sin(i * 1.257 - 1.57) * r * 0.62, r * 0.55);
  g.fillStyle = heart; dot(g, x, y, r * 0.36);
}
function paintBackdrop() {
  backdrop.width = canvas.width; backdrop.height = canvas.height;
  const g = backdrop.getContext('2d'), top = H * 0.17, c = coupleAt();
  g.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  const sky = g.createLinearGradient(0, 0, 0, top);
  sky.addColorStop(0, '#bfe2f4'); sky.addColorStop(1, '#fbe7ec');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (const [x, y, r] of [[70, H * 0.1, 13], [330, H * 0.075, 15]]) {
    g.fillStyle = 'rgba(255,255,255,.65)'; dot(g, x, y, r); dot(g, x + r * 1.2, y + 3, r * 0.8); dot(g, x - r * 1.2, y + 4, r * 0.7);
  }
  // hedge, then lawn in mown stripes
  g.fillStyle = '#a5cb9a'; for (let i = 0; i < 15; i++) dot(g, i * 30 - 6, top + 4, 21);
  g.fillStyle = '#d3e7bd'; g.fillRect(0, top + 8, W, H);
  g.fillStyle = '#c8dfae';
  for (let i = 0, y = top + 8, h = 26; y < H; i++, y += h, h *= 1.13) if (i % 2) g.fillRect(0, y, W, h);
  // the arch the couple stand under
  const w = 64 * c.s, up = 104 * c.s;
  g.strokeStyle = '#fff'; g.lineWidth = 6 * c.s; g.lineCap = 'round';
  g.beginPath(); g.moveTo(c.x - w, c.y); g.lineTo(c.x - w, c.y - up * 0.5); g.arc(c.x, c.y - up * 0.5, w, Math.PI, 0); g.lineTo(c.x + w, c.y); g.stroke();
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (i / 12) * Math.PI, fx = c.x + Math.cos(a) * w, fy = c.y - up * 0.5 + Math.sin(a) * w;
    g.fillStyle = '#86b58c'; g.beginPath(); g.ellipse(fx + 5, fy + 4, 7 * c.s, 3.5 * c.s, a, 0, 6.3); g.fill();
    flower(g, fx, fy, (i % 3 ? 7 : 9) * c.s, ['#f8b4c4', '#fff', '#e8839b'][i % 3]);
  }
  // daisies on the grass, in the same places every time
  for (let i = 0; i < 26; i++) {
    const x = (i * 149.7) % W, y = top + 50 + ((i * 271.3) % (H - top - 60));
    flower(g, x, y, 3.6, i % 3 ? 'rgba(255,255,255,.9)' : 'rgba(248,180,196,.9)');
  }
}

const BLOOMS = [[0, -13, 8.5, '#e8839b'], [-10, -8, 8, '#fff'], [10, -8, 8, '#f6cd64'], [-5, -20, 7, '#f8b4c4'], [6, -20, 7, '#fff'], [0, -4, 7.5, '#d9486a'], [-13, -17, 6, '#c9a7e8'], [13, -17, 6, '#f8b4c4']];
/** The bouquet, held at (x, y). It swells and reddens as h goes from 0 to 1, and its fuse is lit unless h is negative. */
function drawBouquet(g, x, y, s, rot = 0, h = -1) {
  const hot = Math.max(0, h), swell = 1 + hot * 0.16 + (h >= 0 ? pulse * (0.05 + hot * 0.09) : 0), r = s * swell;
  g.save(); g.translate(x + (hot > 0.45 ? rand(-1, 1) * hot * 1.8 : 0), y); g.rotate(rot); g.scale(r, r);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#6aa583'; g.lineWidth = 2.4; g.beginPath(); for (const d of [-5, 0, 5]) { g.moveTo(d * 0.5, 0); g.lineTo(d, 15); } g.stroke();
  g.fillStyle = '#86b58c';
  for (const [lx, ly, a] of [[-17, -8, 0.5], [17, -8, -0.5], [-12, -25, 0.9], [12, -25, -0.9]]) { g.beginPath(); g.ellipse(lx, ly, 8, 4, a, 0, 6.3); g.fill(); }
  if (h >= 0) {                                   // the fuse
    g.strokeStyle = '#8d6b52'; g.lineWidth = 2; g.beginPath(); g.moveTo(2, -24); g.quadraticCurveTo(4, -37, 13, -35); g.stroke();
  }
  for (const [bx, by, br, color] of BLOOMS) { g.fillStyle = 'rgba(91,58,74,.12)'; dot(g, bx, by + 1.5, br * 1.05); flower(g, bx, by, br, color); }
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-12, -3); g.quadraticCurveTo(0, 5, 12, -3); g.lineTo(3.5, 11); g.lineTo(-3.5, 11); g.closePath(); g.fill();
  g.strokeStyle = '#f6cfd8'; g.lineWidth = 1; g.stroke();
  g.fillStyle = '#e8839b'; rr(g, -4.5, 5, 9, 3.6, 1.6); g.fill();
  if (hot) { g.globalAlpha = hot * (0.25 + 0.3 * pulse); g.fillStyle = '#e0263f'; g.beginPath(); g.ellipse(0, -12, 20, 17, 0, 0, 6.3); g.fill(); g.globalAlpha = 1; }
  if (h >= 0) {
    const f = 4 + hot * 3 + Math.random() * 2.5;
    g.fillStyle = 'rgba(255,190,80,.4)'; dot(g, 13, -35, f * 1.9);
    g.strokeStyle = '#ffb02e'; g.lineWidth = 1.6; g.beginPath();
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + Math.random(), l = f * rand(1.1, 2); g.moveTo(13, -35); g.lineTo(13 + Math.cos(a) * l, -35 + Math.sin(a) * l); }
    g.stroke(); g.fillStyle = '#fff6d8'; dot(g, 13, -35, f * 0.55);
  }
  g.restore();
}
/** Where the bouquet sits when someone's holding it. */
const grip = (s) => { const p = places[s]; return { x: p.x + (s === mySeat ? 0 : 13 * p.s * (p.x > W / 2 ? -1 : 1)), y: p.y - (s === mySeat ? 9 : 14) * p.s, z: p.s * (s === mySeat ? 1.05 : 0.95) }; };

function drawTag(g, name, hearts, full, x, y, color, strong) {
  const F = 'ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif';
  g.font = `800 13px ${F}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  let label = name;
  while (label.length > 1 && g.measureText(label).width > 74) label = `${label.replace(/…$/, '').slice(0, -1)}…`;
  const lw = g.measureText(label).width, hw = full > 1 ? full * 13 + 3 : 0, w = lw + hw + 20;
  x = clamp(x, w / 2 + 5, W - w / 2 - 5);
  g.fillStyle = color; rr(g, x - w / 2, y - 12, w, 24, 12); g.fill();
  g.strokeStyle = strong ? '#f6cd64' : '#fff'; g.lineWidth = strong ? 3.5 : 2; g.stroke();
  g.fillStyle = '#fff'; g.fillText(label, x - w / 2 + 10, y + 0.5);
  for (let i = 0; i < full && full > 1; i++) {
    heartPath(g, x + w / 2 - 14 - (full - 1 - i) * 13, y + 0.5, 6.2);
    g.fillStyle = i < hearts ? '#fff' : 'rgba(60,30,50,.28)'; g.fill();
  }
}
function drawGuest(g, s) {
  const p = places[s], ending = state === 'ending' || state === 'over', won = ending && round.over && round.over.winners.length === 1 && round.over.winners[0] === s;
  const st = round && round.st, blown = round && round.bang && round.bang.s === s, out = st && !st.hearts[s] && !blown;
  const has = state === 'playing' && !round.bang && st.holder === s && round.phase === 'held', due = state === 'playing' && !round.bang && st.holder === s && round.phase === 'fly';
  const phaseOff = SEATS.indexOf(s) * 1.7, age = time - (sooty[s] === undefined ? -99 : sooty[s]), who = round ? round.cast[s].who : guest;
  let hands = null, rot = 0, y = p.y;
  if (has) hands = [[-8, -15], [8, -15]];
  else if (due) hands = [[-15, -34], [15, -34]];
  if (blown && !round.bang.gone && age < 0.7) { y -= Math.sin((age / 0.7) * Math.PI) * 34 * p.s; rot = Math.sin((age / 0.7) * Math.PI * 2) * 0.35; }
  if (won) y -= Math.abs(Math.sin(time * 8 + phaseOff)) * 13;
  g.save();
  if (out && !won) g.globalAlpha = 0.42;
  shadow(g, p.x, p.y, 15 * p.s);
  drawPerson(g, p.x, y, { ...guestLook(who, s), s: p.s, up: won, hands, rot, lean: Math.sin(time * (has ? 16 : 2) + phaseOff) * (has ? 0.045 : 0.025) });
  if (age < 3.2 || out) {                         // soot and petals, after it's gone off on them
    const fade = out ? 1 : clamp((3.2 - age) * 2, 0, 1), hy = y - 43 * p.s;
    g.globalAlpha *= fade;
    if (!rot) {
      g.fillStyle = 'rgba(60,45,55,.5)'; for (const [dx, dy, r] of [[-9, 4, 6], [10, -2, 5], [2, 11, 5.5], [6, 6, 3.5]]) dot(g, p.x + dx * p.s, hy + dy * p.s, r * p.s);
      flower(g, p.x - 11 * p.s, hy - 19 * p.s, 7 * p.s, '#f8b4c4'); flower(g, p.x + 6 * p.s, hy - 23 * p.s, 6 * p.s, '#fff'); flower(g, p.x + 16 * p.s, hy - 11 * p.s, 5 * p.s, '#e8839b');
    }
  }
  g.restore();
}
function drawCouple(g) {
  const c = coupleAt(), tossing = state === 'playing' && round.phase === 'fly' && !round.from, wild = state === 'ending' || state === 'over';
  shadow(g, c.x - 24 * c.s, c.y, 15 * c.s); shadow(g, c.x + 24 * c.s, c.y, 15 * c.s);
  Object.keys(CONFIG.players).slice(0, 2).forEach((id, i) => {
    const hop = wild ? Math.abs(Math.sin(time * 7 + i)) * 8 : 0;
    drawPerson(g, c.x + (i ? 24 : -24) * c.s, c.y - hop, { ...coupleLook(id), s: c.s, up: wild || (tossing && !i), lean: Math.sin(time * 2 + i) * 0.03 });
  });
}
/** The bouquet, wherever it is, and where we're about to throw it. */
function drawAction(g) {
  const st = round.st, h = heat(), to = grip(st.holder);
  if (state === 'count') { const c = coupleAt(); drawBouquet(g, c.x, c.y - 12 * c.s, c.s * 0.9, 0, -1); return; }
  if (state !== 'playing') return;
  if (round.phase === 'fly') {
    const c = coupleAt(), from = round.from ? grip(round.from) : { x: c.x - 24 * c.s, y: c.y - 40 * c.s, z: c.s * 0.9 };
    const u = clamp((performance.now() - round.since) / (round.from ? FLIGHT : TOSS), 0, 1), arc = round.from ? 46 : 70;
    drawBouquet(g, from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u - Math.sin(u * Math.PI) * arc, from.z + (to.z - from.z) * u + Math.sin(u * Math.PI) * 0.35, u * Math.PI * 2 * Math.sign(to.x - from.x || 1), h);
  } else if (round.phase === 'held') {
    let dx = 0, dy = 0;
    if (holding() && finger) {
      const target = aim(), fx = finger.x - finger.x0, fy = finger.y - finger.y0, k = Math.min(1, 46 / (Math.hypot(fx, fy) || 1));
      dx = fx * k; dy = fy * k;
      if (target) {
        const at = places[target], ty = at.y - 38 * at.s;
        g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round'; g.setLineDash([2, 13]); g.lineDashOffset = -time * 90;
        g.beginPath(); g.moveTo(to.x + dx, to.y - 20 + dy); g.lineTo(at.x, ty); g.stroke(); g.setLineDash([]);
        g.strokeStyle = COLORS[target]; g.lineWidth = 5; g.beginPath(); g.arc(at.x, ty, 38 * at.s, 0, 6.3); g.stroke();
      }
    }
    drawBouquet(g, to.x + dx, to.y + dy, to.z, Math.sin(time * 14) * 0.06, h);
  }
}
function render() {
  const g = ctx, k = dpr * scale;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(backdrop, 0, 0);
  const jolt = shake * shake * 9;
  g.setTransform(k, 0, 0, k, rand(-jolt, jolt) * k, rand(-jolt, jolt) * k);
  drawCouple(g);
  const order = Object.keys(places).sort((a, b) => places[a].y - places[b].y);
  for (const s of order) drawGuest(g, s);
  const live = round && (state === 'count' || state === 'playing' || state === 'ending');
  if (live) {
    const st = round.st;
    for (const s of order) {
      g.globalAlpha = st.hearts[s] || (round.bang && round.bang.s === s) ? 1 : 0.5;
      drawTag(g, nameOf(s), st.hearts[s], st.full, places[s].x, places[s].y + 15, COLORS[s], state === 'playing' && !round.bang && st.holder === s);
    }
    g.globalAlpha = 1;
    drawAction(g);
  }
  for (const q of particles) {
    const u = q.life / q.max;
    g.globalAlpha = q.kind === 'smoke' ? 0.5 * (1 - u) : clamp((1 - u) * 2, 0, 1); g.fillStyle = q.color;
    if (q.kind === 'heart') { heartPath(g, q.x, q.y, q.size); g.fill(); }
    else if (q.kind === 'smoke') dot(g, q.x, q.y, q.size * (0.6 + u));
    else { g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.beginPath(); g.ellipse(0, 0, q.size, q.size * (q.kind === 'leaf' ? 0.35 : 0.6), 0, 0, 6.3); g.fill(); g.restore(); }
  }
  g.globalAlpha = 1;
  if (live) for (const f of floats) {
    if (f.life < 0) continue;
    g.globalAlpha = clamp((1.6 - f.life) * 2, 0, 1);
    g.font = '900 27px ui-rounded, "SF Pro Rounded", Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const x = clamp(f.x, 46, W - 46), y = f.y - f.life * 26;
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeText(f.text, x, y); g.fillStyle = f.color; g.fillText(f.text, x, y);
    g.globalAlpha = 1;
  }
  g.setTransform(k, 0, 0, k, 0, 0);
  if (holding()) {                                // the edges of the screen throb while it's ours
    const v = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.62);
    v.addColorStop(0, 'rgba(224,38,63,0)'); v.addColorStop(1, `rgba(224,38,63,${0.16 + 0.22 * pulse + 0.2 * heat()})`);
    g.fillStyle = v; g.fillRect(0, 0, W, H);
  }
  if (flash > 0) { g.fillStyle = `rgba(255,244,214,${flash * 0.55})`; g.fillRect(0, 0, W, H); }
}

/* ───────────────────────── Screens ───────────────────────── */
const PANELS = { menu: 'menu', lobby: 'lobby', over: 'over' };
function setState(next) {
  state = next;
  for (const [s, id] of Object.entries(PANELS)) show(id, s === next);
  show('join', false);
  for (const id of ['hud', 'say']) show(id, next === 'count' || next === 'playing' || next === 'ending');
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
    b.addEventListener('click', () => { guest = i; store.set('bomb-who', i); markFace(); initAudio(); sfx.tap(); });
    $('faces').append(b);
  });
  markFace();
  const input = $('nameInput');
  input.value = playerName;
  input.addEventListener('input', () => { playerName = input.value.trim().slice(0, 16); store.set('bomb-name', playerName); });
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
$('mute').addEventListener('click', () => { muted = !muted; store.set('bomb-muted', muted ? '1' : '0'); setMuteIcon(); });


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
  setText('lobbyTitle', here().length > 1 ? 'Ready to throw?' : 'Scan to join');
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
  $('overMsg').textContent = v.lost ? 'We lost touch!' : lines[round.n % lines.length];
  show('overNote', !!v.lost);
  show('winner', !v.lost);
  const el = $('results'); el.textContent = '';
  v.rows.forEach((r, i) => {
    const row = document.createElement('div'), p = seat(r.s);
    const cell = (cls, text) => { const c = document.createElement('span'); c.className = cls; c.textContent = text; return c; };
    row.className = 'result'; row.classList.toggle('me', r.s === mySeat); row.dataset.seat = r.s;
    row.append(cell('place', v.winners.includes(r.s) ? '💐' : String(i + 1)), faceImage(round.cast[r.s].who), cell('nm', nameOf(r.s)));
    if (p && p.won) row.append(cell('crown', `👑${p.won}`));
    row.append(cell('best', r.throws ? `${r.throws} throw${r.throws > 1 ? 's' : ''}, fastest ${(r.best / 1000).toFixed(2)} s` : 'no throws'));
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
  cast.forEach((s, i) => {
    const x = 110 + (i - (cast.length - 1) / 2) * 66, y = 114 - Math.abs(Math.sin(time * 6 + i)) * 8;
    drawPerson(g, x, y, { ...guestLook(round.cast[s].who, s), s: 1.4, up: true, lean: Math.sin(time * 7) * 0.05 });
  });
  if (cast.length === 1) for (const d of [-1, 1]) drawBouquet(g, 110 + d * 66, 84 + Math.sin(time * 5 + d) * 5, 1.5, d * 0.25);
}
function updateHud() {
  const left = aliveIn(round.st).length;
  setText('score', `💐 ${left} left in`);
  const say = speech(), key = JSON.stringify(say), el = $('say');
  if (el.dataset.key === key) return;
  el.dataset.key = key; el.className = say[0];
  setText('says', say[1]); setText('small', say[2]);
}
function drawHero() {
  const g = $('hero').getContext('2d'), h = (time * 0.22) % 1, beat = 520 - 400 * h;
  if (time * 1000 > heroTick) { heroTick = time * 1000 + beat; pulse = 1; }
  g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, 230, 128);
  drawPerson(g, 76, 122, { ...guestLook(guest, 'a'), s: 1.5, lean: -0.06 + Math.sin(time * 12) * 0.02 * h, hands: [[-13, -12], [22, -22]] });
  drawBouquet(g, 150, 92, 1.75, 0.12 + Math.sin(time * 3) * 0.05, h);
}
let heroTick = 0;

/* ───────────────────────── Input ───────────────────────── */
// A swipe can start anywhere on the screen. Only its direction matters.
function where(e) { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; }
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button, input, a, .overlay') || state !== 'playing') return;
  const p = where(e);
  finger = { id: e.pointerId, x0: p.x, y0: p.y, ...p };
});
window.addEventListener('pointermove', (e) => {
  if (!finger || e.pointerId !== finger.id) return;
  Object.assign(finger, where(e));
  // A long swipe throws straight away. Before the bouquet lands, the swipe hasn't started yet.
  if (holding()) { if (Math.hypot(finger.x - finger.x0, finger.y - finger.y0) > FAR && aim()) letGo(); }
});
window.addEventListener('pointerup', (e) => { if (finger && e.pointerId === finger.id) { Object.assign(finger, where(e)); letGo(); } });
window.addEventListener('pointercancel', (e) => { if (finger && e.pointerId === finger.id) finger = null; });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'nameInput') e.target.blur();
  else if (e.key === 'Enter' && e.target.id === 'codeInput') $('joinGo').click();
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
  time += dt; pulse = Math.max(0, pulse - dt * 7); flash = Math.max(0, flash - dt * 4); shake = Math.max(0, shake - dt * 2.2);
  sync();
  if (state === 'count' || state === 'playing') playRound();
  if (state === 'ending') {
    endT += dt;
    if (round.over.winners.length === 1 && Math.random() < dt * 14) burst(rand(30, W - 30), rand(H * 0.1, H * 0.5), 5, pick(['heart', 'petal', 'petal']), [...PINKS, ...GOLDS, COLORS.b], 160);
    if (endT > 2.8) setState('over');
  }
  for (const q of particles) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; q.vy += (q.kind === 'smoke' ? -60 : 260) * dt; if (q.kind !== 'smoke') q.vx *= 1 - dt * 1.2; }
  particles = particles.filter((q) => q.life < q.max);
  for (const f of floats) f.life += dt;
  floats = floats.filter((f) => f.life < 1.6);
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
  const was = session.get('bomb-room', '');
  if (was && playerName && (!invited || invited === was)) joinGame(was).then(() => { invited = ''; markInvite(); }, () => session.set('bomb-room', ''));
}
requestAnimationFrame(frame);
})();
