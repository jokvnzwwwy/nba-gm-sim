import { autoRotation, MINUTES_TEMPLATE, standings, type League, type SeasonState } from '../engine';
import { fmt1, ovrClass, perGame, seasonTotals, type Route } from './common';
import type { Game } from './state';

export function TeamsTab({ league, season, my, go }: { league: League; season: SeasonState | null; my: string; go: (r: Route) => void }) {
  const st = season ? standings(league, season) : null;
  const rec = (t: string) => [...(st?.E ?? []), ...(st?.W ?? [])].find((r) => r.team === t);
  const teams = [...league.teams].sort((a, b) => (a.name === my ? -1 : b.name === my ? 1 : 0));
  return (
    <div class="page">
      <div class="card flush">
        {teams.map((t) => {
          const roster = league.players.filter((p) => p.team === t.name);
          const top = [...roster].sort((a, b) => b.overall - a.overall).slice(0, 8);
          const avg = top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
          const r = rec(t.name);
          return (
            <button class={`list-row ${t.name === my ? 'mine' : ''}`} onClick={() => go({ tab: 'team', team: t.name })}>
              <span class="ellip">{t.name}</span>
              <span class="muted small">{t.conf === 'E' ? '東' : '西'}</span>
              <span class="muted small">前8均 {avg.toFixed(1)}</span>
              <span>{r ? `${r.w}–${r.l}` : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TeamView({ game, league, team, go }: { game: Game; league: League; team: string; go: (r: Route) => void }) {
  const rot = league.rotations[team];
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const totals = seasonTotals(game.data!.season).reg;
  const edits = game.data!.edits;
  const move = (i: number, d: number) => {
    const order = [...rot.order];
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    game.setRotation(team, { order, manual: true });
  };
  const isMine = game.data!.settings.myTeam === team;
  return (
    <div class="page">
      <div class="card">
        <div class="row-between">
          <h2>{team}</h2>
          {!isMine && <button class="btn small" onClick={() => game.setSettings({ myTeam: team })}>設為我的球隊</button>}
        </div>
        <p class="muted small">排序即上場順位：前 5 人先發。目標分鐘依順位分配（{MINUTES_TEMPLATE.slice(0, 11).join('、')}）。{rot.manual ? '目前為手動輪替。' : '目前為自動輪替（依位置與 overall）。'}</p>
        {rot.manual && <button class="btn small" onClick={() => game.setRotation(team, undefined)}>恢復自動輪替</button>}
      </div>
      <div class="card flush">
        {rot.order.map((id, i) => {
          const p = byId.get(id)!;
          const pg = perGame(totals.get(id));
          return (
            <div class={`roster-row ${i === 5 ? 'bench-start' : ''}`}>
              <span class="muted small slot">{i < 5 ? '先發' : `${i + 1}`}</span>
              <button class="roster-main" onClick={() => go({ tab: 'player', id })}>
                <span class="ellip">{p.name}{edits[id] && <span class="edited-dot" title="已修改">●</span>}</span>
                <span class="muted small">{p.position} · {p.age}歲 · {pg.gp ? `${fmt1(pg.pts)}分 ${fmt1(pg.reb)}板 ${fmt1(pg.ast)}助` : '尚無數據'}</span>
              </button>
              <span class={ovrClass(p.overall)}>{p.overall}</span>
              <span class="updown">
                <button aria-label="上移" onClick={() => move(i, -1)} disabled={i === 0}>▲</button>
                <button aria-label="下移" onClick={() => move(i, 1)} disabled={i === rot.order.length - 1}>▼</button>
              </span>
            </div>
          );
        })}
      </div>
      {!rot.manual && <p class="muted small">自動輪替預覽：{autoRotation(league.players.filter((p) => p.team === team)).order.slice(0, 5).map((id) => byId.get(id)!.name).join('、')}</p>}
    </div>
  );
}
