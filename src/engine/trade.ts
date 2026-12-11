// 交易：球員與未來 7 年選秀權。AI 依球隊狀態（爭冠／重建）評估價值，並說明拒絕原因。
import { playerValue, rosterOf, ROSTER_MAX, type Settings, type World } from './career';
import { payroll } from './contracts';
import type { Rng } from './rng';

export type TradeAsset = { kind: 'player'; id: string } | { kind: 'pick'; key: string };
export interface TradeProposal { a: string; b: string; aGives: TradeAsset[]; bGives: TradeAsset[] }
export type TeamMode = 'contend' | 'rebuild' | 'neutral';

export interface TradeEval {
  problems: string[]; // 規則問題（任何一方都不能做）
  accept: boolean; // b 隊（AI）是否接受
  margin: number; // b 隊的淨收益
  reasons: string[];
  valueToB: number;
  valueFromB: number;
}

export interface TradeWindow { open: boolean; why?: string; day: number }

function teamStrength(w: World, team: string) {
  const top = rosterOf(w, team).sort((x, y) => y.overall - x.overall).slice(0, 8);
  return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
}

export function teamMode(w: World, team: string): TeamMode {
  const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))];
  const ranked = teams.sort((x, y) => teamStrength(w, y) - teamStrength(w, x));
  const i = ranked.indexOf(team);
  if (i < ranked.length / 3) return 'contend';
  if (i >= (ranked.length * 2) / 3) return 'rebuild';
  return 'neutral';
}

export const MODE_LABEL: Record<TeamMode, string> = { contend: '爭冠', rebuild: '重建', neutral: '中段' };

export function pickLabel(key: string): string {
  const [y, r, t] = key.split('-');
  return `第 ${y} 年${r === '1' ? '首輪' : '次輪'}（${t}）`;
}

export function pickValue(w: World, key: string, mode: TeamMode): number {
  const [ys, rs, orig] = key.split('-');
  const year = Number(ys), round = Number(rs);
  const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))];
  const asc = teams.sort((x, y) => teamStrength(w, x) - teamStrength(w, y));
  const pos = Math.max(1, asc.indexOf(orig) + 1);
  // 越遠的年份越不確定，往中間順位靠攏
  const yearsOut = Math.max(0, year - w.year);
  const blended = pos + (15 - pos) * Math.min(1, yearsOut * 0.25);
  let v = round === 1 ? 28 * Math.exp(-(blended - 1) / 8) + 4 : 1.5;
  v *= 0.9 ** yearsOut;
  if (mode === 'rebuild') v *= 1.3;
  if (mode === 'contend') v *= 0.8;
  return v;
}

function assetValue(w: World, a: TradeAsset, mode: TeamMode) {
  if (a.kind === 'pick') return pickValue(w, a.key, mode);
  const p = w.players.find((x) => x.id === a.id);
  return p ? playerValue(w, p, mode) : 0;
}

function assetSalary(w: World, a: TradeAsset) { return a.kind === 'player' ? w.contracts[a.id]?.salary ?? 0 : 0; }

const before = (x: { year: number; day: number }, y: { year: number; day: number }) => x.year < y.year || (x.year === y.year && x.day < y.day);

export function evaluateTrade(w: World, t: TradeProposal, settings: Settings, win: TradeWindow): TradeEval {
  const problems: string[] = [];
  const reasons: string[] = [];
  if (!win.open) problems.push(win.why ?? '目前不能交易');
  if (!t.aGives.length || !t.bGives.length) problems.push('雙方都至少要給出一項資產');
  const now = { year: w.year, day: win.day };
  for (const a of [...t.aGives, ...t.bGives]) {
    if (a.kind === 'player') {
      const c = w.contracts[a.id];
      const p = w.players.find((x) => x.id === a.id);
      if (c?.noTradeUntil && before(now, c.noTradeUntil)) problems.push(`${p?.name ?? a.id} 剛簽約或剛選進，暫時不能交易`);
    } else if (w.picks[a.key] === undefined) problems.push(`找不到選秀權 ${pickLabel(a.key)}`);
  }
  for (const [team, gives, gets] of [[t.a, t.aGives, t.bGives], [t.b, t.bGives, t.aGives]] as const) {
    const n = rosterOf(w, team).length - gives.filter((x) => x.kind === 'player').length + gets.filter((x) => x.kind === 'player').length;
    if (n > ROSTER_MAX) problems.push(`${team} 交易後會有 ${n} 人，超過 ${ROSTER_MAX} 人上限`);
    const out = gives.reduce((s, x) => s + assetSalary(w, x), 0);
    const inc = gets.reduce((s, x) => s + assetSalary(w, x), 0);
    const after = payroll(rosterOf(w, team), w.contracts) - out + inc;
    const exempt = team === settings.myTeam && settings.allowOverCap;
    if (!exempt && after > w.rules.cap && inc > out * 1.25 + 0.1) problems.push(`${team} 超過薪資上限，收進的薪資（${inc.toFixed(1)}M）不能超過送出的 125%（${(out * 1.25 + 0.1).toFixed(1)}M）`);
  }
  const mode = teamMode(w, t.b);
  const valueToB = t.aGives.reduce((s, x) => s + assetValue(w, x, mode), 0);
  const valueFromB = t.bGives.reduce((s, x) => s + assetValue(w, x, mode), 0);
  // 拿多換少有折扣：名單位置有限
  const extraBodies = Math.max(0, t.aGives.filter((x) => x.kind === 'player').length - t.bGives.filter((x) => x.kind === 'player').length);
  const adjToB = valueToB * (1 - 0.08 * extraBodies);
  const margin = adjToB - valueFromB * 1.05 - 0.5;
  const accept = margin >= 0;
  if (!accept) {
    reasons.push(`${t.b} 覺得價值不夠（差約 ${Math.ceil(-margin)} 分）`);
    if (mode === 'rebuild') reasons.push('他們正在重建，比較想要年輕球員或首輪選秀權');
    if (mode === 'contend') reasons.push('他們在爭冠，比較想要立即能幫忙的球員');
    if (extraBodies) reasons.push('名單位置有限，多人換一人會打折');
  } else reasons.push(`${t.b}（${MODE_LABEL[mode]}）願意接受`);
  return { problems: [...new Set(problems)], accept: accept && problems.length === 0, margin, reasons, valueToB: adjToB, valueFromB };
}

export function executeTrade(w: World, t: TradeProposal, when: { day?: number }) {
  const names = (gives: TradeAsset[]) => gives.map((x) => (x.kind === 'player' ? w.players.find((p) => p.id === x.id)?.name ?? x.id : pickLabel(x.key))).join('、');
  w.log.push({ year: w.year, day: when.day, text: `交易：${t.a} 送出 ${names(t.aGives)}，換來 ${t.b} 的 ${names(t.bGives)}` });
  for (const [from, to, gives] of [[t.a, t.b, t.aGives], [t.b, t.a, t.bGives]] as const) {
    for (const x of gives) {
      if (x.kind === 'player') { const p = w.players.find((q) => q.id === x.id); if (p && p.team === from) p.team = to; }
      else if (w.picks[x.key] === from) w.picks[x.key] = to;
    }
  }
}

/** AI 球隊之間互相交易：找雙方都覺得划算的一換一 */
export function tryAiTrade(w: World, settings: Settings, rng: Rng, day: number): string | null {
  const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))].filter((t) => t !== settings.myTeam);
  if (teams.length < 2) return null;
  const a = teams[rng.int(teams.length)];
  let b = teams[rng.int(teams.length)];
  if (a === b) b = teams[(teams.indexOf(a) + 1) % teams.length];
  const ma = teamMode(w, a), mb = teamMode(w, b);
  if (ma === mb) return null;
  const win: TradeWindow = { open: true, day };
  const ra = rosterOf(w, a).filter((p) => p.overall >= 68), rb = rosterOf(w, b).filter((p) => p.overall >= 68);
  for (let i = 0; i < 15; i++) {
    const pa = ra[rng.int(Math.max(1, ra.length))], pb = rb[rng.int(Math.max(1, rb.length))];
    if (!pa || !pb) return null;
    const prop: TradeProposal = { a, b, aGives: [{ kind: 'player', id: pa.id }], bGives: [{ kind: 'player', id: pb.id }] };
    const eb = evaluateTrade(w, prop, settings, win);
    if (!eb.accept) continue;
    const back: TradeProposal = { a: b, b: a, aGives: prop.bGives, bGives: prop.aGives };
    const ea = evaluateTrade(w, back, settings, win);
    if (!ea.accept) continue;
    executeTrade(w, prop, { day });
    return w.log[w.log.length - 1].text;
  }
  return null;
}
