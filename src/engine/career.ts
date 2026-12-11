// 生涯模式：聯盟隨年份推進。休賽期流程：
// 賽季結束（獎項、生涯數據、養成、退休、合約減一年）→ 樂透與選秀 → 續約與選項 → 自由球員 → 訓練營 → 新球季
import { capRulesFrom, desiredYears, initialContract, marketValue, payroll, rookieContract, type CapRules, type Contract } from './contracts';
import { progressPlayer, projectedMpg, shouldRetire, type TrainingFocus } from './development';
import { generateClass, generateProspect, hashSeed, type Prospect } from './prospects';
import { applyEdit, clamp, recomputeOverall } from './ratings';
import { Rng } from './rng';
import { MINUTES_TEMPLATE, reconcileRotation } from './rotation';
import { aiProspectValue, newScouting, scoutReport, type ScoutingState } from './scouting';
import { lastScheduledDay, newSeason, playerTotals, standings } from './season';
import { ATTR_KEYS, STAT_KEYS, type Conference, type Edits, type League, type Player, type Rotation, type SeasonState, type StatLine, type Tactics, type Team } from './types';

export type WorldPhase = 'regular' | 'draft' | 'resign' | 'freeagency' | 'camp';

export interface DraftSlot { pick: number; round: 1 | 2; team: string; orig: string }
export interface DraftState {
  year: number;
  order: DraftSlot[];
  lottery: Array<{ team: string; before: number; after: number; odds: number }>;
  made: Array<{ pick: number; team: string; playerId: string }>;
}

export interface Offer { team: string; salary: number; years: number; day: number }
export interface FAState { day: number; maxDays: number; offers: Record<string, Offer[]>; mleUsed: Record<string, boolean>; signed: Array<{ id: string; team: string; salary: number; years: number }> }

export interface CareerLine { y: number; t: string; s: number[]; p?: number[] }

export interface Awards {
  mvp?: string; dpoy?: string; roy?: string; finalsMvp?: string;
  allLeague: string[][]; // 第一、二、三隊
}

export interface SeasonSummary {
  year: number;
  champion?: string;
  runnerUp?: string;
  best?: { team: string; w: number; l: number };
  awards: Awards;
}

export interface World {
  version: 2;
  year: number;
  phase: WorldPhase;
  seed: number;
  poolSeed: number;
  rngState: number;
  players: Player[]; // 自然狀態（未套用你的修改）；team 為空字串代表自由球員
  contracts: Record<string, Contract>;
  rules: CapRules;
  draftClass: Prospect[];
  scouting: ScoutingState;
  draft?: DraftState;
  picks: Record<string, string>; // `${year}-${round}-${原屬球隊}` → 目前持有球隊
  morale: Record<string, number>;
  training: Record<string, TrainingFocus>;
  tactics: Record<string, Tactics>;
  careers: Record<string, CareerLine[]>;
  history: SeasonSummary[];
  retired: Array<{ id: string; name: string; age: number; year: number; team: string; overall: number; seasons: number }>;
  fa?: FAState;
  /** 待你決定的續約與球隊選項 */
  pending: Array<{ id: string; kind: 'expiring' | 'teamOption'; ask: number; years: number; willing: boolean }>;
  log: Array<{ year: number; day?: number; text: string }>;
  draftReports: Record<string, { ceiling: number; floor: number; potRange: [number, number] }>;
}

export interface Settings {
  myTeam: string;
  confOverrides: Record<string, Conference>;
  injuries: boolean;
  allowOverCap: boolean;
  aiTrades: boolean;
}

export const defaultSettings = (myTeam: string): Settings => ({ myTeam, confOverrides: {}, injuries: false, allowOverCap: false, aiTrades: true });

export const DEFAULT_TACTICS: Tactics = { pace: 0, three: 0, defense: 0 };
export const ROSTER_MAX = 15;
export const ROSTER_MIN = 12;

const pickKey = (year: number, round: number, team: string) => `${year}-${round}-${team}`;

function ensurePicks(w: World, teams: Team[]) {
  for (let y = w.year; y < w.year + 7; y++) for (const r of [1, 2]) for (const t of teams) {
    const k = pickKey(y, r, t.name);
    if (!w.picks[k]) w.picks[k] = t.name;
  }
}

export function usedNames(w: World): Set<string> {
  return new Set([...w.players.map((p) => p.name), ...w.draftClass.map((p) => p.name), ...w.retired.map((p) => p.name)]);
}

/** 從匯入的名單建立新生涯 */
export function createWorld(base: Player[], teams: Team[], seed: number): World {
  const rng = new Rng(seed);
  const contracts: Record<string, Contract> = {};
  for (const p of base) contracts[p.id] = initialContract(p, rng, 1);
  // 薪資上限依聯盟平均薪資總額設定，讓起始各隊大致在上限附近
  const totals = teams.map((t) => base.filter((p) => p.team === t.name).reduce((s, p) => s + contracts[p.id].salary, 0));
  const cap = Math.round((totals.reduce((a, b) => a + b, 0) / Math.max(1, totals.length)) * 1.02);
  const rules = capRulesFrom(cap);
  for (const p of base) contracts[p.id].salary = clamp(contracts[p.id].salary, rules.minSalary, rules.maxSalary);
  const w: World = {
    version: 2, year: 1, phase: 'regular', seed, poolSeed: hashSeed(seed, 1000), rngState: rng.state,
    players: base.map((p) => ({ ...p, seasons: p.seasons ?? 0 })), contracts, rules,
    draftClass: [], scouting: newScouting(), picks: {}, morale: Object.fromEntries(base.map((p) => [p.id, 65])),
    training: {}, tactics: Object.fromEntries(teams.map((t) => [t.name, { ...DEFAULT_TACTICS }])),
    careers: {}, history: [], retired: [], pending: [], log: [], draftReports: {},
  };
  w.draftClass = generateClass(w.poolSeed, w.year, usedNames(w));
  ensurePicks(w, teams);
  return w;
}

export function effectiveTeams(teams: Team[], s: Settings): Team[] {
  return teams.map((t) => ({ ...t, conf: s.confOverrides[t.name] ?? t.conf }));
}

/** 世界 + 你的修改 → 模擬用的聯盟 */
export function buildLeague(w: World, teams: Team[], edits: Edits, rotations: Record<string, Rotation>, s: Settings): League {
  const ts = effectiveTeams(teams, s);
  const players = w.players.filter((p) => p.team).map((p) => applyEdit(p, edits[p.id]));
  const rots: Record<string, Rotation> = {};
  for (const t of ts) rots[t.name] = reconcileRotation(rotations[t.name], players.filter((p) => p.team === t.name));
  return { teams: ts, players, rotations: rots, tactics: w.tactics, injuries: s.injuries };
}

export function startSeasonState(league: League, seed: number): SeasonState {
  const s = newSeason(league, seed);
  s.deadlineDay = Math.round(lastScheduledDay(s) * 0.6);
  s.injured = {};
  s.transactions = [];
  return s;
}

// ---------------- 賽季結束 ----------------

const lineArr = (l: StatLine) => STAT_KEYS.map((k) => l[k]);

function awardScore(l: StatLine, winPct: number) {
  const g = Math.max(1, l.gp);
  return ((l.pts + 1.2 * (l.orb + l.drb) + 1.5 * l.ast + 2 * l.stl + 2 * l.blk - l.tov) / g) * Math.min(1, l.gp / 58) * (0.7 + 0.6 * winPct);
}

export function computeAwards(league: League, s: SeasonState, w: World): Awards {
  const reg = playerTotals(s, 'reg');
  const st = standings(league, s);
  const winPct = new Map([...st.E, ...st.W].map((r) => [r.team, r.w / Math.max(1, r.w + r.l)]));
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const scored = [...reg.entries()].filter(([id]) => byId.has(id)).map(([id, l]) => ({ id, p: byId.get(id)!, l, sc: awardScore(l, winPct.get(byId.get(id)!.team) ?? 0.5) }))
    .sort((a, b) => b.sc - a.sc);
  const a: Awards = { allLeague: [] };
  a.mvp = scored[0]?.id;
  a.roy = scored.find((x) => x.p.draft && x.p.draft.year === w.year - 1)?.id;
  const def = [...scored].sort((x, y) => {
    const d = (o: typeof x) => ((2.2 * o.l.stl + 2.2 * o.l.blk + 0.4 * o.l.drb) / Math.max(1, o.l.gp)) * Math.min(1, o.l.gp / 58) + o.p.r.perimeter_defense / 40 + o.p.r.interior_defense / 40;
    return d(y) - d(x);
  });
  a.dpoy = def[0]?.id;
  const taken = new Set<string>();
  for (let t = 0; t < 3; t++) {
    const team: string[] = [];
    const need = [['PG', 'SG'], ['PG', 'SG'], ['SF', 'PF'], ['SF', 'PF'], ['C']];
    for (const pos of need) {
      const x = scored.find((o) => !taken.has(o.id) && pos.includes(o.p.position));
      if (x) { taken.add(x.id); team.push(x.id); }
    }
    a.allLeague.push(team);
  }
  if (s.champion) {
    const post = playerTotals(s, 'post');
    const fin = [...post.entries()].filter(([id]) => byId.get(id)?.team === s.champion).sort((x, y) => awardScore(y[1], 1) - awardScore(x[1], 1));
    a.finalsMvp = fin[0]?.[0];
  }
  return a;
}

/** 依名單內 overall 排名推估期待上場時間 */
function expectedMinutes(team: Player[]): Map<string, number> {
  const m = new Map<string, number>();
  [...team].sort((a, b) => b.overall - a.overall).forEach((p, i) => m.set(p.id, MINUTES_TEMPLATE[i] ?? 0));
  return m;
}

export function endSeason(w: World, league: League, s: SeasonState, settings: Settings) {
  const rng = new Rng(w.rngState ^ hashSeed(w.year, 77));
  const reg = playerTotals(s, 'reg');
  const post = playerTotals(s, 'post');
  const st = standings(league, s);
  const rows = [...st.E, ...st.W];
  const winPct = new Map(rows.map((r) => [r.team, r.w / Math.max(1, r.w + r.l)]));

  // 1. 生涯數據與獎項
  for (const p of league.players) {
    const l = reg.get(p.id);
    if (!l) continue;
    (w.careers[p.id] ??= []).push({ y: w.year, t: p.team, s: lineArr(l), p: post.get(p.id) ? lineArr(post.get(p.id)!) : undefined });
  }
  const awards = computeAwards(league, s, w);
  const best = rows.reduce((a, b) => (b.w > a.w ? b : a), rows[0]);
  const fin = s.series.find((x) => x.round === 4);
  w.history.push({
    year: w.year, champion: s.champion, runnerUp: fin ? (fin.winner === fin.high ? fin.low : fin.high) : undefined,
    best: best ? { team: best.team, w: best.w, l: best.l } : undefined, awards,
  });

  // 2. 士氣：上場時間是否符合期待、球隊戰績
  for (const t of league.teams) {
    const roster = league.players.filter((p) => p.team === t.name);
    const exp = expectedMinutes(roster);
    for (const p of roster) {
      const l = reg.get(p.id);
      const mpg = l ? l.min / Math.max(1, l.gp) : 0;
      const cur = w.morale[p.id] ?? 65;
      const delta = clamp((mpg - (exp.get(p.id) ?? 0)) * 1.2, -15, 10) + ((winPct.get(t.name) ?? 0.5) - 0.5) * 20;
      w.morale[p.id] = Math.round(clamp(cur + delta + (60 - cur) * 0.2, 0, 100));
    }
  }

  // 3. 養成（依上場時間與訓練重點）與退休
  const next: Player[] = [];
  for (const p of w.players) {
    const l = reg.get(p.id);
    const mpg = l ? l.min / Math.max(1, l.gp) : p.team ? projectedMpg(p.overall) * 0.5 : 0;
    const focus = w.training[p.id];
    let np = progressPlayer(p, { mpg, focus }, rng);
    if (np.hiddenPot && (np.seasons ?? 0) >= 3) np = { ...np, hiddenPot: false };
    if (shouldRetire(np, rng)) {
      w.retired.push({ id: np.id, name: np.name, age: np.age, year: w.year, team: np.team, overall: np.overall, seasons: np.seasons ?? 0 });
      if (np.team === settings.myTeam) w.log.push({ year: w.year, text: `${np.name} 宣布退休（${np.age} 歲）` });
      delete w.contracts[np.id];
      continue;
    }
    next.push(np);
  }
  w.players = next;

  // 4. 合約減一年、選項、到期
  w.pending = [];
  const myTeam = settings.myTeam;
  for (const p of w.players) {
    const c = w.contracts[p.id];
    if (!c || !p.team) continue;
    c.years -= 1;
    if (c.years === 1 && c.option) {
      const mv = marketValue(p, w.rules);
      if (c.option === 'player') {
        if (mv > c.salary * 1.05) { c.years = 0; w.log.push({ year: w.year, text: `${p.name} 跳出球員選項` }); }
      } else if (p.team === myTeam) {
        w.pending.push({ id: p.id, kind: 'teamOption', ask: c.salary, years: 1, willing: true });
      } else if (mv < c.salary * 0.9) c.years = 0;
      c.option = undefined;
    }
  }
  w.rngState = rng.state;

  // 5. 樂透與選秀順位
  w.draft = makeDraft(w, league, s, rng);
  w.phase = 'draft';
}

const LOTTERY_ODDS = [140, 140, 140, 125, 105, 90, 75, 60, 45, 30, 20, 15, 10, 5];

function makeDraft(w: World, league: League, s: SeasonState, rng: Rng): DraftState {
  const st = standings(league, s);
  const rows = [...st.E, ...st.W];
  const playoff = new Set([...(s.seeds?.E ?? []), ...(s.seeds?.W ?? [])]);
  const pct = (r: { w: number; l: number }) => r.w / Math.max(1, r.w + r.l);
  const asc = [...rows].sort((a, b) => pct(a) - pct(b) || rng.next() - 0.5);
  const lotteryTeams = asc.filter((r) => !playoff.has(r.team)).map((r) => r.team);
  const rest = asc.filter((r) => playoff.has(r.team)).map((r) => r.team);
  const odds = lotteryTeams.map((_, i) => LOTTERY_ODDS[i] ?? 5);
  const winners: string[] = [];
  const pool = [...lotteryTeams];
  const w8 = [...odds];
  for (let i = 0; i < Math.min(4, pool.length); i++) {
    const t = rng.pick(pool, w8);
    const idx = pool.indexOf(t);
    winners.push(t); pool.splice(idx, 1); w8.splice(idx, 1);
  }
  const round1 = [...winners, ...lotteryTeams.filter((t) => !winners.includes(t)), ...rest];
  const lottery = lotteryTeams.map((t, i) => ({ team: t, before: i + 1, after: round1.indexOf(t) + 1, odds: (odds[i] ?? 0) / 10 }));
  const order: DraftSlot[] = [];
  round1.forEach((t, i) => order.push({ pick: i + 1, round: 1, orig: t, team: w.picks[pickKey(w.year, 1, t)] ?? t }));
  asc.map((r) => r.team).forEach((t, i) => order.push({ pick: 31 + i, round: 2, orig: t, team: w.picks[pickKey(w.year, 2, t)] ?? t }));
  return { year: w.year, order, lottery, made: [] };
}

// ---------------- 選秀大會 ----------------

export function draftOnClock(w: World): DraftSlot | undefined {
  return w.draft ? w.draft.order[w.draft.made.length] : undefined;
}

export function availableProspects(w: World): Prospect[] {
  const taken = new Set(w.draft?.made.map((m) => m.playerId) ?? []);
  return w.draftClass.filter((p) => !taken.has(p.id));
}

function teamSalt(team: string) {
  let h = 0;
  for (const ch of team) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
}

export function aiChoose(w: World, team: string): Prospect | undefined {
  const avail = availableProspects(w);
  const roster = w.players.filter((p) => p.team === team);
  const count = (pos: string) => roster.filter((p) => p.position === pos).length;
  let best: Prospect | undefined, bestV = -Infinity;
  for (const p of avail) {
    const v = aiProspectValue(p, teamSalt(team)) + (count(p.position) < 2 ? 2 : 0);
    if (v > bestV) { bestV = v; best = p; }
  }
  return best;
}

export function makePick(w: World, prospectId: string) {
  const slot = draftOnClock(w);
  const p = w.draftClass.find((x) => x.id === prospectId);
  if (!slot || !p || !w.draft) throw new Error('目前不能選秀');
  w.draft.made.push({ pick: slot.pick, team: slot.team, playerId: p.id });
  const rep = scoutReport(p, w.scouting.effort[p.id]);
  const player: Player = {
    id: p.id, name: p.name, team: slot.team, position: p.position, age: p.age, height_cm: p.height_cm,
    overall: p.overall, potential: p.potential, r: p.r, hiddenPot: true, seasons: 0,
    draft: { year: w.year, pick: slot.pick, team: slot.team },
  };
  w.players.push(player);
  const c = rookieContract(slot.pick, w.rules, w.year + 1);
  c.noTradeUntil = { year: w.year + 1, day: 1 };
  w.contracts[p.id] = c;
  w.morale[p.id] = 70;
  w.draftReports[p.id] = { ceiling: rep.ceiling, floor: rep.floor, potRange: rep.potentialRange };
}

/** AI 一直選，直到輪到你（或選秀結束） */
export function autoDraft(w: World, myTeam: string, untilMine: boolean) {
  for (;;) {
    const slot = draftOnClock(w);
    if (!slot) break;
    if (untilMine && slot.team === myTeam) break;
    const p = aiChoose(w, slot.team);
    if (!p) break;
    makePick(w, p.id);
  }
}

/** 模擬選秀：預測 AI 會怎麼選（你的順位也用 AI 邏輯代選） */
export function mockDraft(w: World): Array<{ pick: number; team: string; prospect: Prospect }> {
  if (!w.draft) {
    // 賽季中：依目前價值排序的大板
    return [];
  }
  const copy: World = { ...w, players: [...w.players], contracts: { ...w.contracts }, morale: { ...w.morale }, draftReports: { ...w.draftReports }, draft: { ...w.draft, made: [...w.draft.made] } };
  const out: Array<{ pick: number; team: string; prospect: Prospect }> = [];
  for (let i = 0; i < 30; i++) {
    const slot = draftOnClock(copy);
    if (!slot) break;
    const p = aiChoose(copy, slot.team);
    if (!p) break;
    out.push({ pick: slot.pick, team: slot.team, prospect: p });
    copy.draft!.made.push({ pick: slot.pick, team: slot.team, playerId: p.id });
  }
  return out;
}

export function finishDraft(w: World, settings: Settings) {
  autoDraft(w, settings.myTeam, false);
  // 落選新秀進入自由球員市場
  for (const p of availableProspects(w).slice(0, 30)) {
    w.players.push({ id: p.id, name: p.name, team: '', position: p.position, age: p.age, height_cm: p.height_cm, overall: p.overall, potential: p.potential, r: p.r, hiddenPot: true, seasons: 0 });
    w.morale[p.id] = 60;
  }
  startResign(w, settings);
}

// ---------------- 續約 ----------------

export function askingSalary(w: World, p: Player): number {
  const morale = w.morale[p.id] ?? 60;
  const mv = marketValue(p, w.rules);
  return Math.round(clamp(mv * (1 + (60 - morale) / 200), w.rules.minSalary, w.rules.maxSalary) * 10) / 10;
}

function startResign(w: World, settings: Settings) {
  const rng = new Rng(w.rngState ^ 0x51ed);
  const my = settings.myTeam;
  for (const p of w.players) {
    const c = w.contracts[p.id];
    if (!c || !p.team || c.years > 0) continue;
    const ask = askingSalary(w, p);
    const willing = (w.morale[p.id] ?? 60) >= 35 || rng.chance(0.3);
    if (p.team === my) {
      w.pending.push({ id: p.id, kind: 'expiring', ask, years: desiredYears(p), willing });
      continue;
    }
    // AI：值得就續約，避免超過奢侈稅
    const roster = w.players.filter((x) => x.team === p.team && x.id !== p.id);
    const pay = payroll(roster, w.contracts);
    const worth = marketValue(p, w.rules) >= ask * 0.95 && p.overall >= 66;
    if (willing && worth && pay + ask <= w.rules.tax * 1.03) {
      w.contracts[p.id] = { salary: ask, years: desiredYears(p), signedYear: w.year + 1 };
    } else {
      releaseToFA(w, p);
    }
  }
  w.rngState = rng.state;
  w.phase = 'resign';
}

function releaseToFA(w: World, p: Player) {
  p.team = '';
  delete w.contracts[p.id];
}

export function decidePending(w: World, id: string, accept: boolean, years?: number) {
  const item = w.pending.find((x) => x.id === id);
  const p = w.players.find((x) => x.id === id);
  if (!item || !p) return;
  if (item.kind === 'teamOption') {
    if (accept) w.contracts[id].years = 1;
    else { w.contracts[id].years = 0; releaseToFA(w, p); }
  } else if (accept && item.willing) {
    w.contracts[id] = { salary: item.ask, years: years ?? item.years, signedYear: w.year + 1 };
  } else {
    releaseToFA(w, p);
  }
  w.pending = w.pending.filter((x) => x.id !== id);
}

export function startFreeAgency(w: World) {
  for (const item of [...w.pending]) decidePending(w, item.id, false);
  // 合約到期還沒處理的（例如球員選項跳出）一律成為自由球員
  for (const p of w.players) if (p.team && (!w.contracts[p.id] || w.contracts[p.id].years <= 0)) releaseToFA(w, p);
  w.fa = { day: 0, maxDays: 8, offers: {}, mleUsed: {}, signed: [] };
  w.phase = 'freeagency';
}

// ---------------- 自由球員 ----------------

export const freeAgents = (w: World) => w.players.filter((p) => !p.team);
export const rosterOf = (w: World, team: string) => w.players.filter((p) => p.team === team);

export function capSpace(w: World, team: string) {
  return Math.round((w.rules.cap - payroll(rosterOf(w, team), w.contracts)) * 10) / 10;
}

/** 檢查一份報價是否合規；回傳錯誤訊息或 null */
export function offerProblem(w: World, team: string, salary: number, settings: Settings, p?: Player): string | null {
  if (rosterOf(w, team).length >= ROSTER_MAX) return `名單已滿 ${ROSTER_MAX} 人`;
  if (salary < w.rules.minSalary) return `至少要 ${w.rules.minSalary}M`;
  if (salary > w.rules.maxSalary) return `最多只能給 ${w.rules.maxSalary}M`;
  if (team === settings.myTeam && settings.allowOverCap) return null;
  const space = capSpace(w, team);
  if (salary <= space || salary <= w.rules.minSalary + 0.01) return null;
  if (!w.fa?.mleUsed[team] && salary <= w.rules.mle && payroll(rosterOf(w, team), w.contracts) + salary <= w.rules.tax) return null;
  void p;
  return `薪資空間不足（剩 ${Math.max(0, space).toFixed(1)}M；中產特例 ${w.fa?.mleUsed[team] ? '已用' : `${w.rules.mle}M`}）`;
}

export function makeOffer(w: World, team: string, playerId: string, salary: number, years: number) {
  if (!w.fa) return;
  const list = (w.fa.offers[playerId] ??= []).filter((o) => o.team !== team);
  list.push({ team, salary: Math.round(salary * 10) / 10, years, day: w.fa.day });
  w.fa.offers[playerId] = list;
}

function teamStrength(w: World, team: string) {
  const top = rosterOf(w, team).sort((a, b) => b.overall - a.overall).slice(0, 8);
  return top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
}

function signPlayer(w: World, p: Player, o: Offer, settings: Settings) {
  const space = capSpace(w, o.team);
  if (o.salary > space && o.salary > w.rules.minSalary + 0.01 && w.fa) w.fa.mleUsed[o.team] = true;
  p.team = o.team;
  w.contracts[p.id] = { salary: o.salary, years: o.years, signedYear: w.year + 1, noTradeUntil: { year: w.year + 1, day: 30 } };
  w.morale[p.id] = 70;
  w.fa?.signed.push({ id: p.id, team: o.team, salary: o.salary, years: o.years });
  if (o.team === settings.myTeam || p.overall >= 78) w.log.push({ year: w.year, text: `${o.team} 簽下 ${p.name}（${o.years} 年 ${o.salary.toFixed(1)}M/年）` });
}

export function faAdvanceDay(w: World, settings: Settings) {
  if (!w.fa) return;
  const rng = new Rng(w.rngState ^ hashSeed(w.year, w.fa.day + 300));
  const fa = w.fa;
  // AI 球隊出價
  const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))].filter((t) => t !== settings.myTeam);
  rng.shuffle(teams);
  const pool = freeAgents(w).sort((a, b) => b.overall - a.overall);
  for (const t of teams) {
    const n = rosterOf(w, t).length;
    if (n >= ROSTER_MAX) continue;
    for (const p of pool.slice(0, 40)) {
      if (fa.offers[p.id]?.some((o) => o.team === t)) continue;
      const ask = askingSalary(w, p);
      let salary = Math.round(ask * (0.92 + rng.next() * 0.18) * 10) / 10;
      if (offerProblem(w, t, salary, settings, p)) {
        if (n < 13 && ask <= w.rules.minSalary * 2) salary = w.rules.minSalary; else continue;
        if (offerProblem(w, t, salary, settings, p)) continue;
      }
      if (rng.chance(0.55)) { makeOffer(w, t, p.id, salary, desiredYears(p)); break; }
    }
  }
  fa.day++;
  // 球員決定
  for (const p of freeAgents(w)) {
    const offers = (fa.offers[p.id] ?? []).filter((o) => !offerProblem(w, o.team, o.salary, settings, p));
    if (!offers.length) continue;
    const ask = askingSalary(w, p);
    const score = (o: Offer) => (o.salary / ask) * 0.7 + (teamStrength(w, o.team) - 70) / 40 * 0.2 + 0.1;
    const best = offers.reduce((a, b) => (score(b) > score(a) ? b : a));
    const need = fa.day >= fa.maxDays ? 0 : 1.0 - 0.05 * fa.day;
    if (fa.day >= 2 && score(best) >= need) {
      signPlayer(w, p, best, settings);
      delete fa.offers[p.id];
    }
  }
  w.rngState = rng.state;
}

export function playerReaction(w: World, p: Player, salary: number): string {
  const ask = askingSalary(w, p);
  const r = salary / ask;
  if (r >= 1) return '很滿意，可能很快就會答應';
  if (r >= 0.9) return '有興趣，但還想看看其他報價';
  if (r >= 0.75) return '覺得偏低';
  return '幾乎不考慮';
}

/** 自由市場結束：AI 補滿名單、整理自由球員池 */
export function finishFreeAgency(w: World, settings: Settings) {
  if (w.fa) while (w.fa.day < w.fa.maxDays) faAdvanceDay(w, settings);
  const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))];
  const short = teams.reduce((n, t) => n + Math.max(0, (t === settings.myTeam ? ROSTER_MIN : 13) - rosterOf(w, t).length), 0);
  ensureFreeAgents(w, short + 15);
  for (const t of teams) {
    if (t === settings.myTeam) continue;
    trimRoster(w, t);
    while (rosterOf(w, t).length < 13) {
      const p = freeAgents(w).sort((a, b) => b.overall - a.overall)[0];
      if (!p) break;
      signPlayer(w, p, { team: t, salary: w.rules.minSalary, years: 1, day: 0 }, settings);
    }
  }
  // 自由球員池：年長者退休，其餘最多保留 60 人
  const fas = freeAgents(w).sort((a, b) => b.overall - a.overall);
  const keep = new Set(fas.filter((p) => p.age < 34).slice(0, 60).map((p) => p.id));
  w.players = w.players.filter((p) => p.team || keep.has(p.id));
  w.fa = undefined;
  w.phase = 'camp';
}

/** AI 釋出價值最低的球員直到符合名單上限 */
export function trimRoster(w: World, team: string) {
  let roster = rosterOf(w, team);
  while (roster.length > ROSTER_MAX) {
    const worst = roster.reduce((a, b) => (playerValue(w, b) < playerValue(w, a) ? b : a));
    releasePlayer(w, worst.id);
    roster = rosterOf(w, team);
  }
}

export function releasePlayer(w: World, id: string) {
  const p = w.players.find((x) => x.id === id);
  if (!p) return;
  w.log.push({ year: w.year, text: `${p.team} 釋出 ${p.name}` });
  releaseToFA(w, p);
}

/** 賽季中簽自由球員（只能給最低薪資或用薪資空間） */
export function signFreeAgentNow(w: World, team: string, id: string, settings: Settings, salary?: number): string | null {
  const p = w.players.find((x) => x.id === id && !x.team);
  if (!p) return '找不到這位自由球員';
  const s = salary ?? w.rules.minSalary;
  const prob = offerProblem(w, team, s, settings, p);
  if (prob) return prob;
  if (s < askingSalary(w, p) * 0.75 && s > w.rules.minSalary) return `${p.name} 覺得報價太低`;
  if (s <= w.rules.minSalary && askingSalary(w, p) > w.rules.minSalary * 2.5) return `${p.name} 不接受最低薪資`;
  signPlayer(w, p, { team, salary: s, years: 1, day: 0 }, settings);
  return null;
}

// ---------------- 新球季 ----------------

export function campProblems(w: World, settings: Settings): string[] {
  const n = rosterOf(w, settings.myTeam).length;
  const out: string[] = [];
  if (n > ROSTER_MAX) out.push(`你的名單有 ${n} 人，請釋出到 ${ROSTER_MAX} 人以下。`);
  if (n < ROSTER_MIN) out.push(`你的名單只有 ${n} 人，至少需要 ${ROSTER_MIN} 人（可用最低薪資簽自由球員，或按「自動補滿」）。`);
  return out;
}

/**
 * 自由市場人數不夠時，補進一些「替補級」的虛構自由球員（總評約 56–64），
 * 避免聯盟總人數逐年減少、球隊湊不滿名單。不會動到任何原始球員。
 */
export function ensureFreeAgents(w: World, min: number) {
  let have = freeAgents(w).length;
  if (have >= min) return 0;
  const used = usedNames(w);
  const rng = new Rng(hashSeed(w.seed, w.year * 7919 + have));
  let k = 0;
  while (have < min) {
    const idx = 1_000_000 + w.year * 1000 + k;
    const pr = generateProspect(hashSeed(w.poolSeed, 0xf111), idx, used, w.year);
    const { poolIndex: _pi, archetype: _a, zSeed: _z, ...base } = pr;
    const target = 56 + rng.int(9);
    const shift = target - base.overall;
    const r = { ...base.r };
    for (const key of ATTR_KEYS) r[key] = clamp(Math.round(r[key] + shift), 25, 99);
    const overall = recomputeOverall(base, r);
    const p: Player = { ...base, id: `FA${w.year}-${k}`, r, overall, potential: overall, age: 25 + rng.int(7), team: '', hiddenPot: undefined, draft: undefined };
    w.players.push(p);
    w.morale[p.id] = 60;
    used.add(p.name);
    have++; k++;
  }
  return k;
}

export function autoFillMyRoster(w: World, settings: Settings) {
  ensureFreeAgents(w, ROSTER_MIN - rosterOf(w, settings.myTeam).length + 5);
  while (rosterOf(w, settings.myTeam).length < ROSTER_MIN) {
    const fas = freeAgents(w).sort((a, b) => b.overall - a.overall);
    // 優先找願意拿底薪的最強球員；都要價太高就找要價最低的
    const p = fas.find((x) => askingSalary(w, x) <= w.rules.minSalary * 2.5)
      ?? fas.sort((a, b) => askingSalary(w, a) - askingSalary(w, b))[0];
    if (!p) break;
    signPlayer(w, p, { team: settings.myTeam, salary: w.rules.minSalary, years: 1, day: 0 }, settings);
  }
}

export function beginNextYear(w: World, teams: Team[]) {
  w.year += 1;
  w.draftClass = generateClass(w.poolSeed, w.year, usedNames(w));
  w.scouting = newScouting();
  w.draft = undefined;
  for (const k of Object.keys(w.picks)) if (Number(k.split('-')[0]) < w.year) delete w.picks[k];
  ensurePicks(w, teams);
  w.phase = 'regular';
}

// ---------------- 價值（交易與 AI 決策共用） ----------------

export function playerValue(w: World, p: Player, mode: 'contend' | 'rebuild' | 'neutral' = 'neutral'): number {
  const now = Math.max(0, (p.overall - 55) / 10) ** 2.4 * 10;
  const futurePot = p.age < 26 ? Math.max(0, (p.potential - 55) / 10) ** 2.4 * 10 * ((26 - p.age) / 7) : 0;
  const c = w.contracts[p.id];
  const surplus = c ? (marketValue(p, w.rules) - c.salary) * Math.min(c.years, 3) * 0.25 : 0;
  const ageDecay = p.age >= 31 ? Math.max(0.3, 1 - 0.1 * (p.age - 30)) : 1;
  const wNow = mode === 'contend' ? 1.25 : mode === 'rebuild' ? 0.7 : 1;
  const wFut = mode === 'rebuild' ? 1.4 : mode === 'contend' ? 0.6 : 0.9;
  return Math.max(0.1, now * ageDecay * wNow + futurePot * wFut + surplus);
}

export function salaryOf(w: World, id: string) { return w.contracts[id]?.salary ?? 0; }
