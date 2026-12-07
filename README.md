# Ash & Hollow: Survivors

A horde-survival spin-off of [Ash & Hollow](https://github.com/ManaInfectedRP/Ash-Hollow), built from the
same sprites, items, props, music and sounds. You walk; your spells cast themselves; thousands of the dead
come for you across a randomly generated world of biomes, steered around its ruins by a flow field. Last until the Ashen King falls at 15:00.

## Play

**▶ Play in the browser: https://manainfectedrp.github.io/Ash-Hollow-Survivors/**
(published by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) on every push to `main`).

To run it locally:

```bash
npm install
npm run dev -- --port 5182   # dev server (any port works)
npm run build                # typecheck + production build in dist/
npm run typecheck
```

| | Keyboard | Touch |
|---|---|---|
| Move | WASD / arrows, or click (hold to steer) where to go | thumb in the bottom-left: a floating stick appears where it lands |
| Pick a level-up card | 1 – 4, or click | tap |
| Take a chest's loot | Enter / Space, or click | tap |
| Pause | Esc / P | ❚❚ |
| Flow-field overlay | F | ⇶ |
| Throw a torch / a powder keg (the Ashen Deep) | Q / E | the round buttons bottom right |

No menu scrolls, on a big screen or on a phone (always played sideways: a phone held upright gets the
whole app turned, see `src/fakeLandscape.ts`). On a short screen (`html.short`) headers fold into one
row and pages go side by side; long lists (Cosmetics, Skins, Achievements) show a page at a time with
arrows either side, a swipe on touch and dots under them (`Pager` in `src/components/common.tsx`): four
cards a page on a phone, two rows of four on a big screen.

The main menu has:

- **Play**: three steps, each with Back (or Esc):
  1. **Hero**: four per page, with arrows to the next four. Locked heroes are greyed out with their price and a shortcut to the Store.
  2. **Difficulty**: *Easy* (enemy health ×0.7, damage taken ×0.6, gold ×0.75, score ×0.5), *Normal*, *Hard* (health ×1.5, damage ×1.5, gold ×1.5, score ×2) or *Bloodbath*: start at minute 6 with five spells, in the full horde within a second (the performance stress test; gold and score ×0.5).
  3. **Horde size**: Horde, Legion or Apocalypse, about 5k, 10k or 15k+ enemies at once from minute 6 (hard cap 50,000). Then **Begin the Night**.
- **The Ashen Deep** (only with `?debug` for now): the depth map, see below.
- **Store**: spend banked gold on the Bonfire skill tree and new heroes.
- **Top 10** (🔒 locked until release, see below): the ten best runs in the world (name, hero, enemies slain, best skill, mode, score), and a tab with this device's own ten best.
- **Settings**: sound effects and music (on/off and volume), floating damage numbers and **Auto-pick upgrades** (also in the pause menu). With auto-pick on, level-ups take the first card without stopping the game, chests open themselves, and a small note under the timer says what you got. It skips Prestige cards when there's any other choice, so a maxed spell is never reset for you.
- **Exit**: closes the game where the browser allows it (most only let a page close a tab a script opened; then it says so).

### Score and the Top 10

**Locked until release.** While the game lives on GitHub Pages the Top 10 entry is greyed out, the results
screen shows the score without a name field, and the game makes no API calls. It opens when the build has
`VITE_TOP10=on`: set the repository variables **TOP10** = `on` and **SCORES_API** = the Worker's URL (or put
both in `.env.development.local` to try it with `npm run dev`). Everything below describes it once open.

A run scores **1 per enemy slain + 5 per second survived + 10,000 for the Ashen King**, times the difficulty's
score multiplier. The results screen shows the score and asks for a name (remembered for next time). Saving puts
the run on this device's list and sends it to the online board; you're told your world rank and whether you made
the Top 10. Saved while offline, it waits and is sent the next time the game is online. Each run is saved once.

The online board is a small API in [`server/`](server/) (a Cloudflare Worker in front of a Postgres database on
Neon) that keeps the database password off the web page; see [server/README.md](server/README.md) to set it up.
The game finds it through `VITE_SCORES_API` (`.env.development.local` for `npm run dev`, the `SCORES_API` Actions variable
for the GitHub Pages build).

**On phones the game is always landscape.** As in the other Ash & Hollow games, a phone held upright
gets the whole app turned 90° with CSS (`src/fakeLandscape.ts`), because iOS won't let web pages lock
the orientation. On Android the first tap also goes fullscreen and locks landscape. The joystick sits
where it does in the other games: a faint ring marks its resting place 48 px from the left and 40 px
from the bottom, and the stick follows your thumb anywhere in the bottom-left zone (42% × 72% of the
screen). The shorter side of the game is always 360 game pixels.

## A run

- **Spells cast themselves.** You hold 6 spells and 6 relics. Levelling up offers 3 cards, or 4 on every fifth level.
- **Spellbooks:** each hero can only ever be offered the 8 spells in their own spellbook.
- **Prestige:** a spell at level 8 can be prestiged. It drops back to level 1 but keeps a permanent ×1.5 damage multiplier, which stacks with every prestige. Stars show on the spell's icon.
- **Chests** (from elites, bosses, shrines and the Gilded Wanderer) hand out 1, 3 or 5 upgrades. They never prestige a spell for you.
- **The finale:** the Ashen King arrives at 15:00, and killing him wins the run. Past 15:00 the horde keeps getting tougher.
- **The endless night:** the victory screen offers **Continue**. The run goes on with twice the spawn rate (and twice the horde size, up to the cap) and twice the damage from everything that hurts you; an *ENDLESS ×2* tag shows under the timer. Gold is banked at the victory and again when the endless run ends.
- **The results screen** shows time survived, kills, level, the **remaining enemies** still alive when you fell (bosses included), gold banked, and damage per spell.
- **Gold** is banked when the run ends or when you give up.
- **Keep moving.** *Momentum* (the bar under the timer) fills over ~8 s of walking and drains once you
  stand still: at full it gives +30% XP and +20% spell damage. Stay inside a ~40 px circle for 4 s and
  the *Grasping Dead* come: a red mark under your feet, then hands from the ground (8 damage + 1.5 per
  minute, a brief slow), repeating every 1.6 s until you step away.

### Heroes

| Hero | Starts with | Bonus | Price |
|---|---|---|---|
| Ashen Knight | Spectral Blades | +30 max HP, +1 armor | free |
| Ember Adept | Ember Orb | +10% might | free |
| Frost Warden | Frost Nova | +10% area | 400 |
| Hollow Hunter | Hunter Knives | +12% move speed | 600 |
| Soul Pilgrim | Soul Bolt | +40% pickup range | 900 |
| Grave Reaper | Reaper's Sweep | +20 max HP, +5% might | 1,200 |
| Tempest Herald | Chain Lightning | +6% speed, +20% pickup range | 1,500 |
| Ash Regent | Ashfall | −8% cooldowns | 2,000 |

Each hero is an armor sheet from the platformer, holding their weapon on the original bone rig. Their
spellbooks are in `src/game/data/characters.ts`; every spell belongs to at least three heroes.

### Spells (16, eight levels each)

| Spell | What it does | Spellbooks |
|---|---|---|
| Soul Bolt | homing bolts at the nearest foes | Adept, Hunter, Pilgrim, Reaper, Tempest |
| Ember Orb | fireballs that burst on impact | Knight, Adept, Hunter, Regent |
| Spectral Blades | swords orbiting close, cutting the front rank | Knight, Warden, Hunter, Reaper |
| Aegis Ward | orbiting shields that bash enemies away and block enemy shots | Knight, Warden, Pilgrim |
| Ashen Axes | axes that fly out and come back | Knight, Warden, Hunter, Reaper |
| Hunter Knives | a stream of knives where you're heading | Knight, Adept, Hunter |
| Frost Nova | a freezing blast around you | everyone but the Regent |
| Shock Nova | lightning rings pulsing out; levels add pulse speed, damage and **spell echo** (extra rings) | Adept, Tempest, Regent |
| Storm Call | lightning from the sky that arcs between foes | Adept, Warden, Tempest, Regent |
| Chain Lightning | a bolt from you that bounces through up to 25 foes | Adept, Warden, Pilgrim, Tempest, Regent |
| Ashfall | meteors crashing into the horde | Adept, Reaper, Regent |
| Hallowed Ground | a holy aura that burns everything close | Knight, Warden, Pilgrim, Tempest, Regent |
| Reaper's Sweep | a scythe reaping a full circle around you | Knight, Hunter, Reaper |
| Venom Mire | poison pools that burn whoever wades through | Warden, Hunter, Pilgrim, Reaper |
| Radiant Lance | piercing beams of light | Pilgrim, Tempest, Regent |
| Soul Vortex | drags part of the horde in, then implodes | Pilgrim, Reaper, Tempest, Regent |

Each spell has its own 16×16 pixel-art icon, drawn in code (`src/components/spellIcons.ts`). Spells were
balanced against each other by damage share in a mixed level-8 loadout and by level-1 damage, all in
the same simulated horde.

### Relics (10)

Titanite Core +10% damage · Ember Herb −7% cooldowns · Hunter Boots +8% speed · Knight's Soul +30%
pickup range · Estus Flask +20 HP · Whale Scale +10% area · Ember Shard +1 projectile/strike (max 2) ·
Hearth Bread +0.3 HP/s · Kite Shield +1 armor · Duelist Rapier +12% projectile speed, +10% duration.

### The world

Every run starts in **the Open Plain**; past it the world is a random patchwork of six biomes, laid out
fresh from the run's seed. Each has its own ground, its own obstacles and its own clutter, and its name
appears when you walk in.

| Biome | Ground | Obstacles | Clutter |
|---|---|---|---|
| The Open Plain | grass and wildflowers | lone trees, copses, boulders, stumps (sparse) | tall grass, flowers, pebbles |
| The Hollow Graveyard | dark earth and moss | pillar walls, crypts, grave rows, gargoyles, supply heaps | bones, skulls, candles, torches |
| The Ashen Wastes | rippled sand | cactus stands, sandstone outcrops, giant ribcages, urns, standing stones | scrub, bones, skulls |
| The Rotting Mire | mud and murky pools | drowned groves, mushroom rings, sunken coffins, mossy rocks | reeds, glowing mushrooms, lanterns |
| The Frozen Reach | snow and ice sheets | crystal fields, pine woods, snowy rocks, frozen shrines | snow tufts, ice shards |
| The Ember Fields | basalt and glowing fissures | obsidian spires, braziers, basalt ridges | ash piles, lava vents, torches |

**How the edges are drawn** (`core/Biomes.ts`, `gfx/biomeArt.ts`, `core/World.ts`):

- **The map:** the ground is a lattice of vertices every 32 px, each with a biome. Past the starting plain, the biome comes from a domain-warped Voronoi patchwork (regions of about 1,350 px), so borders wander instead of running straight.
- **9-slice edges:** each biome has an edge set of the 8 border pieces and the centre of a 3×3 patch, the 4 inner corners and the 2 diagonals: one piece for each of the 16 ways the four corners of a ground tile can be in or out. A tile draws the lowest biome on its corners as a full fill, then each higher biome's piece on top. Biomes stack in a fixed order (mire, graveyard, wastes, plain, embers, frost), so grass tufts lap over sand, ember fields burn into grass and snow drifts over everything.
- **Each piece** has a rim in the biome's colour and casts a shadow on the ground below. The rim is a dark lip for grass, a pale one for sand, a glowing one for embers and bright drift for snow.
- **No visible repeats:** the edge wobble is noise that repeats every 4 tiles, so each piece comes in 16 variants that meet seamlessly. Fills are 256 px seamless textures lined up with the world.
- **Baking:** a chunk's ground is composited once into a pooled 512×512 texture when it comes near the camera, about 2.5 ms in the embedded browser. Chunks the camera already sees are baked at once; the ones ahead are queued at one per frame.

### The horde

- **17 enemy types** from the platformer's sheets, including flyers that ignore walls and archers that keep their distance and shoot.
- **Wave size:** each wave holds a target size, 160 at the start, 5,000 by minute 6 and 7,800 by minute 14, multiplied by the horde-size setting.
- **Spawning:** enemies appear just off screen, more of them ahead of where you're walking. Enemies left far behind reappear in front of you.
- **Golden elites** (25× HP) arrive every 55 s and drop a chest.
- **Ember Bearer:** every 1000th spawned enemy glows ember-orange with 8× HP (at most 3 at a time). It drops the screen-clearing **Ember Shard**, the only way to get one.

### Bosses

Every boss slams (telegraphed red circle), charges and summons, and has a signature move of its own.

| Time | Boss | HP | Signature |
|---|---|---|---|
| 3:00 | The Hollow Warden | 2,200 | **Quake Leap**: crouches, jumps onto your marked spot, lands with a shockwave ring |
| 6:00 | The Bone Shepherd | 6,500 | **Bone Rain**: three waves of bones onto marks around you |
| 7:30 | The Unblinking Eye | 9,000 | its own fight: iris follows you, gaze beam sweep, tendrils from the ground, blood volleys |
| 9:00 | The Mire Colossus | 14,000 | **Bile Spit**: three globs that leave poison pools |
| 12:00 | The Frost Matriarch | 24,000 | **Frozen Nova**: two frost rings; getting hit slows you |
| 15:00 | The Ashen King | 60,000 | **Sovereign's Fall**: a meteor storm. Below half HP his fury doubles it and speeds him up |

The Unblinking Eye has no sheet in the platformer, so its sprite is drawn in code (`src/game/gfx/eyeboss.ts`).

### Random events

One timer goes off every 40–70 s (from about 0:50) and rolls a weighted event from `EVENTS` in
`src/game/core/Director.ts`. The same event never comes up twice in a row, and the ones marked
one-at-a-time never overlap.

| Event | |
|---|---|
| Encirclement | a closing double ring of the dead |
| Wisp swarm | a river of wisps sweeping across the screen |
| Void Portal | a purple circle spreads across the ground and pours monsters out |
| Rift | 3–5 holes crack open around you, joined by chains that hurt to touch |
| Bonfire Shrine (one at a time) | stand in its circle 2.5 s: full heal, a chest, or +50% damage for 20 s |
| Blood Moon (one at a time) | 30 s of red sky: faster, bigger horde, **double XP and gold** |
| Gilded Wanderer (one at a time) | a gold-glowing runner with ~60× HP; kill it within 25 s for 36 coins and a chest |

An arrow at the screen edge points at off-screen shrines, wanderers and Ember Bearers.

### Drops

- XP gems merge into one red gem once more than 4,300 are lying around.
- Bread drops 1 in 2,700 kills; a lost soul, which pulls in every gem, 1 in 2,600.
- Food, souls and Ember Shards **blink from 90 s and vanish at 2 minutes**. Chests, gems and coins stay until you collect them.

## The Ashen Deep

A second way to play, only offered with `?debug` for now: **The Ashen Deep** on the main menu opens the
depth map (or `__surv.bus.emit('deepStart', 'knight', 'normal', 0, 1)`: hero, difficulty, column, depth).

### The depth map and expeditions

- **The map** (`src/game/deep/defs.ts`) is an endless grid of nodes, column and depth, each decided by
  its coordinates alone. A node is a Titanite vein, a gold seam, forgotten caches or an omen shrine;
  every fifth depth has **ruined cities** (every third column), whose vein a great soul guards. Biomes
  come in regions 4 columns wide and 6 deep: the Hollow Mines (always the first three depths), the
  Fungal Hollows, the Frozen Depths, the Magma Fissure and the Sulphur Vents.
- **Brimstone** is the cart's fuel: riding into a node costs `20 + 2 × depth` going down, `12 + depth`
  going sideways. You hold 300 (more with upgrades). It comes from side pockets and caches in the Deep,
  and from the **Brimstone Vein** event in a normal night: stand on the yellow crystal for 2 seconds.
- **An expedition** keeps your build: clear a node, then choose a way on (west, east or deeper, never
  back up) with the cards on the results screen, and the next tunnel starts with the same spells, level,
  life and gold. Or **return to the surface** and bank everything. You can start from depth 1 or from
  any node next to one you have cleared.
- **Each hero keeps its build** between expeditions: the spells, passives and level it brought home.
  The next expedition with that hero starts from them, at full life (the Deep map shows what it carries).
- **Stakes:** dying (or giving up) loses what the expedition carried (its Titanite, gold and omens),
  the hero's kept build, and the way down: the cleared nodes go dark and the next expedition starts
  from depth 1. The skill tree, the upgrades and the deepest depth reached stay. A node ever cleared
  before (lost expedition or not) pays half.

### One node

- **The tunnel** (`src/game/deep/Tunnel.ts`): about 4,800 px of rail from the start chamber to the
  vein, four side pockets off it in the dark and two **hidden caches** behind glowing cracked rock.
  The cracked plug starts in the tunnel's own wall, so you see it as you pass. A cache is only placed
  where it and its plug are well clear of every other open place, and a
  walk of the open cells from the start must not reach it, so the crack is the only way in.
  The World reads its open cells instead of placing biome props; the rest is rock, baked with a
  smoothed edge, a cliff face under the walls and lips along their tops (`World.bakeRock`).
- **Ruined cities** look apart from the caves around them: dark green walls laid in courses of blocks,
  a floor of flagstones whose joints glow a faint green, urns, green crystals and braziers of green
  fire about the streets, and a thinner, green-tinted dark (`World.cityFloor`, `CITY_ROCK`).
- **Crates** (`src/game/deep/Crates.ts`): 11–18 crates, barrels and sacks along the walls and in some
  pockets. Walk into one, or catch it in a blast or a spell's area, and it breaks. Plain ones are
  half empty, the rest hold a few coins or some experience. The marked ones always pay: a red **TNT
  crate** a powder keg, a **crate of torches** a torch, a **lantern crate** (its glass glows through
  the dark) +8% light for the rest of the expedition, stacking.
- **The Ember Cart** (`src/game/deep/Deep.ts`) rolls along the rail at 28 px/s, but only while you are
  within 140 px of it ("the cart waits" otherwise).
- **The Hollow Dark:** the cart's lantern (150 px) is the safe light. Outside it you gain 3.5 stacks a
  second (up to 99) and lose 15 a second back inside; each stack burns 0.5% of max life a second.
- **Ember Leech:** in the light, every kill heals 1% of max life, capped at 4% a second. Kills in the
  dark heal nothing.
- **Torches and powder kegs:** you start each expedition with full ones (2 torches and 1 keg, more with
  upgrades) and find more in pockets and caches. **Q** (or the torch button bottom right on touch)
  throws a torch where you aim: a light of its own for 25 s. **E** (the keg button) throws a keg: after
  a 1.3 s fuse it blasts the dead around it, and blasts cracked rock open to a cache.
- **The horde** is 14% of a normal wave, spawned in the tunnel just out of sight; only encirclements,
  void portals and bonfire shrines happen down here, and no boss comes on a schedule.
- **The vein:** when the cart arrives, a cyan crystal waits at the end of the tunnel. Touch it (click
  or tap it, the cyan button bottom right, or Space, from close by) and the **last wave** wakes around
  it: a crowd of the night's enemies with golden elites among them (more the deeper you are), or a
  city's great soul. Slay all of it and the guardians' chests fly to you; then choose the way on. The
  chests in side pockets and caches are optional.
- **Depth** sets the wave the node opens on and scales enemy health (+12% a depth) and the damage of
  enemies and the dark (+8% a depth).

### Titanite, upgrades and omens

**Titanite** (from veins, pockets and caches) buys upgrades that are never lost, on the map's
**Upgrades** tab or the Store's **The Deep** tab:

| Upgrade | Per rank | Ranks |
|---|---|---|
| Lantern Oil | +12% cart light | 5 |
| Ashen Ward | the dark gathers 12% slower | 5 |
| Brimstone Bunker | +100 Brimstone stored | 5 |
| Torch Satchel | +1 torch | 4 |
| Pitch-Soaked Torches | torches burn 25% longer | 4 |
| Powder Horn | +1 keg | 4 |
| Wider Kegs | 15% wider blasts | 4 |
| Packed Powder | +40% blast damage | 5 |
| Greased Axles | the cart rolls 15% faster | 5 |
| Prospector's Pick | +15% Titanite found | 5 |

**Omens** come from omen shrines and cities, one per biome. Arm one on the map before you descend and,
for that expedition, its kind of magic is offered 3× as often on level-up (Bone, Spore, Frost, Ember,
Storm; Frost and Ember also bar new spells of the other element).

### Achievements and outfits

Five achievements (Into the Deep, Deeper Down, The Bottomless, Ruin Delver, Back from Below). Three of
them unlock outfits for every hero, each in a helmet whose lamp burns (a glow drawn over the darkness;
looks only):

| Achievement | Outfit |
|---|---|
| Into the Deep (clear a node) | Ember Miner: canvas, coal dust, brass helmet |
| Back from Below (an expedition of 3 home) | Cave Dweller: grey rags, pale skin, a candle on an iron pot |
| Deeper Down (depth 10) | Deep Delver: crystal-iron with titanite in its brow |

They are made by `python tools/miners.py` (built on `tools/holiday.py`). Not yet done: a Top 10 for the
deepest, and the website.

## Gold and the shop

Enemies drop gold coins, rarer from small enemies and in bigger hordes, so gold per minute stays about
the same. Elites, bosses and the Gilded Wanderer drop piles. Gold banks when a run ends or when you give
up; Bloodbath pays half.

The **Bonfire** shop on the title screen is a skill tree. Three branches fan out of the bonfire
(which shows your gold), and each node unlocks once the node before it has a rank:

| Branch | Nodes, in order |
|---|---|
| Wrath | Might → Haste → Reach → **Echoes** (+1 projectile for every spell) |
| Fortune | Magnetism → Swiftness → Growth → Greed |
| Survival | Vigor → Recovery → Armor → **Rekindle** (rise once per run with half HP) |

Each rank costs more than the last. Tap a node to see it (name, rank, cost, what it needs) and tap it
again, or the button, to buy. There's no hover-only information, so it works the same on phones.
Once **every** blessing is mastered, **Ascension** appears under the bonfire: no rank limit, +3% damage,
+10 max HP and +2% XP per rank, each rank 30% dearer (1,000, 1,300, 1,690…).

The six locked **Heroes** are sold under the tree.

**Refund** returns every Blessing (and Ascension) at full price; heroes stay unlocked. Progress is saved in
`localStorage` (`src/game/meta.ts`).

## Skins, Embers and cosmetics

The game is free to play; what money can buy is looks, never power. **Embers** are the premium
currency: Ember packs in the Store's **Embers** tab, and a few from every achievement (gold reward / 20,
older saves are paid once on load).

The Store's **Cosmetics** tab sells, for Embers:

- **Outfits**: two per hero (24 in all), 800 each
- **Weapons**: two per hero (24 in all), 650 each. The weapon in hand gets a new look (the Knight's and
  the Adept's use Ash & Hollow's flame and frost blades, the rest are generated) and sheds its theme
  along the blade as you fight: embers rise, venom and blood drip, frost and petals drift down
- **Level-up effects**: Ember Nova, Thunderclap, Frost Bloom, Soul Fountain, Toxic Bloom, 500 each
- **Spell effects**: Infernal, Spectral, Void, Gilded, Venomous, 650 each. Every spell, blast, thrown
  blade and projectile turns to that hue (lightness kept), and the weapon in hand takes the color and a glow

The hardest achievements unlock skins that can't be bought:

| Achievement | Skin |
|---|---|
| Drowned in Blood (King on Bloodbath) | Blood-Drowned outfit, every hero |
| Night Without End (60:00 endless) | Starless Night outfit, every hero |
| Every Flame (King with every hero) | Gilded Flame outfit, every hero |
| The Apocalypse Ends (King in Apocalypse) | Blood Moon spell effect |
| The Endless Pyre (25M slain) | Prismatic spell effect |
| The Ash Tide (100k in one run) | Ash Tide level-up |
| The Grey Wastes (10M slain) | Eclipse level-up |
| Tempered in Ash (King on Hard) | Tempered in Ash weapon, every hero |
| Blazing Soul (level 100) | Blazing Soul weapon, every hero |
| Thrice Reforged (prestige a spell 3 times) | Thrice-Forged weapon (rainbow), every hero |

### Holiday skins

Four holidays sell their own cosmetics, **only in their month** (by the player's clock; Easter is the
month Easter Sunday falls in). Bought ones are kept for good and can be worn all year; the Store shows
the holiday's things first, with a banner and the days left, and the rest as "back in <month>".

| Holiday | Month | Outfits (every hero) | Weapon | Level-up | Spell effect |
|---|---|---|---|---|---|
| 🎄 Christmas | December | Santa, Reindeer, Yeti (drawn 25% bigger), Grinch | Candy Cane | Snowfall (presents and snow) | Candy Cane (red, white, a touch of green) |
| 🥚 Easter | Easter's month | Easter Chick, Painted Egg, Easter Bunny | Painted Egg | Egg Hunt | Pastel |
| 🌼 Midsummer | June | Flower Crown, Folk Dress, Midnight Sun | Maypole | Maypole Dance | Midsummer (blue and yellow) |
| 🎃 Halloween | October | Pumpkin Head, Skeleton, Vampire, Witch | Jack-o'-Blade | Bat Swarm | Hallowed |

Holiday outfits and weapons are made by `python tools/holiday.py`: the hero's sheet gradient-mapped,
then a hat, antlers, ears, beard or a whole new head drawn on the head in every frame; weapons get
stripes running out from the hand. The holidays are in `src/game/seasons.ts`.

The **Skins** page (main menu, and the pause menu mid-run) puts them on: an outfit and a weapon per
hero, one level-up and one spell effect for all. A weapon skin's own colors win over the spell
effect's tint on the weapon in hand. A change shows at once, in a run too (an outfit not yet loaded
loads then and there). The hero picker and portraits wear the equipped outfit.

Ember packs are **free test purchases** on the dev server (or with `VITE_IAP=test`) and closed
("at release") in other builds, the GitHub Pages one included, until a payment provider is wired in
behind `buyPack` in `src/game/cosmetics.ts`.

Outfit sheets are generated from each hero's own sheet by `python tools/skins.py` (gradient-mapped
cloth and trim, outline and skin kept): `public/assets/sprites/skin-<hero>-<skin>.png/.json`, loaded
only when worn. The same tool gradient-maps the held weapons' rotation sheets into
`wskin-<weapon>-<theme>.png/.json` and writes a `wicon-*.png` of each for the Skins page; what a
weapon sheds is in `src/game/gfx/weaponFx.ts`. Level-up effects are in `src/game/gfx/levelUpFx.ts`; spell effects are `Fx.themed()`.

## How 5000+ enemies stay at 60 fps

All of this lives in `src/game/core/`.

- **Flow field** (`FlowField.ts`): a 112×112-cell window (16 px cells) centred on the player.
  - When the player enters a new cell, a Dijkstra pass runs: Dial's bucket queue in preallocated typed arrays, octile costs, no corner cutting, and a solid border ring so neighbours need no bounds checks.
  - Each cell stores the direction to its cheapest neighbour.
  - The cost depends on the cell count, not the enemy count: about 0.7 ms per rebuild on a desktop.
- **Line of sight:** each enemy re-checks every 12th frame (every 24th past 9,000 enemies, every 48th past 25,000), staggered across the horde.
  - With a clear line it walks straight at the player; otherwise it follows the field.
  - The crowd closes in from all sides and still routes around walls.
- **Horde** (`Horde.ts`): enemies are stored as typed arrays per property (position, velocity, knockback, HP, freeze…), not as objects.
  - A spatial hash (linked lists in `Int32Array`s) is rebuilt every frame. It serves separation (at most 8 neighbour checks each, every other frame when off screen), contact damage and every spell's hit query.
- **Rendering:** one Phaser `Blitter` per sprite sheet and one `Bob` per enemy.
  - Off-screen bobs get alpha 0, which the Blitter skips.
  - XP gems, coins, archer shots and the floating damage numbers use the same approach.
  - The digits are a 3×5 bitfield font with a dark outline, one quad per digit, at most 45 new numbers a frame.
- **Budgets:** death particles are rationed per second and scale down when the frame rate drops, and every sound is throttled, so a 400-kill explosion makes one boom.

Measured in the Claude desktop app's embedded browser, which runs JS about 3× slower than desktop Chrome:

- **Bloodbath, Horde size:** average 59.7 fps (lowest 58) with 4,900–5,100 enemies alive, killing about 500 a second.
- **Apocalypse:** about 51 fps with 14,600 enemies.
- **Apocalypse + Endless (Bloodbath):** about 18–25 fps with 30,000 enemies here (roughly 3× that on desktop Chrome). The 50,000 cap is room for the endless night; beyond ~30k the frame rate is the limit.
- **Per frame at ~5,000 enemies:** about 2.5 ms of horde simulation; a flow-field rebuild took about 2.2 ms.

## Debugging

`?debug` in the URL exposes `window.__surv` (`game`, `store`, `sfx`, `bus`). The bus takes the same
commands the UI sends, plus a test hook:

```js
__surv.bus.emit('start', 'tempest', 'bloodbath', 3) // hero, mode, horde size 1–3
__surv.bus.emit('incursion', 'portal')               // portal | rift | shrine | bloodmoon | gilded
```

Press F (or ⇶) in a run to draw the flow field.

### Cheat menu

With `?debug` a ☠ button sits in the bottom-left corner; it and `` ` `` open the cheat menu
(`src/components/CheatMenu.tsx`, `src/game/cheats.ts`):

- **Toggles** (saved across reloads): God mode, No tentacles (the Grasping Dead never rise where you
  stand still), Freeze the night (no spawns, events or bosses; the clock stops), One-hit kills (×1000
  damage), Rapid fire (cooldowns ×0.25), Mega magnet (pickup range ×12), Achievement skins (wear them
  all, looks only), and game speed ×0.5 / ×1 / ×2 / ×4
- **Run**: level +1 / +10, max all spells (fills the grimoire with the hero's spells), full heal, kill
  all, kill bosses, skip a minute, +1,000 gold, open a chest, drop an Ember Shard, spawn any boss, start
  any event, die now
- **Account**: +10,000 banked gold, +5,000 Embers, every hero, every cosmetic, and which holiday the
  Store sells (the calendar, none, or any one of them)

A run that uses any cheat (Achievement skins aside) gets a banner, no achievements and no Top 10.

### Recording clips

With `?debug`, F2 (or the red ● button beside ☠) records a 30-second clip and downloads it as
`ash-hollow-clip_<date>.mp4` (`.webm` where the browser can't write MP4); F2 again stops early and saves
what was recorded (`src/game/recorder.ts`). The first clip asks which tab to share: pick this one, with
"Also share tab audio" on, and the clip has the HUD and the sound. The share stays open so later clips
start at once; Chrome's "Stop sharing" ends it. The countdown shows in the tab title and the debug buttons
hide while recording, so neither lands in the clip. Without tab capture it records the bare canvas
(no HUD, no sound).

## Layout

```
src/
  game/
    core/       FlowField, Horde, World (endless chunked world), Biomes (biome map), Director (waves, events, bosses),
                Incursions (portal, rift, shrine, blood moon, wanderer, bearers), Boss, WatcherBoss,
                Player, Gems, Projectiles, EnemyShots, Pickups, DamageNumbers, Fx
    weapons/    weapons.ts (the 16 spells), arsenal.ts (relics, level-up offers, stats)
    data/       enemies + waves, bosses, characters (heroes + spellbooks)
    gfx/        textures.ts (glows, rings, gems), biomeArt.ts (biome fills, 9-slice edges, props),
                eyeboss.ts (the Unblinking Eye), pixel.ts (pixel-art helpers from Ash & Hollow),
                levelUpFx.ts (level-up effects), weaponFx.ts (weapon skin auras),
                sheets.ts (loading outfit and weapon sheets on demand)
    systems/    Sfx (adapted from Ash & Hollow, throttled)
    scenes/     BootScene (loads the shared assets), GameScene (one run, or the title's attract mode)
    deep/       the Ashen Deep: defs (biomes, omens, upgrades, the depth map), deepMeta (Brimstone,
                Titanite, upgrades, cleared nodes; localStorage), Tunnel (one mine node), Deep (cart,
                darkness, torches and kegs, loot, the vein)
    meta.ts     gold bank, shop, unlocked heroes (localStorage)
    cosmetics.ts  Embers, outfits, level-up and spell effects, what's worn (localStorage)
    seasons.ts  the holidays and their months (holiday cosmetics are sold only then)
  components/   React UI: Title, Shop, Hud, LevelUp, Pause, GameOver, TouchStick, Deep (the depth map,
                upgrades, the way-on cards, the throw buttons), spellIcons, deepIcons (drawn miner icons),
                common (Icon, Pager)
  stores/       zustand store shared by Phaser and React
public/assets/  copied from the Ash & Hollow repo (sprites, atlas items/props, audio)
```

## Credits

Character, enemy, boss and weapon sprites are from Ash & Hollow (`tools/sprites` there). Item and prop
icons come from the CC0 *Pixel Art Atlas* (see `public/assets/atlas/manifest.json`). The spell icons,
the Unblinking Eye and all effects are drawn in code. All audio is CC0; see [docs/AUDIO.md](docs/AUDIO.md).
