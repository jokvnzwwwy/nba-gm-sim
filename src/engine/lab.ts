// 實驗室：同一組亂數種子下，比較「原始」與「修改後」各模擬 N 季的分布。
import { advance, newSeason, playerTotals, standings } from './season';
import type { League } from './types';

export interface LabPlayerLine { gp: number; mpg: number; ppg: number; rpg: number; apg: number; spg: number; bpg: number; fgp: number; tpp: number; tpaPg: number }
export interface LabSeason {
  seed: number;
  wins: Record<string, number>;
  playoff: string[];
  champion?: string;
  finalist: string[];
  players: Record<string, LabPlayerLine>;
}

export function runLabSeason(league: League, seed: number, track: string[]): LabSeason {
  const s = newSeason(league, seed);
  advance(league, s, { kind: 'endPlayoffs' });
  const st = standings(league, s);
  const wins: Record<string, number> = {};
  for (const r of [...st.E, ...st.W]) wins[r.team] = r.w;
  const tot = playerTotals(s, 'reg');
  const players: Record<string, LabPlayerLine> = {};
  for (const id of track) {
    const l = tot.get(id);
    if (!l) continue;
    const g = Math.max(1, l.gp);
    players[id] = {
      gp: l.gp, mpg: l.min / g, ppg: l.pts / g, rpg: (l.orb + l.drb) / g, apg: l.ast / g, spg: l.stl / g, bpg: l.blk / g,
      fgp: l.fga ? l.fgm / l.fga : 0, tpp: l.tpa ? l.tpm / l.tpa : 0, tpaPg: l.tpa / g,
    };
  }
  const fin = s.series.find((x) => x.round === 4);
  return { seed, wins, playoff: [...(s.seeds?.E ?? []), ...(s.seeds?.W ?? [])], champion: s.champion, finalist: fin ? [fin.high, fin.low] : [], players };
}

export interface Dist { mean: number; sd: number; p10: number; p50: number; p90: number; values: number[] }
export function dist(values: number[]): Dist {
  const v = [...values].sort((a, b) => a - b);
  const n = Math.max(1, v.length);
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  const q = (x: number) => v[Math.min(v.length - 1, Math.round(x * (v.length - 1)))] ?? 0;
  return { mean, sd, p10: q(0.1), p50: q(0.5), p90: q(0.9), values: v };
}

/** 兩組平均差是否超過隨機誤差（約 95% 信心） */
export function significant(a: Dist, b: Dist): boolean {
  const se = Math.sqrt(a.sd ** 2 / Math.max(1, a.values.length) + b.sd ** 2 / Math.max(1, b.values.length));
  return Math.abs(a.mean - b.mean) > 2 * se && se > 0;
}
