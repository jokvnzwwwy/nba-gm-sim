// 例行賽賽程：每隊 82 場、主客各 41 場。
// 同區 14 隊：其中 10 隊打 4 場（主客各 2）、4 隊打 3 場；跨區 15 隊各打 2 場（主客各 1）。
import { Rng } from './rng';
import type { ScheduledGame, Team } from './types';

interface Pairing { home: string; away: string }

function nbaPairings(teams: Team[], rng: Rng): Pairing[] {
  const games: Pairing[] = [];
  const east = rng.shuffle(teams.filter((t) => t.conf === 'E').map((t) => t.name));
  const west = rng.shuffle(teams.filter((t) => t.conf === 'W').map((t) => t.name));
  for (const conf of [east, west]) {
    const n = conf.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = j - i;
        const a = conf[i], b = conf[j];
        if (d === 1 || d === 2 || d === n - 1 || d === n - 2) {
          // 3 場系列：環狀距離 1、2 的配對；由「前面」那隊主場 2 場
          const host = d <= 2 ? a : b, guest = host === a ? b : a;
          games.push({ home: host, away: guest }, { home: host, away: guest }, { home: guest, away: host });
        } else {
          games.push({ home: a, away: b }, { home: a, away: b }, { home: b, away: a }, { home: b, away: a });
        }
      }
    }
  }
  for (const e of east) for (const w of west) games.push({ home: e, away: w }, { home: w, away: e });
  return games;
}

function fallbackPairings(teams: Team[]): Pairing[] {
  const names = teams.map((t) => t.name);
  const per = Math.max(2, Math.round(82 / Math.max(1, names.length - 1)));
  const games: Pairing[] = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++)
      for (let k = 0; k < per; k++) games.push(k % 2 ? { home: names[j], away: names[i] } : { home: names[i], away: names[j] });
  return games;
}

export function makeSchedule(teams: Team[], rng: Rng): ScheduledGame[] {
  const e = teams.filter((t) => t.conf === 'E').length;
  const w = teams.length - e;
  const pairings = e === 15 && w === 15 ? nbaPairings(teams, rng) : fallbackPairings(teams);
  rng.shuffle(pairings);
  // 依日排賽：每天每隊最多一場，前一天打過的隊伍優先休息（避免太多背靠背）
  const out: ScheduledGame[] = [];
  let pending = pairings;
  let day = 0;
  let yesterday = new Set<string>();
  while (pending.length) {
    day++;
    const today = new Set<string>();
    const target = Math.ceil(teams.length * 0.45);
    const next: Pairing[] = [];
    let count = 0;
    for (const g of pending) {
      const tired = yesterday.has(g.home) || yesterday.has(g.away);
      if (count < target && !today.has(g.home) && !today.has(g.away) && (!tired || rng.chance(0.25))) {
        today.add(g.home); today.add(g.away);
        out.push({ id: out.length, day, home: g.home, away: g.away });
        count++;
      } else next.push(g);
    }
    pending = next;
    yesterday = today;
  }
  return out;
}
