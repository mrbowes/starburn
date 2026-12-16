# Starburn: game rules

The design source of truth. Change the rules here first, then the code (`shared/constants.js` holds the numbers; `shared/sim.js` the rules).

Starburn is Ashring's game in space: the same six rings, gates outward, two-hour wipes, skills that persist, a roguelite run in between, and other pilots who can shoot you down. You fly a small ship with thrusters and momentum instead of walking.

## 1. The world

Six concentric rings. The middle one is **Haven Dock** (the 50 ring), a safe station ring. Each ring is wider, stranger and more dangerous than the last. There's no exit from the 100 ring.

| Ring | Name | What's there |
|---|---|---|
| 50 | Haven Dock | Station debris and bumper buoys. Scrap drones and hull mites. **No pilot can hurt another here.** |
| 60 | The Shoals | Asteroids. Scavengers, mites, spitters. |
| 70 | Violet Drift | A glowing nebula: arc crystals, gravity wells. Void jellies, spitters, lancers. |
| 80 | The Boneyard | The wrecks of an alien fleet. Wreck hulks, lancers, jellies. |
| 90 | Hive Reach | Living walls: polyps and spore pods. Broodmothers, hivelords, swarmlings. |
| 100 | The Maw | Watching eyes, void shards, warp rifts. Void wraiths, watchers. |

- Ring outer radii: 800, 1700, 2700, 3800, 5000, 6300.
- Each ring wall has **gates** (2, 2, 3, 3, 4 going outward), 110 wide. The wall between gates is made of segments with different surfaces (below).
- Space is dark past your **sensor range** (420 + half your Shields + half your Speed). The colour of space shifts from cold station blue to violet, sickly green, flesh pink and finally a void lit by a gold eye.

## 2. Walls and obstacles

Every wall segment and obstacle has a surface:

| Surface | Looks like | What it does |
|---|---|---|
| **Hull plating** (metal) | Riveted grey plates | Hard. Bounces you back weakly (35%). An impact above 70 speed does 0.22 damage per point of speed over. |
| **Bounce field** | Pink energy lattice | Throws you back **faster** than you came in (112%, capped at 720 speed). No damage. Great for tricks and escapes. |
| **Arc fence** | Crackling cyan | 8 damage to shields only, drains 18 energy, and scrambles your thrusters for 0.45 s. |
| **Bio-membrane** | Wet green tissue | Barely bounces. Sticks to you: heavy drag for 1.3 s, and 3 acid damage. |
| **Warp veil** | Gold tear in space | Flings you to a random spot in the same ring. |

Wall mix by ring: 60 is mostly metal with some bounce; 70 adds arc fences; 80 more arcs; 90 adds bio-membrane; 100 has no metal, and adds warp veils.

**Obstacles (cover):** buoys and crates (50), asteroids (60+), arc crystals and **gravity wells** (70+), wrecks (80+), polyps and spore pods (90), eyes, void shards and rifts (100). A gravity well pulls ships within 260 toward it, hardest near the middle; its core is metal. Shots stop on walls and obstacles (not on wells' pull).

## 3. Flying

- **Aim** with the mouse (or right stick). The nose turns toward the aim at 6 + Braking × 0.06 radians a second, and the guns fire where the nose points.
- **Thrust:** hold **right-click** to burn toward the pointer, or steer with **WASD** (screen directions). Small thrusters around the hull push in that direction; your ship keeps its momentum. Thrust = 230 + Speed × 2.2 per second².
- **Top speed** 250 + Speed × 2.6. Above it, heavy drag pulls you back. Otherwise there's only a little drag (12% a second), so you drift.
- **Afterburner** (Shift): 1.7× thrust and 1.55× top speed, 28 energy a second.
- **Brakes** (Space): retro thrusters remove 200 + Braking × 5 speed a second. Costs 8 − Braking × 0.045 energy a second.
- **Energy**: 100. Recharges 16 + Braking × 0.08 a second (much slower while braking, not while boosting or bracing shields).
- Pilots bump off each other.

## 4. Skills

No classes and no stats. A new pilot spends **100 points** across five skills, **at most 50** in any one. Guests start with 20 in each.

| Skill | What it does | Rises when |
|---|---|---|
| **Firepower: Guns** | Gun damage (×0.5 + Guns/100), tighter spread, faster fire (up to 20%), fitting Mk II–IV guns (75/90/100) | Your shots hit |
| **Firepower: Traps** | Mine damage, blast radius (60 + Traps × 0.5), how many you can lay at once (2, +1 at 34 and 68), arming time | Your mines hurt something |
| **Speed** | Thrust and top speed; sensor range | You fly above 75% of top speed (every 700 distance) |
| **Braking** | Brake power, turning, energy recharge, cheaper braking | You brake hard from above 150 speed (every 900 speed removed) |
| **Shields** | Shield capacity (30 + Shields × 1.1), recharge, deflect window; sensor range | Your shields absorb a hit of 4+, or you deflect |

- Skills go from 0 to 100 in steps of 0.1. The chance of a gain falls as the skill rises.
- **Ring caps:** a skill can't rise past the ring you're in (50 in the dock, 60 in the 60 ring, …). You're told when you hit one.
- Skills persist between wipes for saved pilots. Guests lose everything when they leave.

## 5. Your ship

- **Hull** 100 (more from boons). It doesn't recharge; repair with Nanite power-ups, boons and miniboss kills.
- **Shields** take damage first. They recharge after 2.5 s without being hit (less with Shields skill) at 5 + Shields × 0.15 a second.
- **Brace shields** (F, hold): covers the front 75° each side, takes 75% off hits from there, 10 energy a second. Shields don't recharge while braced.
- **Deflect** (tap F just before a hit): within 0.2 s (+ Shields × 0.0012) of pressing, a hit from the front is turned back. Shots fly back at whoever fired, for 1.5× damage. Rammers are shoved away and stunned. Walls and mines can't be deflected.
- **Customize** in the hangar: hull shape, hull colour, trim colour and engine glow. Most are unlocked with experience (below).

## 6. Guns, mines and power-ups

**Guns** (left-click). Gun modules drop from aliens; fly over one and press G to fit it (your old one floats free). Higher marks need Guns 75 / 90 / 100.

| Gun | Damage (Mk I–IV) | Fires every | Notes |
|---|---|---|---|
| Blaster | 7 / 10 / 14 / 19 | 0.2 s | Fast bolts |
| Scattergun | 5 pellets × 4 / 6 / 8 / 11 | 0.55 s | Short cone |
| Railgun | 22 / 32 / 45 / 62 | 0.9 s | Very fast, pierces 3 |
| Plasma | 10 / 15 / 21 / 29 | 0.45 s | Slow, splashes 46 for 60% |

A gun's "+1" (from minibosses) adds 15% damage each.

**Mines** (E): dropped behind you, arm after 0.9 s (less with Traps), go off when an alien or enemy pilot comes within 34, blast for 34 × (0.5 + Traps/100) with knockback. 12 energy, 0.8 s apart, last 45 s. Laying one past your limit removes your oldest.

**Power-ups** float where aliens die (13% of kills) and are picked up by flying through them. Timed ones add their time if you grab another.

| Power-up | Kind | Effect |
|---|---|---|
| Overdrive | Weapon | +60% rate of fire, 18 s |
| Twin-link | Weapon | Every shot fires twice, 18 s |
| Seeker rounds | Weapon | Shots curve toward targets, 15 s |
| Overcharge | Shield | Shields refilled and +60% capacity, 25 s |
| Reflector | Shield | Every hit is deflected, 8 s |
| Nanite swarm | Shield | Repairs 35 hull at once |

## 7. Aliens

| Alien | Rings | Behaviour |
|---|---|---|
| Scrap Drone | 50 | Rams you; revs up (glows) before a lunge |
| Hull Mite | 50, 60 | Small, fast, comes in numbers |
| Scavenger | 60 | Rammer |
| Spitter | 60–80 | Keeps its distance and spits at where you'll be |
| Void Jelly | 70, 80 | Slow rammer; its touch drains energy and scrambles thrusters |
| Lancer | 70–90 | Lines up (a long glow), then dashes in a straight line |
| Wreck Hulk | 80 | Armored; slow; fires three-shot spreads |
| Broodmother | 90, 100 | Spawns swarmlings |
| Swarmling | 90 | Fast swarm |
| Hivelord | 90, 100 | Armored shooter |
| Void Wraith | 100 | Blinks next to you, then fires a burst |
| Watcher | 100 | Huge, armored, long-range spreads |

- Every alien has a visible wind-up before it lunges, dashes or shoots.
- Health × (1 + ring × 0.5), damage × (1 + ring × 0.35). Difficulty (Normal ×1, Hard ×1.5, Brutal ×2.2) scales the damage they do to you.
- Each ring outside the dock has a **miniboss**: 6× health, 1.6× damage, bigger, announced to everyone. Killing one patches 40 hull and adds +1 to your gun.

## 8. Other pilots

- Up to 50 per room online (later). In Solo, four AI rival pilots fly the rings, fight aliens and sometimes you.
- Outside the dock, pilots can shoot and mine each other. Shooting down a pilot is announced with the ring and coordinates.

## 9. Death and the respawn

- At 0 hull your ship breaks apart. Your gun module and a power-up float free for anyone. Your mines fizzle.
- The camera stays on the wreck for about 2 s. Then **Relaunch** from the dock with a Mk I Blaster, full hull and shields. Skills are kept. Or give up and go back to the title screen.

## 10. Boons

Every few kills (8, then 3 more each time; a pilot kill counts 3) pick one of three: Hot Barrels (+12% damage), Feed Ramps (+12% fire rate), Layered Shields (+20 shields), Spare Cells (+25% energy recharge), Tuned Thrusters (+10% thrust and top speed), Bigger Racks (+1 mine, +15% mine damage), Field Repair (50 hull), Hardened Rounds (+1 pierce), Ricochet (shots bounce off walls once), Armor Plating (+25 max hull). Boons last until you die or the world wipes.

## 11. Score and leaderboard

- Kill points: alien base points × ring multiplier (50 ×1, 60 ×1.5, 70 ×2, 80 ×3, 90 ×4.5, 100 ×6), minibosses × 5. Base: mite 5, swarmling 8, drone 10, scavenger and spitter 15, jelly 25, lancer 30, hulk 45, hivelord 50, broodmother 60, wraith 70, watcher 120.
- Shooting down a pilot: 5 × their total skill points, halving for each repeat on the same pilot in one wipe (down to an eighth).
- The leaderboard is the top 10 scores reached in a single wipe, one entry per pilot per wipe, with their top three skills. Solo keeps it on the device. The title screen shows the top 3.

## 12. Wipes

Every two hours the rings collapse and reform: new layout, new gates, all ships relaunched, gear, boons and scores reset. Skills stay. Warnings at 10, 5 and 1 minute.

## 13. Experience and unlocks

Hulls and colours are earned; they never change how a ship flies. Named pilots keep XP, levels and
unlocks for good, through wipes. Guests earn nothing and fly the starter set.

- **Starter set:** the Dart and Arrowhead hulls and 3 hull colours, 3 trims and 3 engine glows.
- **XP:** every point you score is also XP. Reaching a ring for the first time in a wipe adds
  20 / 40 / 70 / 110 / 160 XP (rings 60 to 100), and still flying when the rings collapse adds 150.
- **Levels 1–20:** level *L* needs 30 × (*L* − 1)^1.9 XP in total (level 2 at 30, level 5 at 418,
  level 10 at 1,951, level 20 at 8,068). Most levels unlock one or two items; the Swallow comes at 3,
  the Saucer at 6, the Talon at 10 and the Hornet at 20.
- **Feats** unlock the rarest items:

| Feat | How | Unlocks |
|---|---|---|
| Into the Drift / Bone Collector / Hive Mind | Reach the 70 / 80 / 90 ring | Violet Drift / Bone / Hive Green hull colour |
| Into the Maw | Reach the 100 ring | Maw Red hull colour and Event Horizon glow |
| Giant Killer | Destroy a miniboss | Manta hull |
| Monster Hunter | Destroy 10 minibosses | Crescent hull |
| Ace | Shoot down 5 pilots | Blood trim |
| Minelayer | Kill 50 aliens with mines | Fuse Amber trim |
| Mirror Shield | Deflect 25 shots | Mirror glow |
| Pinball | Bounce off bouncy walls or buoys 100 times | Bubblegum glow |
| Last Light | Be flying when the rings collapse | Ember glow |
| Champion | Score 5,000 points in one wipe | Champion Gold hull colour |

The full table is in `shared/unlocks.js`. Locked items show dimmed in the hangar; select one to see
how to earn it. New unlocks get an amber dot until you've seen them. Pilots made before unlocks
existed keep whatever their ship already wore. Today this is kept in your browser with the pilot;
when online play goes live, the server will keep it, like skills.

## 14. Controls

| Action | Keyboard and mouse | Controller |
|---|---|---|
| Aim | Mouse | Right stick |
| Thrust toward the pointer | Hold right-click | — |
| Thrust in a direction | WASD | Left stick |
| Fire | Left-click | RT |
| Brace shields / deflect | F (hold / tap) | LT |
| Brake | Space | A |
| Afterburner | Shift | LB |
| Lay a mine | E | X |
| Fit a gun module | G | Y |
| Pilot sheet | I | View |
| Leaderboard | Tab | D-pad down |
| Map | M | D-pad left |
| Menu | Esc | Menu |

Everything can be rebound under Controls.
