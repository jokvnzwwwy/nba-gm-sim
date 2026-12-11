// 賽季流程：例行賽 → 附加賽 → 季後賽（2-2-1-1-1，七戰四勝）。
import { simulateGame } from './game';
import { Rng } from './rng';
import { reconcileRotation } from './rotation';
import { makeSchedule } from './schedule';
import {
  STAT_KEYS, type Conference, type GameResult, type League, type PlayInGame, type SeasonState,
  type Series, type StandingRow, type StatLine,
} from './types';

export function newSeason(league: League, seed: number): SeasonState {
  const rng = new Rng(seed);
  const schedule = makeSchedule(league.teams, rng);
  return { seed, rngState: rng.state, phase: 'regular', day: 0, schedule, results: [], playIn: [], series: [] };
}

function playGame(league: League, s: SeasonState, rng: Rng, home: string, away: string, kind: GameResult['kind'], day: number): GameResult {
  const inj = (s.injured ??= {});
  const side = (name: string) => {
    const all = league.players.filter((p) => p.team === name);
    const healthy = all.filter((p) => !inj[p.id]);
    const players = healthy.length >= 8 ? healthy : all;
    if (players.length < 5) throw new Error(`${name} 只有 ${players.length} 名球員，無法比賽`);
    const rot = reconcileRotation(league.rotations[name], all);
    return { name, players, rotation: { ...rot, order: rot.order.filter((id) => players.some((p) => p.id === id)) }, tactics: league.tactics?.[name] };
  };
  const H = side(home), A = side(away);
  const out = simulateGame({ home: H, away: A, injuries: league.injuries }, rng);
  const g: GameResult = { id: s.results.length, day, home, away, hs: out.hs, as: out.as, ot: out.ot, kind, box: out.box };
  s.results.push(g);
  // 傷兵：已缺陣的人減一場，新受傷的人加入
  for (const p of league.players) {
    if ((p.team === home || p.team === away) && inj[p.id]) {
      inj[p.id].games -= 1;
      if (inj[p.id].games <= 0) delete inj[p.id];
    }
  }
  for (const x of out.injuries) inj[x.id] = { games: x.games, level: x.level };
  return g;
}

export const lastScheduledDay = (s: SeasonState) => s.schedule.reduce((m, g) => Math.max(m, g.day), 0);

// ---------- 排名 ----------
export function standings(league: League, s: SeasonState): Record<Conference, StandingRow[]> {
  const rows = new Map<string, StandingRow>();
  for (const t of league.teams) {
    rows.set(t.name, { team: t.name, conf: t.conf, w: 0, l: 0, pf: 0, pa: 0, home: [0, 0], away: [0, 0], confRec: [0, 0], streak: 0, last10: [0, 0], gb: 0, rank: 0 });
  }
  const confOf = new Map(league.teams.map((t) => [t.name, t.conf]));
  const h2h = new Map<string, number>();
  const recent = new Map<string, boolean[]>();
  for (const g of s.results) {
    if (g.kind !== 'reg') continue;
    const hw = g.hs > g.as;
    const H = rows.get(g.home)!, A = rows.get(g.away)!;
    const apply = (r: StandingRow, won: boolean, ptsFor: number, ptsAg: number, atHome: boolean, opp: string) => {
      if (won) r.w++; else r.l++;
      r.pf += ptsFor; r.pa += ptsAg;
      const rec = atHome ? r.home : r.away; rec[won ? 0 : 1]++;
      if (confOf.get(opp) === r.conf) r.confRec[won ? 0 : 1]++;
      r.streak = won ? (r.streak > 0 ? r.streak + 1 : 1) : (r.streak < 0 ? r.streak - 1 : -1);
      const arr = recent.get(r.team) ?? []; arr.push(won); recent.set(r.team, arr);
      if (won) h2h.set(`${r.team}>${opp}`, (h2h.get(`${r.team}>${opp}`) ?? 0) + 1);
    };
    apply(H, hw, g.hs, g.as, true, g.away);
    apply(A, !hw, g.as, g.hs, false, g.home);
  }
  for (const r of rows.values()) {
    const last = (recent.get(r.team) ?? []).slice(-10);
    r.last10 = [last.filter(Boolean).length, last.filter((x) => !x).length];
  }
  const pct = (r: StandingRow) => (r.w + r.l ? r.w / (r.w + r.l) : 0);
  const out = { E: [] as StandingRow[], W: [] as StandingRow[] };
  for (const conf of ['E', 'W'] as const) {
    const list = [...rows.values()].filter((r) => r.conf === conf);
    list.sort((a, b) =>
      pct(b) - pct(a) ||
      (h2h.get(`${b.team}>${a.team}`) ?? 0) - (h2h.get(`${a.team}>${b.team}`) ?? 0) ||
      (b.confRec[0] - b.confRec[1]) - (a.confRec[0] - a.confRec[1]) ||
      (b.pf - b.pa) - (a.pf - a.pa) ||
      a.team.localeCompare(b.team));
    const lead = list[0];
    list.forEach((r, i) => { r.rank = i + 1; r.gb = lead ? ((lead.w - r.w) + (r.l - lead.l)) / 2 : 0; });
    out[conf] = list;
  }
  return out;
}

// ---------- 附加賽 ----------
function setupPlayIn(league: League, s: SeasonState) {
  const st = standings(league, s);
  s.seeds = { E: st.E.slice(0, 6).map((r) => r.team), W: st.W.slice(0, 6).map((r) => r.team) };
  for (const conf of ['E', 'W'] as const) {
    const t = st[conf];
    if (t.length < 10) { s.seeds[conf] = t.slice(0, 8).map((r) => r.team); continue; }
    s.playIn.push(
      { id: `${conf}-78`, conf, home: t[6].team, away: t[7].team, homeSeed: 7, awaySeed: 8 },
      { id: `${conf}-910`, conf, home: t[8].team, away: t[9].team, homeSeed: 9, awaySeed: 10 },
    );
  }
}

function stepPlayIn(league: League, s: SeasonState, rng: Rng): boolean {
  const day = s.day + 1;
  let played = false;
  for (const pi of s.playIn) {
    if (pi.winner || pi.home === '?') continue;
    const g = playGame(league, s, rng, pi.home, pi.away, 'playin', day);
    pi.gameId = g.id;
    pi.winner = g.hs > g.as ? pi.home : pi.away;
    pi.loser = g.hs > g.as ? pi.away : pi.home;
    played = true;
  }
  for (const conf of ['E', 'W'] as const) {
    const a = s.playIn.find((p) => p.id === `${conf}-78`);
    const b = s.playIn.find((p) => p.id === `${conf}-910`);
    if (!a || !b || !a.winner || !b.winner) continue;
    let fin = s.playIn.find((p) => p.id === `${conf}-8`);
    if (!fin) {
      fin = { id: `${conf}-8`, conf, home: a.loser!, away: b.winner!, homeSeed: 8, awaySeed: 9 };
      s.playIn.push(fin);
      played = true; // 第二天再打
    } else if (fin.winner) {
      s.seeds![conf] = [...s.seeds![conf].slice(0, 6), a.winner, fin.winner];
    }
  }
  s.day = day;
  return played;
}

// ---------- 季後賽 ----------
function makeSeries(id: string, round: number, conf: Series['conf'], a: [string, number], b: [string, number], pctOf: (t: string) => number): Series {
  const [high, low] = a[1] < b[1] || (a[1] === b[1] && pctOf(a[0]) >= pctOf(b[0])) ? [a, b] : [b, a];
  return { id, round, conf, high: high[0], low: low[0], highSeed: high[1], lowSeed: low[1], winsHigh: 0, winsLow: 0, games: [] };
}

function setupPlayoffs(league: League, s: SeasonState) {
  for (const conf of ['E', 'W'] as const) {
    const seeds = s.seeds![conf];
    const pairs = [[1, 8], [4, 5], [3, 6], [2, 7]];
    pairs.forEach(([a, b], i) => {
      if (seeds[a - 1] && seeds[b - 1]) s.series.push(makeSeries(`${conf}1-${i}`, 1, conf, [seeds[a - 1], a], [seeds[b - 1], b], () => 0));
    });
  }
}

function advanceBracket(league: League, s: SeasonState) {
  const st = standings(league, s);
  const pct = new Map([...st.E, ...st.W].map((r) => [r.team, r.w / Math.max(1, r.w + r.l)]));
  const pctOf = (t: string) => pct.get(t) ?? 0;
  const seedOf = (sr: Series) => (sr.winner === sr.high ? sr.highSeed : sr.lowSeed);
  for (const round of [1, 2, 3]) {
    const done = s.series.filter((x) => x.round === round);
    if (done.length === 0 || done.some((x) => !x.winner)) continue;
    if (s.series.some((x) => x.round === round + 1)) continue;
    if (round < 3) {
      for (const conf of ['E', 'W'] as const) {
        const list = done.filter((x) => x.conf === conf);
        for (let i = 0; i + 1 < list.length; i += 2) {
          const a = list[i], b = list[i + 1];
          s.series.push(makeSeries(`${conf}${round + 1}-${i / 2}`, round + 1, conf, [a.winner!, seedOf(a)], [b.winner!, seedOf(b)], pctOf));
        }
      }
    } else {
      const e = done.find((x) => x.conf === 'E'), w = done.find((x) => x.conf === 'W');
      if (e && w) {
        // 總冠軍賽主場依例行賽勝率
        const [h, l] = pctOf(e.winner!) >= pctOf(w.winner!) ? [e, w] : [w, e];
        s.series.push({ id: 'F', round: 4, conf: 'F', high: h.winner!, low: l.winner!, highSeed: seedOf(h), lowSeed: seedOf(l), winsHigh: 0, winsLow: 0, games: [] });
      }
    }
  }
  const fin = s.series.find((x) => x.round === 4);
  if (fin?.winner) { s.champion = fin.winner; s.phase = 'done'; }
}

const HOME_PATTERN = [true, true, false, false, true, false, true]; // 2-2-1-1-1

function stepPlayoffs(league: League, s: SeasonState, rng: Rng) {
  s.day++;
  for (const sr of s.series) {
    if (sr.winner) continue;
    const n = sr.games.length;
    const highHome = HOME_PATTERN[n];
    const g = playGame(league, s, rng, highHome ? sr.high : sr.low, highHome ? sr.low : sr.high, 'playoff', s.day);
    sr.games.push(g.id);
    const homeWon = g.hs > g.as;
    if (homeWon === highHome) sr.winsHigh++; else sr.winsLow++;
    if (sr.winsHigh === 4) sr.winner = sr.high;
    if (sr.winsLow === 4) sr.winner = sr.low;
  }
  advanceBracket(league, s);
}

// ---------- 推進 ----------
export type SimTarget =
  | { kind: 'days'; n: number }
  | { kind: 'endRegular' }
  | { kind: 'deadline' }
  | { kind: 'endPlayoffs' };

/** 推進賽季，直接修改 s。回傳本次新增的比賽數。 */
export function advance(league: League, s: SeasonState, target: SimTarget, onProgress?: (done: number) => void, onDayEnd?: (day: number, rng: Rng) => void): number {
  const rng = new Rng(s.rngState);
  const start = s.results.length;
  const lastDay = lastScheduledDay(s);
  let days = 0;
  const keepGoing = () => {
    if (target.kind === 'days') return days < target.n;
    if (target.kind === 'deadline') return s.phase === 'regular' && s.day < (s.deadlineDay ?? 0);
    if (target.kind === 'endRegular') return s.phase === 'regular';
    return s.phase !== 'done';
  };
  while (keepGoing() && s.phase !== 'done') {
    if (s.phase === 'regular') {
      s.day++;
      for (const g of s.schedule) if (g.day === s.day) playGame(league, s, rng, g.home, g.away, 'reg', s.day);
      onDayEnd?.(s.day, rng);
      if (s.day >= lastDay) { s.phase = 'playin'; setupPlayIn(league, s); }
    } else if (s.phase === 'playin') {
      const more = stepPlayIn(league, s, rng);
      const finished = (['E', 'W'] as const).every((c) => s.seeds![c].length >= 8 || !s.playIn.some((p) => p.conf === c));
      if (finished || !more) { s.phase = 'playoffs'; setupPlayoffs(league, s); }
    } else {
      stepPlayoffs(league, s, rng);
    }
    days++;
    onProgress?.(s.results.length - start);
  }
  s.rngState = rng.state;
  return s.results.length - start;
}

// ---------- 數據 ----------
export const emptyLine = (): StatLine => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as StatLine;

export function playerTotals(s: SeasonState, kind: 'reg' | 'post'): Map<string, StatLine> {
  const m = new Map<string, StatLine>();
  for (const g of s.results) {
    if (kind === 'reg' ? g.kind !== 'reg' : g.kind !== 'playoff') continue;
    for (const [id, ...vals] of g.box) {
      if (!vals[0]) continue; // 沒上場
      let line = m.get(id);
      if (!line) { line = emptyLine(); m.set(id, line); }
      STAT_KEYS.forEach((k, i) => (line![k] += vals[i]));
    }
  }
  return m;
}

export interface LeagueAverages { ppg: number; fgPct: number; tpPct: number; ftPct: number; tpaPg: number; tovPg: number; orbPct: number; astPg: number; homeWinPct: number; otRate: number }

export function leagueAverages(s: SeasonState): LeagueAverages {
  const reg = s.results.filter((g) => g.kind === 'reg');
  const t = emptyLine();
  for (const g of reg) for (const [, ...v] of g.box) STAT_KEYS.forEach((k, i) => (t[k] += v[i]));
  const teamGames = reg.length * 2 || 1;
  return {
    ppg: t.pts / teamGames,
    fgPct: t.fgm / Math.max(1, t.fga),
    tpPct: t.tpm / Math.max(1, t.tpa),
    ftPct: t.ftm / Math.max(1, t.fta),
    tpaPg: t.tpa / teamGames,
    tovPg: t.tov / teamGames,
    orbPct: t.orb / Math.max(1, t.orb + t.drb),
    astPg: t.ast / teamGames,
    homeWinPct: reg.filter((g) => g.hs > g.as).length / Math.max(1, reg.length),
    otRate: reg.filter((g) => g.ot > 0).length / Math.max(1, reg.length),
  };
}
