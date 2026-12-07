import Phaser from 'phaser';
import { bus } from '../bus';
import { DEPTH } from '../constants';
import { Boss } from '../core/Boss';
import { WatcherBoss } from '../core/WatcherBoss';
import { Director } from '../core/Director';
import { DamageNumbers } from '../core/DamageNumbers';
import { Incursions, type IncursionKind } from '../core/Incursions';
import { EnemyShots } from '../core/EnemyShots';
import { FlowField } from '../core/FlowField';
import { Fx, themeLight, type BoomKind } from '../core/Fx';
import { Gems } from '../core/Gems';
import { F_BEARER, F_ELITE, F_GILDED, Horde } from '../core/Horde';
import { Pickups } from '../core/Pickups';
import { Player, xpFor } from '../core/Player';
import { Projectiles } from '../core/Projectiles';
import { World } from '../core/World';
import { BIOMES } from '../core/Biomes';
import type { BossDef } from '../data/bosses';
import { CHARACTERS } from '../data/characters';
import type { EnemyDef } from '../data/enemies';
import { sfx } from '../systems/Sfx';
import { Arsenal } from '../weapons/arsenal';
import { SRC_BLAST, WEAPONS } from '../weapons/weapons';
import { useGame, type DamageRow, type Offer } from '../../stores/game';
import { useMeta } from '../meta';
import { ach } from '../achievements';
import { equippedFx, lampFor, sheetFor, scaleFor, useCos, weaponFor } from '../cosmetics';
import { ensureAnims, loadSheet, queueSheet } from '../gfx/sheets';
import { playLevelUp } from '../gfx/levelUpFx';
import { cheating, useCheats, type CheatAction } from '../cheats';
import { BOSSES } from '../data/bosses';
import { MAX_SPELLS } from '../weapons/arsenal';
import { difficultyOf, scoreOf, type Difficulty } from '../difficulty';
import { Deep, type DeepRun } from '../deep/Deep';
import { Tunnel } from '../deep/Tunnel';
import { deepStats, nodeAt, travelCost } from '../deep/defs';
import { useDeep } from '../deep/deepMeta';

/** the endless night offers to cash out every this many seconds of game time */
const CHECKPOINT = 15 * 60;
/** how many recent deaths are remembered */
const MAX_CORPSES = 96;

export interface Corpse {
  x: number;
  y: number;
  /** enemy type index (its sheet, for a risen thrall) */
  type: number;
  /** game time of death */
  t: number;
  /** already raised or burst */
  used: boolean;
}

export interface RunConfig {
  charId?: string;
  /** 'deep': a node of the Ashen Deep, behind the Ember Cart */
  mode?: 'normal' | 'bloodbath' | 'deep';
  /** the Ashen Deep: the node, and what the expedition carries into it */
  deep?: DeepRun;
  /** the build carried on from the expedition's last node */
  carry?: Carry;
  /** horde size multiplier on every wave target (1 = 5k at minute 6, 2 = 10k, 3 = 15k) */
  horde?: number;
  /** enemy health / damage, gold and score multipliers (bloodbath mode is its own difficulty) */
  difficulty?: Difficulty;
}

/** a hero's build, carried from one Deep node to the next */
export interface Carry {
  weapons: { id: string; level: number; prestige: number }[];
  passives: [string, number][];
  level: number;
  xp: number;
  xpNext: number;
  hp: number;
  gold: number;
  bankedSoFar: number;
  kills: number;
  dmg: number[];
  revivesUsed: number;
}

class DamageStats {
  readonly dmg = new Float64Array(WEAPONS.length + 1);
  add(src: number, n: number) {
    this.dmg[src] += n;
  }
}

/**
 * One run. Without a character in the config it is the title screen's attract mode: an invisible
 * survivor wanders, the horde chases and the spells go off, but nothing can hurt anyone.
 */
export class GameScene extends Phaser.Scene {
  attract = true;
  cfg: RunConfig = {};
  world!: World;
  field!: FlowField;
  horde!: Horde;
  gems!: Gems;
  proj!: Projectiles;
  shots!: EnemyShots;
  pickups!: Pickups;
  fx!: Fx;
  dmgNums!: DamageNumbers;
  incursions!: Incursions;
  player!: Player;
  arsenal!: Arsenal;
  director!: Director;
  /** the Ashen Deep's cart, darkness and vein (null outside the Deep) */
  deep: Deep | null = null;
  bosses: Boss[] = [];
  stats = new DamageStats();
  /** simulation time (seconds, stops while paused) */
  clock = 0;
  kills = 0;
  private flowGfx!: Phaser.GameObjects.Graphics;
  private pendingLevels = 0;
  private pendingChests = 0;
  private chestOpen = false;
  private offers: Offer[] = [];
  private hudT = 0;
  /** the biome under the player, and the one they have been standing in for `biomeT` seconds */
  private biome = -1;
  private biomeNext = -1;
  private biomeT = 0;
  /** game time of the last banner, so a biome name never talks over a boss */
  private bannerAt = -99;
  private flowT = 0;
  private over = false;
  /** horde size at the moment of death (the death screen shows it) */
  private remainingAtEnd = -1;
  /** gold already moved to the bank this run (a won run banks at the victory and again at the end) */
  private bankedSoFar = 0;
  /** after continuing past the Ashen King: twice the spawn rate, twice the enemy damage */
  endless = false;
  /** recent deaths, newest last: the Necromancer raises and bursts them */
  readonly corpses: Corpse[] = [];
  /** called for every horde enemy that dies (slot, position), before its slot is reused */
  readonly killHooks = new Set<(i: number, x: number, y: number) => void>();
  /** the Ashen King is down: the run is won even if you fall before the victory screen */
  private won = false;
  /** game time of the endless night's next checkpoint (cash out or go on) */
  private nextCheckpoint = 0;
  /** a fresh id per run (the score of one run is saved once) */
  runId = '';
  private fpsAvg = 60;
  /** the equipped cosmetics changed (the Skins page): put them on at the next frame */
  private cosDirty = false;

  constructor() {
    super('Game');
  }

  /** a run's hero wears their equipped outfit from the first frame */
  preload() {
    if (!this.cfg.charId) return;
    queueSheet(this, sheetFor(this.cfg.charId));
    const w = weaponFor(this.cfg.charId);
    if (w) queueSheet(this, w.sheet);
  }

  /** the equipped outfit and spell effect, put on now (also mid-run, from the pause menu) */
  private applyCosmetics() {
    this.cosDirty = false;
    this.fx.setTheme(equippedFx('spell'));
    this.player.setWeaponTint(this.fx.theme ? themeLight(this.fx.theme) : null);
    if (this.attract) return;
    // the player these sheets are for: a restart before a load finishes makes a new one
    const pl = this.player;
    const want = sheetFor(pl.char.id);
    pl.setLamp(lampFor(pl.char.id));
    if (want !== this.player.sheet)
      loadSheet(this, want, () => {
        if (this.player === pl && sheetFor(pl.char.id) === want) {
          pl.setSheet(want);
          pl.setSize(scaleFor(pl.char.id));
        }
      });
    else pl.setSize(scaleFor(pl.char.id));
    const w = weaponFor(pl.char.id);
    if (!w) pl.setWeaponSkin(null, null);
    else
      loadSheet(
        this,
        w.sheet,
        () => {
          if (this.player === pl && weaponFor(pl.char.id)?.sheet === w.sheet) pl.setWeaponSkin(w.sheet, w.wfx);
        },
        false,
      );
  }

  /** the cheat menu was used this run */
  private cheated = false;

  /** a cheat in a real run: no more achievements, and no Top 10 */
  private markCheated() {
    if (this.attract || this.cheated) return;
    this.cheated = true;
    ach.runStop();
    this.banner('Cheats on – no achievements this run');
  }

  /** a cheat menu action (?debug) */
  private cheat(action: CheatAction, arg?: string) {
    if (this.attract || this.over || this.player.dead) return;
    this.markCheated();
    const p = this.player;
    const st = useGame.getState();
    switch (action) {
      case 'level':
      case 'level10':
        for (let i = 0; i < (action === 'level' ? 1 : 10); i++) {
          p.level++;
          p.xpNext = xpFor(p.level);
          this.queueLevelUp();
        }
        p.xp = 0;
        break;
      case 'maxSpells': {
        for (const id of p.char.spells) if (this.arsenal.weapons.length < MAX_SPELLS && !this.arsenal.weapons.some((w) => w.def.id === id)) this.arsenal.addWeapon(id);
        for (const w of this.arsenal.weapons) w.level = w.def.max;
        this.arsenal.recalc();
        break;
      }
      case 'heal':
        p.heal(p.stats.maxHp, true);
        break;
      case 'killAll': {
        const n = this.horde.killAll();
        this.fx.flash(p.x, p.y, 20, 300, 0xffd090, 0.5, 0.8);
        this.banner(`${n.toLocaleString('en-US')} slain`);
        break;
      }
      case 'killBosses':
        for (const b of [...this.bosses]) if (!b.dead) b.damage(1e9, SRC_BLAST);
        break;
      case 'boss': {
        const def = BOSSES.find((b) => b.id === arg) ?? BOSSES[0];
        const pt = this.director.ringPoint(-10) ?? [p.x + 200, p.y];
        this.spawnBoss(def, pt[0], pt[1]);
        break;
      }
      case 'skip':
        this.director.t += 60;
        break;
      case 'runGold':
        this.arsenal.gold += 1000;
        break;
      case 'chest':
        this.queueChest();
        break;
      case 'shard':
        this.pickups.drop('bomb', p.x + 24, p.y);
        break;
      case 'incursion':
        if (arg) this.incursions.start(arg as IncursionKind);
        break;
      case 'die':
        p.hp = 0;
        p.die();
        break;
    }
    st.set({ ...this.arsenal.slots() });
  }

  /** the equipped level-up effect */
  private levelUpFx() {
    playLevelUp(equippedFx('levelup'), this.fx, this.player.x, this.player.y, (ms, fn) => this.time.delayedCall(ms, fn));
  }

  init(data: RunConfig) {
    this.cfg = data ?? {};
    this.attract = !data?.charId;
    // a run only counts toward achievements from create() on, and never in the attract mode
    ach.runStop();
    this.bosses = [];
    this.deep = null;
    this.stats = new DamageStats();
    this.bloodMoon = false;
    this.hordeSpeed = 1;
    this.buffMight = 1;
    this.clock = 0;
    this.kills = 0;
    this.pendingLevels = 0;
    this.pendingChests = 0;
    this.chestOpen = false;
    this.over = false;
    this.remainingAtEnd = -1;
    this.bankedSoFar = 0;
    this.endless = false;
    this.won = false;
    this.nextCheckpoint = 0;
    this.corpses.length = 0;
    this.killHooks.clear();
    this.runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.cheated = false;
    this.hudT = 0;
    this.biome = -1;
    this.biomeNext = -1;
    this.biomeT = 0;
    this.bannerAt = -99;
  }

  create() {
    const cam = this.cameras.main;
    const char = CHARACTERS.find((c) => c.id === this.cfg.charId) ?? CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)];
    const spawnX = 256;
    const spawnY = 256;
    const seed = 0xa5f01 + Math.floor(Math.random() * 1e6);
    const deepMode = !this.attract && this.cfg.mode === 'deep';
    if (deepMode && !this.cfg.deep) {
      // (a bare 'deep' start, from the console: depth 1, a fresh expedition)
      const st = deepStats(useDeep.getState().ups);
      this.cfg.deep = { x: 0, y: 1, omen: null, loot: { titanite: 0, omens: {} }, torches: st.torches, powder: st.powder, nodes: 0 };
    }
    const node = deepMode ? nodeAt(this.cfg.deep!.x, this.cfg.deep!.y) : null;
    const tunnel = node ? new Tunnel(node.seed, spawnX, spawnY, node.biome, node.city) : null;
    this.world = new World(this, seed, spawnX, spawnY, tunnel);
    this.field = new FlowField(this.world);
    this.fx = new Fx(this);
    this.dmgNums = new DamageNumbers(this);
    this.incursions = new Incursions(this);
    this.horde = new Horde(this);
    this.gems = new Gems(this);
    this.proj = new Projectiles(this);
    this.shots = new EnemyShots(this);
    this.pickups = new Pickups(this);
    const sheet = this.attract ? char.sheet : sheetFor(char.id);
    if (this.textures.exists(sheet)) ensureAnims(this, sheet);
    this.player = new Player(this, char, spawnX, spawnY, sheet);
    this.arsenal = new Arsenal(this);
    // the spell effect first: the starting spells are made in its colors
    this.applyCosmetics();
    const unsubCos = useCos.subscribe(() => (this.cosDirty = true));
    this.arsenal.recalc();
    this.flowGfx = this.add.graphics().setDepth(DEPTH.TOP);
    cam.startFollow(this.player.follow, true, 1, 1);
    this.field.build(Math.floor(spawnX / 16), Math.floor(spawnY / 16));

    const bloodbath = this.cfg.mode === 'bloodbath';
    if (this.attract) {
      this.director = new Director(this, 300);
      for (const id of ['meteor', 'storm', 'frost']) {
        const w = this.arsenal.addWeapon(id);
        w.level = 4;
      }
      this.player.applyStats({ ...this.player.stats, cooldown: 1.6 });
      sfx.playMusic('crypt');
    } else {
      if (tunnel) this.deep = new Deep(this, tunnel, this.cfg.deep!);
      this.director = new Director(this, bloodbath ? 360 : this.deep ? Deep.startTime(this.deep.depth) : 0);
      if (this.cfg.carry) this.restoreCarry(this.cfg.carry);
      else this.arsenal.addWeapon(char.start);
      if (bloodbath) {
        // start in the thick of it: a fully kitted survivor at minute six, 5000 dead on the way
        this.arsenal.weapons[0].level = 6;
        const extra = WEAPONS.filter((w) => w.id !== char.start && char.spells.includes(w.id))
          .sort(() => Math.random() - 0.5)
          .slice(0, 4);
        for (const d of extra) this.arsenal.addWeapon(d.id).level = 4;
        for (const p of ['might', 'haste', 'vigor', 'area']) this.arsenal.passives.set(p, 2);
        this.arsenal.recalc();
        this.player.hp = this.player.stats.maxHp;
        this.player.level = 25;
        this.player.xpNext = xpFor(25);
      }
      sfx.playMusic('hollow');
      if (this.deep) {
        sfx.playMusic('crypt');
        const d = this.deep;
        this.banner(`${d.node.city ? 'A ruined city in ' : ''}${d.biome.name} – depth ${d.depth}`);
      } else {
        this.banner(bloodbath ? 'Bloodbath – 5000 dead await' : 'Survive until the Ashen King falls');
        // from here the hero's skill tree is at stake (a closed tab counts as a death too)
        useMeta.getState().beginRun(char.id);
      }
      ach.runStart();
    }
    useGame.getState().set({
      screen: this.attract ? 'title' : 'playing',
      boss: null,
      deep: null,
      result: null,
      endless: false,
      hero: this.attract ? null : char.id,
      offers: [],
      ...this.arsenal.slots(),
    });

    // ---- input + React commands
    const kb = this.input.keyboard;
    kb?.on('keydown-ESC', () => this.togglePause());
    kb?.on('keydown-P', () => this.togglePause());
    kb?.on('keydown-F', () => this.toggleFlow());
    kb?.on('keydown-Q', () => this.deepAct('torch'));
    kb?.on('keydown-E', () => this.deepAct('powder'));
    kb?.on('keydown-SPACE', () => this.deepAct('wake'));
    const onPick = (i: number) => this.pick(i);
    const onResume = () => this.setScreen('playing');
    const onPause = () => this.togglePause(true);
    const onQuit = () => {
      // giving up mid-run is a death; from the results screen everything is already settled
      if (!this.over && !this.attract) this.forfeit();
      // from the Deep, back to its map
      if (this.deep) useGame.getState().set({ titleView: 'deep' });
      this.scene.restart({});
    };
    const onRetry = () => this.scene.restart({ ...this.cfg });
    const onContinue = () => this.continueRun();
    const onStart = (charId: string, mode: RunConfig['mode'], horde?: number, difficulty?: Difficulty, depth?: number) => this.scene.restart({ charId, mode, horde, difficulty, depth });
    const onFlow = () => this.toggleFlow();
    const onTorch = () => this.deepAct('torch');
    const onPowder = () => this.deepAct('powder');
    const onWake = () => this.deepAct('wake');
    const onDeepStart = (charId: string, difficulty: Difficulty, x: number, y: number) => {
      const st = deepStats(useDeep.getState().ups);
      const omen = useDeep.getState().useArmed();
      // the hero sets out with the build it last brought home, at full health
      const b = useDeep.getState().builds[charId];
      const carry: Carry | undefined = b && { ...b, hp: Infinity, gold: 0, bankedSoFar: 0, kills: 0, dmg: [], revivesUsed: 0 };
      this.scene.restart({ charId, mode: 'deep', horde: 1, difficulty, carry, deep: { x, y, omen, loot: { titanite: 0, omens: {} }, torches: st.torches, powder: st.powder, nodes: 0 } });
    };
    const onDeepNext = (x: number, y: number) => this.deepNext(x, y);
    const onDeepReturn = () => this.deepReturn();
    // debug / testing: open an event on demand
    const onIncursion = (kind: IncursionKind) => !this.attract && this.incursions.start(kind);
    bus.on('pick', onPick);
    bus.on('resume', onResume);
    bus.on('pause', onPause);
    bus.on('quit', onQuit);
    bus.on('retry', onRetry);
    bus.on('continue', onContinue);
    bus.on('start', onStart);
    bus.on('flow', onFlow);
    bus.on('torch', onTorch);
    bus.on('powder', onPowder);
    bus.on('deepWake', onWake);
    bus.on('deepStart', onDeepStart);
    bus.on('deepNext', onDeepNext);
    bus.on('deepReturn', onDeepReturn);
    bus.on('incursion', onIncursion);
    const onCheat = (action: CheatAction, arg?: string) => this.cheat(action, arg);
    bus.on('cheat', onCheat);
    // toggles from the cheat menu: stats now, and the run is marked
    const unsubCheats = useCheats.subscribe(() => {
      if (this.attract) return;
      this.arsenal.recalc();
      if (cheating()) this.markCheated();
    });
    if (cheating()) this.markCheated();
    const onHidden = () => document.hidden && this.togglePause(true);
    document.addEventListener('visibilitychange', onHidden);
    // click to move: the mouse's left button sends the hero to the spot under it, and holding it down
    // keeps steering toward the cursor. Only on the play field itself (the canvas, or the empty layers
    // over it), never through a button; touch keeps its stick
    let walkHeld = false;
    const walkAt = (e: PointerEvent) => {
      const r = this.game.canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const p = this.cameras.main.getWorldPoint(((e.clientX - r.left) / r.width) * this.scale.width, ((e.clientY - r.top) / r.height) * this.scale.height);
      this.player.walkTo = { x: p.x, y: p.y };
    };
    const canWalk = () => !this.attract && !this.over && !this.player.dead && useGame.getState().screen === 'playing';
    const onWalkDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !canWalk()) return;
      const t = e.target as Element | null;
      if (!t || (t !== this.game.canvas && !t.closest('.joy-zone'))) return;
      walkHeld = true;
      walkAt(e);
    };
    const onWalkMove = (e: PointerEvent) => {
      if (!walkHeld) return;
      if (!(e.buttons & 1)) walkHeld = false;
      else if (canWalk()) walkAt(e);
    };
    const onWalkUp = () => (walkHeld = false);
    window.addEventListener('pointerdown', onWalkDown);
    window.addEventListener('pointermove', onWalkMove);
    window.addEventListener('pointerup', onWalkUp);
    // let go of everything outside the scene when it stops: a restart (SHUTDOWN), or the whole game torn
    // down (DESTROY, which comes without a SHUTDOWN – a dev-server hot reload does it). Listeners left
    // on the shared bus would run on a dead scene and throw, cutting off the live scene's listeners.
    const cleanup = () => {
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup);
      this.events.off(Phaser.Scenes.Events.DESTROY, cleanup);
      unsubCos();
      bus.off('pick', onPick);
      bus.off('resume', onResume);
      bus.off('pause', onPause);
      bus.off('quit', onQuit);
      bus.off('retry', onRetry);
      bus.off('continue', onContinue);
      bus.off('start', onStart);
      bus.off('flow', onFlow);
      bus.off('torch', onTorch);
      bus.off('powder', onPowder);
      bus.off('deepWake', onWake);
      bus.off('deepStart', onDeepStart);
      bus.off('deepNext', onDeepNext);
      bus.off('deepReturn', onDeepReturn);
      bus.off('incursion', onIncursion);
      bus.off('cheat', onCheat);
      unsubCheats();
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pointerdown', onWalkDown);
      window.removeEventListener('pointermove', onWalkMove);
      window.removeEventListener('pointerup', onWalkUp);
      ach.runStop();
      this.arsenal.destroy();
      for (const b of this.bosses) b.destroy();
      this.deep?.destroy();
      this.world.destroy();
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);
  }

  // ------------------------------------------------------------------ flow

  private setScreen(screen: 'playing' | 'paused' | 'levelup' | 'over') {
    const st = useGame.getState();
    if (st.screen === screen) return;
    if (screen === 'paused' || screen === 'levelup') sfx.duck(true);
    else if (st.screen === 'paused' || st.screen === 'levelup') sfx.duck(false);
    st.set({ screen });
  }

  private togglePause(forceOn = false) {
    if (this.attract || this.over) return;
    const s = useGame.getState().screen;
    if (s === 'playing') {
      this.setScreen('paused');
      sfx.menu(true);
    } else if (s === 'paused' && !forceOn) {
      this.setScreen('playing');
      sfx.menu(false);
    }
  }

  private toggleFlow() {
    const st = useGame.getState();
    st.set({ showFlow: !st.showFlow });
    if (st.showFlow) this.flowGfx.clear();
  }

  /** Blood Moon: faster, bigger horde; double XP and gold */
  bloodMoon = false;
  /** horde speed multiplier (Blood Moon) */
  hordeSpeed = 1;
  /** spell damage multiplier from a shrine's Ember Blessing */
  buffMight = 1;

  private blessT = 0;
  /** temporary spell damage multiplier */
  blessMight(mul: number, seconds: number) {
    this.buffMight = mul;
    this.blessT = seconds;
  }

  get hordeMul() {
    return Math.max(1, Math.min(3, this.cfg.horde ?? 1));
  }

  queueLevelUp() {
    if (!this.attract) this.pendingLevels++;
  }

  queueChest() {
    this.pendingChests++;
  }

  private openOffers() {
    const st = useGame.getState();
    if (st.autoPick) return this.autoTake();
    if (this.pendingChests > 0) {
      this.pendingChests--;
      // a chest hands out 1, 3 or (rarely) 5 upgrades at once
      const r = Math.random();
      const n = r < 0.08 ? 5 : r < 0.35 ? 3 : 1;
      const got: Offer[] = [];
      for (let i = 0; i < n; i++) {
        const o = this.arsenal.randomUpgrade();
        if (!o) break;
        this.arsenal.take(o);
        got.push(o);
      }
      this.chestOpen = true;
      this.offers = got;
      st.set({ offers: got, offerTitle: n >= 3 ? `Treasure ×${n}` : 'Treasure', ...this.arsenal.slots() });
    } else {
      this.pendingLevels--;
      this.chestOpen = false;
      this.offers = this.arsenal.offers(this.player.level % 5 === 0 ? 4 : 3);
      st.set({ offers: this.offers, offerTitle: `Level ${this.player.level - this.pendingLevels}` });
      sfx.levelUp();
      this.levelUpFx();
      // level-ups blow the nearest enemies back
      this.knockback(this.player.x, this.player.y, 70, 260);
    }
    this.setScreen('levelup');
  }

  /** Auto-pick: take the first card (never a prestige while there's anything else) and keep playing. */
  private autoTake() {
    const st = useGame.getState();
    let note: string;
    if (this.pendingChests > 0) {
      this.pendingChests--;
      const r = Math.random();
      const n = r < 0.08 ? 5 : r < 0.35 ? 3 : 1;
      const got: string[] = [];
      for (let i = 0; i < n; i++) {
        const o = this.arsenal.randomUpgrade();
        if (!o) break;
        this.arsenal.take(o);
        got.push(o.level > 0 ? `${o.name} lv ${o.level}` : o.name);
      }
      sfx.chest();
      note = `Treasure: ${got.join(', ')}`;
    } else {
      this.pendingLevels--;
      const offers = this.arsenal.offers(this.player.level % 5 === 0 ? 4 : 3);
      const o = offers.find((x) => x.kind !== 'prestige') ?? offers[0];
      if (!o) return;
      this.arsenal.take(o);
      sfx.levelUp();
      this.levelUpFx();
      this.knockback(this.player.x, this.player.y, 70, 260);
      note = o.kind === 'heal' || o.kind === 'gold' ? o.name : `${o.name} ${o.isNew ? '(new)' : `lv ${o.level}`}`;
    }
    st.set({ ...this.arsenal.slots(), toast: { text: `↑ ${note}`, id: performance.now() } });
  }

  private pick(i: number) {
    if (useGame.getState().screen !== 'levelup') return;
    if (!this.chestOpen) {
      const o = this.offers[i];
      if (!o) return;
      this.arsenal.take(o);
      if (o.kind === 'prestige') {
        sfx.chest();
        this.fx.ring(this.player.x, this.player.y, 8, 160, 0xffd060, 0.7, 1);
        this.fx.flash(this.player.x, this.player.y, 10, 90, 0xfff0b0, 0.5, 0.9);
        this.knockback(this.player.x, this.player.y, 120, 400);
        this.banner(`${o.name} ${'★'.repeat(Math.min(o.prestige ?? 1, 5))}`);
      }
    }
    this.chestOpen = false;
    sfx.pickup();
    useGame.getState().set({ ...this.arsenal.slots(), offers: [] });
    this.setScreen('playing');
  }

  banner(text: string) {
    this.bannerAt = this.time.now / 1000;
    useGame.getState().set({ banner: { text, id: performance.now() } });
  }

  /** name the biome once you have been in it for a moment (called every 0.1 s) */
  private watchBiome(x: number, y: number) {
    const b = this.world.biomeAt(x, y);
    if (this.biome < 0) {
      this.biome = this.biomeNext = b;
      return;
    }
    if (b !== this.biomeNext) {
      this.biomeNext = b;
      this.biomeT = 0;
      return;
    }
    if (b === this.biome) return;
    this.biomeT += 0.1;
    if (this.biomeT < 1.2) return;
    this.biome = b;
    if (!this.attract && this.time.now / 1000 - this.bannerAt > 4) this.banner(BIOMES[b].name);
  }

  // ------------------------------------------------------------------ combat helpers

  /** damage every enemy (and boss) in the circle, pushing them outward */
  hitCircle(x: number, y: number, r: number, dmg: number, src: number, knock = 100, hitBosses = true, sparedFlags = 0) {
    const h = this.horde;
    const n = h.query(x, y, r, h.buf);
    for (let q = 0; q < n; q++) {
      const j = h.buf[q];
      if (h.flags[j] & sparedFlags) continue;
      const dx = h.x[j] - x;
      const dy = h.y[j] - y;
      const d = Math.hypot(dx, dy) || 1;
      h.damage(j, dmg, src, (dx / d) * knock, (dy / d) * knock);
    }
    if (hitBosses) for (const b of this.bosses) if (!b.dead && (b.x - x) ** 2 + (b.y - y) ** 2 < (r + b.def.r) ** 2) b.damage(dmg, src);
    // the Deep's crates break in any blast or spell's area
    this.deep?.crates.hit(x, y, r);
    return n;
  }

  explode(x: number, y: number, r: number, dmg: number, src: number, kind: BoomKind = 'fire', big = false) {
    this.fx.explosion(x, y, r, kind);
    this.hitCircle(x, y, r, dmg, src, 150);
    sfx.explosion(big || r > 70);
  }

  knockback(x: number, y: number, r: number, force: number) {
    const h = this.horde;
    const n = h.query(x, y, r, h.buf);
    for (let q = 0; q < n; q++) {
      const j = h.buf[q];
      const dx = h.x[j] - x;
      const dy = h.y[j] - y;
      const d = Math.hypot(dx, dy) || 1;
      h.kx[j] += (dx / d) * force;
      h.ky[j] += (dy / d) * force;
    }
  }

  /**
   * the ember shard: every enemy on screen burns. Bosses are untouched, and so are other
   * Ember Bearers – otherwise one shard kills the next bearer, which drops another shard...
   */
  screenBlast() {
    const v = this.cameras.main.worldView;
    const r = Math.hypot(v.width, v.height) / 2;
    this.fx.flash(this.player.x, this.player.y, 20, r * 1.4, 0xffd090, 0.6, 1);
    for (let i = 0; i < 10; i++)
      this.time.delayedCall(i * 40, () => this.fx.explosion(v.x + Math.random() * v.width, v.y + Math.random() * v.height, 40 + Math.random() * 40, 'fire'));
    this.hitCircle(this.player.x, this.player.y, r, 99999, SRC_BLAST, 200, false, F_BEARER);
    if (!this.attract) ach.event('shard');
    this.fx.shake(1);
  }

  onEnemyKilled(i: number, def: EnemyDef) {
    const h = this.horde;
    const x = h.x[i];
    const y = h.y[i];
    this.kills++;
    this.deep?.onKill(i);
    this.corpses.push({ x, y, type: h.type[i], t: this.clock, used: false });
    if (this.corpses.length > MAX_CORPSES) this.corpses.splice(0, this.corpses.length - MAX_CORPSES);
    for (const hook of this.killHooks) hook(i, x, y);
    this.fx.death(x, y);
    sfx.enemyDie();
    if (h.flags[i] & F_BEARER) {
      // the only source of the screen-clearing Ember Shard
      this.pickups.drop('bomb', x, y);
      this.gems.add(x, y, def.xp * 4);
      this.fx.explosion(x, y, 26, 'fire', false);
      return;
    }
    if (h.flags[i] & F_GILDED) {
      // a fortune spills out
      for (let k = 0; k < 36; k++) this.gems.coin(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 60, 3);
      this.gems.add(x, y, 60);
      this.pickups.drop('chest', x, y);
      this.fx.explosion(x, y, 50, 'holy', false);
      sfx.chest();
      this.banner('The Gilded Wanderer falls!');
      ach.event('gilded');
      return;
    }
    if (h.flags[i] & F_ELITE) {
      this.pickups.drop('chest', x, y);
      this.gems.add(x, y, 25);
      for (let k = 0; k < 4; k++) this.gems.coin(x + (Math.random() - 0.5) * 24, y + (Math.random() - 0.5) * 24, 5);
      this.fx.explosion(x, y, 40, 'holy', false);
      return;
    }
    this.gems.add(x, y, def.xp * (this.bloodMoon ? 2 : 1));
    if (this.attract) return;
    // gold for the shop: rarer from fodder, more from the big ones
    // (rarer in a bigger horde, so gold per minute stays about the same)
    if (Math.random() < (Math.min(0.08, 0.012 * def.xp) / this.hordeMul) * (this.bloodMoon ? 2 : 1)) this.gems.coin(x + 4, y + 2, 1);
    const r = Math.random();
    // (Ember Shards no longer drop at random – only Ember Bearers carry them)
    if (r < 1 / 2700) this.pickups.drop('bread', x, y);
    else if (r < 1 / 2700 + 1 / 2600) this.pickups.drop('soul', x, y);
  }

  spawnBoss(def: BossDef, x: number, y: number) {
    const hpMul = (this.cfg.mode === 'bloodbath' ? 1.3 : 1) * this.diff.hp * (this.deep?.hpMul ?? 1);
    const b = def.kind === 'eye' ? new WatcherBoss(this, def, x, y, hpMul) : new Boss(this, def, x, y, hpMul);
    this.bosses.push(b);
    this.banner(def.name);
    sfx.roar();
    sfx.playMusic('boss');
    this.fx.shake(0.4);
  }

  onBossKilled(b: Boss) {
    this.bosses = this.bosses.filter((x) => x !== b);
    if (!this.attract && !this.player.dead) ach.bossKilled(b.def.id, !!b.def.final, { difficulty: this.diff.id, horde: this.hordeMul, charId: this.player.char.id });
    if (!this.bosses.length) {
      useGame.getState().set({ boss: null });
      sfx.playMusic('hollow');
    }
    if (b.def.final && !this.player.dead && !this.endless && !this.deep) {
      this.won = true;
      sfx.victory();
      this.banner('The Ashen King is ash');
      this.time.delayedCall(2500, () => this.finish('win'));
    }
  }

  /** enemies still standing right now, bosses included */
  private remainingNow() {
    return this.horde.alive + this.bosses.filter((b) => !b.dead).length;
  }

  onPlayerDied() {
    // counted as you fall, before the death animation plays out
    this.remainingAtEnd = this.remainingNow();
    this.fx.explosion(this.player.x, this.player.y, 50, 'dark', false);
    sfx.playMusic(null);
    // the King fell first: the victory (already on its way) stands
    if (this.won) return;
    this.time.delayedCall(1800, () => this.finish('death'));
  }

  /** picked-up gold during the run (scaled by Greed) */
  collectGold(n: number) {
    this.arsenal.gold += n * this.player.stats.greed;
    sfx.coin();
  }

  /** gold picked up since the last banking, as the bank would pay it */
  private get unbanked() {
    return Math.max(0, Math.floor((this.arsenal.gold - this.bankedSoFar) * this.diff.gold));
  }

  /** the run is safe (the King fell, or a checkpoint cashed out): bank its gold, keep the tree */
  private bankGold() {
    if (this.attract) return 0;
    const earned = this.unbanked;
    this.bankedSoFar = this.arsenal.gold;
    useMeta.getState().bank(earned);
    ach.banked(earned);
    return earned;
  }

  /** the run is lost: its unbanked gold is gone, and so is the hero's skill tree */
  private forfeit() {
    if (this.attract) return { gold: 0, ranks: 0 };
    const gold = this.unbanked;
    this.bankedSoFar = this.arsenal.gold;
    // the Deep only takes what you carried (the build the hero brought down with it): the skill tree
    // was never at stake there
    if (this.deep) {
      useDeep.getState().loseBuild(this.player.char.id);
      // and the way down: the next expedition starts from depth 1 again
      useDeep.getState().loseProgress();
    }
    const ranks = this.deep ? 0 : useMeta.getState().lose(this.player.char.id);
    return { gold, ranks };
  }

  /** enemy damage multiplier (the endless night doubles it) */
  get enemyDmgMul() {
    return (this.endless ? 2 : 1) * this.diff.dmg * (this.deep?.dmgMul ?? 1);
  }

  /** the run's difficulty (bloodbath mode counts as the Bloodbath difficulty) */
  get diff() {
    return difficultyOf(this.cfg.mode === 'bloodbath' ? 'bloodbath' : this.cfg.difficulty);
  }

  /** Continue past the Ashen King into the endless night (or on past one of its checkpoints). */
  private continueRun() {
    const st = useGame.getState();
    if (!this.over || !st.result?.canContinue) return;
    const first = !this.endless;
    this.over = false;
    this.endless = true;
    // the King's victory is spent: from here a death is a death again
    this.won = false;
    this.remainingAtEnd = -1;
    // the next chance to cash out: every 15 minutes of game time (30:00, 45:00, 60:00, ...)
    this.nextCheckpoint = Math.max(CHECKPOINT * 2, (Math.floor(this.director.t / CHECKPOINT) + 1) * CHECKPOINT);
    // the tree is at stake again until the next checkpoint
    useMeta.getState().beginRun(this.player.char.id);
    st.set({ result: null, endless: true });
    this.setScreen('playing');
    this.banner(first ? 'The endless night: twice the dead, twice the bite' : 'Deeper into the night');
    sfx.roar();
    sfx.playMusic('hollow');
    this.fx.shake(0.5);
  }

  /** a short note under the clock */
  toast(text: string) {
    useGame.getState().set({ toast: { text, id: performance.now() } });
  }

  /** Q / E and the HUD's buttons: throw a torch or a powder keg in the Deep */
  private deepAct(what: 'torch' | 'powder' | 'wake') {
    if (!this.deep || this.over || useGame.getState().screen !== 'playing') return;
    if (what === 'torch') this.deep.throwTorch();
    else if (what === 'powder') this.deep.throwPowder();
    else this.deep.wake();
  }

  /** the build as it stands, to carry into the next Deep node */
  private snapshot(): Carry {
    const p = this.player;
    return {
      weapons: this.arsenal.weapons.map((w) => ({ id: w.def.id, level: w.level, prestige: w.prestige })),
      passives: [...this.arsenal.passives],
      level: p.level,
      xp: p.xp,
      xpNext: p.xpNext,
      hp: p.hp,
      gold: this.arsenal.gold,
      bankedSoFar: this.bankedSoFar,
      kills: this.kills,
      dmg: [...this.stats.dmg],
      revivesUsed: p.revivesUsed,
    };
  }

  private restoreCarry(c: Carry) {
    for (const w of c.weapons) {
      const nw = this.arsenal.addWeapon(w.id);
      nw.level = w.level;
      nw.prestige = w.prestige;
    }
    for (const [id, lv] of c.passives) this.arsenal.passives.set(id, lv);
    this.arsenal.recalc();
    const p = this.player;
    p.level = c.level;
    p.xp = c.xp;
    p.xpNext = c.xpNext;
    p.hp = Math.min(p.stats.maxHp, Math.max(1, c.hp));
    p.revivesUsed = c.revivesUsed;
    this.arsenal.gold = c.gold;
    this.bankedSoFar = c.bankedSoFar;
    this.kills = c.kills;
    c.dmg.forEach((d, i) => (this.stats.dmg[i] = d));
  }

  /** Go deeper: pay the ride and carry the build into the next node */
  private deepNext(x: number, y: number) {
    const d = this.deep;
    const st = useGame.getState();
    if (!d || !this.over || !st.result?.victory) return;
    const n = nodeAt(x, y);
    const ok = (Math.abs(x - d.node.x) === 1 && y === d.node.y) || (x === d.node.x && y === d.node.y + 1);
    if (!ok || !useDeep.getState().spendFuel(travelCost(n, y > d.node.y))) return;
    const run: DeepRun = { ...d.run, x, y, torches: d.torches, powder: d.powder, loot: { titanite: d.run.loot.titanite, omens: { ...d.run.loot.omens } } };
    this.scene.restart({ ...this.cfg, deep: run, carry: this.snapshot() });
  }

  /** Return to the surface: the expedition's gold, Titanite and Omens are banked */
  private deepReturn() {
    const d = this.deep;
    const st = useGame.getState();
    if (!d || !this.over || !st.result?.victory) return;
    this.bankGold();
    useDeep.getState().bankLoot(d.run.loot);
    const { weapons, passives, level, xp, xpNext } = this.snapshot();
    useDeep.getState().keepBuild(this.player.char.id, { weapons, passives, level, xp, xpNext });
    ach.deepHome(d.run.nodes);
    st.set({ titleView: 'deep' });
    this.scene.restart({});
  }

  /** the run stops: the King fell ('win'), an endless checkpoint ('checkpoint') or you did ('death') */
  finish(kind: 'win' | 'checkpoint' | 'death') {
    if (this.over) return;
    this.over = true;
    const victory = kind !== 'death';
    const lost = victory ? { gold: 0, ranks: 0 } : this.forfeit();
    if (!victory && !this.attract) ach.died(this.player.char.id);
    // the Deep banks nothing at a node: only the way home does
    const earned = victory && !this.deep ? this.bankGold() : 0;
    const damage: DamageRow[] = this.arsenal.weapons.map((w) => ({ id: w.def.id, name: w.def.name, icon: w.def.icon, dmg: this.stats.dmg[w.src], level: w.level, prestige: w.prestige }));
    if (this.stats.dmg[SRC_BLAST] > 0) damage.push({ id: 'blast', name: 'Ember Shard', icon: 'flask_shard', dmg: this.stats.dmg[SRC_BLAST], level: 0 });
    damage.sort((a, b) => b.dmg - a.dmg);
    const time = this.director.t;
    const difficulty = this.diff.id;
    const best = damage.find((d) => d.id !== 'blast' && d.dmg > 0);
    useGame.getState().set({
      result: {
        victory,
        time,
        kills: this.kills,
        level: this.player.level,
        gold: earned,
        character: this.player.char.name,
        charId: this.player.char.id,
        damage,
        remaining: this.remainingAtEnd >= 0 ? this.remainingAtEnd : this.remainingNow(),
        canContinue: victory && !this.deep,
        checkpoint: kind === 'checkpoint',
        goldLost: lost.gold,
        blessingsLost: lost.ranks,
        endless: this.endless,
        difficulty,
        horde: this.hordeMul,
        bestSkill: best?.id ?? null,
        score: this.deep
          ? scoreOf({ kills: this.kills, time, kingSlain: false, difficulty }) + (victory ? 2500 * this.deep.depth : 0)
          : scoreOf({ kills: this.kills, time, kingSlain: victory || this.endless, difficulty }),
        deep: this.deep?.depth,
        deepRun: this.deep ? { x: this.deep.node.x, y: this.deep.node.y, titanite: this.deep.run.loot.titanite, omens: { ...this.deep.run.loot.omens }, nodes: this.deep.run.nodes, gold: Math.floor(this.unbanked) } : undefined,
        cheated: this.cheated,
        runId: this.runId,
      },
    });
    this.setScreen('over');
    sfx.playMusic('crypt');
  }

  // ------------------------------------------------------------------ frame

  update(_time: number, delta: number) {
    const st = useGame.getState();
    const running = this.attract ? true : st.screen === 'playing';
    const dtReal = Math.min(delta, 50) / 1000;
    const fps = this.game.loop.actualFps;
    if (this.cosDirty) this.applyCosmetics();
    this.fpsAvg += (fps - this.fpsAvg) * 0.05;
    this.fx.quality = this.fpsAvg > 50 ? 1 : this.fpsAvg > 38 ? 0.6 : 0.35;

    if (running && !this.over) {
      // the cheat menu's game speed
      const dt = dtReal * (this.attract ? 1 : useCheats.getState().speed);
      this.clock += dt;
      this.player.update(dt);
      this.field.update(dt, this.player.x, this.player.y);
      if (!this.player.dead && !(useCheats.getState().noSpawns && !this.attract)) this.director.update(dt);
      this.deep?.update(dt);
      this.incursions.update(dt);
      if (this.blessT > 0) {
        this.blessT -= dt;
        if (Math.random() < 0.5) this.fx.embers.emitParticleAt(this.player.x + (Math.random() - 0.5) * 12, this.player.y - 4, 1);
        if (this.blessT <= 0) {
          this.buffMight = 1;
          this.banner('The blessing fades');
        }
      }
      this.horde.update(dt, this.clock);
      for (const b of this.bosses) b.update(dt);
      if (!this.player.dead) this.arsenal.update(dt);
      this.fx.themed(() => this.proj.update(dt));
      this.shots.update(dt);
      this.gems.update(dt);
      this.pickups.update(dt);
      this.fx.update(dt);
      this.dmgNums.enabled = st.showDmg && !this.attract;
      this.dmgNums.update(dt);
      if (!this.attract && st.screen === 'playing' && !this.player.dead && (this.pendingLevels > 0 || this.pendingChests > 0)) this.openOffers();
      // the endless night stops every 15 minutes to ask: bank it all, or go on
      if (this.endless && !this.player.dead && st.screen === 'playing' && this.director.t >= this.nextCheckpoint) this.finish('checkpoint');
    } else if (this.over) this.fx.update(dtReal);

    const cam = this.cameras.main;
    this.world.update(dtReal, cam.worldView);
    this.deep?.render();

    if (st.showFlow) {
      this.flowT -= dtReal;
      if (this.flowT <= 0) {
        this.flowT = 0.1;
        this.field.draw(this.flowGfx, cam.worldView);
      }
    }

    // ---- HUD at 10 Hz
    this.hudT -= dtReal;
    if (this.hudT <= 0 && !this.attract) {
      this.hudT = 0.1;
      const p = this.player;
      if (!this.deep) this.watchBiome(p.x, p.y);
      const boss = this.bosses.find((b) => !b.dead);
      st.set({
        hud: {
          hp: Math.ceil(p.hp),
          maxHp: Math.round(p.stats.maxHp),
          xp: p.xp,
          xpNext: p.xpNext,
          level: p.level,
          time: this.director.t,
          kills: this.kills,
          enemies: this.horde.alive,
          fps: Math.round(this.fpsAvg),
          momentum: p.momentum,
          gold: this.arsenal.gold,
          fieldMs: this.field.buildMs,
        },
        boss: boss ? { name: boss.def.name, hp: Math.max(0, boss.hp), max: boss.maxHp } : null,
        deep: this.deep ? this.deep.hud() : null,
      });
      ach.tick({
        kills: this.kills,
        time: this.director.t,
        level: p.level,
        endless: this.endless,
        spells: this.arsenal.weapons.length,
        prestige: this.arsenal.weapons.reduce((m, w) => Math.max(m, w.prestige), 0),
      });
    }
  }
}
