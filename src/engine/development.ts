// 養成：每個休賽期依年齡、潛力、上場時間、訓練重點、無形價值，成長或退化。
import { attrMean, clamp } from './ratings';
import type { Rng } from './rng';
import { ATTR_KEYS, type AttrKey, type Player } from './types';

export const TRAINING_FOCUS: Record<string, { label: string; keys: AttrKey[] }> = {
  inside: { label: '內線得分', keys: ['layup', 'standing_dunk', 'driving_dunk', 'close_shot', 'post_hook', 'post_fade', 'post_control', 'draw_foul'] },
  shooting: { label: '投射', keys: ['mid_range', 'three_point', 'free_throw', 'shot_iq', 'offensive_consistency'] },
  playmaking: { label: '控球組織', keys: ['ball_handle', 'speed_with_ball', 'hands', 'pass_accuracy', 'pass_iq', 'vision'] },
  defense: { label: '防守', keys: ['interior_defense', 'perimeter_defense', 'steal', 'block', 'help_defense_iq', 'pass_perception', 'defensive_consistency'] },
  rebounding: { label: '籃板', keys: ['offensive_rebound', 'defensive_rebound'] },
  athletic: { label: '身體', keys: ['speed', 'agility', 'strength', 'vertical', 'stamina', 'durability'] },
};
export type TrainingFocus = keyof typeof TRAINING_FOCUS;

const ATHLETIC: AttrKey[] = ['speed', 'agility', 'vertical', 'speed_with_ball', 'stamina', 'durability'];
const IQ: AttrKey[] = ['shot_iq', 'pass_iq', 'help_defense_iq', 'pass_perception', 'vision', 'intangibles', 'offensive_consistency', 'defensive_consistency'];

const GROWTH_RATE: Record<number, number> = { 18: 0.36, 19: 0.34, 20: 0.32, 21: 0.3, 22: 0.27, 23: 0.23, 24: 0.19, 25: 0.15, 26: 0.11, 27: 0.07 };

export function declineFor(age: number): number {
  if (age < 28) return 0;
  const table: Record<number, number> = { 28: -0.3, 29: -0.6, 30: -1.0, 31: -1.6, 32: -2.2, 33: -2.8, 34: -3.4 };
  return table[age] ?? -4.2 - (age - 35) * 0.6;
}

/** 一季的 overall 變化量（純量），選秀報告的蒙地卡羅也用這個 */
export function overallDelta(ovr: number, pot: number, age: number, mpg: number, workEthic: number, rng: Rng): number {
  let d = 0;
  const rate = GROWTH_RATE[age] ?? 0;
  const gap = pot - ovr;
  if (gap > 0 && rate > 0) d += gap * rate * (0.55 + 0.45 * Math.min(1, mpg / 30)) * (0.75 + 0.5 * workEthic);
  d += declineFor(age);
  d += rng.normal() * (age <= 24 ? 1.8 : 1.2);
  if (d > 0) d = Math.min(d, Math.max(0, gap) + 1); // 一般情況不會超過潛力
  if (age <= 24) {
    if (rng.chance(0.03)) d += 4 + rng.next() * 4; // 爆發
    else if (rng.chance(0.04)) d -= 2 + rng.next() * 2; // 停滯
  }
  return d;
}

export interface DevContext { mpg: number; focus?: TrainingFocus }

/** 套用一個休賽期的成長／退化，回傳新球員（年齡 +1） */
export function progressPlayer(p: Player, ctx: DevContext, rng: Rng): Player {
  const work = (p.r.intangibles + p.r.hustle) / 198;
  const delta = overallDelta(p.overall, p.potential, p.age, ctx.mpg, work, rng);
  const total = delta * ATTR_KEYS.length;
  const focusKeys = ctx.focus ? new Set(TRAINING_FOCUS[ctx.focus].keys) : null;
  const weights = ATTR_KEYS.map((k) => {
    let w = 0.5 + rng.next();
    if (delta >= 0) {
      if (focusKeys) w *= focusKeys.has(k) ? 1.5 : 0.8;
      if (p.r[k] >= 95) w *= 0.3;
    } else {
      if (ATHLETIC.includes(k)) w *= 3;
      if (IQ.includes(k)) w *= p.age >= 30 ? 0.3 : 0.8;
    }
    return w;
  });
  const wSum = weights.reduce((a, b) => a + b, 0);
  const r = { ...p.r };
  ATTR_KEYS.forEach((k, i) => {
    const exact = (total * weights[i]) / wSum;
    const whole = Math.floor(exact);
    const v = whole + (rng.next() < exact - whole ? 1 : 0);
    r[k] = clamp(p.r[k] + v, 20, 99);
  });
  // 晚熟的投籃判斷：年長球員 IQ 小幅提升
  if (p.age >= 27 && p.age <= 32) for (const k of ['shot_iq', 'pass_iq', 'help_defense_iq'] as AttrKey[]) if (rng.chance(0.3)) r[k] = clamp(r[k] + 1, 20, 99);
  const overall = clamp(Math.round(p.overall + attrMean(r) - attrMean(p.r)), 25, 99);
  const age = p.age + 1;
  let potential = p.potential;
  if (age >= 27) potential = overall;
  else potential = clamp(Math.round(potential + rng.normal() * 1.2 - 0.3), overall, 99);
  return { ...p, r, overall, potential, age, seasons: (p.seasons ?? 0) + 1 };
}

/** 預估上場時間（給養成與蒙地卡羅用） */
export const projectedMpg = (ovr: number) => clamp((ovr - 62) * 2.2, 6, 34);

/** 以 overall、潛力、年齡模擬到 32 歲，回傳每次模擬的巔峰 overall */
export function peakSamples(ovr: number, pot: number, age: number, workEthic: number, n: number, rng: Rng): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let o = ovr, pt = pot, a = age, peak = ovr;
    while (a < 32) {
      o = clamp(o + overallDelta(o, pt, a, projectedMpg(o), workEthic, rng), 25, 99);
      a++;
      pt = a >= 27 ? o : Math.max(o, pt + rng.normal() * 1.2 - 0.3);
      if (o > peak) peak = o;
    }
    out.push(Math.round(peak));
  }
  return out.sort((x, y) => x - y);
}

export const percentile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/** 退休判斷 */
export function shouldRetire(p: Player, rng: Rng): boolean {
  if (p.age >= 40) return true;
  if (p.age >= 35) return rng.chance(Math.min(0.95, 0.25 + 0.12 * (p.age - 35) + Math.max(0, 72 - p.overall) * 0.05));
  if (p.age >= 31 && p.overall < 60) return rng.chance(0.4);
  return false;
}
