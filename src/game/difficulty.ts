/**
 * Difficulty: picked on the Play screen after the hero. It scales the horde's health and bite, the gold
 * you carry out, and the score a run is worth on the Top 10. Bloodbath is the old stress-test mode
 * (start at minute 6 with five spells) at normal strength.
 */
export type Difficulty = 'easy' | 'normal' | 'hard' | 'bloodbath';

export interface DifficultyDef {
  id: Difficulty;
  name: string;
  desc: string;
  /** enemy and boss health */
  hp: number;
  /** damage you take */
  dmg: number;
  /** gold banked */
  gold: number;
  /** score multiplier */
  score: number;
}

export const DIFFICULTIES: DifficultyDef[] = [
  { id: 'easy', name: 'Easy', desc: 'The dead are frail and their bite is soft.', hp: 0.7, dmg: 0.6, gold: 0.75, score: 0.5 },
  { id: 'normal', name: 'Normal', desc: 'The night as it was meant to be.', hp: 1, dmg: 1, gold: 1, score: 1 },
  { id: 'hard', name: 'Hard', desc: 'Tougher dead, deeper wounds, richer spoils.', hp: 1.5, dmg: 1.5, gold: 1.5, score: 2 },
  { id: 'bloodbath', name: 'Bloodbath', desc: 'Start at minute 6 with five spells, in the thick of the horde.', hp: 1, dmg: 1, gold: 0.5, score: 0.5 },
];

export const difficultyOf = (id: string | undefined) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];

/** Bonus for slaying the Ashen King (the run was won, or went on into the endless night). */
export const KING_BONUS = 10000;

/**
 * A run's score: one point per kill, five per second survived and a bonus for the Ashen King,
 * times the difficulty's multiplier.
 */
export function scoreOf(r: { kills: number; time: number; kingSlain: boolean; difficulty: Difficulty }) {
  const base = r.kills + Math.floor(r.time) * 5 + (r.kingSlain ? KING_BONUS : 0);
  return Math.round(base * difficultyOf(r.difficulty).score);
}
