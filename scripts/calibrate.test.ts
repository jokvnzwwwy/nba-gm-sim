// 本機校準：用你自己的 data/players.csv 模擬幾季並印出聯盟平均。
// data/ 在 .gitignore 裡；沒有檔案時這個測試會自動略過。
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { advance, applyEdits, autoRotation, importPlayersCsv, leagueAverages, newSeason, playerTotals, standings, type League } from '../src/engine';

const path = process.env.CALIB_CSV ?? 'data/players.csv';
const seasons = Number(process.env.CALIB_SEASONS ?? 3);

describe.skipIf(!existsSync(path))('calibration', () => {
  it('prints league averages', () => {
    const res = importPlayersCsv(readFileSync(path, 'utf8'));
    if (!res.ok) throw new Error(JSON.stringify(res.errors.slice(0, 5)));
    const players = applyEdits(res.players, {});
    const league: League = { teams: res.teams, players, rotations: Object.fromEntries(res.teams.map((t) => [t.name, autoRotation(players.filter((p) => p.team === t.name))])) };
    const t0 = Date.now();
    for (let i = 0; i < seasons; i++) {
      const s = newSeason(league, 1000 + i);
      advance(league, s, { kind: 'endPlayoffs' });
      const a = leagueAverages(s);
      const st = standings(league, s);
      const wins = [...st.E, ...st.W].map((r) => r.w).sort((x, y) => y - x);
      const tot = [...playerTotals(s, 'reg').entries()].map(([id, l]) => ({ id, ppg: l.pts / l.gp, mpg: l.min / l.gp, rpg: (l.orb + l.drb) / l.gp, apg: l.ast / l.gp, gp: l.gp })).filter((x) => x.gp > 40);
      const top = (k: 'ppg' | 'rpg' | 'apg' | 'mpg') => tot.sort((x, y) => y[k] - x[k]).slice(0, 3).map((x) => x[k].toFixed(1)).join('/');
      console.log(`season ${i}: games=${s.results.length} ppg=${a.ppg.toFixed(1)} fg=${(a.fgPct * 100).toFixed(1)} 3p=${(a.tpPct * 100).toFixed(1)} ft=${(a.ftPct * 100).toFixed(1)} 3pa=${a.tpaPg.toFixed(1)} tov=${a.tovPg.toFixed(1)} orb%=${(a.orbPct * 100).toFixed(1)} ast=${a.astPg.toFixed(1)} home=${(a.homeWinPct * 100).toFixed(1)} ot=${(a.otRate * 100).toFixed(1)} wins max/min=${wins[0]}/${wins[wins.length - 1]} champ=${s.champion ? 'yes' : 'no'} | top ppg ${top('ppg')} rpg ${top('rpg')} apg ${top('apg')} mpg ${top('mpg')}`);
    }
    console.log(`time per season ${((Date.now() - t0) / seasons).toFixed(0)} ms`);
  }, 600000);
});
