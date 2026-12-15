import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, validateLaunch, cleanLook, SHIP } from '../shared/sim.js';
import { buildGeo, collide } from '../shared/geo.js';
import { RAD, SKILLS, NEW_POINTS, NEW_MAX, SURF, ZL } from '../shared/constants.js';
import { hofRecord, pkPoints } from '../shared/scores.js';

test('new pilots get 100 skill points, at most 50 in one skill', () => {
  const s = validateLaunch({ guns: 90, traps: 90, speed: 90, braking: 90, shields: 90 });
  assert.ok(SKILLS.every(k => s[k] <= NEW_MAX));
  assert.ok(SKILLS.reduce((a, k) => a + s[k], 0) <= NEW_POINTS);
  const junk = validateLaunch({ guns: 'lots', speed: -5 });
  assert.ok(SKILLS.every(k => Number.isFinite(junk[k]) && junk[k] >= 0));
});

test('ship looks only take known hulls and colours', () => {
  const l = cleanLook({ hull: 'deathstar', color: 'javascript:alert(1)', trim: '#zzz', glow: 7 });
  assert.equal(l.hull, 'arrow');
  assert.match(l.color, /^#[0-9a-f]{6}$/i);
});

test('the rings have walls with gates in every ring', () => {
  const g = buildGeo(1234);
  for (let i = 1; i <= 5; i++) { assert.ok(g.gates[i].length >= 2); assert.ok(g.walls[i].length >= 1); }
  assert.ok(g.obs.length > 500);
});

// Fly straight at a wall segment of the given surface and see what it does to the ship.
function wallTest(surface) {
  for (let seed = 1; seed < 200; seed++) {
    const g = buildGeo(seed);
    for (let i = 1; i <= 5; i++) for (const w of g.walls[i]) {
      if (w.s !== surface || w.a1 - w.a0 < .2) continue;
      const a = (w.a0 + w.a1) / 2, R = RAD[i];
      const e = { x: Math.cos(a) * (R - 8), y: Math.sin(a) * (R - 8), vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, rad: 10 };
      if (g.obs.some(o => Math.hypot(o.x - e.x, o.y - e.y) < o.r + 30)) continue;
      const hit = collide(e, g);
      if (hit) return { e, hit, a };
    }
  }
  return null;
}
test('bouncy walls throw you back harder than metal ones', () => {
  const b = wallTest('bouncy'), m = wallTest('metal');
  assert.ok(b && m, 'found both kinds of wall');
  const back = ({ e, a }) => -(e.vx * Math.cos(a) + e.vy * Math.sin(a));
  assert.ok(back(b) > 250, `bouncy sends you back fast (${back(b)})`);
  assert.ok(back(m) < back(b), 'metal bounces less');
  assert.ok(SURF.metal.dmg > 0 && !SURF.bouncy.dmg);
});

function quietSim(extra = {}) { return createSim({ ...extra }, { bots: 0, wipeSeconds: 99999 }); }

test('hitting metal fast hurts; gently does not', () => {
  const sim = quietSim();
  const P = sim.addPlayer({ name: 'T', skills: validateLaunch({ guns: 20, traps: 20, speed: 20, braking: 20, shields: 20 }) });
  const w = sim.W.geo.walls[1].find(w => w.s === 'metal' && w.a1 - w.a0 > .3);
  assert.ok(w);
  const a = (w.a0 + w.a1) / 2;
  sim.W.mobs.length = 0; sim.W.geo.obs.length = 0; sim.W.geo.grid = new Map();
  P.input = { tx: 0, ty: 0, a: 0 };
  const fly = speed => { P.x = Math.cos(a) * (RAD[1] - 20); P.y = Math.sin(a) * (RAD[1] - 20); P.vx = Math.cos(a) * speed; P.vy = Math.sin(a) * speed; P.hull = 100; P.shield = 0; P.shieldT = -99; P.surfCd = 0; for (let i = 0; i < 20; i++) sim.update(1 / 60); return 100 - P.hull; };
  assert.equal(fly(60), 0);
  assert.ok(fly(400) > 5);
});

test('braking stops a moving ship faster than drifting', () => {
  const sim = quietSim();
  const P = sim.addPlayer({ name: 'T', skills: validateLaunch({ guns: 20, traps: 20, speed: 20, braking: 20, shields: 20 }) });
  sim.W.mobs.length = 0;
  const run = brake => { P.x = 0; P.y = 0; P.vx = 200; P.vy = 0; P.energy = 100; P.input = { tx: 0, ty: 0, a: 0, brake }; for (let i = 0; i < 30; i++) sim.update(1 / 60); return Math.hypot(P.vx, P.vy); };
  const drift = run(false), stop = run(true);
  assert.ok(stop < drift * .6, `brake ${stop} vs drift ${drift}`);
  assert.ok(SHIP.brake({ skills: { braking: 80 }, bn: {} }) > SHIP.brake({ skills: { braking: 10 }, bn: {} }));
});

test('skills cannot rise past the ring cap', () => {
  const sim = createSim({ fast: () => true }, { bots: 0, wipeSeconds: 99999 });
  const P = sim.addPlayer({ name: 'T', skills: { guns: 50, traps: 20, speed: 10, braking: 10, shields: 10 } });
  sim.W.mobs.length = 0;
  P.input = { tx: 1, ty: 0, a: 0, boost: true };
  for (let i = 0; i < 600; i++) { P.energy = 100; sim.update(1 / 60); }
  assert.ok(P.skills.speed <= ZL[1] || P.skills.speed <= ZL[0] + 50);
  assert.ok(P.skills.guns <= 100);
});

test('the leaderboard keeps the top ten and shooting down strong pilots pays more', () => {
  const list = [];
  for (let i = 0; i < 14; i++) hofRecord(list, { name: 'P' + i, score: i * 10, skills: { guns: 1, traps: 1, speed: 1, braking: 1, shields: 1 } }, 'w');
  assert.equal(list.length, 10); assert.equal(list[0].n, 'P13');
  const weak = { skills: { guns: 10, traps: 10, speed: 10, braking: 10, shields: 10 } }, strong = { skills: { guns: 90, traps: 90, speed: 90, braking: 90, shields: 90 } };
  assert.ok(pkPoints(strong) > pkPoints(weak));
  assert.ok(pkPoints(strong, 3) < pkPoints(strong));
});

test('a long busy session runs without errors', () => {
  let kills = 0;
  const sim = createSim({ fast: () => true }, { bots: 4, wipeSeconds: 99999 });
  const P = sim.addPlayer({ name: 'T', skills: validateLaunch({ guns: 50, traps: 10, speed: 20, braking: 10, shields: 10 }) });
  for (let i = 0; i < 3000; i++) {
    const m = sim.W.mobs[0]; P.input = { tx: 1, ty: .2, a: m ? Math.atan2(m.y - P.y, m.x - P.x) : 0, fire: true, shield: i % 120 < 10, brake: i % 200 < 20 };
    if (i % 90 === 0) sim.act(P, 'trap'); if (P.dead) sim.act(P, 'respawn'); if (P.pendingBoon) sim.act(P, 'boon', 0);
    sim.update(1 / 30);
  }
  for (const h of sim.W.humans) { assert.ok(Number.isFinite(h.x) && Number.isFinite(h.y)); assert.ok(Math.hypot(h.x, h.y) < RAD[6] + 50); kills += h.kills; }
  assert.ok(kills > 0, 'somebody shot something');
});

test('the online room sends snapshots', async () => {
  const { StarRoom } = await import('../server/src/room.js');
  const room = Object.create(StarRoom.prototype);
  Object.assign(room, { setMetadata() {}, onMessage() {}, setSimulationInterval() {}, clients: [] });
  room.onCreate({});
  const sent = []; const client = { sessionId: 'a', send: (t, m) => sent.push([t, m]) };
  room.onJoin(client, { name: 'Nova<b>', skills: { guns: 100 }, look: { hull: 'talon' } });
  room.clients = [client];
  for (let i = 0; i < 10; i++) room.tick(.05);
  const snap = sent.filter(s => s[0] === 'snap').pop()[1];
  assert.equal(sent[0][0], 'world'); assert.ok(snap.h.length >= 1); assert.equal(snap.h.find(h => h[0] === snap.you.id)[8], 'Novab');
  assert.ok(JSON.stringify(snap).length < 60000);
  room.onLeave(client); room.onDispose();
});
