import { useState } from 'preact/hooks';
import {
  capSpace, MINUTES_TEMPLATE, payroll, pickLabel, rosterOf, standings, teamMode, MODE_LABEL, type League, type SeasonState,
} from '../engine';
import { fmt1, money, perGame, seasonTotals, type Route } from './common';
import { Avatar, Ovr, Section, Seg, TeamBadge, teamStyle } from './kit';
import type { Game } from './state';

export function TeamsList({ league, season, my, go }: { league: League; season: SeasonState | null; my: string; go: (r: Route) => void }) {
  const st = season ? standings(league, season) : null;
  const rec = (t: string) => [...(st?.E ?? []), ...(st?.W ?? [])].find((r) => r.team === t);
  const teams = [...league.teams].sort((a, b) => (a.name === my ? -1 : b.name === my ? 1 : (rec(b.name)?.w ?? 0) - (rec(a.name)?.w ?? 0)));
  return (
    <div class="card flush">
      {teams.map((t) => {
        const roster = league.players.filter((p) => p.team === t.name);
        const top = [...roster].sort((a, b) => b.overall - a.overall).slice(0, 8);
        const avg = top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
        const r = rec(t.name);
        return (
          <button class={`list-row ${t.name === my ? 'mine' : ''}`} onClick={() => go({ tab: 'team', team: t.name })}>
            <TeamBadge team={t.name} size={30} />
            <span class="grow"><div class="ellip strong">{t.name}</div><div class="muted tiny">{t.conf === 'E' ? '東區' : '西區'}・前 8 人平均 {avg.toFixed(1)}</div></span>
            <span class="num strong">{r ? `${r.w}-${r.l}` : ''}</span>
          </button>
        );
      })}
    </div>
  );
}

export function TeamView({ game, league, team, go }: { game: Game; league: League; team: string; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const isMine = d.settings.myTeam === team;
  const [tab, setTab] = useState<'rot' | 'money' | 'tac' | 'picks'>('rot');
  const roster = league.players.filter((p) => p.team === team);
  const top = [...roster].sort((a, b) => b.overall - a.overall).slice(0, 8);
  const avg = top.reduce((s, p) => s + p.overall, 0) / Math.max(1, top.length);
  const pay = payroll(rosterOf(w, team), w.contracts);
  const mode = teamMode(w, team);
  return (
    <div class="page">
      <section class="card hero" style={teamStyle(team)}>
        <div class="row">
          <TeamBadge team={team} size={50} />
          <div class="grow"><h2 class="ellip">{team}</h2><div class="tiny strong" style={{ opacity: 0.85 }}>{MODE_LABEL[mode]}・{roster.length} 人</div></div>
          <Ovr v={Math.round(avg)} big label="球隊" />
        </div>
        <div class="kpis">
          <div class="kpi"><div class="v">{money(pay)}</div><div class="k">薪資總額</div></div>
          <div class="kpi"><div class="v" style={{ color: pay > w.rules.tax ? 'var(--bad)' : pay > w.rules.cap ? 'var(--warn)' : 'var(--good)' }}>{money(capSpace(w, team))}</div><div class="k">薪資空間</div></div>
          <div class="kpi"><div class="v">{money(w.rules.tax)}</div><div class="k">奢侈稅線</div></div>
        </div>
        <div class="row-gap" style={{ marginTop: 12 }}>
          {!isMine && <button class="btn small blue" onClick={() => go({ tab: 'trade', team })}>提出交易</button>}
          {!isMine && <button class="btn small" onClick={() => game.setSettings({ myTeam: team })}>改控制這隊</button>}
        </div>
      </section>
      <Seg value={tab} onChange={setTab} options={[['rot', '陣容輪替'], ['money', '合約'], ['tac', '戰術'], ['picks', '選秀權']]} />
      {tab === 'rot' && <RotationView game={game} league={league} team={team} go={go} />}
      {tab === 'money' && <ContractsView game={game} league={league} team={team} go={go} />}
      {tab === 'tac' && <TacticsView game={game} team={team} editable={isMine} />}
      {tab === 'picks' && (
        <Section title="持有的選秀權">
          {Object.entries(w.picks).filter(([, o]) => o === team).sort().map(([k]) => <div class="inbox-item"><span class="ic">🎟️</span><span class="small grow">{pickLabel(k)}</span></div>)}
        </Section>
      )}
    </div>
  );
}

function RotationView({ game, league, team, go }: { game: Game; league: League; team: string; go: (r: Route) => void }) {
  const d = game.data!;
  const rot = league.rotations[team];
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const totals = seasonTotals(d.season).reg;
  const injured = d.season?.injured ?? {};
  const move = (i: number, dd: number) => {
    const order = [...rot.order];
    const j = i + dd;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    game.setRotation(team, { order, manual: true });
  };
  return (
    <>
      <div class="row-between">
        <span class="muted small">前 5 人先發；目標分鐘 {MINUTES_TEMPLATE.slice(0, 10).join('/')}</span>
        {rot.manual ? <button class="btn small" onClick={() => game.setRotation(team, undefined)}>自動輪替</button> : <span class="tag good">自動</span>}
      </div>
      <div class="card flush">
        {rot.order.map((id, i) => {
          const p = byId.get(id);
          if (!p) return null;
          const pg = perGame(totals.get(id));
          const m = d.world.morale[id] ?? 60;
          return (
            <div class={`roster-row ${i === 5 ? 'bench-start' : ''}`}>
              <span class="slot">{i < 5 ? '先發' : i + 1}</span>
              <Avatar name={p.name} team={p.team} size={36} />
              <button class="roster-main" onClick={() => go({ tab: 'player', id })}>
                <span class="ellip">{p.name}{d.edits[id] && <span class="edited-dot">●</span>}</span>
                <span class="muted tiny">
                  {p.position}・{p.age}歲・{pg.gp ? `${fmt1(pg.pts)}分 ${fmt1(pg.reb)}板 ${fmt1(pg.ast)}助` : '尚無數據'}
                  {injured[id] && <span class="tag bad" style={{ marginLeft: 4 }}>傷 {injured[id].games}</span>}
                  {m < 35 && <span class="tag warn" style={{ marginLeft: 4 }}>不滿</span>}
                </span>
              </button>
              <Ovr v={p.overall} />
              <span class="updown">
                <button aria-label="上移" onClick={() => move(i, -1)} disabled={i === 0}>▲</button>
                <button aria-label="下移" onClick={() => move(i, 1)} disabled={i === rot.order.length - 1}>▼</button>
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}

function ContractsView({ game, league, team, go }: { game: Game; league: League; team: string; go: (r: Route) => void }) {
  const w = game.data!.world;
  const roster = [...league.players.filter((p) => p.team === team)].sort((a, b) => (w.contracts[b.id]?.salary ?? 0) - (w.contracts[a.id]?.salary ?? 0));
  return (
    <div class="card flush">
      {roster.map((p) => {
        const c = w.contracts[p.id];
        return (
          <button class="list-row" onClick={() => go({ tab: 'player', id: p.id })}>
            <Avatar name={p.name} team={team} size={32} />
            <span class="grow"><div class="ellip strong">{p.name}</div><div class="muted tiny">{p.position}・{p.age} 歲{c?.rookie ? '・新秀合約' : ''}{c?.option ? `・${c.option === 'player' ? '球員' : '球隊'}選項` : ''}</div></span>
            <span class="ta-r"><div class="strong num">{c ? money(c.salary) : '–'}</div><div class={`tiny ${c?.years === 1 ? 'warn' : 'muted'}`}>剩 {c?.years ?? 0} 年</div></span>
          </button>
        );
      })}
    </div>
  );
}

function TacticsView({ game, team, editable }: { game: Game; team: string; editable: boolean }) {
  const w = game.data!.world;
  const t = w.tactics[team] ?? { pace: 0, three: 0, defense: 0 };
  const rows: Array<[keyof typeof t, string, string[]]> = [
    ['pace', '節奏', ['很慢', '慢', '標準', '快', '很快']],
    ['three', '三分比例', ['很少', '少', '標準', '多', '很多']],
    ['defense', '防守積極度', ['保守', '偏保守', '標準', '積極', '壓迫']],
  ];
  return (
    <Section title={editable ? '球隊戰術' : '球隊戰術（只能看）'}>
      {rows.map(([k, label, names]) => (
        <div class="num-row">
          <div class="row-between"><span class="strong">{label}</span><span class="tag blue">{names[t[k] + 2]}</span></div>
          <input type="range" min={-2} max={2} step={1} value={t[k]} disabled={!editable}
            onChange={(e) => game.mutateWorld((ww) => { ww.tactics[team] = { ...t, [k]: Number((e.target as HTMLInputElement).value) }; })} />
        </div>
      ))}
      <p class="muted small">節奏影響回合數；三分比例會疊加在球員的出手傾向上；防守積極度提高抄截與壓迫，但也更容易犯規。</p>
    </Section>
  );
}
