import { lastScheduledDay, standings, type GameResult, type League, type SeasonState } from '../engine';
import type { Route } from './common';
import { PHASE_LABEL, ROUND_LABEL } from './labels';
import type { Game } from './state';

export function SeasonTab({ game, league, season, go }: { game: Game; league: League; season: SeasonState; go: (r: Route) => void }) {
  const my = game.data!.settings.myTeam;
  const st = standings(league, season);
  const myRow = [...st.E, ...st.W].find((r) => r.team === my);
  const last = lastScheduledDay(season);
  const busy = !!game.busy;
  const myGames = season.results.filter((g) => g.home === my || g.away === my).slice(-5).reverse();
  const nextGame = season.schedule.find((g) => g.day > season.day && (g.home === my || g.away === my));
  const todays = season.results.filter((g) => g.day === season.day).slice(0, 15);

  return (
    <div class="page">
      <div class="card">
        <div class="row-between">
          <div>
            <div class="muted">{PHASE_LABEL[season.phase]}{season.phase === 'regular' ? ` · 第 ${season.day} / ${last} 天` : ''}</div>
            <h2 class="team-title" onClick={() => go({ tab: 'team', team: my })}>{my}</h2>
          </div>
          {myRow && (
            <div class="big-record">
              <div>{myRow.w}–{myRow.l}</div>
              <div class="muted small">{myRow.conf === 'E' ? '東區' : '西區'}第 {myRow.rank}</div>
            </div>
          )}
        </div>
        {nextGame && season.phase === 'regular' && (
          <p class="muted">下一場：第 {nextGame.day} 天 {nextGame.home === my ? `主場對 ${nextGame.away}` : `客場對 ${nextGame.home}`}</p>
        )}
        {season.champion && <p class="champ">🏆 {season.champion} 奪得總冠軍</p>}
      </div>

      <div class="card">
        <h3>模擬</h3>
        {busy ? (
          <p class="muted">模擬中…已完成 {game.busy!.games} 場</p>
        ) : season.phase === 'done' ? (
          <button class="btn primary block" onClick={() => game.startNewSeason()}>開始新賽季（保留你的修改）</button>
        ) : (
          <div class="grid2">
            <button class="btn" onClick={() => game.simulate({ kind: 'days', n: 1 })}>一天</button>
            <button class="btn" onClick={() => game.simulate({ kind: 'days', n: 7 })}>一週</button>
            {season.phase === 'regular' && <button class="btn" onClick={() => game.simulate({ kind: 'endRegular' })}>到例行賽結束</button>}
            <button class="btn primary" onClick={() => game.simulate({ kind: 'endPlayoffs' })}>到賽季結束</button>
          </div>
        )}
        {season.phase !== 'done' && season.day === 0 && !busy && <p class="muted small">交易截止日會在第二階段加入交易制度後出現。</p>}
      </div>

      {(season.playIn.length > 0) && <PlayInCard season={season} />}
      {season.series.length > 0 && <Bracket season={season} my={my} />}

      {myGames.length > 0 && (
        <div class="card">
          <h3>{my} 最近比賽</h3>
          {myGames.map((g) => <ScoreRow g={g} my={my} />)}
        </div>
      )}
      {todays.length > 0 && (
        <div class="card">
          <h3>第 {season.day} 天賽果</h3>
          {todays.map((g) => <ScoreRow g={g} my={my} />)}
        </div>
      )}
    </div>
  );
}

function ScoreRow({ g, my }: { g: GameResult; my: string }) {
  const hw = g.hs > g.as;
  return (
    <div class={`score ${g.home === my || g.away === my ? 'mine' : ''}`}>
      <span class={!hw ? 'win' : ''}>{g.away}</span>
      <span class="pts">{g.as}</span>
      <span class="at">@</span>
      <span class="pts">{g.hs}</span>
      <span class={hw ? 'win' : ''}>{g.home}</span>
      {g.ot > 0 && <span class="muted small">{g.ot > 1 ? `${g.ot}OT` : 'OT'}</span>}
    </div>
  );
}

function PlayInCard({ season }: { season: SeasonState }) {
  return (
    <div class="card">
      <h3>附加賽</h3>
      {season.playIn.map((p) => (
        <div class="score">
          <span class="muted small">{p.conf === 'E' ? '東' : '西'}</span>
          <span class={p.winner === p.away ? 'win' : ''}>({p.awaySeed}) {p.away}</span>
          <span class="at">@</span>
          <span class={p.winner === p.home ? 'win' : ''}>({p.homeSeed}) {p.home}</span>
          <span class="muted small">{p.winner ? '' : '未賽'}</span>
        </div>
      ))}
    </div>
  );
}

function Bracket({ season, my }: { season: SeasonState; my: string }) {
  return (
    <div class="card">
      <h3>季後賽</h3>
      {[4, 3, 2, 1].map((round) => {
        const list = season.series.filter((s) => s.round === round);
        if (!list.length) return null;
        return (
          <div class="round">
            <div class="muted small">{ROUND_LABEL[round]}</div>
            {list.map((s) => (
              <div class={`series ${s.high === my || s.low === my ? 'mine' : ''}`}>
                <span class={s.winner === s.high ? 'win' : ''}>({s.highSeed}) {s.high}</span>
                <span class="pts">{s.winsHigh}–{s.winsLow}</span>
                <span class={s.winner === s.low ? 'win' : ''}>({s.lowSeed}) {s.low}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
