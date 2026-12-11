// 球探報告：真實能力與潛力隱藏，投入越多球探資源，估計越準。
import { peakSamples, percentile } from './development';
import { hashSeed, type Prospect } from './prospects';
import { attrMean, clamp } from './ratings';
import { Rng } from './rng';
import { ATTR_KEYS, type AttrKey } from './types';

export const SCOUT_POINTS_PER_SEASON = 100;
export const SCOUT_COST = { watch: 3, workout: 12, interview: 5 } as const;
export const MAX_WORKOUTS = 8;

export interface ScoutEffort { watch: number; workout: number; interview: boolean }
export interface ScoutingState { points: number; effort: Record<string, ScoutEffort>; workoutsUsed: number }

export const newScouting = (): ScoutingState => ({ points: SCOUT_POINTS_PER_SEASON, effort: {}, workoutsUsed: 0 });

export const scoutLevel = (e?: ScoutEffort) => (e ? e.watch + 4 * e.workout : 0);
export const attrSigma = (level: number) => 9 / Math.sqrt(1 + level);
export const potSigma = (level: number) => 11 / Math.sqrt(1 + level);

export function confidenceLabel(level: number): string {
  return level === 0 ? '低' : level <= 3 ? '中' : level <= 8 ? '高' : '非常高';
}

export const CATEGORY_KEYS: Array<{ title: string; keys: AttrKey[] }> = [
  { title: '內線得分', keys: ['layup', 'standing_dunk', 'driving_dunk', 'close_shot', 'post_hook', 'post_fade', 'post_control', 'draw_foul'] },
  { title: '投射', keys: ['mid_range', 'three_point', 'free_throw', 'shot_iq', 'offensive_consistency'] },
  { title: '控球組織', keys: ['ball_handle', 'speed_with_ball', 'hands', 'pass_accuracy', 'pass_iq', 'vision'] },
  { title: '防守', keys: ['interior_defense', 'perimeter_defense', 'steal', 'block', 'help_defense_iq', 'pass_perception', 'defensive_consistency'] },
  { title: '籃板', keys: ['offensive_rebound', 'defensive_rebound'] },
  { title: '身體', keys: ['speed', 'agility', 'strength', 'vertical', 'stamina', 'durability'] },
];

export function grade(v: number): string {
  if (v >= 90) return 'A+'; if (v >= 85) return 'A'; if (v >= 80) return 'A-';
  if (v >= 76) return 'B+'; if (v >= 72) return 'B'; if (v >= 68) return 'B-';
  if (v >= 64) return 'C+'; if (v >= 60) return 'C'; if (v >= 56) return 'C-';
  if (v >= 50) return 'D'; return 'F';
}

export interface ScoutReport {
  id: string;
  level: number;
  confidence: string;
  estOverall: number;
  estPotential: number;
  overallRange: [number, number];
  potentialRange: [number, number];
  categories: Array<{ title: string; est: number; grade: string; low: string; high: string }>;
  ceiling: number;
  floor: number;
  boom: number; // 巔峰 ≥ 85 的機率
  bust: number; // 巔峰 < 70 的機率
  mental?: { intangibles: number; hustle: number; note: string };
  attrs: Record<AttrKey, number>; // 估計的各項能力
  comment: string;
}

/** 依投入程度產生報告。同樣的投入永遠得到同樣的報告。 */
export function scoutReport(p: Prospect, effort?: ScoutEffort): ScoutReport {
  const level = scoutLevel(effort);
  const zr = new Rng(p.zSeed);
  const sA = attrSigma(level), sP = potSigma(level);
  const attrs = {} as Record<AttrKey, number>;
  for (const k of ATTR_KEYS) attrs[k] = clamp(Math.round(p.r[k] + zr.normal() * sA), 20, 99);
  const zPot = zr.normal();
  const interviewed = !!effort?.interview;
  if (interviewed) { attrs.intangibles = p.r.intangibles; attrs.hustle = p.r.hustle; }
  const estOverall = clamp(Math.round(p.overall + (attrMean(attrs) - attrMean(p.r))), 25, 99);
  // 觀察值 = 真實潛力 + 誤差；再依新秀潛力的整體分布做收縮（資訊越少越保守），避免大板前段全是「誤差偏高」的人
  const PRIOR_MEAN = 68, PRIOR_SD = 9;
  const shrink = PRIOR_SD ** 2 / (PRIOR_SD ** 2 + sP ** 2);
  const observed = p.potential + zPot * sP;
  const postSd = Math.sqrt(shrink) * sP;
  const estPotential = clamp(Math.round(PRIOR_MEAN + (observed - PRIOR_MEAN) * shrink), estOverall, 99);
  const work = (attrs.intangibles + attrs.hustle) / 198;
  // 天花板、地板、爆發／水貨機率同時考慮「球探誤差」和「未來成長的運氣」
  const sr = new Rng(hashSeed(p.zSeed, level + 17));
  const samples: number[] = [];
  for (let i = 0; i < 200; i++) {
    const pot = clamp(Math.round(estPotential + sr.normal() * postSd), estOverall, 99);
    const ovr = clamp(Math.round(estOverall + sr.normal() * sA * 0.25), 25, pot);
    samples.push(...peakSamples(ovr, pot, p.age, work, 1, sr));
  }
  samples.sort((a, b) => a - b);
  const ceiling = percentile(samples, 0.9), floor = percentile(samples, 0.1);
  const boom = samples.filter((x) => x >= 85).length / samples.length;
  const bust = samples.filter((x) => x < 70).length / samples.length;
  const categories = CATEGORY_KEYS.map((c) => {
    const est = c.keys.reduce((s, k) => s + attrs[k], 0) / c.keys.length;
    const err = sA * 1.1;
    return { title: c.title, est: Math.round(est), grade: grade(est), low: grade(est - err), high: grade(est + err) };
  });
  const sorted = [...categories].sort((a, b) => b.est - a.est);
  const parts: string[] = [];
  parts.push(`${p.archetype}類型的 ${p.position}，${p.age} 歲、${p.height_cm} 公分。`);
  parts.push(`最大優點是${sorted[0].title}（${sorted[0].grade}），其次是${sorted[1].title}。`);
  parts.push(`${sorted[sorted.length - 1].title}是明顯短板（${sorted[sorted.length - 1].grade}）。`);
  if (boom >= 0.3) parts.push('有成為明星球員的天分。');
  else if (bust >= 0.6) parts.push('發展前景不明，可能只是輪替邊緣。');
  else parts.push('有機會成為穩定的輪替球員。');
  if (level === 0) parts.push('目前資訊很少，報告誤差很大。');
  const extreme = ATTR_KEYS.filter((k) => attrs[k] >= 92 || attrs[k] <= 32);
  if (extreme.length && level >= 2) parts.push('有幾項非常極端的能力，值得親自試訓確認。');
  return {
    id: p.id, level, confidence: confidenceLabel(level), estOverall, estPotential,
    overallRange: [clamp(Math.round(estOverall - 1.3 * sA / 2), 20, 99), clamp(Math.round(estOverall + 1.3 * sA / 2), 20, 99)],
    potentialRange: [clamp(Math.round(estPotential - 1.3 * postSd), estOverall, 99), clamp(Math.round(estPotential + 1.3 * postSd), estOverall, 99)],
    categories, ceiling, floor, boom, bust, attrs,
    mental: interviewed ? { intangibles: p.r.intangibles, hustle: p.r.hustle, note: p.r.intangibles + p.r.hustle >= 160 ? '面談印象：求勝心強、訓練認真。' : p.r.intangibles + p.r.hustle <= 120 ? '面談印象：態度散漫，需要觀察。' : '面談印象：個性穩定。' } : undefined,
    comment: parts.join(''),
  };
}

/** AI 球隊（聯盟共識）對新秀的評價：誤差固定，與玩家的球探結果無關 */
export function aiProspectValue(p: Prospect, teamSalt: number): number {
  const z = new Rng(hashSeed(p.zSeed, 999));
  const estOvr = p.overall + z.normal() * 3;
  const estPot = p.potential + z.normal() * 5;
  const noise = new Rng(hashSeed(p.zSeed, teamSalt)).normal() * 1.5;
  return 0.6 * estPot + 0.4 * estOvr + (22 - p.age) * 0.8 + noise;
}
