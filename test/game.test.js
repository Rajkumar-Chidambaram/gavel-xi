'use strict';
process.env.GAME_SPEED = '400';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Room, DEFAULTS, bestXI } = require('../game');
const { PLAYERS } = require('../players');

const pick = (role, n, os = false) => PLAYERS.filter((p) => p.role === role && p.os === os).slice(0, n).map((p) => p.id);
const until = async (f) => { for (let i = 0; i < 4000 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), 'timed out'); };

function live(n = 2) {
  const r = new Room('TEST', () => {});
  ['mum', 'che', 'ben'].slice(0, n).forEach((k) => r.setConnected(r.addTeam(k, k).key, true));
  r.start();
  return r;
}

test('best XI obeys role and overseas limits', () => {
  const role = (ids, f) => ids.filter((i) => f(PLAYERS[i])).length;
  const xi = bestXI([...pick('BAT', 8), ...pick('WK', 2), ...pick('BOWL', 4), ...pick('AR', 3), ...pick('AR', 6, true)]).ids;
  assert.equal(xi.length, 11);
  assert.ok(role(xi, (p) => p.os) <= 4);
  assert.ok(role(xi, (p) => p.role === 'WK') >= 1);
  assert.ok(role(xi, (p) => p.role === 'BOWL' || p.role === 'AR') >= 5);
  assert.equal(bestXI(pick('BAT', 11)).ids.length, 6, 'eleven batters fill only six places');
  assert.equal(bestXI([]).score, 0);
});

test('bids: too low, over max, own bid and paused are refused', () => {
  const r = live();
  const base = PLAYERS[r.lot.id].base;
  assert.throws(() => r.bid('mum', base - 5));
  assert.throws(() => r.bid('mum', 10000), /maximum/);
  r.bid('mum', base);
  assert.throws(() => r.bid('mum', base + 100), /already/);
  assert.throws(() => r.bid('che', base), /first/);
  r.pause();
  assert.throws(() => r.bid('che', r.nextBid()), /paused/);
  r.resume();
  r.bid('che', r.nextBid());
  assert.equal(r.lot.leader, 'che');
  r.destroy();
});

test('everyone else passing sells at once', () => {
  const r = live();
  r.bid('mum', r.nextBid());
  const { bid } = r.lot;
  r.pass('che');
  assert.equal(r.lot.state, 'sold');
  assert.equal(r.teams.get('mum').purse, 10000 - bid);
  r.destroy();
});

test('host ending early still names a winner', () => {
  const r = live();
  r.bid('che', r.nextBid());
  r.pass('mum');
  r.finish();
  assert.deepEqual(r.results.winners, ['che']);
  r.playAgain();
  assert.equal(r.status, 'lobby');
  assert.equal(r.teams.get('che').purse, 10000);
});

test('ties: purse decides, then joint winners; no sales means no winner', () => {
  const r = live();
  for (const k of ['mum', 'che']) r.teams.get(k).xi = { score: 500, ids: [] };
  r.teams.get('che').purse = 200; r.teams.get('mum').purse = 100;
  r.finish();
  assert.deepEqual(r.results.winners, ['che']);
  assert.equal(r.results.onPurse, true);

  const j = live();
  for (const k of ['mum', 'che']) j.teams.get(k).xi = { score: 500, ids: [] };
  j.finish();
  assert.deepEqual(j.results.winners.sort(), ['che', 'mum']);

  const z = live();
  z.finish();
  assert.deepEqual(z.results.winners, []);
});

test('full bot auctions always end with a winner and valid books', async () => {
  for (const [bots, pool] of [[1, 'quick'], [4, 'full'], [9, 'full'], [9, 'quick']]) {
    const r = new Room('BOTS', () => {});
    r.addTeam('mum', 'Human'); r.setConnected('mum', true);
    for (let i = 0; i < bots; i++) r.addBot();
    r.updateSettings({ pool });
    r.teams.get('mum').bot = true; // let the machine play the human's seat too
    r.teams.get('mum').connected = true;
    r.start();
    await until(() => r.status === 'done');
    assert.ok(r.results.winners.length >= 1);
    const sold = [];
    for (const t of r.teams.values()) {
      assert.ok(t.purse >= 0 && t.squad.length <= r.settings.squadMax);
      assert.equal(t.purse + t.squad.reduce((a, s) => a + s.price, 0), r.settings.purse);
      sold.push(...t.squad.map((s) => s.id));
    }
    assert.equal(new Set(sold).size, sold.length, 'no player sold twice');
    console.log(`${bots + 1} teams, ${pool}: ${r.lotNo} lots, squads ${[...r.teams.values()].map((t) => t.squad.length)}, scores ${r.results.table.map((x) => x.score)}`);
  }
});

test('new rooms use the defaults and list themselves until hidden, full or finished', () => {
  const r = new Room('LIST', () => {});
  r.setConnected(r.addTeam('mum', 'Asha').key, true);
  assert.deepEqual(r.settings, DEFAULTS);
  assert.equal(r.listing().host, 'Asha');
  r.updateSettings({ listed: false });
  assert.equal(r.listing(), null);
  r.updateSettings({ listed: true, timer: 7 });
  assert.equal(r.settings.timer, 10, 'values outside the allowed list are ignored');
  r.setConnected('mum', false);
  assert.ok(r.listing(), 'still listed while its host is on the home screen');
  r.setConnected('mum', true);
  r.addBot();
  r.start();
  assert.equal(r.listing().status, 'live', 'late joiners can take a free team');
  r.finish();
  assert.equal(r.listing(), null);
  r.destroy();
});

test('every player has IPL stats', () => {
  for (const p of PLAYERS) assert.ok(p.stats && p.stats.m > 0, p.name);
});

test('stepping out mid-auction keeps the seat, moves the host and does not hold up the lot', () => {
  const r = live();
  r.bid('che', r.nextBid());
  r.setConnected('mum', false);
  r.stepOut('mum');
  assert.equal(r.host, 'che');
  assert.ok(r.teams.has('mum'));
  assert.equal(r.lot.state, 'sold');
  r.setConnected('mum', true);
  assert.equal(r.teams.get('mum').purse, 10000);
  r.destroy();
});

test('the auction runs to a winner with only bots left, and pauses when nobody is left', async () => {
  const r = new Room('AWAY', () => {});
  r.setConnected(r.addTeam('mum', 'Asha').key, true);
  r.addBot();
  r.updateSettings({ pool: 'quick' });
  r.start();
  r.setConnected('mum', false);
  r.stepOut('mum');
  assert.equal(r.paused, false);
  await until(() => r.status === 'done');
  assert.equal(r.results.winners.length, 1);

  const h = live();
  h.setConnected('mum', false);
  assert.equal(h.paused, false);
  h.setConnected('che', false);
  assert.equal(h.paused, true);
  h.setConnected('che', true);
  assert.equal(h.paused, false);
  h.destroy();
});

test('every player has a flag picture, and only overseas players have a foreign one', () => {
  const fs = require('node:fs');
  for (const p of PLAYERS) {
    assert.ok(p.flag, p.name);
    assert.equal(p.flag.code !== 'in', p.os, p.name);
    assert.ok(fs.existsSync(`${__dirname}/../public/flags/${p.flag.code}.svg`), p.flag.code);
  }
});
