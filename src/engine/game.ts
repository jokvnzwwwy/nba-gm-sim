// 單場比賽模擬：以回合為單位。屬性決定成功率，傾向決定出手選擇與打法。
import { composite, type Composite } from './ratings';
import { Rng } from './rng';
import { targetMinutes } from './rotation';
import { POSITIONS, STAT_KEYS, type Player, type Rotation, type StatKey, type Tactics } from './types';

/** 可調整的引擎常數（不是球員資料）。校準目標見計畫書 2.4 節。 */
export const TUNING = {
  possessionSec: 14.3,
  base: { three: 0.318, mid: 0.43, drive: 0.61, post: 0.5, putback: 0.6 },
  slope: { three: 0.2, mid: 0.17, drive: 0.2, post: 0.2, putback: 0.15 },
  assistedBonus: 0.12,
  homeBonus: 0.075,
  turnoverBase: 0.128,
  nonShootingFoulFt: 0.03,
  foul: { three: 0.012, mid: 0.04, drive: 0.165, post: 0.125, putback: 0.12 },
  block: { three: 0.006, mid: 0.022, drive: 0.068, post: 0.06, putback: 0.06 },
  assistRate: { three: 0.9, mid: 0.55, drive: 0.5, post: 0.35, putback: 0 },
  orebBase: 0.235,
  putbackRate: 0.34,
  fatiguePenalty: 14,
};

type ShotType = 'three' | 'mid' | 'drive' | 'post' | 'putback';
const S = Object.fromEntries(STAT_KEYS.map((k, i) => [k, i])) as Record<StatKey, number>;
const POS_INDEX: Record<string, number> = Object.fromEntries(POSITIONS.map((p, i) => [p, i]));

interface SimPlayer {
  p: Player;
  c: Composite;
  t: { shot: number; three: number; mid: number; drive: number; post: number; pass: number; steal: number; block: number };
  heightF: number;
  target: number; // 目標上場秒數
  order: number; // 輪替順位
  energy: number;
  played: number;
  formOff: number;
  formDef: number;
  st: number[];
  usage: number; // 依傾向與能力計算的基礎使用率
  shotMix: number[]; // three, mid, drive, post 的權重
}

interface TeamSim {
  name: string;
  roster: SimPlayer[];
  onCourt: SimPlayer[];
  pts: number;
  tac: Tactics;
}

const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

function makeSim(p: Player, order: number, targetMin: number, rng: Rng, tac: Tactics): SimPlayer {
  const c = composite(p);
  const r = p.r;
  const t = {
    shot: r.tend_shot, three: r.tend_three, mid: r.tend_mid, drive: r.tend_drive, post: r.tend_post,
    pass: r.tend_pass, steal: r.tend_steal, block: r.tend_block,
  };
  const shotMix = [
    1.7 * t.three * (c.three / 75) ** 1.5,
    t.mid * (c.mid / 75) ** 1.5,
    t.drive * (c.drive / 75) * (c.finish / 75),
    t.post * (c.post / 75) ** 1.5,
  ].map((w, i) => Math.max(0.5, w * (i === 0 ? 1 + 0.18 * tac.three : i >= 2 ? 1 - 0.06 * tac.three : 1)));
  const mixTotal = shotMix.reduce((a, b) => a + b, 0);
  const offScore = (shotMix[0] * c.three + shotMix[1] * c.mid + shotMix[2] * (0.5 * c.drive + 0.5 * c.finish) + shotMix[3] * c.post) / mixTotal;
  return {
    p, c, t,
    heightF: 0.7 + 0.6 * ((p.height_cm - 184) / 33),
    target: targetMin * 60,
    order,
    energy: 1,
    played: 0,
    formOff: rng.normal() * (105 - c.offCons) / 12,
    formDef: rng.normal() * (105 - c.defCons) / 12,
    st: new Array(STAT_KEYS.length).fill(0),
    usage: ((t.shot + 5) / 55) * (offScore / 75) ** 2.5,
    shotMix,
  };
}

/** 選出場上 5 人：盡量達成目標分鐘，兼顧體力與位置平衡 */
function chooseLineup(team: TeamSim, remaining: number, forceStarters: boolean, clutch: boolean) {
  const avail = team.roster;
  let chosen: SimPlayer[];
  if (forceStarters) {
    chosen = [...avail].sort((a, b) => a.order - b.order).slice(0, 5);
  } else {
    const scored = avail.map((sp) => {
      const need = (sp.target - sp.played) / Math.max(remaining, 60);
      let score = sp.target > 0 ? need + (sp.energy - 0.75) * 0.8 : -5 + sp.energy;
      if (clutch && sp.order < 5) score += 1;
      return { sp, score };
    }).sort((a, b) => b.score - a.score);
    chosen = [];
    const guards = (l: SimPlayer[]) => l.filter((s) => s.p.position === 'PG' || s.p.position === 'SG').length;
    const bigs = (l: SimPlayer[]) => l.filter((s) => s.p.position === 'PF' || s.p.position === 'C').length;
    for (const { sp } of scored) {
      if (chosen.length === 5) break;
      const isGuard = sp.p.position === 'PG' || sp.p.position === 'SG';
      const isBig = sp.p.position === 'PF' || sp.p.position === 'C';
      if (isGuard && guards(chosen) >= 3) continue;
      if (isBig && bigs(chosen) >= 3) continue;
      chosen.push(sp);
    }
    for (const { sp } of scored) { if (chosen.length === 5) break; if (!chosen.includes(sp)) chosen.push(sp); }
  }
  team.onCourt = chosen.sort((a, b) => POS_INDEX[a.p.position] - POS_INDEX[b.p.position]);
}

const off = (sp: SimPlayer, v: number) => v + sp.formOff - (1 - sp.energy) * TUNING.fatiguePenalty;
const def = (sp: SimPlayer, v: number) => v + sp.formDef - (1 - sp.energy) * TUNING.fatiguePenalty;
const NO_TAC: Tactics = { pace: 0, three: 0, defense: 0 };
const avg = (arr: SimPlayer[], f: (s: SimPlayer) => number) => arr.reduce((a, s) => a + f(s), 0) / arr.length;

function freeThrows(sp: SimPlayer, n: number, rng: Rng): { made: number; lastMissed: boolean } {
  const pct = Math.min(0.95, Math.max(0.4, 0.55 + (off(sp, sp.c.ft) - 50) * (0.37 / 49)));
  let made = 0, lastMissed = false;
  for (let i = 0; i < n; i++) {
    sp.st[S.fta]++;
    if (rng.chance(pct)) { made++; sp.st[S.ftm]++; lastMissed = false; } else lastMissed = true;
  }
  sp.st[S.pts] += made;
  return { made, lastMissed };
}

/** 模擬一個回合，回傳得分 */
function possession(o: TeamSim, d: TeamSim, home: boolean, rng: Rng): number {
  const O = o.onCourt, D = d.onCourt;
  const T = TUNING;
  let shooter = rng.pick(O, O.map((s) => s.usage * (0.6 + 0.4 * s.energy)));
  let forced: ShotType | null = null;

  // 失誤
  const pressure = avg(D, (s) => def(s, s.c.stealC) * (0.7 + 0.6 * s.t.steal / 100)) + 3 * d.tac.defense;
  const pTo = T.turnoverBase * Math.exp(0.035 * (pressure - 75) - 0.03 * (off(shooter, shooter.c.security) - 75));
  if (rng.chance(pTo)) {
    shooter.st[S.tov]++;
    if (rng.chance(0.55)) {
      const thief = rng.pick(D, D.map((s) => s.c.stealC ** 2 * (0.4 + s.t.steal / 100)));
      thief.st[S.stl]++;
    }
    return 0;
  }
  // 非投籃犯規罰球（加罰狀態）
  if (rng.chance(T.nonShootingFoulFt)) {
    rng.pick(D, D.map(() => 1)).st[S.pf]++;
    return freeThrows(shooter, 2, rng).made;
  }

  let pts = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const type: ShotType = forced ?? rng.pick(['three', 'mid', 'drive', 'post'] as const, shooter.shotMix);
    const mi = O.indexOf(shooter);
    const matchup = D[mi >= 0 ? mi : 0];
    const rim = D.reduce((a, b) => (def(b, b.c.intD) > def(a, a.c.intD) ? b : a));
    const blocker = type === 'drive' || type === 'post' || type === 'putback' ? D.reduce((a, b) => (b.c.blockC * (0.6 + 0.8 * b.t.block / 100) > a.c.blockC * (0.6 + 0.8 * a.t.block / 100) ? b : a)) : matchup;

    // 助攻機會：傳球者依組織能力與傳球傾向
    let passer: SimPlayer | null = null;
    if (type !== 'putback') {
      const mates = O.filter((s) => s !== shooter);
      const cand = rng.pick(mates, mates.map((s) => (s.c.playmake / 75) ** 5 * (s.t.pass + 5) ** 1.5));
      const rate = T.assistRate[type] * Math.min(1.2, (0.55 + 0.45 * cand.c.playmake / 75)) * (0.8 + 0.4 * (100 - shooter.t.shot) / 100);
      if (rng.chance(rate)) passer = cand;
    }

    let offR: number, defR: number;
    switch (type) {
      case 'three': offR = off(shooter, shooter.c.three); defR = def(matchup, matchup.c.perD); break;
      case 'mid': offR = off(shooter, shooter.c.mid); defR = def(matchup, matchup.c.perD); break;
      case 'drive': offR = off(shooter, 0.5 * shooter.c.drive + 0.5 * shooter.c.finish); defR = 0.5 * def(matchup, matchup.c.perD) + 0.5 * def(rim, rim.c.intD); break;
      case 'post': offR = off(shooter, shooter.c.post); defR = def(matchup, matchup.c.intD); break;
      default: offR = off(shooter, shooter.c.finish); defR = def(rim, rim.c.intD);
    }
    const is3 = type === 'three';
    const aggr = 1 + 0.3 * (blocker.t.block - 50) / 50;
    const fouled = rng.chance(T.foul[type] * (shooter.p.r.draw_foul / 75) ** 1.5 * (type === 'drive' || type === 'post' ? aggr : 1) * (1 + 0.08 * d.tac.defense));
    const blocked = rng.chance(T.block[type] * (def(blocker, blocker.c.blockC) / 75) ** 3 * (0.6 + 0.8 * blocker.t.block / 100));
    let x = logit(T.base[type]) + T.slope[type] * (offR - defR - 0.8 * d.tac.defense) / 10 + (shooter.c.shotIq - 75) * 0.004;
    if (passer) x += T.assistedBonus;
    if (home) x += T.homeBonus;
    let p = sigmoid(x);
    if (fouled) p *= 0.45;

    shooter.st[S.fga]++;
    if (is3) shooter.st[S.tpa]++;
    const made = !blocked && rng.chance(p);
    if (blocked) blocker.st[S.blk]++;
    if (fouled) rng.pick([matchup, rim], [0.7, 0.3]).st[S.pf]++;

    if (made) {
      const v = is3 ? 3 : 2;
      shooter.st[S.fgm]++; if (is3) shooter.st[S.tpm]++;
      shooter.st[S.pts] += v; pts += v;
      if (passer) passer.st[S.ast]++;
      if (fouled) pts += freeThrows(shooter, 1, rng).made;
      return pts;
    }
    if (fouled) {
      // 投籃犯規沒進：罰 2 或 3 球
      shooter.st[S.fga]--; if (is3) shooter.st[S.tpa]--;
      const ft = freeThrows(shooter, is3 ? 3 : 2, rng);
      pts += ft.made;
      if (!ft.lastMissed) return pts;
      if (!rng.chance(0.12)) { reboundDef(D, rng); return pts; }
      const r = rebounder(O, 'o', rng); r.st[S.orb]++; shooter = r; forced = null;
      continue;
    }
    // 籃板
    const ratio = avg(O, (s) => s.c.orebC * s.heightF) / avg(D, (s) => s.c.drebC * s.heightF);
    const pOreb = Math.min(0.4, Math.max(0.12, T.orebBase * ratio ** 3));
    if (!rng.chance(pOreb)) { reboundDef(D, rng); return pts; }
    const r = rebounder(O, 'o', rng);
    r.st[S.orb]++;
    shooter = r;
    forced = rng.chance(T.putbackRate) ? 'putback' : null;
    if (!forced) shooter = rng.pick(O, O.map((s) => s.usage));
  }
  return pts;
}

function rebounder(L: SimPlayer[], side: 'o' | 'd', rng: Rng): SimPlayer {
  return rng.pick(L, L.map((s) => ((side === 'o' ? s.c.orebC : s.c.drebC) / 75) ** 2.5 * s.heightF * (0.7 + 0.6 * s.p.r.hustle / 100)));
}
function reboundDef(D: SimPlayer[], rng: Rng) { rebounder(D, 'd', rng).st[S.drb]++; }

export interface GameSide { name: string; players: Player[]; rotation: Rotation; tactics?: Tactics }
export interface GameInput {
  home: GameSide;
  away: GameSide;
  neutralSite?: boolean;
  injuries?: boolean;
}

export interface GameOutput {
  hs: number;
  as: number;
  ot: number;
  box: Array<[string, ...number[]]>;
  injuries: Array<{ id: string; games: number; level: 1 | 2 | 3 }>;
}

export function simulateGame(input: GameInput, rng: Rng): GameOutput {
  const build = (side: GameInput['home']): TeamSim => {
    const mins = targetMinutes(side.rotation);
    const byId = new Map(side.players.map((p) => [p.id, p]));
    const tac = side.tactics ?? NO_TAC;
    const ids = side.rotation.order.filter((id) => byId.has(id));
    // 缺陣球員的上場時間依順位往後遞補
    const slots = side.rotation.order.map((id) => mins.get(id) ?? 0);
    const roster = ids.map((id, i) => makeSim(byId.get(id)!, i, slots[i] ?? 0, rng, tac));
    return { name: side.name, roster, onCourt: [], pts: 0, tac };
  };
  const H = build(input.home), A = build(input.away);
  const speed = (t: TeamSim) => avg(t.roster.slice(0, 8), (s) => s.c.speed);
  const pace = (1 + 0.004 * ((speed(H) + speed(A)) / 2 - 75)) * (1 + 0.03 * (H.tac.pace + A.tac.pace) / 2);
  const possSec = TUNING.possessionSec / pace;
  const homeEdge = !input.neutralSite;

  let ot = 0;
  let offense: TeamSim = rng.chance(0.5) ? H : A;
  const playPeriod = (len: number, startOfHalf: boolean, totalLeftAfter: number, isFourthOrOt: boolean) => {
    let clock = len;
    let nextCheck = len;
    while (clock > 0) {
      if (clock <= nextCheck) {
        const remaining = clock + totalLeftAfter;
        const clutch = isFourthOrOt && clock < 300 && Math.abs(H.pts - A.pts) <= 10;
        const force = startOfHalf && clock === len;
        chooseLineup(H, remaining, force, clutch);
        chooseLineup(A, remaining, force, clutch);
        nextCheck = clock - 150;
      }
      const dt = Math.min(clock, possSec * (0.55 + 0.9 * rng.next()));
      const defense = offense === H ? A : H;
      offense.pts += possession(offense, defense, homeEdge && offense === H, rng);
      for (const t of [H, A]) {
        for (const sp of t.roster) {
          if (t.onCourt.includes(sp)) {
            sp.played += dt;
            sp.energy = Math.max(0.3, sp.energy - dt * 0.0004 * (1.6 - sp.c.stamina / 100));
          } else sp.energy = Math.min(1, sp.energy + dt * 0.0007);
        }
      }
      clock -= dt;
      offense = defense;
    }
  };
  playPeriod(720, true, 2160, false);
  playPeriod(720, false, 1440, false);
  playPeriod(720, true, 720, false);
  playPeriod(720, false, 0, true);
  while (H.pts === A.pts) { ot++; playPeriod(300, false, 0, true); }

  const box: GameOutput['box'] = [];
  for (const t of [H, A]) {
    for (const sp of t.roster) {
      if (sp.played > 0) {
        sp.st[S.gp] = 1;
        sp.st[S.gs] = sp.order < 5 ? 1 : 0;
        sp.st[S.min] = Math.round((sp.played / 60) * 10) / 10;
      }
      box.push([sp.p.id, ...sp.st]);
    }
  }
  const injuries: GameOutput['injuries'] = [];
  if (input.injuries) {
    for (const t of [H, A]) for (const sp of t.roster) {
      if (sp.played <= 0) continue;
      const p = 0.005 * (sp.played / 2160) * (1.5 - sp.p.r.durability / 100) ** 2;
      if (rng.chance(p)) {
        const roll = rng.next();
        const level = roll < 0.7 ? 1 : roll < 0.95 ? 2 : 3;
        const games = level === 1 ? 1 + rng.int(5) : level === 2 ? 6 + rng.int(15) : 21 + rng.int(40);
        injuries.push({ id: sp.p.id, games, level });
      }
    }
  }
  return { hs: H.pts, as: A.pts, ot, box, injuries };
}
