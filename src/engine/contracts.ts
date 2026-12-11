// 合約與薪資：CSV 沒有薪資，由引擎依 overall、年齡、潛力估算（衍生值，可編輯，不寫回 CSV）。
// 金額單位：百萬（M）。
import { clamp } from './ratings';
import type { Rng } from './rng';
import type { Player } from './types';

export interface Contract {
  salary: number;
  years: number; // 剩餘年數（含本季）
  option?: 'player' | 'team'; // 最後一年的選項
  rookie?: boolean;
  signedYear: number;
  /** 這一季的第幾天之前不能交易（剛簽約或剛選進） */
  noTradeUntil?: { year: number; day: number };
}

export interface CapRules { cap: number; tax: number; minSalary: number; maxSalary: number; mle: number }

export function capRulesFrom(cap: number): CapRules {
  return { cap, tax: Math.round(cap * 1.21 * 10) / 10, minSalary: 1.2, maxSalary: Math.round(cap * 0.35 * 10) / 10, mle: Math.round(cap * 0.09 * 10) / 10 };
}

/** 市場行情 */
export function marketValue(p: Player, rules?: CapRules): number {
  const youth = p.age < 25 ? Math.max(0, p.potential - p.overall) * 0.3 * (25 - p.age) / 6 : 0;
  const eff = p.overall + youth;
  let v = eff <= 62 ? 1.2 : 1.2 + 48 * ((eff - 62) / 28) ** 2.2;
  if (p.age >= 32) v *= Math.max(0.4, 1 - 0.08 * (p.age - 31));
  const max = rules?.maxSalary ?? 50;
  return Math.round(clamp(v, rules?.minSalary ?? 1.2, max) * 10) / 10;
}

export function desiredYears(p: Player): number {
  if (p.age <= 24) return 4;
  if (p.age <= 28) return 4;
  if (p.age <= 31) return 3;
  if (p.age <= 33) return 2;
  return 1;
}

export function initialContract(p: Player, rng: Rng, year: number): Contract {
  const salary = Math.round(marketValue(p) * (0.8 + rng.next() * 0.4) * 10) / 10;
  const maxY = p.age <= 24 ? 4 : p.age <= 29 ? 5 : 3;
  const years = 1 + rng.int(maxY);
  const option = rng.chance(0.15) && years > 1 ? (rng.chance(0.5) ? 'player' : 'team') : undefined;
  return { salary: Math.max(1.2, salary), years, option, signedYear: year };
}

/** 新秀合約：首輪依順位遞減，4 年、最後一年球隊選項；次輪為最低薪資 2 年 */
export function rookieContract(pick: number, rules: CapRules, year: number): Contract {
  if (pick > 30) return { salary: rules.minSalary, years: 2, rookie: true, signedYear: year, option: 'team' };
  const top = rules.cap * 0.075, bottom = rules.cap * 0.016;
  const salary = bottom + (top - bottom) * Math.pow(1 - (pick - 1) / 29, 1.6);
  return { salary: Math.round(salary * 10) / 10, years: 4, option: 'team', rookie: true, signedYear: year };
}

export function payroll(teamPlayers: Player[], contracts: Record<string, Contract>): number {
  return Math.round(teamPlayers.reduce((s, p) => s + (contracts[p.id]?.salary ?? 0), 0) * 10) / 10;
}

export const fmtMoney = (m: number) => `$${m.toFixed(1)}M`;
