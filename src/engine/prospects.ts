// 新秀池：以固定種子產生虛構新秀。每個序號對應一位新秀，所以 1000 人不必全部存檔。
import { randomName as names } from './names';
import { attrMean, clamp, composite } from './ratings';
import { Rng } from './rng';
import { ATTR_KEYS, POSITIONS, TEND_KEYS, type AttrKey, type Player, type Position, type Ratings } from './types';

export const POOL_SIZE = 1000;
export const CLASS_SIZE = 100;

export interface Prospect extends Player {
  poolIndex: number;
  archetype: string;
  /** 固定的球探誤差方向，讓報告隨投入資源逐步收斂而不是每次亂跳 */
  zSeed: number;
}

/** 各位置相對於 overall 的能力偏移（設計值，不是從任何資料檔來的） */
const POS_OFFSET: Record<Position, Partial<Record<AttrKey, number>>> = {
  PG: { three_point: 6, mid_range: 3, ball_handle: 12, speed_with_ball: 11, pass_accuracy: 11, pass_iq: 11, vision: 11, steal: 4, perimeter_defense: 4, speed: 9, agility: 9, interior_defense: -9, block: -11, offensive_rebound: -11, defensive_rebound: -10, post_hook: -9, post_fade: -6, post_control: -8, strength: -9, standing_dunk: -8, help_defense_iq: -2 },
  SG: { three_point: 7, mid_range: 6, ball_handle: 5, speed_with_ball: 5, pass_accuracy: 3, pass_iq: 2, vision: 2, perimeter_defense: 3, speed: 5, agility: 5, block: -6, offensive_rebound: -7, defensive_rebound: -7, post_control: -5, post_hook: -6, strength: -5, standing_dunk: -4, interior_defense: -5 },
  SF: { driving_dunk: 2, layup: 2, perimeter_defense: 2, defensive_rebound: 1 },
  PF: { post_hook: 5, post_control: 6, interior_defense: 7, block: 6, offensive_rebound: 8, defensive_rebound: 8, strength: 7, standing_dunk: 7, three_point: -6, ball_handle: -7, speed_with_ball: -6, pass_accuracy: -6, vision: -6, speed: -4, agility: -5, perimeter_defense: -3 },
  C: { post_hook: 8, post_control: 8, post_fade: 4, interior_defense: 11, block: 11, offensive_rebound: 12, defensive_rebound: 12, strength: 11, standing_dunk: 12, close_shot: 4, three_point: -13, mid_range: -5, ball_handle: -15, speed_with_ball: -13, pass_accuracy: -10, pass_iq: -6, vision: -11, speed: -9, agility: -11, perimeter_defense: -9, steal: -6, free_throw: -7 },
};
const HEIGHT: Record<Position, number> = { PG: 188, SG: 195, SF: 201, PF: 206, C: 213 };

function centered(pos: Position): Record<AttrKey, number> {
  const raw = Object.fromEntries(ATTR_KEYS.map((k) => [k, POS_OFFSET[pos][k] ?? 0])) as Record<AttrKey, number>;
  const m = ATTR_KEYS.reduce((s, k) => s + raw[k], 0) / ATTR_KEYS.length;
  for (const k of ATTR_KEYS) raw[k] -= m;
  return raw;
}
const OFFSETS = Object.fromEntries(POSITIONS.map((p) => [p, centered(p)])) as Record<Position, Record<AttrKey, number>>;

export function hashSeed(a: number, b: number): number {
  let h = (a ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (b + 0x7f4a7c15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function archetypeOf(p: Player): string {
  const c = composite(p);
  const scores: Array<[string, number]> = [
    ['神射手', c.three * 1.1],
    ['持球核心', (c.drive + c.playmake) / 2 * 1.04],
    ['組織大師', c.playmake * 1.05],
    ['3D 側翼', (c.three + c.perD) / 2 * 1.06],
    ['切入終結者', (c.finish + c.drive) / 2 * 1.02],
    ['低位得分手', c.post * 1.05],
    ['護框巨塔', (c.intD + c.blockC) / 2 * 1.05],
    ['籃板機器', (c.orebC + c.drebC) / 2 * 1.02],
    ['外線鎖匠', c.perD * 1.06],
    ['中距離殺手', c.mid * 1.05],
  ];
  if (p.r.speed + p.r.vertical + p.r.agility >= 270) scores.push(['運動怪物', (p.r.speed + p.r.vertical + p.r.agility) / 3 * 1.04]);
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][0];
}

/** 產生第 index 位新秀（同一個 poolSeed 與 index 永遠得到同一人） */
export function generateProspect(poolSeed: number, index: number, used: Set<string>, draftYear: number): Prospect {
  const rng = new Rng(hashSeed(poolSeed, index));
  const position = POSITIONS[rng.int(5)];
  const age = rng.pick([19, 20, 21, 22], [0.35, 0.3, 0.2, 0.15]);
  const height_cm = Math.round(clamp(HEIGHT[position] + rng.normal() * 3.5, 178, 226));
  let pot = 66 + rng.normal() * 9;
  if (rng.chance(0.06)) pot += 12; // 少數明星胚
  pot = Math.round(clamp(pot, 45, 99));
  const gap = { 19: 16, 20: 13, 21: 10, 22: 7 }[age as 19 | 20 | 21 | 22] + rng.normal() * 4;
  const target = clamp(pot - Math.max(2, gap), 38, pot);

  const r = {} as Ratings;
  for (const k of ATTR_KEYS) r[k] = clamp(Math.round(target + OFFSETS[position][k] + rng.normal() * 7), 20, 99);
  // 怪球員：少數人有 1–2 項極端值（例如三分 99、籃板 20 的中鋒）
  if (rng.chance(0.1)) {
    const n = 1 + rng.int(2);
    for (let i = 0; i < n; i++) {
      const k = ATTR_KEYS[rng.int(ATTR_KEYS.length)];
      r[k] = rng.chance(0.6) ? 90 + rng.int(10) : 20 + rng.int(12);
    }
  }
  const overall = clamp(Math.round(attrMean(r)), 25, 99);
  const potential = Math.max(pot, overall + 1);
  const n = (x: number) => clamp(Math.round(x + rng.normal() * 12), 0, 99);
  const post = (r.post_hook + r.post_fade + r.post_control) / 3;
  const big = position === 'C' || position === 'PF' ? 10 : 0;
  const guard = position === 'PG' ? 12 : position === 'SG' ? 5 : 0;
  r.tend_shot = n(overall - 28);
  r.tend_three = n(r.three_point - 28 - big);
  r.tend_mid = n(r.mid_range - 30);
  r.tend_drive = n((r.ball_handle + r.driving_dunk + r.layup) / 3 - 28 - big / 2);
  r.tend_post = n(post - 32 + big);
  r.tend_pass = n(r.pass_iq - 30 + guard);
  r.tend_steal = n(r.steal - 25);
  r.tend_block = n(r.block - 25);
  for (const k of TEND_KEYS) r[k] = clamp(r[k], 0, 99);

  const p: Prospect = {
    id: `D${draftYear}-${index}`, name: names(rng, used), team: '', position, age, height_cm, overall, potential, r,
    poolIndex: index, archetype: '', zSeed: hashSeed(poolSeed ^ 0x5bd1e995, index), hiddenPot: true, seasons: 0,
  };
  p.archetype = archetypeOf(p);
  return p;
}

/** 產生某一年的選秀班：從新秀池依序取 100 人 */
export function generateClass(poolSeed: number, year: number, used: Set<string>): Prospect[] {
  const start = (year - 1) * CLASS_SIZE;
  const out: Prospect[] = [];
  for (let i = 0; i < CLASS_SIZE; i++) out.push(generateProspect(poolSeed, start + i, used, year));
  return out;
}

/** 目前這批 1000 人的新秀池還剩幾人 */
export const poolRemaining = (year: number) => POOL_SIZE - (((year - 1) * CLASS_SIZE) % POOL_SIZE) - CLASS_SIZE;
