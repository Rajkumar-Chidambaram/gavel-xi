'use strict';
const crypto = require('crypto');
const path = require('path');

const MIN_LENGTH = 12;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

/**
 * Read-only monitoring. Off until ADMIN_PASSWORD is set in the environment, and the
 * password is only ever sent in a header, so it never lands in an address or a log.
 */
class Admin {
  constructor() {
    this.startedAt = Date.now();
    this.totals = { rooms: 0, started: 0, finished: 0, joins: 0, sales: 0, peakOnline: 0 };
    // Separate lists, so a burst of sales cannot push out who joined or won.
    this.events = [];
    this.sales = [];
    this.nextId = 1;
  }

  note(code, kind, text) {
    const list = kind === 'sale' ? this.sales : this.events;
    list.unshift({ id: this.nextId++, at: Date.now(), code, kind, text });
    if (list.length > 200) list.pop();
    if (kind === 'sale') this.totals.sales++;
    else console.log(new Date().toISOString(), `[room ${code}] ${text}`);
    if (kind === 'create') this.totals.rooms++;
    if (kind === 'join') this.totals.joins++;
    if (kind === 'start') this.totals.started++;
    if (kind === 'finish') this.totals.finished++;
  }

  online(n) { this.totals.peakOnline = Math.max(this.totals.peakOnline, n); }

  routes(app, { rooms, io, teams, players }) {
    app.get('/admin', (_req, res) => {
      res.set({ 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' });
      res.sendFile(path.join(__dirname, 'admin.html'));
    });

    app.get('/api/admin', (req, res) => {
      res.set('Cache-Control', 'no-store');
      const password = process.env.ADMIN_PASSWORD || '';
      if (password.length < MIN_LENGTH) return res.status(503).json({ error: 'setup' });
      const given = /^Bearer (.+)$/.exec(req.get('authorization') || '')?.[1] || '';
      let plain = '';
      try { plain = decodeURIComponent(given); } catch { /* treated as a wrong password */ }
      if (!crypto.timingSafeEqual(sha(plain), sha(password))) {
        // Slow every wrong guess down. With 12+ characters that makes guessing hopeless.
        return setTimeout(() => res.status(401).json({ error: 'password' }), 700);
      }
      const team = (k) => teams[k]?.name || k;
      return res.json({
        now: Date.now(), startedAt: this.startedAt, totals: this.totals,
        online: io.engine.clientsCount, memoryMb: Math.round(process.memoryUsage().rss / 1048576),
        rooms: [...rooms.values()].reverse().map((r) => ({
          code: r.code, status: r.status, paused: r.paused, createdAt: r.createdAt, listed: r.settings.listed,
          host: r.teams.get(r.host)?.owner || null, lotNo: r.lotNo, left: r.queue.length, settings: r.settings,
          lot: r.lot && { name: players[r.lot.id].name, bid: r.lot.bid, leader: r.lot.leader && team(r.lot.leader), state: r.lot.state },
          winners: r.results ? r.results.winners.map(team) : null,
          teams: [...r.teams.values()].sort((a, b) => b.xi.score - a.xi.score).map((t) => ({
            name: team(t.key), color: teams[t.key].color, owner: t.owner, bot: t.bot, connected: t.connected,
            host: r.host === t.key, purse: t.purse, squad: t.squad.length, score: t.xi.score,
          })),
        })),
        events: this.events, sales: this.sales,
      });
    });
  }
}

module.exports = { Admin };
