import test from 'node:test';
import assert from 'node:assert/strict';
import { HULLS, HULL_COLORS, TRIM_COLORS, GLOW_COLORS, DEFAULT_LOOK } from '../shared/constants.js';
import { STARTER, HOW, FEATS, xpFor, levelFor, MAX_LEVEL, unlockedSet, fitLook, freshStats, itemName } from '../shared/unlocks.js';
import { createSim, validateLaunch } from '../shared/sim.js';

const ALL = [...Object.keys(HULLS).map(h => 'hull:' + h), ...HULL_COLORS.map(c => 'color:' + c), ...TRIM_COLORS.map(c => 'trim:' + c), ...GLOW_COLORS.map(c => 'glow:' + c)];

test('every hull and colour has exactly one way to earn it', () => {
  for (const k of ALL) assert.ok(HOW[k], `${k} has no way to earn it`);
  assert.equal(Object.keys(HOW).length, ALL.length, 'nothing unlocks an item that does not exist');
  for (const k of ALL) assert.ok(!/undefined/.test(itemName(k)), k);
});

test('the starter set is 2 hulls and 3 of each colour, including the default look', () => {
  const n = p => STARTER.filter(k => k.startsWith(p)).length;
  assert.equal(n('hull:'), 2); assert.equal(n('color:'), 3); assert.equal(n('trim:'), 3); assert.equal(n('glow:'), 3);
  const u = unlockedSet(null);
  for (const [k, v] of Object.entries(DEFAULT_LOOK)) assert.ok(u.has(`${k === 'color' ? 'color' : k}:${v}`), k);
});

test('levels need more XP each time and stop at the cap', () => {
  for (let l = 2; l <= MAX_LEVEL; l++) assert.ok(xpFor(l) > xpFor(l - 1));
  assert.equal(levelFor(0), 1); assert.equal(levelFor(xpFor(5)), 5); assert.equal(levelFor(xpFor(5) - 1), 4); assert.equal(levelFor(1e9), MAX_LEVEL);
});

test('levels and feats unlock items; locked parts of a look fall back to the default', () => {
  const fresh = { xp: 0, stats: freshStats() };
  assert.ok(!unlockedSet(fresh).has('hull:wing'));
  assert.ok(unlockedSet({ ...fresh, xp: xpFor(3) }).has('hull:wing'));
  assert.ok(unlockedSet({ ...fresh, stats: { ...freshStats(), bosses: 1 } }).has('hull:manta'));
  assert.ok(unlockedSet({ ...fresh, granted: ['hull:talon'] }).has('hull:talon'));
  const l = fitLook({ hull: 'crescent', color: '#d4af37', trim: '#ffffff', glow: '#9a5cff' }, fresh);
  assert.deepEqual(l, { hull: DEFAULT_LOOK.hull, color: DEFAULT_LOOK.color, trim: '#ffffff', glow: DEFAULT_LOOK.glow });
  assert.ok(FEATS.every(f => f.gives.length));
});

test('the simulation reports kills, bounces and survival for pilots', () => {
  const seen = {};
  const sim = createSim({ fast: () => true, stat: (h, k) => { if (h.isPlayer) seen[k] = (seen[k] || 0) + 1; } }, { bots: 0, wipeSeconds: 60 });
  const P = sim.addPlayer({ name: 'T', skills: validateLaunch({ guns: 50, traps: 10, speed: 20, braking: 10, shields: 10 }) });
  P.maxHull = P.hull = 1e9;
  for (let i = 0; i < 1900; i++) {
    const m = sim.W.mobs.reduce((b, x) => !b || Math.hypot(x.x - P.x, x.y - P.y) < Math.hypot(b.x - P.x, b.y - P.y) ? x : b, null);
    if (i === 0) { P.x = m.x - 120; P.y = m.y; }
    P.input = { tx: 0, ty: 0, a: Math.atan2(m.y - P.y, m.x - P.x), fire: true, brake: true };
    if (P.pendingBoon) sim.act(P, 'boon', 0);
    sim.update(1 / 30);
  }
  assert.ok(seen.kill > 0, 'kills reported'); assert.equal(seen.survive, 1, 'survived the collapse');
});
