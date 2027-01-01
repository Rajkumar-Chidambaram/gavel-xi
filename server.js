'use strict';
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { Room, GameError, TEAMS, DEFAULTS } = require('./game');
const { PLAYERS } = require('./players');
const { Admin } = require('./admin');

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 300;
const IDLE_MS = 30 * 60 * 1000; // delete a room this long after the last phone leaves

const log = (...a) => console.log(new Date().toISOString(), ...a);

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (_req, res) => res.json({
  ok: true, rooms: rooms.size,
  // Auctions a restart would interrupt: check this is 0 before deploying.
  live: [...rooms.values()].filter((r) => r.status === 'live' && !r.paused).length,
}));
app.get('/api/data', (_req, res) => res.json({ players: PLAYERS, teams: TEAMS, defaults: DEFAULTS }));

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e4, pingInterval: 10000, pingTimeout: 8000 });

/** Rooms live in memory: a server restart ends any auction in progress. */
const rooms = new Map();

const admin = new Admin();
admin.routes(app, { rooms, io, teams: TEAMS, players: PLAYERS });

function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O
  let code;
  do { code = Array.from({ length: 4 }, () => abc[crypto.randomInt(abc.length)]).join(''); } while (rooms.has(code));
  return code;
}

function cleanName(v) {
  const s = String(v ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16);
  if (!s) throw new GameError('Type your name first.');
  return s;
}

function findRoom(code) {
  const room = rooms.get(String(code ?? '').trim().toUpperCase());
  if (!room) throw new GameError('No room with that code. Check it with your host.');
  return room;
}

io.on('connection', (socket) => {
  admin.online(io.engine.clientsCount);
  let room = null;
  let key = null;
  let hits = 0;
  const bucket = setInterval(() => { hits = 0; }, 1000);

  /** Wraps each event: rate limit, error handling, and one reply shape for the client. */
  const on = (event, fn) => socket.on(event, (data, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (++hits > 20) throw new GameError('Slow down a little.');
      reply({ ok: true, ...(fn(data && typeof data === 'object' ? data : {}) || {}) });
    } catch (e) {
      if (!(e instanceof GameError)) log(`[error] ${event}`, e);
      reply({ ok: false, error: e instanceof GameError ? e.message : 'Something went wrong. Try again.' });
    }
  });

  const sit = (r, t) => {
    room = r; key = t.key;
    socket.join(r.code);
    socket.data.seat = `${r.code}:${t.key}`;
    r.setConnected(t.key, true);
    socket.emit('state', r.view());
    return { code: r.code, token: t.token, me: t.key };
  };

  const stand = () => {
    if (!room) return;
    const r = room; const k = key;
    room = null; key = null;
    const seat = socket.data.seat;
    socket.data.seat = null;
    socket.leave(r.code);
    // The same person may have a second tab open; only mark them gone when the last one closes.
    const still = [...io.sockets.sockets.values()].some((s) => s.data.seat === seat);
    if (!still) r.setConnected(k, false);
  };

  const mine = () => {
    if (!room || !room.teams.has(key)) throw new GameError('You are not in a room.');
    return room;
  };
  const asHost = () => {
    const r = mine();
    if (r.host !== key) throw new GameError('Only the host can do that.');
    return r;
  };

  on('peek', ({ code }) => {
    const r = findRoom(code);
    return { code: r.code, status: r.status, taken: [...r.teams.keys()] };
  });

  on('rooms', () => ({
    // Newest first, and capped so the list stays readable on a phone.
    rooms: [...rooms.values()].reverse().map((r) => r.listing()).filter(Boolean).slice(0, 50),
  }));

  /** The rooms this phone still has a team in. Needs each seat's secret token. */
  on('mine', ({ seats }) => ({
    rooms: (Array.isArray(seats) ? seats.slice(0, 20) : []).flatMap((s) => {
      const r = rooms.get(String(s?.code ?? ''));
      const t = r && r.humans().find((x) => x.token === s.token);
      return t ? [{ code: r.code, team: t.key, status: r.status, paused: r.paused, lotNo: r.lotNo, count: r.teams.size }] : [];
    }),
  }));

  on('create', ({ name, team }) => {
    const owner = cleanName(name);
    if (rooms.size >= MAX_ROOMS) throw new GameError('The server is full. Try again later.');
    const code = newCode();
    if (!Object.hasOwn(TEAMS, team)) throw new GameError('Pick a team.');
    admin.note(code, 'create', `Room created by ${owner}`);
    const r = new Room(code, () => io.to(code).emit('state', r.view()), (kind, text) => admin.note(code, kind, text));
    const t = r.addTeam(team, owner); // throws before the room is stored if the team is invalid
    stand();
    rooms.set(code, r);
    return sit(r, t);
  });

  on('join', ({ code, name, team }) => {
    const r = findRoom(code);
    const t = r.addTeam(team, cleanName(name));
    stand();
    return sit(r, t);
  });

  on('rejoin', ({ code, token }) => {
    const r = findRoom(code);
    const t = [...r.teams.values()].find((x) => !x.bot && x.token === token);
    if (!t) throw new GameError('Your seat in that room is gone.');
    stand();
    return sit(r, t);
  });

  on('leave', ({ keep }) => {
    const r = mine(); const k = key;
    stand();
    if (r.status === 'lobby' && !keep) r.removeTeam(k);
    else r.stepOut(k); // the seat is kept, so they can come back
    if (!r.humans().length) { r.destroy(); rooms.delete(r.code); admin.note(r.code, 'close', 'Room closed, everyone left'); }
  });

  on('settings', (s) => asHost().updateSettings(s));
  on('addBot', () => asHost().addBot());
  on('remove', ({ team }) => {
    const r = asHost();
    if (team === key) throw new GameError('Use Leave to give up your own team.');
    r.removeTeam(team);
    for (const s of io.sockets.sockets.values()) {
      if (s.data.seat === `${r.code}:${team}`) { s.emit('removed'); s.disconnect(true); }
    }
  });
  on('start', () => { const r = asHost(); r.start(); });
  on('bid', ({ amount, lot }) => {
    const r = mine();
    // A tap meant for the last player must never land on the next one.
    if (!r.lot || r.lotNo !== lot) throw new GameError('Too late, that lot is closed.');
    r.bid(key, amount);
  });
  on('pass', ({ lot }) => {
    const r = mine();
    if (!r.lot || r.lotNo !== lot) throw new GameError('That lot is closed.');
    r.pass(key);
  });
  on('pause', () => asHost().pause());
  on('resume', () => asHost().resume());
  on('finish', () => { const r = asHost(); if (r.status === 'live') admin.note(r.code, 'end', 'Host ended the auction early'); r.finish(); });
  on('again', () => asHost().playAgain());

  socket.on('disconnect', () => { clearInterval(bucket); stand(); });
});

setInterval(() => {
  for (const [code, r] of rooms) {
    r.checkHost();
    if (!r.humans().some((t) => t.connected) && Date.now() - r.lastActive > IDLE_MS) {
      r.destroy();
      rooms.delete(code);
      admin.note(code, 'close', 'Room closed after 30 minutes empty');
    }
  }
}, 5000).unref();

server.listen(PORT, () => log(`Gavel XI is running: http://localhost:${PORT}`));

process.on('SIGTERM', () => { io.close(); server.close(() => process.exit(0)); });
