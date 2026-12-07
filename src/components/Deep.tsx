import { useEffect, useMemo, useRef, useState } from 'react';
import { bus } from '../game/bus';
import { sfx } from '../game/systems/Sfx';
import { useGame } from '../stores/game';
import { useMeta } from '../game/meta';
import { CHARACTERS } from '../game/data/characters';
import type { Difficulty } from '../game/difficulty';
import { BOSSES } from '../game/data/bosses';
import { DEEP_UPS, OMENS, cityBossIndex, deepStats, mineBiome, neighbours, nodeAt, nodeKey, nodeTitanite, omenDef, travelCost, upCost, type DeepNode, type OmenId } from '../game/deep/defs';
import { useDeep } from '../game/deep/deepMeta';
import { Icon, fmtNum } from './common';

export { DEEP_OPEN } from '../game/deep/defs';

const KIND_NAME: Record<DeepNode['kind'], string> = { titanite: 'Titanite vein', gold: 'Gold seam', omen: 'Omen shrine', cache: 'Forgotten caches' };

function NodeIcon({ n }: { n: DeepNode }) {
  if (n.kind === 'gold') return <span className="coin" />;
  return <Icon id={n.kind === 'titanite' ? 'titanite' : n.kind === 'omen' ? 'soul_nameless' : 'deep:cache'} size={20} />;
}

/** what a node pays, in words */
function nodeReward(n: DeepNode, first: boolean, mul: number) {
  const out = [`${Math.round(nodeTitanite(n, first) * mul)} Titanite`];
  if (n.kind === 'gold') out.push(`${Math.round((60 + 15 * n.y) * (first ? 1 : 0.5))} gold`);
  if (first && (n.kind === 'omen' || n.city)) out.push(omenDef(mineBiome(n.biome).omen).name);
  if (n.kind === 'cache') out.push('richer side pockets');
  return out.join(' · ');
}

function Resources() {
  const brim = useDeep((s) => s.brimstone);
  const ti = useDeep((s) => s.titanite);
  const ups = useDeep((s) => s.ups);
  const deepest = useDeep((s) => s.maxDepth);
  return (
    <div className="deep-res">
      <span title="Brimstone: the cart's fuel. Mined from veins in the Night, found in the Deep.">
        <Icon id="deep:brimstone" size={14} /> {fmtNum(brim)} / {fmtNum(deepStats(ups).fuelCap)}
      </span>
      <span title="Titanite: spent on the Deep's upgrades">
        <Icon id="titanite" size={14} /> {fmtNum(ti)}
      </span>
      <span title="The deepest node you have cleared">deepest {deepest}</span>
    </div>
  );
}

/** the Titanite upgrades (the Deep page and the Store's Deep tab) */
export function DeepUpgrades() {
  const ups = useDeep((s) => s.ups);
  const ti = useDeep((s) => s.titanite);
  const buy = useDeep((s) => s.buyUp);
  return (
    <div className="deep-ups">
      {DEEP_UPS.map((d) => {
        const r = ups[d.id] ?? 0;
        const maxed = r >= d.max;
        const c = upCost(d, r);
        return (
          <button key={d.id} className={`deep-up ${maxed ? 'maxed' : ti >= c ? 'can' : ''}`} disabled={maxed || ti < c} onClick={() => buy(d.id) && sfx.chest()}>
            <Icon id={d.icon} size={32} />
            <span className="nm">{d.name}</span>
            <span className="ds">{d.desc}</span>
            <span className="rk">
              {r} / {d.max}
            </span>
            <span className="pr">
              {maxed ? (
                'mastered'
              ) : (
                <>
                  <Icon id="titanite" size={10} /> {fmtNum(c)}
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The depth map: pick where the expedition starts (any node you have cleared, or one next to it),
 * arm an Omen, and descend. The cart's ride costs Brimstone.
 */
export function DeepMap({ charId, diff, onBack, onStore }: { charId: string; diff: Difficulty; onBack: () => void; onStore: () => void }) {
  const cleared = useDeep((s) => s.cleared);
  const ever = useDeep((s) => s.ever);
  const brim = useDeep((s) => s.brimstone);
  const omens = useDeep((s) => s.omens);
  const armed = useDeep((s) => s.armed);
  const arm = useDeep((s) => s.arm);
  const ups = useDeep((s) => s.ups);
  const owned = useMeta((s) => s.chars);
  const [tab, setTab] = useState<'map' | 'ups'>('map');
  const mapRef = useRef<HTMLDivElement>(null);
  const char = CHARACTERS.find((c) => c.id === charId) ?? CHARACTERS[0];
  const build = useDeep((s) => s.builds[char.id]);

  const { start, rows, cols } = useMemo(() => {
    const start = new Set<string>([nodeKey(0, 1)]);
    let minX = 0;
    let maxX = 0;
    let maxY = 1;
    for (const k of cleared) {
      const [x, y] = k.split(',').map(Number);
      start.add(k);
      for (const n of neighbours(x, y)) start.add(n.key);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const cols: number[] = [];
    for (let x = minX - 2; x <= maxX + 2; x++) cols.push(x);
    const rows: number[] = [];
    for (let y = 1; y <= Math.max(4, maxY + 2); y++) rows.push(y);
    return { start, rows, cols };
  }, [cleared]);

  const [sel, setSel] = useState<string>(() => {
    // the deepest place you can start from
    let best = nodeKey(0, 1);
    let by = 0;
    for (const k of start) {
      const y = Number(k.split(',')[1]);
      if (!cleared.includes(k) && y > by) {
        by = y;
        best = k;
      }
    }
    return best;
  });
  const [sx, sy] = sel.split(',').map(Number);
  const node = nodeAt(sx, sy);
  const cost = travelCost(node, true);
  const can = start.has(sel) && brim >= cost && owned.includes(char.id);
  const first = !ever.includes(sel);

  // the map can outgrow its box deep down: keep the selected node in view
  useEffect(() => {
    mapRef.current?.querySelector('.deep-node.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab, sel]);

  const descend = () => {
    if (!can || !useDeep.getState().spendFuel(cost)) return;
    sfx.resume();
    sfx.menu(true);
    useGame.getState().set({ titleView: 'main' });
    bus.emit('deepStart', char.id, diff, sx, sy);
  };

  const actions = (
    <div className="actions deep-actions">
      <button className="btn primary" disabled={!can} onClick={descend}>
        Descend · {char.name}
      </button>
      <button className="btn" onClick={onBack}>
        Back
      </button>
      <button className="btn" onClick={onStore}>
        Store
      </button>
    </div>
  );

  return (
    <div className="modal deep-page">
      <header className="deep-head">
        <h2>The Ashen Deep</h2>
        <div className="tabs" role="tablist">
          <button className={tab === 'map' ? 'on' : ''} onClick={() => (setTab('map'), sfx.menu(true))}>
            Depth map
          </button>
          <button className={tab === 'ups' ? 'on' : ''} onClick={() => (setTab('ups'), sfx.menu(true))}>
            Upgrades
          </button>
        </div>
        <Resources />
      </header>
      {tab === 'ups' ? (
        <>
          <DeepUpgrades />
          {actions}
        </>
      ) : (
        <div className="deep-body">
          <div className="deep-map" ref={mapRef}>
            <div className="deep-grid" style={{ gridTemplateColumns: `repeat(${cols.length}, var(--node))` }}>
              {rows.map((y) =>
                cols.map((x) => {
                  const n = nodeAt(x, y);
                  const k = n.key;
                  const done = cleared.includes(k);
                  const open = start.has(k);
                  return (
                    <button
                      key={k}
                      className={`deep-node ${done ? 'done' : ''} ${open ? 'open' : 'fog'} ${k === sel ? 'sel' : ''} ${n.city ? 'city' : ''}`}
                      style={{ borderColor: open ? mineBiome(n.biome).color : undefined }}
                      title={`Depth ${y} · ${mineBiome(n.biome).name}${n.city ? ' · ruined city' : ''}`}
                      onClick={() => (setSel(k), sfx.menu(true))}
                    >
                      {open || done ? <NodeIcon n={n} /> : null}
                      {n.city && (open || done) && <span className="crown">♜</span>}
                      {done && <span className="tick">✓</span>}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
          <div className="deep-side">
            <div className="deep-info">
              <b>
                Depth {sy} · {mineBiome(node.biome).name}
                {node.city ? ' · a ruined city' : ''}
              </b>
              <span>
                {KIND_NAME[node.kind]}: {nodeReward(node, first, deepStats(ups).titaniteMul)}
                {!first && ' (cleared before: half)'}
              </span>
              <span>
                Guardian: {node.city ? BOSSES[cityBossIndex(sy)].name : `${2 + Math.floor(sy / 8)} golden elites`}
              </span>
              <span title="A hero keeps the build it brings home; an expedition lost loses it">
                {build ? `${char.name}: level ${build.level}, ${build.weapons.length} spell${build.weapons.length === 1 ? '' : 's'} kept` : `${char.name} sets out fresh`}
              </span>
              <span>
                Ride <Icon id="deep:brimstone" size={10} /> {cost}
                {!start.has(sel) && ' · out of reach: clear a node next to it first'}
              </span>
            </div>
            <div className="deep-omens">
              <span className="lbl">Omen</span>
              <button className={!armed ? 'on' : ''} onClick={() => arm(null)}>
                none
              </button>
              {OMENS.map((o) => {
                const n = omens[o.id] ?? 0;
                return (
                  <button key={o.id} className={armed === o.id ? 'on' : ''} disabled={!n} title={o.desc} onClick={() => arm(o.id as OmenId)}>
                    {o.name.replace(' Omen', '')} ×{n}
                  </button>
                );
              })}
            </div>
            {actions}
          </div>
        </div>
      )}
    </div>
  );
}

/** a node's end: cleared (go deeper, or home), or lost in the dark */
export function DeepOver() {
  const r = useGame((s) => s.result);
  const brim = useDeep((s) => s.brimstone);
  if (!r?.deepRun) return null;
  const d = r.deepRun;
  const omenList = Object.entries(d.omens).filter(([, n]) => (n ?? 0) > 0);
  const loot = (
    <div className="deep-loot">
      <span>
        <Icon id="titanite" size={14} /> {fmtNum(d.titanite)} Titanite
      </span>
      <span>
        <span className="coin" /> {fmtNum(d.gold)} gold
      </span>
      {omenList.map(([id, n]) => (
        <span key={id}>
          {omenDef(id as OmenId).name} ×{n}
        </span>
      ))}
      <span>{d.nodes} node{d.nodes === 1 ? '' : 's'} cleared</span>
    </div>
  );
  if (!r.victory)
    return (
      <div className="modal over deep-over">
        <h2 className="lose">The Deep keeps you</h2>
        <p className="sub">Depth {r.deep}. What the expedition carried is lost in the dark, and the way down with it: the next expedition starts from depth 1.</p>
        {loot}
        <div className="actions">
          <button className="btn primary" onClick={() => bus.emit('quit')}>
            Back to the map
          </button>
        </div>
      </div>
    );
  return (
    <div className="modal over deep-over">
      <h2 className="win">Depth {r.deep} cleared</h2>
      <p className="sub page-sub">Go on with everything you carry – or ride home and bank it.</p>
      {loot}
      <div className="deep-next">
        {neighbours(d.x, d.y).map((n) => {
          const down = n.y > d.y;
          const cost = travelCost(n, down);
          const first = !useDeep.getState().ever.includes(n.key);
          const ti = Math.round(nodeTitanite(n, first) * deepStats(useDeep.getState().ups).titaniteMul);
          const biome = mineBiome(n.biome);
          const short = brim < cost;
          return (
            <button
              key={n.key}
              className={`deep-choice ${down ? 'down' : ''} ${n.city ? 'city' : ''}`}
              disabled={short}
              onClick={() => bus.emit('deepNext', n.x, n.y)}
              style={{ '--biome': biome.color } as React.CSSProperties}
            >
              <span className="dc-dir">
                <span className="dc-arrow">{down ? '↓' : n.x < d.x ? '←' : '→'}</span>
                {down ? 'Deeper' : n.x < d.x ? 'West' : 'East'}
              </span>
              <span className="dc-biome">{biome.name}</span>
              <span className="dc-depth">
                Depth {n.y}
                {n.city && <b> · ♜ Ruined city</b>}
              </span>
              <span className="dc-kind">
                <NodeIcon n={n} /> {KIND_NAME[n.kind]}
                {!first && <small> · cleared before</small>}
              </span>
              <span className="dc-loot">
                <span>
                  <Icon id="titanite" size={12} /> {fmtNum(ti)} Titanite
                </span>
                {n.kind === 'gold' && (
                  <span>
                    <span className="coin" /> {fmtNum(Math.round((60 + 15 * n.y) * (first ? 1 : 0.5)))} gold
                  </span>
                )}
                {first && (n.kind === 'omen' || n.city) && (
                  <span>
                    <Icon id="soul_nameless" size={12} /> {omenDef(biome.omen).name}
                  </span>
                )}
                {n.kind === 'cache' && <span>Richer side pockets</span>}
              </span>
              <span className="dc-guard">Guardian: {n.city ? BOSSES[cityBossIndex(n.y)].name : `${2 + Math.floor(n.y / 8)} golden elites`}</span>
              <span className={`dc-cost ${short ? 'short' : ''}`}>
                <Icon id="deep:brimstone" size={14} /> {cost} Brimstone
              </span>
            </button>
          );
        })}
      </div>
      <p className="sub deep-left">
        <Icon id="deep:brimstone" size={14} /> {fmtNum(brim)} Brimstone left
      </p>
      <div className="actions">
        <button className="btn primary" onClick={() => bus.emit('deepReturn')}>
          Return to the surface · bank it all
        </button>
      </div>
    </div>
  );
}

/** the HUD's throw buttons (big enough for a thumb; Q / E on a keyboard) */
export function DeepActions() {
  const deep = useGame((s) => s.deep);
  if (!deep) return null;
  return (
    <div className="deep-acts">
      {deep.phase === 'vein' && (
        <button className="deep-act wake" disabled={!deep.near} onPointerDown={(e) => (e.preventDefault(), bus.emit('deepWake'))} title="Touch the vein's crystal (Space): the last wave wakes">
          <span className="gem" aria-hidden />
          <span className="n">{deep.near ? 'Wake' : 'Closer'}</span>
          <span className="key">␣</span>
        </button>
      )}
      <button className="deep-act" disabled={!deep.torches} onPointerDown={(e) => (e.preventDefault(), bus.emit('torch'))} title="Throw a torch (Q): a safe light of its own">
        <img src="assets/atlas/props/torch.png" alt="" />
        <span className="n">
          {deep.torches}/{deep.torchMax}
        </span>
        <span className="key">Q</span>
      </button>
      <button className="deep-act" disabled={!deep.powder} onPointerDown={(e) => (e.preventDefault(), bus.emit('powder'))} title="Throw a powder keg (E): blasts the dead and cracked walls">
        <img src="assets/atlas/props/barrel.png" alt="" />
        <span className="n">
          {deep.powder}/{deep.powderMax}
        </span>
        <span className="key">E</span>
      </button>
    </div>
  );
}
