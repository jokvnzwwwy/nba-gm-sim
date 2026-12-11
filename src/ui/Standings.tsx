import { useState } from 'preact/hooks';
import { standings, type League, type SeasonState } from '../engine';
import type { Route } from './common';
import { Bracket } from './Office';
import { TeamBadge } from './kit';

export function StandingsTab({ league, season, my, go }: { league: League; season: SeasonState; my: string; go: (r: Route) => void }) {
  const myConf = league.teams.find((t) => t.name === my)?.conf ?? 'E';
  const [conf, setConf] = useState<'E' | 'W'>(myConf);
  const rows = standings(league, season)[conf];
  return (
    <div class="page">
      <div class="seg">
        <button class={conf === 'E' ? 'on' : ''} onClick={() => setConf('E')}>東區</button>
        <button class={conf === 'W' ? 'on' : ''} onClick={() => setConf('W')}>西區</button>
      </div>
      <div class="card flush">
        <div class="st-row st-head"><span>#</span><span /><span>球隊</span><span>勝–負</span><span>勝差</span><span>近10</span></div>
        {rows.map((r) => (
          <div class={`st-row ${r.team === my ? 'mine' : ''} ${r.rank === 6 ? 'cut' : ''} ${r.rank === 10 ? 'cut2' : ''}`} onClick={() => go({ tab: 'team', team: r.team })}>
            <span>{r.rank}</span>
            <TeamBadge team={r.team} size={24} />
            <span class="ellip strong">{r.team}</span>
            <span>{r.w}–{r.l}</span>
            <span>{r.gb ? r.gb.toFixed(1) : '–'}</span>
            <span class="muted">{r.last10[0]}–{r.last10[1]}</span>
          </div>
        ))}
      </div>
      <p class="muted small">1–6 名直接晉級季後賽，7–10 名打附加賽。</p>
      {season.series.length > 0 && <Bracket season={season} my={my} />}
    </div>
  );
}
