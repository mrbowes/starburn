// Shared game data and math for Starburn. Used by the browser and the game server.
// docs/GAME_RULES.md is the design source of truth: change the rules there first, then here.
export const TAU = Math.PI * 2;
export const rnd = (a, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const ri = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const hyp = Math.hypot;
export const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };

/* ---------- the rings ---------- */
// Ring labels, outer radius of each ring, and how wide a gate in a ring wall is.
export const ZL = [50, 60, 70, 80, 90, 100];
export const RAD = [0, 800, 1700, 2700, 3800, 5000, 6300];
export const WALL_T = 16, GATE_W = 110;
export const GATES = [0, 2, 2, 3, 3, 4];           // gates in the wall at the inner edge of each ring
export const ZNAME = ['Haven Dock', 'The Shoals', 'Violet Drift', 'The Boneyard', 'Hive Reach', 'The Maw'];
export const ZDESC = [
  'A battered station ring. Nobody can hurt another pilot here.',
  'Tumbling rock and scavenger swarms.',
  'A glowing nebula where jelly-things drift and spit.',
  'The wrecks of an alien fleet, still crawling with crew.',
  'Living walls. Something here is breeding.',
  'Nothing out here should exist. It is watching you.',
];
// Colours for each ring: space, nebula, star tint, and the light of its walls.
export const ZCOL = [
  { space: '#04060c', neb: ['#16243a', '#0e1a2c'], star: '#cfe0ff', glow: '#6fa8ff' },
  { space: '#05070b', neb: ['#1d2830', '#2a2a22'], star: '#e8e2d0', glow: '#9fc7d8' },
  { space: '#08040f', neb: ['#3a1a5a', '#24104a'], star: '#e6d0ff', glow: '#c08aff' },
  { space: '#060806', neb: ['#1e3020', '#33301a'], star: '#d8ffcf', glow: '#9cff7a' },
  { space: '#0d0408', neb: ['#5a1636', '#3a0c2a'], star: '#ffd0e6', glow: '#ff5fa8' },
  { space: '#020103', neb: ['#2a0a3a', '#0a2a2a'], star: '#fff6c8', glow: '#ffe27a' },
];
export const zoneIdx = r => { for (let i = 5; i > 0; i--) if (r >= RAD[i]) return i; return 0; };
export const zoneOf = e => zoneIdx(hyp(e.x, e.y));

/* ---------- walls and obstacles ---------- */
// What a surface does when a ship hits it. bounce: how much speed comes back (1 = all of it).
// dmg: damage per unit of impact speed above `soft`. Every surface also has a look in the client.
export const SURF = {
  metal:  { n: 'Hull plating',   bounce: .35, soft: 90, dmg: .15, d: 'Hard metal. Hitting it fast damages you.' },
  bouncy: { n: 'Bounce field',   bounce: 1.12, soft: 9e9, dmg: 0, d: 'Springy energy lattice. Throws you back faster than you came in.' },
  shock:  { n: 'Arc fence',      bounce: .6, soft: 0, dmg: 0, shock: 8, drain: 18, d: 'Crackling current. Stings your shields and drains energy.' },
  slime:  { n: 'Bio-membrane',   bounce: .08, soft: 0, dmg: 0, stick: 1.3, acid: 3, d: 'Living tissue. Sticks to your hull and slows you to a crawl.' },
  warp:   { n: 'Warp veil',      bounce: 0, soft: 0, dmg: 0, warp: 1, d: 'A tear in space. Flings you somewhere else in the ring.' },
};
// Chance of each surface for the wall at the inner edge of each ring.
export const WALL_MIX = [null,
  { metal: .7, bouncy: .3 },
  { metal: .5, bouncy: .3, shock: .2 },
  { metal: .4, bouncy: .2, shock: .4 },
  { metal: .2, bouncy: .2, shock: .2, slime: .4 },
  { bouncy: .2, shock: .3, slime: .3, warp: .2 },
];
// Cover in each ring: kind, surface, size range. `well` pulls ships in.
export const ZOBS = [
  [{ k: 'buoy', s: 'bouncy', r: [12, 18] }, { k: 'crate', s: 'metal', r: [14, 22] }],
  [{ k: 'rock', s: 'metal', r: [16, 44] }, { k: 'rock', s: 'metal', r: [12, 26] }, { k: 'buoy', s: 'bouncy', r: [12, 18] }],
  [{ k: 'crystal', s: 'shock', r: [14, 30] }, { k: 'rock', s: 'metal', r: [16, 40] }, { k: 'buoy', s: 'bouncy', r: [12, 20] }, { k: 'well', s: 'metal', r: [14, 18] }],
  [{ k: 'wreck', s: 'metal', r: [24, 50] }, { k: 'crystal', s: 'shock', r: [14, 28] }, { k: 'well', s: 'metal', r: [14, 20] }],
  [{ k: 'polyp', s: 'slime', r: [18, 40] }, { k: 'spore', s: 'bouncy', r: [12, 22] }, { k: 'wreck', s: 'metal', r: [22, 44] }],
  [{ k: 'eye', s: 'slime', r: [20, 44] }, { k: 'shard', s: 'shock', r: [14, 30] }, { k: 'rift', s: 'warp', r: [18, 26] }, { k: 'well', s: 'metal', r: [16, 22] }],
];
export const OBS_DENSITY = 70000;   // world area per obstacle
export const WELL = { range: 260, pull: 190 };

/* ---------- pilots ---------- */
export const SKILLS = ['guns', 'traps', 'speed', 'braking', 'shields'];
export const SKN = { guns: 'Firepower: Guns', traps: 'Firepower: Traps', speed: 'Speed', braking: 'Braking', shields: 'Shields' };
export const SKD = {
  guns: 'Damage, accuracy and rate of fire of your guns. Rises when your shots hit.',
  traps: 'Mine damage, blast size, how many you can lay and how fast they arm. Rises when mines hurt something.',
  speed: 'Thrust, top speed and afterburner. Rises as you fly fast.',
  braking: 'Brake power, turning and energy use. Rises when you brake hard.',
  shields: 'Shield strength, recharge and the deflect window. Rises as your shields take hits.',
};
export const NEW_POINTS = 100, NEW_MAX = 50;  // a new pilot spends 100 points, at most 50 in one skill
export const HULL = 100;
export const BOTNAMES = ['Vexa', 'Kestrel', 'Orrin Vael', 'Dusk', 'Jinx', 'Halcyon', 'Mara-7', 'Corvo'];

// Ship looks. Hulls are shapes; colours are picked freely from these palettes. More come as unlocks later.
export const HULLS = {
  dart: { n: 'Dart', d: 'Slim needle.' },
  arrow: { n: 'Arrowhead', d: 'Classic delta.' },
  wing: { n: 'Swallow', d: 'Swept wings.' },
  saucer: { n: 'Saucer', d: 'Round and stubborn.' },
  talon: { n: 'Talon', d: 'Forward-swept claws.' },
  manta: { n: 'Manta', d: 'Broad gliding wings.' },
  crescent: { n: 'Crescent', d: 'A blade curved like a new moon.' },
  hornet: { n: 'Hornet', d: 'Banded and mean.' },
};
// Every colour a pilot can have. Most start locked; shared/unlocks.js says how each is earned.
// The first of each list is the default and the fallback for anything unknown.
export const HULL_COLORS = ['#c9ced6', '#8a96a8', '#3a4252', '#d24b3c', '#e8892a', '#e8c64a', '#5ab06a', '#3a8fd0', '#7a5ad0', '#d05aa8', '#f2f2f2', '#1c1c22',
  '#2a6b6b', '#6b3a1c', '#b07aff', '#b8ae94', '#4a7a2a', '#7a0f22', '#d4af37'];
export const TRIM_COLORS = ['#e8892a', '#e8c64a', '#ffffff', '#d24b3c', '#5ab06a', '#4dd2ff', '#b65cff', '#ff5fa8', '#3a4252', '#c9ced6',
  '#00e0c0', '#ff2a2a', '#ffb000'];
export const GLOW_COLORS = ['#4dd2ff', '#ff7a1a', '#7dff4a', '#ff5fa8', '#b65cff', '#ffe27a', '#ffffff', '#ff3040',
  '#00ffa0', '#e0f4ff', '#ff8adf', '#ff9a3a', '#9a5cff'];
export const DEFAULT_LOOK = { hull: 'arrow', color: '#c9ced6', trim: '#e8892a', glow: '#4dd2ff' };

/* ---------- guns ---------- */
// Gun modules. Tiers Mk I–IV need Guns skill 0/75/90/100 to fit, like Ashring's weapon tiers.
export const GUNS = {
  blaster: { n: ['Blaster', 'Heavy Blaster', 'Ion Blaster', 'Nova Blaster'], cd: .2, dmg: [7, 10, 14, 19], speed: 760, life: .9, spread: .03, d: 'Fast, reliable bolts.' },
  scatter: { n: ['Scattergun', 'Flak Cannon', 'Shredder', 'Starburst'], cd: .55, dmg: [4, 6, 8, 11], speed: 640, life: .5, spread: .32, pellets: 5, d: 'A short-range cone of pellets.' },
  rail: { n: ['Railgun', 'Lance', 'Mass Driver', 'Singularity Lance'], cd: .9, dmg: [22, 32, 45, 62], speed: 1600, life: .7, spread: 0, pierce: 3, d: 'Slow to fire; punches through several targets.' },
  plasma: { n: ['Plasma Thrower', 'Plasma Cannon', 'Sun Cannon', 'Corona'], cd: .45, dmg: [10, 15, 21, 29], speed: 460, life: 1.1, spread: .05, splash: 46, d: 'Slow balls of plasma that splash.' },
};
export const GUN_TYPES = Object.keys(GUNS);
export const TIER_REQ = [0, 75, 90, 100], TIER_N = ['Mk I', 'Mk II', 'Mk III', 'Mk IV'];
export const TIER_C = ['#a8b4c4', '#d2dae6', '#eef2f8', '#ffffff'];
export const gunName = g => GUNS[g.type].n[g.tier] + (g.lvl ? ' +' + g.lvl : '');
export const hitChance = (h) => clamp(.55 + h.skills.guns * .0042, .5, .97);
export const sensorRange = h => 420 + h.skills.shields * .5 + h.skills.speed * .5; // how far you can see

/* ---------- power-ups ---------- */
// Picked up by flying through them. Timed ones stack time if you grab another.
export const POWERUPS = {
  overdrive: { n: 'Overdrive', kind: 'w', t: 18, c: '#ffb347', d: '+60% rate of fire' },
  twin: { n: 'Twin-link', kind: 'w', t: 18, c: '#ffe27a', d: 'Every shot fires twice' },
  seeker: { n: 'Seeker rounds', kind: 'w', t: 15, c: '#7dff4a', d: 'Shots curve toward targets' },
  overcharge: { n: 'Overcharge', kind: 's', t: 25, c: '#4dd2ff', d: 'Shields refilled, +60% capacity' },
  reflector: { n: 'Reflector', kind: 's', t: 8, c: '#b65cff', d: 'Shields deflect every shot' },
  nanites: { n: 'Nanite swarm', kind: 's', t: 0, c: '#5ab06a', d: 'Repairs 35 hull' },
};
export const POWERUP_IDS = Object.keys(POWERUPS);

/* ---------- aliens ---------- */
// beh: rammer (charges you), swarm (fast little rammers in packs), shooter (keeps distance and fires),
// lancer (long wind-up, then a dash), tank (slow, armored, fires spreads), phaser (blinks near you),
// brood (spawns swarmers). Speeds are per second; `shot` is projectile speed.
export const MT = {
  drone:    { n: 'Scrap Drone', beh: 'rammer', hp: 22, dmg: 7, spd: 150, rad: 11, col: '#a8b4c4', eye: '#ff5a3a' },
  mite:     { n: 'Hull Mite', beh: 'swarm', hp: 9, dmg: 4, spd: 230, rad: 7, col: '#8a96a8', eye: '#ffb347' },
  scav:     { n: 'Scavenger', beh: 'rammer', hp: 34, dmg: 10, spd: 175, rad: 13, col: '#b08a5a', eye: '#ffe27a' },
  spitter:  { n: 'Spitter', beh: 'shooter', hp: 28, dmg: 8, spd: 120, rad: 12, col: '#7ab05a', eye: '#d0ff5a', range: 420, shot: 380 },
  jelly:    { n: 'Void Jelly', beh: 'rammer', hp: 46, dmg: 12, spd: 95, rad: 17, col: '#c08aff', eye: '#ffffff', shock: 1 },
  lancer:   { n: 'Lancer', beh: 'lancer', hp: 40, dmg: 18, spd: 120, rad: 13, col: '#d24b3c', eye: '#ffe27a' },
  hulk:     { n: 'Wreck Hulk', beh: 'tank', hp: 120, dmg: 10, spd: 70, rad: 22, col: '#6a7a6a', eye: '#9cff7a', armor: 6, range: 460, shot: 340 },
  brood:    { n: 'Broodmother', beh: 'brood', hp: 140, dmg: 14, spd: 60, rad: 24, col: '#a8345a', eye: '#ff5fa8' },
  swarmer:  { n: 'Swarmling', beh: 'swarm', hp: 14, dmg: 6, spd: 250, rad: 8, col: '#d05aa8', eye: '#ffffff' },
  hivelord: { n: 'Hivelord', beh: 'shooter', hp: 70, dmg: 13, spd: 110, rad: 16, col: '#e05a8a', eye: '#fff3a0', range: 480, shot: 420, armor: 3 },
  wraith:   { n: 'Void Wraith', beh: 'phaser', hp: 60, dmg: 15, spd: 160, rad: 14, col: '#3a2a5a', eye: '#4dffd2', range: 380, shot: 460 },
  watcher:  { n: 'Watcher', beh: 'tank', hp: 190, dmg: 22, spd: 55, rad: 26, col: '#e8dca0', eye: '#ff2a5a', armor: 10, range: 620, shot: 520 },
};
export const ZMOBS = [['drone', 'mite', 'drone'], ['scav', 'mite', 'spitter'], ['jelly', 'spitter', 'lancer'], ['hulk', 'lancer', 'jelly', 'spitter'], ['brood', 'hivelord', 'swarmer', 'lancer'], ['wraith', 'watcher', 'hivelord', 'brood']];
export const ZCOUNT = [24, 40, 50, 56, 60, 60];
export const BOSSPRE = ['Old', 'Gravemind', 'Mother', 'The Hollow', 'Starved', 'Eater of', 'Prime'];
export const DIFF = [{ n: 'Normal', m: 1 }, { n: 'Hard', m: 1.5 }, { n: 'Brutal', m: 2.2 }];
export const topSkills = h => SKILLS.slice().sort((a, b) => h.skills[b] - h.skills[a]).slice(0, 2).map(s => SKN[s].replace('Firepower: ', '') + ' ' + h.skills[s].toFixed(1)).join(', ');

/* ---------- boons (picked every few kills) ---------- */
export const BOONS = [
  { id: 'dmg', n: 'Hot Barrels', d: '+12% gun damage', f: h => { h.bn.dmg += .12; } },
  { id: 'rof', n: 'Feed Ramps', d: '+12% rate of fire', f: h => { h.bn.rof += .12; } },
  { id: 'shield', n: 'Layered Shields', d: '+20 shield capacity', f: h => { h.bn.shield += 20; } },
  { id: 'energy', n: 'Spare Cells', d: '+25% energy recharge', f: h => { h.bn.energy += .25; } },
  { id: 'thrust', n: 'Tuned Thrusters', d: '+10% thrust and top speed', f: h => { h.bn.thrust += .1; } },
  { id: 'mines', n: 'Bigger Racks', d: '+1 mine laid at once, +15% mine damage', f: h => { h.bn.mines += 1; h.bn.mineDmg += .15; } },
  { id: 'repair', n: 'Field Repair', d: 'Repair 50 hull now', f: h => { h.hull = Math.min(h.maxHull, h.hull + 50); } },
  { id: 'pierce', n: 'Hardened Rounds', d: 'Shots pass through one more target', f: h => { h.bn.pierce += 1; } },
  { id: 'ricochet', n: 'Ricochet', d: 'Shots bounce off walls once', f: h => { h.bn.ricochet += 1; } },
  { id: 'hull', n: 'Armor Plating', d: '+25 max hull', f: h => { h.maxHull += 25; h.hull += 25; } },
];
export const BOON_BY_ID = Object.fromEntries(BOONS.map(b => [b.id, b]));
export const freshBoons = () => ({ dmg: 0, rof: 0, shield: 0, energy: 0, thrust: 0, mines: 0, mineDmg: 0, pierce: 0, ricochet: 0 });
