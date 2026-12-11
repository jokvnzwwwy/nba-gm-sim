// 本機：用你的 CSV 跑多年生涯，檢查能力分布、薪資、選秀是否合理。
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { autoFillMyRoster, advance, autoDraft, beginNextYear, buildLeague, createWorld, defaultSettings, endSeason, finishDraft, finishFreeAgency, importPlayersCsv, leagueAverages, payroll, rosterOf, startFreeAgency, startSeasonState, trimRoster } from '../src/engine';

const path = process.env.CALIB_CSV ?? 'data/players.csv';
const years = Number(process.env.CALIB_YEARS ?? 10);

describe.skipIf(!existsSync(path))('career calibration', () => {
  it('runs many years', () => {
    const r = importPlayersCsv(readFileSync(path, 'utf8'));
    const w = createWorld(r.players, r.teams, 7);
    const settings = defaultSettings(r.teams[0].name);
    console.log(`cap=${w.rules.cap} tax=${w.rules.tax}`);
    for (let y = 0; y < years; y++) {
      const league = buildLeague(w, r.teams, {}, {}, settings);
      const s = startSeasonState(league, 100 + y);
      advance(league, s, { kind: 'endPlayoffs' });
      const a = leagueAverages(s);
      const act = w.players.filter((p) => p.team);
      const ovr = act.map((p) => p.overall).sort((x, y2) => y2 - x);
      const pays = r.teams.map((t) => payroll(rosterOf(w, t.name), w.contracts)).sort((x, y2) => x - y2);
      const rookies = act.filter((p) => p.draft).length;
      console.log(`Y${w.year} ppg=${a.ppg.toFixed(1)} 3p=${(a.tpPct * 100).toFixed(1)} | ovr top5 ${ovr.slice(0, 5).join(',')} mean ${(ovr.reduce((x, y2) => x + y2, 0) / ovr.length).toFixed(1)} n=${act.length} 80+=${ovr.filter((x) => x >= 80).length} | payroll min/med/max ${pays[0].toFixed(0)}/${pays[15].toFixed(0)}/${pays[29].toFixed(0)} | drafted active ${rookies} | trades ${w.log.filter((l) => l.text.startsWith('交易')).length}`);
      endSeason(w, league, s, settings);
      const top = w.draftClass.slice().sort((x, y2) => y2.potential - x.potential).slice(0, 3).map((p) => `${p.overall}/${p.potential}`);
      autoDraft(w, settings.myTeam, false);
      finishDraft(w, settings);
      startFreeAgency(w);
      finishFreeAgency(w, settings);
      trimRoster(w, settings.myTeam);
      autoFillMyRoster(w, settings);
      beginNextYear(w, r.teams);
      console.log(`   draft top pots ${top.join(' ')} | retired total ${w.retired.length} | FA pool ${w.players.filter((p) => !p.team).length}`);
    }
  }, 600000);
});
