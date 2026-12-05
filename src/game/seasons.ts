/**
 * The holidays: their cosmetics are sold only in the holiday's month (by the player's own clock), and
 * kept forever once bought. Easter moves: it is the month Easter Sunday falls in that year.
 */
export type Season = 'xmas' | 'easter' | 'midsummer' | 'halloween';

export interface SeasonDef {
  id: Season;
  name: string;
  icon: string;
  /** the month it runs (0-11) in a year */
  month: (year: number) => number;
}

/** the month of Easter Sunday (Gregorian, the anonymous algorithm) */
export function easterMonth(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Math.floor((h + l - 7 * m + 114) / 31) - 1;
}

export const SEASONS: SeasonDef[] = [
  { id: 'easter', name: 'Easter', icon: '🥚', month: easterMonth },
  { id: 'midsummer', name: 'Midsummer', icon: '🌼', month: () => 5 },
  { id: 'halloween', name: 'Halloween', icon: '🎃', month: () => 9 },
  { id: 'xmas', name: 'Christmas', icon: '🎄', month: () => 11 },
];

export const seasonById = new Map(SEASONS.map((s) => [s.id, s]));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** the holiday of this month by the calendar, if any */
export function calendarSeason(now = new Date()): Season | null {
  return SEASONS.find((s) => s.month(now.getFullYear()) === now.getMonth())?.id ?? null;
}

/** whole days left in this month, today included */
export function daysLeft(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
}

/** the month a holiday comes back, by name ("April") */
export function nextMonthName(id: Season, now = new Date()) {
  const s = seasonById.get(id)!;
  const y = now.getFullYear();
  const m = s.month(y);
  return MONTHS[m >= now.getMonth() ? m : s.month(y + 1)];
}
