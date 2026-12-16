// Experience and unlocks: hulls and colours a pilot earns. Purely cosmetic; skills and gear are unchanged.
// XP comes from points scored (summed over a pilot's whole career), plus bonuses for reaching each ring
// for the first time in a wipe and for surviving until the rings collapse. XP raises your pilot level,
// and levels unlock most items in a set order. The showiest items are earned by feats instead.
// Guests earn nothing. Today this is kept in the browser with the pilot; when online play goes live the
// server keeps it, like skills, and checks a ship's look against it.
import { HULLS, HULL_COLORS, TRIM_COLORS, GLOW_COLORS, DEFAULT_LOOK } from './constants.js';

export const MAX_LEVEL = 20;
export const RING_XP = [0, 20, 40, 70, 110, 160];   // the first time you reach each ring in a wipe
export const SURVIVE_XP = 150;                       // still flying when the rings collapse

// Total XP needed to reach a level (level 1 is free).
export const xpFor = lvl => lvl <= 1 ? 0 : Math.round(30 * (lvl - 1) ** 1.9);
export function levelFor(xp) { let l = 1; while (l < MAX_LEVEL && xp >= xpFor(l + 1)) l++; return l; }

// Names for colours, shown in the hangar.
export const COLOR_NAMES = {
  '#c9ced6': 'Steel', '#8a96a8': 'Slate', '#3a4252': 'Gunmetal', '#d24b3c': 'Signal Red', '#e8892a': 'Tangerine', '#e8c64a': 'Saffron',
  '#5ab06a': 'Moss', '#3a8fd0': 'Cobalt', '#7a5ad0': 'Iris', '#d05aa8': 'Orchid', '#f2f2f2': 'Snow', '#1c1c22': 'Void Black',
  '#2a6b6b': 'Deep Teal', '#6b3a1c': 'Rust', '#b07aff': 'Violet Drift', '#b8ae94': 'Bone', '#4a7a2a': 'Hive Green', '#7a0f22': 'Maw Red', '#d4af37': 'Champion Gold',
  '#ffffff': 'White', '#4dd2ff': 'Ion Blue', '#b65cff': 'Ultraviolet', '#ff5fa8': 'Neon Pink', '#00e0c0': 'Aqua', '#ff2a2a': 'Blood', '#ffb000': 'Fuse Amber',
  '#ff7a1a': 'Afterburn', '#7dff4a': 'Toxic', '#ffe27a': 'Sunlight', '#ff3040': 'Red Giant', '#00ffa0': 'Aurora', '#e0f4ff': 'Mirror',
  '#ff8adf': 'Bubblegum', '#ff9a3a': 'Ember', '#9a5cff': 'Event Horizon',
};

// Items are keyed 'hull:<id>', 'color:<hex>', 'trim:<hex>', 'glow:<hex>'.
export const STARTER = [
  'hull:arrow', 'hull:dart',
  'color:#c9ced6', 'color:#d24b3c', 'color:#3a8fd0',
  'trim:#e8892a', 'trim:#ffffff', 'trim:#4dd2ff',
  'glow:#4dd2ff', 'glow:#ff7a1a', 'glow:#7dff4a',
];

// What each level unlocks.
export const LEVEL_UNLOCKS = {
  2: ['color:#8a96a8', 'trim:#e8c64a'],
  3: ['hull:wing'],
  4: ['glow:#ff5fa8', 'color:#e8892a'],
  5: ['trim:#5ab06a', 'color:#f2f2f2'],
  6: ['hull:saucer'],
  7: ['color:#5ab06a', 'glow:#ffe27a'],
  8: ['trim:#d24b3c', 'color:#3a4252'],
  9: ['color:#e8c64a', 'glow:#b65cff'],
  10: ['hull:talon'],
  11: ['trim:#b65cff', 'color:#7a5ad0'],
  12: ['color:#2a6b6b', 'glow:#ffffff'],
  13: ['trim:#ff5fa8', 'color:#d05aa8'],
  14: ['color:#6b3a1c', 'trim:#3a4252'],
  15: ['glow:#ff3040', 'trim:#c9ced6'],
  16: ['color:#1c1c22'],
  17: ['trim:#00e0c0'],
  18: ['glow:#00ffa0'],
  20: ['hull:hornet'],
};

// Feats: deeds that unlock the rarest items. `st` is the pilot's lifetime stats.
export const FEATS = [
  { id: 'ring70', n: 'Into the Drift', d: 'Reach the 70 ring', ok: st => st.ring >= 2, gives: ['color:#b07aff'] },
  { id: 'ring80', n: 'Bone Collector', d: 'Reach the 80 ring', ok: st => st.ring >= 3, gives: ['color:#b8ae94'] },
  { id: 'ring90', n: 'Hive Mind', d: 'Reach the 90 ring', ok: st => st.ring >= 4, gives: ['color:#4a7a2a'] },
  { id: 'ring100', n: 'Into the Maw', d: 'Reach the 100 ring', ok: st => st.ring >= 5, gives: ['color:#7a0f22', 'glow:#9a5cff'] },
  { id: 'boss1', n: 'Giant Killer', d: 'Destroy a miniboss', ok: st => st.bosses >= 1, gives: ['hull:manta'] },
  { id: 'boss10', n: 'Monster Hunter', d: 'Destroy 10 minibosses', ok: st => st.bosses >= 10, gives: ['hull:crescent'] },
  { id: 'pk5', n: 'Ace', d: 'Shoot down 5 pilots', ok: st => st.pk >= 5, gives: ['trim:#ff2a2a'] },
  { id: 'mines50', n: 'Minelayer', d: 'Kill 50 aliens with mines', ok: st => st.mineKills >= 50, gives: ['trim:#ffb000'] },
  { id: 'deflect25', n: 'Mirror Shield', d: 'Deflect 25 shots', ok: st => st.deflects >= 25, gives: ['glow:#e0f4ff'] },
  { id: 'bounce100', n: 'Pinball', d: 'Bounce off bouncy walls or buoys 100 times', ok: st => st.bounces >= 100, gives: ['glow:#ff8adf'] },
  { id: 'survive', n: 'Last Light', d: 'Be flying when the rings collapse', ok: st => st.survived >= 1, gives: ['glow:#ff9a3a'] },
  { id: 'champion', n: 'Champion', d: 'Score 5,000 points in one wipe', ok: st => st.best >= 5000, gives: ['color:#d4af37'] },
];

export const freshStats = () => ({ ring: 0, bosses: 0, pk: 0, mineKills: 0, deflects: 0, bounces: 0, survived: 0, best: 0, kills: 0 });

// How each item is earned, for the hangar: 'Starter', 'Level 7' or a feat's description.
export const HOW = {};
for (const k of STARTER) HOW[k] = { starter: true, text: 'Starter' };
for (const [l, ks] of Object.entries(LEVEL_UNLOCKS)) for (const k of ks) HOW[k] = { level: +l, text: `Level ${l}` };
for (const f of FEATS) for (const k of f.gives) HOW[k] = { feat: f.id, text: `${f.n}: ${f.d}` };

// Everything a pilot has unlocked. `granted` holds items a pilot had before unlocks existed.
export function unlockedSet(p) {
  const out = new Set(STARTER), lvl = levelFor(p?.xp || 0), st = { ...freshStats(), ...(p?.stats || {}) };
  for (const [l, ks] of Object.entries(LEVEL_UNLOCKS)) if (lvl >= +l) ks.forEach(k => out.add(k));
  for (const f of FEATS) if (f.ok(st)) f.gives.forEach(k => out.add(k));
  for (const k of p?.granted || []) out.add(k);
  return out;
}
export const featsDone = p => { const st = { ...freshStats(), ...(p?.stats || {}) }; return FEATS.filter(f => f.ok(st)).map(f => f.id); };

// A look with anything locked swapped for the default.
export function fitLook(look, p) {
  const u = unlockedSet(p), l = { ...DEFAULT_LOOK, ...look };
  return {
    hull: u.has('hull:' + l.hull) && HULLS[l.hull] ? l.hull : DEFAULT_LOOK.hull,
    color: u.has('color:' + l.color) && HULL_COLORS.includes(l.color) ? l.color : DEFAULT_LOOK.color,
    trim: u.has('trim:' + l.trim) && TRIM_COLORS.includes(l.trim) ? l.trim : DEFAULT_LOOK.trim,
    glow: u.has('glow:' + l.glow) && GLOW_COLORS.includes(l.glow) ? l.glow : DEFAULT_LOOK.glow,
  };
}

// Describe an item for messages: 'the Swallow hull', 'the Bone hull colour'.
export function itemName(k) {
  const [kind, id] = k.split(':');
  if (kind === 'hull') return `the ${HULLS[id]?.n || id} hull`;
  return `the ${COLOR_NAMES[id] || id} ${{ color: 'hull colour', trim: 'trim', glow: 'engine glow' }[kind]}`;
}
