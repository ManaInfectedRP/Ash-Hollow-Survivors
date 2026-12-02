import { useState } from 'react';
import { ASCEND, BRANCHES, SHOP, allMastered, ascendCost, costOf, isUnlocked, useMeta, type Branch, type ShopDef } from '../game/meta';
import { sfx } from '../game/systems/Sfx';
import { fmtNum } from './common';

/**
 * The Bonfire skill tree: three branches fanning out of the bonfire in a half circle. A node can be
 * bought once the node before it has a rank; lines between owned nodes burn gold.
 */
const W = 640;
const H = 412;
const CX = W / 2;
const CY = 316;
/** the Ascension node, under the bonfire */
const AY = CY + 62;
const NODE_R = 21;
const RADII = [84, 144, 204, 262];
/** each branch's direction (degrees, screen space) per step – a slight curve, like a fan */
const ANGLES: Record<Branch, number[]> = {
  wrath: [226, 218, 210, 203],
  fortune: [270, 270, 270, 270],
  survival: [314, 322, 330, 337],
};

interface Placed {
  def: ShopDef;
  x: number;
  y: number;
}

function layout(): Record<Branch, Placed[]> {
  const out = { wrath: [], fortune: [], survival: [] } as Record<Branch, Placed[]>;
  for (const b of BRANCHES) {
    SHOP.filter((d) => d.branch === b.id).forEach((def, i) => {
      const a = (ANGLES[b.id][i] * Math.PI) / 180;
      out[b.id].push({ def, x: CX + Math.cos(a) * RADII[i], y: CY + Math.sin(a) * RADII[i] });
    });
  }
  return out;
}
const PLACED = layout();

const NO_RANKS: Record<string, number> = {};

/** one hero's tree */
export function SkillTree({ charId }: { charId: string }) {
  const gold = useMeta((s) => s.gold);
  const ranks = useMeta((s) => s.trees[charId] ?? NO_RANKS);
  const buyFor = useMeta((s) => s.buy);
  const buy = (id: string) => buyFor(charId, id);
  // start on the first node you can do something with
  const [sel, setSel] = useState<string>(() => {
    const r = useMeta.getState().trees[charId] ?? NO_RANKS;
    return SHOP.find((d) => isUnlocked(d, r) && (r[d.id] ?? 0) < d.max)?.id ?? SHOP[0].id;
  });
  const mastered = allMastered(ranks);
  const ascSel = sel === ASCEND.id && mastered;
  const d = SHOP.find((x) => x.id === sel) ?? SHOP[0];
  const rank = ranks[d.id] ?? 0;
  const maxed = rank >= d.max;
  const unlocked = isUnlocked(d, ranks);
  const cost = costOf(d, rank);
  const can = unlocked && !maxed && gold >= cost;
  const reqName = d.req ? SHOP.find((x) => x.id === d.req)!.name : null;
  const branchName = BRANCHES.find((b) => b.id === d.branch)!.name;

  const tryBuy = (id: string) => {
    if (buy(id)) {
      sfx.pickup();
      return true;
    }
    return false;
  };

  const asc = ranks[ASCEND.id] ?? 0;
  const ascCost = ascendCost(asc);
  return (
    <div className="tree-wrap">
      <svg className="tree" viewBox={`0 0 ${W} ${mastered ? H : CY + 34}`} role="group" aria-label="Skill tree">
        {/* faint guide arcs, like the reference */}
        {RADII.map((r) => (
          <path key={r} d={`M ${CX - r} ${CY} A ${r} ${r} 0 0 1 ${CX + r} ${CY}`} className="tree-arc" />
        ))}
        {/* connections: bonfire → first node → … */}
        {BRANCHES.map((b) =>
          PLACED[b.id].map((p, i) => {
            const from = i === 0 ? { x: CX, y: CY } : PLACED[b.id][i - 1];
            const fromOwned = i === 0 || (ranks[PLACED[b.id][i - 1].def.id] ?? 0) > 0;
            const lit = fromOwned && (ranks[p.def.id] ?? 0) > 0;
            const open = fromOwned;
            return <line key={p.def.id} x1={from.x} y1={from.y} x2={p.x} y2={p.y} className={`tree-link ${lit ? 'lit' : open ? 'open' : ''}`} />;
          }),
        )}
        {/* branch names past the last node */}
        {BRANCHES.map((b) => {
          const last = PLACED[b.id][PLACED[b.id].length - 1];
          // just beyond the capstone, kept inside the picture
          const lx = b.id === 'fortune' ? last.x : last.x + (b.id === 'wrath' ? -18 : 18);
          const ly = b.id === 'fortune' ? last.y - 34 : last.y - 36;
          return (
            <text key={b.id} x={Math.max(48, Math.min(W - 48, lx))} y={Math.max(14, ly)} className="tree-branch">
              {b.name.toUpperCase()}
            </text>
          );
        })}
        {/* the bonfire: your gold */}
        <g className="tree-root">
          <circle cx={CX} cy={CY} r={28} />
          <text x={CX} y={CY - 2} className="root-gold">
            {fmtNum(gold)}
          </text>
          <text x={CX} y={CY + 12} className="root-label">
            GOLD
          </text>
        </g>
        {/* Ascension: appears once every blessing is mastered */}
        {mastered && (
          <g
            className={`tree-node ascend ${gold >= ascCost ? 'afford' : ''} ${ascSel ? 'sel' : ''}`}
            role="button"
            tabIndex={0}
            aria-label={`Ascension, rank ${asc}`}
            onClick={() => (ascSel ? tryBuy(ASCEND.id) : (setSel(ASCEND.id), sfx.menu(true)))}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && tryBuy(ASCEND.id)}
          >
            <line x1={CX} y1={CY + 28} x2={CX} y2={AY - 30} className="tree-link lit" />
            {ascSel && <circle cx={CX} cy={AY} r={36} className="sel-ring" />}
            <circle cx={CX} cy={AY} r={30} className="node-disc" />
            <image href={`assets/atlas/items/${ASCEND.icon}.png`} x={CX - 18} y={AY - 18} width={36} height={36} className="node-icon" />
            <text x={CX + 46} y={AY + 4} className="ascend-rank">
              {asc > 0 ? `×${asc}` : ''}
            </text>
            <text x={CX - 46} y={AY + 4} className="ascend-label">
              ASCENSION
            </text>
          </g>
        )}
        {/* nodes */}
        {BRANCHES.map((b) =>
          PLACED[b.id].map(({ def, x, y }) => {
            const r = ranks[def.id] ?? 0;
            const un = isUnlocked(def, ranks);
            const mx = r >= def.max;
            const afford = un && !mx && gold >= costOf(def, r);
            const state = mx ? 'maxed' : r > 0 ? 'owned' : un ? 'open' : 'locked';
            const capstone = def.max === 1;
            return (
              <g
                key={def.id}
                className={`tree-node ${state} ${afford ? 'afford' : ''} ${sel === def.id ? 'sel' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`${def.name}, rank ${r} of ${def.max}${un ? '' : ', locked'}`}
                onClick={() => (sel === def.id ? tryBuy(def.id) : (setSel(def.id), sfx.menu(true)))}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && tryBuy(def.id)}
              >
                {sel === def.id && <circle cx={x} cy={y} r={NODE_R + 6} className="sel-ring" />}
                <circle cx={x} cy={y} r={capstone ? NODE_R + 3 : NODE_R} className="node-disc" />
                <image href={`assets/atlas/items/${def.icon}.png`} x={x - 13} y={y - 13} width={26} height={26} className="node-icon" />
                {state === 'locked' && (
                  <text x={x + 13} y={y + 17} className="node-lock">
                    🔒
                  </text>
                )}
                {/* rank pips under the node */}
                {Array.from({ length: def.max }, (_, k) => (
                  <rect key={k} x={x - (def.max * 6) / 2 + k * 6 + 1} y={y + NODE_R + 5} width={4} height={4} className={k < r ? 'pip on' : 'pip'} />
                ))}
              </g>
            );
          }),
        )}
      </svg>
      {ascSel ? (
        <div className="tree-info ascend">
          <div className="ti-branch">Beyond the tree</div>
          <h3>{ASCEND.name}</h3>
          <div className="ti-line">
            <span>Rank {asc} · no limit</span>
            <span className="ti-cost">
              <span className="coin" /> {fmtNum(ascCost)}
            </span>
          </div>
          <p>{ASCEND.desc} per rank. Each rank costs 30% more.</p>
          {asc > 0 && (
            <p className="ti-now">
              Now: +{asc * 3}% damage, +{asc * 10} max HP, +{asc * 2}% XP
            </p>
          )}
          <button className="btn primary" disabled={gold < ascCost} onClick={() => tryBuy(ASCEND.id)}>
            {gold < ascCost ? 'Not enough gold' : 'Ascend'}
          </button>
        </div>
      ) : (
      <div className="tree-info">
        <div className="ti-branch">{branchName}</div>
        <h3>{d.name}</h3>
        <div className="ti-line">
          <span>
            Rank {rank}/{d.max}
          </span>
          <span className="ti-cost">
            {maxed ? (
              'Mastered'
            ) : (
              <>
                <span className="coin" /> {fmtNum(cost)}
              </>
            )}
          </span>
        </div>
        <p>{d.desc} per rank.</p>
        {rank > 0 && <p className="ti-now">Now: {d.desc.replace(/(\d+(\.\d+)?)/, (n) => String(+(+n * rank).toFixed(2)))}</p>}
        {!unlocked && <p className="ti-req">Requires {reqName} first.</p>}
        <button className="btn primary" disabled={!can} onClick={() => tryBuy(d.id)}>
          {maxed ? 'Mastered' : !unlocked ? 'Locked' : gold < cost ? 'Not enough gold' : rank ? 'Rank up' : 'Unlock'}
        </button>
      </div>
      )}

    </div>
  );
}
