'use strict';
const crypto = require('crypto');
const { PLAYERS } = require('./players');

// All money is in lakh (100 lakh = 1 crore), so it is always a whole number.
const MIN_BASE = Math.min(...PLAYERS.map((p) => p.base));
const HAMMER_MS = 2600; // how long SOLD / UNSOLD stays on screen
const AWAY_MS = 15000; // a dropped phone gets this long before we stop waiting for it
const SPEED = Math.max(1, Number(process.env.GAME_SPEED) || 1); // tests only

const TEAMS = {
  mum: { name: 'Mumbai Mariners', color: '#2f6fd0' },
  che: { name: 'Chennai Cobras', color: '#e8b820' },
  ben: { name: 'Bengaluru Blasters', color: '#d8382f' },
  kol: { name: 'Kolkata Tigers', color: '#7d55c7' },
  del: { name: 'Delhi Comets', color: '#25a3c4' },
  pun: { name: 'Punjab Stallions', color: '#c9ced6' },
  raj: { name: 'Rajasthan Dunes', color: '#e56aa6' },
  hyd: { name: 'Hyderabad Falcons', color: '#ef7d2d' },
  guj: { name: 'Gujarat Chargers', color: '#93a63a' },
  luc: { name: 'Lucknow Nawabs', color: '#2fb893' },
};

const DEFAULTS = { timer: 10, squadMax: 15, purse: 10000, pool: 'full', listed: true };
const ALLOWED = {
  timer: [5, 10, 15, 20],
  squadMax: [11, 15, 18],
  purse: [8000, 10000, 12000],
  pool: ['quick', 'full'],
  listed: [true, false], // show the room in the open rooms list
};

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function increment(bid) {
  if (bid < 100) return 5;
  if (bid < 200) return 10;
  if (bid < 500) return 20;
  return 25;
}

/**
 * Best playing XI: the highest total rating that respects
 *   - at most 4 overseas players
 *   - 1 place only a wicketkeeper can fill     (max 10 non-keepers)
 *   - 5 places only bowlers/all-rounders fill  (max 6 BAT + WK)
 *   - 4 places bowlers cannot fill             (max 7 BOWL)
 * A place nobody can fill scores 0, so a lopsided squad is punished but still
 * gets a score. Exact search over (wk, bat, ar, bowl, overseas) counts.
 */
function bestXI(ids) {
  let states = new Map([['0,0,0,0,0', { c: [0, 0, 0, 0, 0], score: 0, ids: [] }]]);
  const idx = { WK: 0, BAT: 1, AR: 2, BOWL: 3 };
  for (const id of ids) {
    const p = PLAYERS[id];
    const next = new Map(states);
    for (const s of states.values()) {
      const c = s.c.slice();
      c[idx[p.role]]++;
      if (p.os) c[4]++;
      const [wk, bat, ar, bowl, os] = c;
      if (wk + bat + ar + bowl > 11 || os > 4) continue;
      if (bat + ar + bowl > 10 || wk + bat > 6 || bowl > 7) continue;
      const key = c.join();
      const score = s.score + p.rating;
      const old = next.get(key);
      if (!old || score > old.score) next.set(key, { c, score, ids: [...s.ids, id] });
    }
    states = next;
  }
  let best = null;
  for (const s of states.values()) if (!best || s.score > best.score) best = s;
  return { score: best.score, ids: best.ids };
}

class GameError extends Error {}
const need = (ok, msg) => { if (!ok) throw new GameError(msg); };

class Room {
  /** onEvent(kind, text) reports notable moments to the admin screen. */
  constructor(code, onChange, onEvent = () => {}) {
    this.onEvent = onEvent;
    this.createdAt = Date.now();
    this.code = code;
    this.onChange = onChange;
    this.teams = new Map();
    this.host = null;
    this.settings = { ...DEFAULTS };
    this.lastActive = Date.now();
    this.resetGame();
  }

  resetGame() {
    this.disarm();
    this.clearBots();
    this.status = 'lobby';
    this.paused = false;
    this.pausedBy = null;
    this.queue = [];
    this.unsold = [];
    this.round = 1;
    this.lotNo = 0;
    this.lot = null;
    this.log = [];
    this.results = null;
    for (const t of this.teams.values()) this.resetTeam(t);
  }

  resetTeam(t) {
    t.purse = this.settings.purse;
    t.squad = [];
    t.xi = { score: 0, ids: [] };
  }

  // ---------- people ----------
  addTeam(key, owner, bot = false) {
    need(this.status !== 'done', 'This auction has finished. Ask the host to start a new one.');
    need(Object.hasOwn(TEAMS, key), 'Pick a team.');
    need(!this.teams.has(key), 'That team is taken. Pick another.');
    const t = {
      key, owner, bot,
      token: crypto.randomBytes(16).toString('hex'),
      connected: bot, leftAt: null, // null until they first disconnect
      taste: 0.85 + Math.random() * 0.4,
    };
    this.resetTeam(t);
    this.teams.set(key, t);
    this.onEvent(bot ? 'bot' : 'join', `${this.who(t)} joined`);
    if (!this.host && !bot) { this.host = key; this.creator = key; }
    this.onChange();
    return t;
  }

  who(t) { return `${t.owner} (${TEAMS[t.key].name})`; }

  addBot() {
    need(this.status === 'lobby', 'Bots can only be added before the start.');
    const free = Object.keys(TEAMS).filter((k) => !this.teams.has(k));
    need(free.length, 'All 10 teams are taken.');
    this.addTeam(free[crypto.randomInt(free.length)], 'Bot', true);
  }

  removeTeam(key) {
    need(this.status === 'lobby', 'Teams cannot be removed once the auction has started.');
    if (this.teams.has(key)) this.onEvent('leave', `${this.who(this.teams.get(key))} gave up their team`);
    this.teams.delete(key);
    if (this.creator === key) this.creator = null; // that team may be taken by someone else later
    if (this.host === key) this.moveHost();
    this.onChange();
  }

  setConnected(key, on) {
    const t = this.teams.get(key);
    if (!t) return;
    if (t.connected && !on) this.onEvent('away', `${this.who(t)} went away`);
    if (!t.connected && on && t.leftAt !== null) this.onEvent('back', `${this.who(t)} came back`);
    t.connected = on;
    if (!on) t.leftAt = Date.now();
    this.lastActive = Date.now();
    // The auction carries on without you while anyone, bots included, is left to bid.
    const biddersHere = [...this.teams.values()].some((x) => x.connected);
    if (!biddersHere && this.status === 'live' && !this.paused) this.pause('auto');
    if (on && this.pausedBy === 'auto') this.resume();
    // Whoever made the room gets hosting back if they return before the start.
    if (on && this.status === 'lobby' && key === this.creator) this.host = key;
    this.onChange();
  }

  /** Someone chose to go to the home screen mid-auction: don't wait for them, and hand over hosting now. */
  stepOut(key) {
    const t = this.teams.get(key);
    if (!t || t.connected) return; // still here in another tab
    t.leftAt = 0;
    if (this.host === key && this.humans().some((x) => x.connected)) this.moveHost();
    if (this.status === 'live' && !this.paused && this.lot?.state === 'open' && this.lot.leader) this.closeIfDecided();
    this.onChange();
  }

  humans() { return [...this.teams.values()].filter((t) => !t.bot); }

  moveHost() {
    const next = this.humans().find((t) => t.connected) || this.humans()[0];
    this.host = next ? next.key : null;
  }

  /** Called every few seconds: hand over if the host's phone has been gone a while. */
  checkHost() {
    const h = this.teams.get(this.host);
    if (h && !h.connected && Date.now() - h.leftAt > 30000 && this.humans().some((t) => t.connected)) {
      this.moveHost();
      this.onChange();
    }
  }

  updateSettings(s) {
    need(this.status === 'lobby', 'Settings are locked once the auction starts.');
    for (const k of Object.keys(ALLOWED)) {
      if (s && ALLOWED[k].includes(s[k])) this.settings[k] = s[k];
    }
    for (const t of this.teams.values()) this.resetTeam(t);
    this.onChange();
  }

  // ---------- clock ----------
  arm(ms, fn) {
    this.disarm();
    this.timerFn = fn;
    this.deadline = Date.now() + ms / SPEED;
    this.timer = setTimeout(() => { this.timer = null; fn(); }, ms / SPEED);
  }

  disarm() { clearTimeout(this.timer); this.timer = null; }

  pause(by = 'host') {
    need(this.status === 'live' && !this.paused, 'Nothing to pause.');
    this.remaining = Math.max(1000, this.deadline - Date.now());
    this.disarm();
    this.clearBots();
    this.paused = true;
    this.pausedBy = by;
    this.onEvent('pause', by === 'auto' ? 'Paused, nobody left to bid' : 'Paused by the host');
    this.onChange();
  }

  resume() {
    need(this.status === 'live' && this.paused, 'Not paused.');
    this.onEvent('pause', 'Resumed');
    this.paused = false;
    this.pausedBy = null;
    this.arm(this.remaining * SPEED, this.timerFn);
    this.thinkBots();
    this.onChange();
  }

  // ---------- auction ----------
  start() {
    need(this.status === 'lobby', 'Already started.');
    need(this.teams.size >= 2, 'You need at least 2 teams. Add a bot if you are short.');
    this.status = 'live';
    this.onEvent('start', `Auction started with ${this.teams.size} teams`);
    // Stars first, then everyone else in random order, so the early lots are exciting.
    const all = shuffle(PLAYERS.map((p) => p.id));
    let pool = all;
    if (this.settings.pool === 'quick') {
      // Keep the role mix sensible in the short game.
      const lots = Math.max(40, this.teams.size * 13); // enough for every team to fill an XI
      const want = {
        WK: Math.ceil(lots * 0.15), BAT: Math.ceil(lots * 0.26),
        AR: Math.ceil(lots * 0.25), BOWL: Math.ceil(lots * 0.34),
      };
      pool = all.filter((id) => want[PLAYERS[id].role]-- > 0);
    }
    const star = (id) => PLAYERS[id].rating >= 90;
    this.queue = [...pool.filter(star), ...pool.filter((id) => !star(id))];
    this.nextLot();
  }

  /** Most a team may bid, keeping enough back to fill a playing XI at the lowest base price. */
  maxBid(t) {
    if (t.squad.length >= this.settings.squadMax) return 0;
    const stillNeeded = Math.max(0, 11 - t.squad.length - 1);
    return Math.max(0, t.purse - stillNeeded * MIN_BASE);
  }

  nextBid() {
    return this.lot.leader ? this.lot.bid + increment(this.lot.bid) : PLAYERS[this.lot.id].base;
  }

  nextLot() {
    const affordable = (id) => [...this.teams.values()].some((t) => this.maxBid(t) >= PLAYERS[id].base);
    this.queue = this.queue.filter(affordable);
    if (!this.queue.length && this.round === 1) {
      // Unsold players come back once, but only if somebody is still short of an XI.
      this.round = 2;
      if ([...this.teams.values()].some((t) => t.squad.length < 11)) this.queue = this.unsold.filter(affordable);
    }
    if (!this.queue.length) return this.finish();
    this.lotNo++;
    this.lot = { id: this.queue.shift(), bid: 0, leader: null, passed: new Set(), state: 'open' };
    this.arm(this.settings.timer * 1000, () => this.hammer());
    this.thinkBots();
    this.onChange();
  }

  bid(key, amount) {
    const t = this.teams.get(key);
    need(t && this.status === 'live' && this.lot, 'The auction is not running.');
    need(!this.paused, 'The auction is paused.');
    need(this.lot.state === 'open', 'Too late, the hammer is down.');
    need(this.lot.leader !== key, 'You already have the top bid.');
    need(!this.lot.passed.has(key), 'You passed on this player.');
    need(Number.isInteger(amount) && amount % 5 === 0, 'That bid is not valid.');
    need(amount >= this.nextBid(), 'Someone got there first.');
    need(amount <= this.maxBid(t), 'That is over your maximum bid.');
    this.lot.bid = amount;
    this.lot.leader = key;
    this.lastActive = Date.now();
    this.arm(this.settings.timer * 1000, () => this.hammer());
    if (!this.closeIfDecided()) this.thinkBots();
    this.onChange();
  }

  pass(key) {
    const t = this.teams.get(key);
    need(t && this.status === 'live' && this.lot && this.lot.state === 'open', 'Nothing to pass on.');
    need(!this.paused, 'The auction is paused.');
    need(this.lot.leader !== key, 'You have the top bid.');
    this.lot.passed.add(key);
    this.closeIfDecided();
    this.onChange();
  }

  /** Bring the hammer down early when nobody is left who could still bid. */
  closeIfDecided() {
    const next = this.nextBid();
    const waiting = [...this.teams.values()].some((t) =>
      t.key !== this.lot.leader && !this.lot.passed.has(t.key) && this.maxBid(t) >= next &&
      (t.connected || Date.now() - t.leftAt < AWAY_MS));
    if (waiting) return false;
    this.hammer();
    return true;
  }

  hammer() {
    const { lot } = this;
    if (!lot || lot.state !== 'open') return;
    this.clearBots();
    if (lot.leader) {
      const t = this.teams.get(lot.leader);
      lot.state = 'sold';
      t.purse -= lot.bid;
      t.squad.push({ id: lot.id, price: lot.bid });
      t.xi = bestXI(t.squad.map((s) => s.id));
      this.log.unshift({ id: lot.id, team: t.key, price: lot.bid });
      this.onEvent('sale', `${PLAYERS[lot.id].name} to ${this.who(t)} for ₹${lot.bid / 100} Cr`);
    } else {
      lot.state = 'unsold';
      if (this.round === 1) this.unsold.push(lot.id);
      this.log.unshift({ id: lot.id, team: null, price: 0 });
    }
    this.arm(HAMMER_MS, () => this.nextLot());
    this.onChange();
  }

  /** Rank every team and name the winner. This is the only way an auction ends. */
  finish() {
    need(this.status === 'live', 'The auction is not running.');
    this.disarm();
    this.clearBots();
    this.status = 'done';
    this.paused = false;
    this.pausedBy = null;
    this.lot = null;

    const table = [...this.teams.values()]
      .map((t) => ({ team: t.key, score: t.xi.score, xiCount: t.xi.ids.length, purse: t.purse }))
      .sort((a, b) => b.score - a.score || b.purse - a.purse);
    table.forEach((r, i) => {
      const prev = table[i - 1];
      r.rank = prev && prev.score === r.score && prev.purse === r.purse ? prev.rank : i + 1;
    });

    const sales = this.log.filter((l) => l.team);
    const pick = (f) => sales.reduce((a, b) => (!a || f(b) > f(a) ? b : a), null);
    this.results = {
      table,
      // Same score AND same purse left = joint winners. Nobody bought anyone = no winner.
      winners: table[0].score > 0 ? table.filter((r) => r.rank === 1).map((r) => r.team) : [],
      // True when the top score was level and money left decided it.
      onPurse: table.length > 1 && table[0].score > 0 && table[0].score === table[1].score && table[1].rank !== 1,
      costliest: pick((s) => s.price),
      bargain: pick((s) => (PLAYERS[s.id].rating - 60) / Math.sqrt(s.price)),
    };
    const won = this.results.winners.map((k) => this.who(this.teams.get(k))).join(' and ');
    this.onEvent('finish', won ? `Finished. Winner: ${won}, ${table[0].score} points` : 'Finished with no winner');
    this.onChange();
  }

  playAgain() {
    need(this.status === 'done', 'The auction has not finished.');
    this.resetGame();
    this.onChange();
  }

  // ---------- bots ----------
  clearBots() { (this.botTimers || []).forEach(clearTimeout); this.botTimers = []; }

  thinkBots() {
    this.clearBots();
    const { lot } = this;
    if (!lot || lot.state !== 'open' || this.paused) return;
    for (const t of this.teams.values()) {
      if (!t.bot || lot.leader === t.key || lot.passed.has(t.key)) continue;
      const wants = this.nextBid() <= Math.min(this.maxBid(t), this.botValue(t, PLAYERS[lot.id]));
      const delay = (900 + Math.random() * (wants ? 2600 : 1500)) / SPEED;
      this.botTimers.push(setTimeout(() => {
        try {
          if (wants) this.bid(t.key, this.nextBid()); else this.pass(t.key);
        } catch (e) {
          if (!(e instanceof GameError)) console.error('[bot]', e);
        }
      }, delay));
    }
  }

  botValue(t, p) {
    const base = 40 + Math.pow(Math.max(0, p.rating - 68) / 29, 2.2) * this.settings.purse * 0.2;
    const have = t.squad.filter((s) => PLAYERS[s.id].role === p.role).length;
    const want = { WK: 2, BAT: 4, AR: 4, BOWL: 5 }[p.role];
    let v = base * t.taste * (have >= want ? 0.45 : 1.1);
    if (p.os && t.squad.filter((s) => PLAYERS[s.id].os).length >= 4) v *= 0.35;
    // With an XI in hand, only buy someone who would improve it.
    if (t.squad.length >= 11 && t.xi.ids.length === 11 && p.rating <= Math.min(...t.xi.ids.map((id) => PLAYERS[id].rating))) return 0;
    // Late on, spend what is left rather than finishing with an unfilled XI.
    if (t.squad.length < 11) v = Math.max(v, (t.purse / (11 - t.squad.length)) * 0.5);
    return Math.max(v, t.squad.length < 11 ? p.base : 0);
  }

  // ---------- what phones see (never includes tokens) ----------
  view() {
    const { lot } = this;
    return {
      code: this.code, status: this.status, host: this.host, settings: this.settings,
      paused: this.paused, round: this.round, lotNo: this.lotNo, left: this.queue.length,
      now: Date.now(), endsAt: this.paused ? 0 : this.deadline || 0,
      lot: lot && {
        id: lot.id, bid: lot.bid, leader: lot.leader, state: lot.state,
        passed: [...lot.passed], next: this.nextBid(),
      },
      teams: [...this.teams.values()].map((t) => ({
        key: t.key, owner: t.owner, bot: t.bot, connected: t.connected,
        purse: t.purse, squad: t.squad, score: t.xi.score, xi: t.xi.ids, maxBid: this.maxBid(t),
      })),
      log: this.log.slice(0, 30),
      results: this.results,
    };
  }

  /** One line for the open rooms list, or null if strangers should not see this room. */
  listing() {
    if (this.status === 'done' || !this.settings.listed || this.teams.size >= Object.keys(TEAMS).length) return null;
    return {
      code: this.code, host: this.teams.get(this.host)?.owner || 'Someone',
      taken: [...this.teams.keys()], timer: this.settings.timer, pool: this.settings.pool,
      status: this.status, paused: this.paused, lotNo: this.lotNo,
    };
  }

  destroy() { this.disarm(); this.clearBots(); }
}

module.exports = { Room, GameError, TEAMS, DEFAULTS, bestXI, increment };
