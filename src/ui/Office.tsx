import { useState } from 'preact/hooks';
import {
  autoFillMyRoster, beginNextYear, campProblems, capSpace, decidePending, endSeason, faAdvanceDay, finishFreeAgency,
  lastScheduledDay, payroll, rosterOf, standings, startFreeAgency, TRAINING_FOCUS, type GameResult, type League, type SeasonState,
} from '../engine';
import { money, type Route } from './common';
import { Avatar, Ovr, Section, TeamBadge, teamStyle } from './kit';
import { ROUND_LABEL } from './labels';
import type { Game } from './state';

const STEPS = ['例行賽', '季後賽', '選秀', '續約', '自由市場', '訓練營'];

export function Office({ game, league, season, go }: { game: Game; league: League; season: SeasonState; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const st = standings(league, season);
  const myRow = [...st.E, ...st.W].find((r) => r.team === my);
  const last = lastScheduledDay(season);
  const busy = !!game.busy;
  const roster = league.players.filter((p) => p.team === my);
  const pay = payroll(rosterOf(w, my), w.contracts);
  const avgMorale = Math.round(roster.reduce((s, p) => s + (w.morale[p.id] ?? 60), 0) / Math.max(1, roster.length));
  const stepIdx = w.phase === 'regular' ? (season.phase === 'regular' ? 0 : season.phase === 'done' ? 1.5 : 1) : { draft: 2, resign: 3, freeagency: 4, camp: 5 }[w.phase];
  const phaseText = w.phase === 'regular'
    ? (season.phase === 'regular' ? `例行賽 第 ${season.day}/${last} 天` : season.phase === 'playin' ? '附加賽' : season.phase === 'playoffs' ? '季後賽' : '賽季結束')
    : { draft: '休賽期・選秀', resign: '休賽期・續約', freeagency: '休賽期・自由市場', camp: '休賽期・訓練營' }[w.phase];

  return (
    <div class="page">
      <section class="card hero" style={teamStyle(my)}>
        <div class="row">
          <TeamBadge team={my} size={54} />
          <div class="grow">
            <div class="tiny strong" style={{ opacity: 0.8, letterSpacing: '0.1em' }}>第 {w.year} 季・{phaseText}</div>
            <h1 class="ellip">{my}</h1>
          </div>
          {myRow && <div class="ta-r"><div class="rec">{myRow.w}-{myRow.l}</div><div class="tiny strong">{myRow.conf === 'E' ? '東區' : '西區'}第 {myRow.rank}</div></div>}
        </div>
        <div class="kpis">
          <div class="kpi"><div class="v">{money(pay)}</div><div class="k">薪資（上限 {w.rules.cap}M）</div></div>
          <div class="kpi"><div class="v" style={{ color: avgMorale >= 60 ? 'var(--good)' : avgMorale >= 40 ? 'var(--warn)' : 'var(--bad)' }}>{avgMorale}</div><div class="k">球隊士氣</div></div>
          <div class="kpi"><div class="v">{season.phase === 'regular' && w.phase === 'regular' ? Math.max(0, (season.deadlineDay ?? 0) - season.day) : '–'}</div><div class="k">距交易截止（天）</div></div>
        </div>
      </section>

      <div class="stepper">{STEPS.map((_, i) => <span class={`s ${i < stepIdx ? 'done' : Math.floor(stepIdx) === i ? 'cur' : ''}`} />)}</div>

      <PhaseCard game={game} league={league} season={season} go={go} busy={busy} />

      <Inbox game={game} league={league} season={season} go={go} />

      <Section title="核心球員" right={<button class="link small" onClick={() => go({ tab: 'roster' })}>完整陣容 ›</button>}>
        <div class="hscroll">
          {[...roster].sort((a, b) => b.overall - a.overall).slice(0, 6).map((p) => (
            <button class="pcard" onClick={() => go({ tab: 'player', id: p.id })}>
              <Avatar name={p.name} team={p.team} size={52} />
              <div class="nm ellip">{p.name}</div>
              <div class="row-gap"><span class="tag">{p.position}</span><Ovr v={p.overall} unknown={false} /></div>
            </button>
          ))}
        </div>
      </Section>

      {season.playIn.length > 0 && w.phase === 'regular' && <PlayIn season={season} />}
      {season.series.length > 0 && w.phase === 'regular' && <Bracket season={season} my={my} />}
      <Recent season={season} my={my} />
      <News game={game} season={season} go={go} />
    </div>
  );
}

function PhaseCard({ game, league, season, go, busy }: { game: Game; league: League; season: SeasonState; go: (r: Route) => void; busy: boolean }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const [years, setYears] = useState<Record<string, number>>({});

  if (w.phase === 'regular') {
    if (busy) return <Section title="模擬中" class="glow"><p class="strong">已完成 {game.busy!.games} 場…</p><div class="meter"><i style={{ width: '100%', background: 'linear-gradient(90deg,var(--accent),var(--accent2))' }} /></div></Section>;
    if (season.phase !== 'done') {
      return (
        <Section title="模擬" class="glow">
          <div class="grid2">
            <button class="btn" onClick={() => game.simulate({ kind: 'days', n: 1 })}>一天</button>
            <button class="btn" onClick={() => game.simulate({ kind: 'days', n: 7 })}>一週</button>
            {season.phase === 'regular' && season.day < (season.deadlineDay ?? 0) && <button class="btn" onClick={() => game.simulate({ kind: 'deadline' })}>到交易截止日</button>}
            {season.phase === 'regular' && <button class="btn" onClick={() => game.simulate({ kind: 'endRegular' })}>到例行賽結束</button>}
            <button class="btn primary" style={{ gridColumn: '1 / -1' }} onClick={() => game.simulate({ kind: 'endPlayoffs' })}>到賽季結束</button>
          </div>
        </Section>
      );
    }
    return (
      <Section title="賽季結束" class="glow">
        <p class="strong" style={{ fontSize: 18 }}>🏆 {season.champion} 奪得第 {w.year} 季總冠軍</p>
        <p class="muted small">進入休賽期後會頒發獎項、球員成長或退化、部分老將退休，然後進行樂透抽籤。</p>
        <button class="btn primary block" onClick={() => game.mutateWorld((ww) => { endSeason(ww, league, season, d.settings); return '休賽期開始：獎項已頒發、樂透已抽出'; })}>進入休賽期</button>
      </Section>
    );
  }
  if (w.phase === 'draft') {
    const mine = w.draft?.order.filter((s) => s.team === my).map((s) => `#${s.pick}`) ?? [];
    return (
      <Section title="選秀大會" class="glow">
        <p>樂透已抽出。你的順位：<b>{mine.length ? mine.join('、') : '本屆沒有選秀權'}</b></p>
        <button class="btn primary block" onClick={() => go({ tab: 'draft' })}>前往選秀大會</button>
      </Section>
    );
  }
  if (w.phase === 'resign') {
    return (
      <Section title="續約與球隊選項" class="glow">
        {w.pending.length === 0 && <p class="muted">沒有待決定的合約。</p>}
        {w.pending.map((x) => {
          const p = w.players.find((q) => q.id === x.id)!;
          const y = years[x.id] ?? x.years;
          return (
            <div class="roster-row" style={{ padding: '10px 0' }}>
              <Avatar name={p.name} team={p.team} size={38} />
              <button class="roster-main" onClick={() => go({ tab: 'player', id: p.id })}>
                <span class="ellip">{p.name}</span>
                <span class="muted small">{p.position}・{p.age} 歲・{x.kind === 'teamOption' ? `球隊選項 ${money(x.ask)}` : x.willing ? `要求 ${money(x.ask)}/年` : '不想續約'}</span>
              </button>
              <Ovr v={p.overall} />
              <div class="stack" style={{ gap: 4 }}>
                {x.kind === 'expiring' && x.willing && (
                  <select value={y} style={{ minHeight: 32, padding: '2px 6px', width: 70 }} onChange={(e) => setYears({ ...years, [x.id]: Number((e.target as HTMLSelectElement).value) })}>
                    {[1, 2, 3, 4, 5].map((n) => <option value={n}>{n} 年</option>)}
                  </select>
                )}
                <div class="row-gap">
                  {(x.kind === 'teamOption' || x.willing) && <button class="btn small primary" onClick={() => game.mutateWorld((ww) => { decidePending(ww, x.id, true, y); return `已和 ${p.name} 完成${x.kind === 'teamOption' ? '選項' : '續約'}`; })}>{x.kind === 'teamOption' ? '執行' : '續約'}</button>}
                  <button class="btn small" onClick={() => game.mutateWorld((ww) => { decidePending(ww, x.id, false); return `${p.name} 成為自由球員`; })}>放走</button>
                </div>
              </div>
            </div>
          );
        })}
        <button class="btn primary block" style={{ marginTop: 10 }} onClick={() => game.mutateWorld((ww) => { startFreeAgency(ww); return '自由市場開始'; })}>進入自由市場{w.pending.length ? '（其餘放走）' : ''}</button>
      </Section>
    );
  }
  if (w.phase === 'freeagency') {
    return (
      <Section title={`自由市場 第 ${w.fa?.day ?? 0}/${w.fa?.maxDays ?? 8} 天`} class="glow">
        <p class="muted small">薪資空間 {money(capSpace(w, my))}・中產特例 {w.fa?.mleUsed[my] ? '已用' : money(w.rules.mle)}。每前進一天，AI 球隊會出價，球員會決定接受哪一份。</p>
        <div class="grid2">
          <button class="btn blue" onClick={() => go({ tab: 'freeagents' })}>查看自由球員</button>
          <button class="btn" onClick={() => game.mutateWorld((ww) => { faAdvanceDay(ww, d.settings); return `自由市場第 ${ww.fa?.day} 天`; })}>前進一天</button>
          <button class="btn primary" style={{ gridColumn: '1 / -1' }} onClick={() => game.mutateWorld((ww) => { finishFreeAgency(ww, d.settings); return '自由市場結束，進入訓練營'; })}>結束自由市場</button>
        </div>
      </Section>
    );
  }
  // 訓練營
  const problems = campProblems(w, d.settings);
  const mine = rosterOf(w, my);
  return (
    <Section title="訓練營" class="glow">
      <p class="muted small">在球員頁設定訓練重點（目前 {mine.filter((p) => w.training[p.id]).length}/{mine.length} 人已設定），下個休賽期依此成長。</p>
      <div class="chips" style={{ marginBottom: 8 }}>{Object.entries(TRAINING_FOCUS).map(([k, v]) => <span class="tag">{v.label} {mine.filter((p) => w.training[p.id] === k).length}</span>)}</div>
      {problems.map((x) => <p class="warn small">{x}</p>)}
      <div class="grid2">
        <button class="btn" onClick={() => go({ tab: 'roster' })}>整理陣容</button>
        <button class="btn" onClick={() => game.mutateWorld((ww) => { const before = rosterOf(ww, my).length; autoFillMyRoster(ww, d.settings); const added = rosterOf(ww, my).length - before; return added ? `已用最低薪資簽下 ${added} 人` : '自由市場沒有可簽的球員'; })}>自動補滿</button>
        <button class="btn primary" style={{ gridColumn: '1 / -1' }} disabled={problems.length > 0} onClick={async () => {
          const ww = structuredClone(w);
          beginNextYear(ww, d.base.teams);
          await game.newSeasonAfterCamp(ww);
          game.setToast(`第 ${ww.year} 季開始！`);
        }}>開始第 {w.year + 1} 季</button>
      </div>
    </Section>
  );
}

function Inbox({ game, league, season, go }: { game: Game; league: League; season: SeasonState; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const roster = league.players.filter((p) => p.team === my);
  const items: Array<{ ic: string; text: string; to?: Route }> = [];
  const inj = roster.filter((p) => season.injured?.[p.id]);
  if (inj.length) items.push({ ic: '🩹', text: `傷兵：${inj.map((p) => `${p.name}（${season.injured![p.id].games} 場）`).join('、')}`, to: { tab: 'roster' } });
  const unhappy = roster.filter((p) => (w.morale[p.id] ?? 60) < 30);
  if (unhappy.length) items.push({ ic: '😠', text: `${unhappy.map((p) => p.name).join('、')} 士氣低落，可能要求交易`, to: { tab: 'player', id: unhappy[0].id } });
  const expiring = roster.filter((p) => w.contracts[p.id]?.years === 1);
  if (expiring.length && w.phase === 'regular') items.push({ ic: '📝', text: `${expiring.length} 位球員合約今年到期`, to: { tab: 'roster' } });
  if (w.phase === 'regular' && w.scouting.points >= 30) items.push({ ic: '🔭', text: `還有 ${w.scouting.points} 點球探資源，本屆選秀班 ${w.draftClass.length} 人`, to: { tab: 'draft' } });
  if (w.phase === 'regular' && season.phase === 'regular' && season.day < (season.deadlineDay ?? 0) && (season.deadlineDay ?? 0) - season.day <= 14) items.push({ ic: '⏰', text: `交易截止日剩 ${(season.deadlineDay ?? 0) - season.day} 天`, to: { tab: 'market' } });
  const last = w.history[w.history.length - 1];
  if (last && w.phase !== 'regular') {
    const n = (id?: string) => (id ? w.players.find((p) => p.id === id)?.name ?? w.retired.find((p) => p.id === id)?.name ?? '' : '–');
    items.push({ ic: '🏅', text: `第 ${last.year} 季 MVP：${n(last.awards.mvp)}・新人王：${n(last.awards.roy)}`, to: { tab: 'history' } });
  }
  if (!items.length) return null;
  return (
    <Section title="待辦與通知">
      {items.map((x) => (
        <button class="inbox-item" onClick={() => x.to && go(x.to)}>
          <span class="ic">{x.ic}</span><span class="grow small">{x.text}</span><span class="muted">›</span>
        </button>
      ))}
    </Section>
  );
}

function Score({ g, my }: { g: GameResult; my: string }) {
  const hw = g.hs > g.as;
  return (
    <div class={`score ${g.home === my || g.away === my ? 'mine' : ''}`}>
      <span class={hw ? 'lose' : 'win'}>{g.away}</span>
      <span class="pts">{g.as}</span>
      <span class="at">{g.ot ? `${g.ot > 1 ? g.ot : ''}OT` : '@'}</span>
      <span class="pts">{g.hs}</span>
      <span class={hw ? 'win' : 'lose'}>{g.home}</span>
    </div>
  );
}

function Recent({ season, my }: { season: SeasonState; my: string }) {
  const mine = season.results.filter((g) => g.home === my || g.away === my).slice(-5).reverse();
  if (!mine.length) return null;
  return <Section title="最近比賽">{mine.map((g) => <Score g={g} my={my} />)}</Section>;
}

function News({ game, season, go }: { game: Game; season: SeasonState; go: (r: Route) => void }) {
  const w = game.data!.world;
  const items = [...(season.transactions ?? []).map((t) => ({ text: t.text, when: `第 ${t.day} 天` })), ...w.log.filter((l) => l.year === w.year || l.year === w.year - 1).map((l) => ({ text: l.text, when: `第 ${l.year} 季` }))].slice(-6).reverse();
  if (!items.length) return null;
  return (
    <Section title="聯盟動態" right={<button class="link small" onClick={() => go({ tab: 'news' })}>全部 ›</button>}>
      {items.map((x) => <div class="inbox-item"><span class="ic">📰</span><span class="grow small">{x.text}</span><span class="muted tiny">{x.when}</span></div>)}
    </Section>
  );
}

function PlayIn({ season }: { season: SeasonState }) {
  return (
    <Section title="附加賽">
      {season.playIn.map((p) => (
        <div class="score">
          <span class={p.winner === p.away ? 'win' : 'lose'}>({p.awaySeed}) {p.away}</span>
          <span class="tag">{p.conf === 'E' ? '東' : '西'}</span>
          <span class="at">@</span>
          <span class="tag">{p.winner ? '' : '未賽'}</span>
          <span class={p.winner === p.home ? 'win' : 'lose'}>({p.homeSeed}) {p.home}</span>
        </div>
      ))}
    </Section>
  );
}

export function Bracket({ season, my }: { season: SeasonState; my: string }) {
  return (
    <Section title="季後賽">
      {[4, 3, 2, 1].map((round) => {
        const list = season.series.filter((s) => s.round === round);
        if (!list.length) return null;
        return (
          <div class="round">
            <div class="tag blue" style={{ marginBottom: 4 }}>{ROUND_LABEL[round]}</div>
            {list.map((s) => (
              <div class={`series ${s.high === my || s.low === my ? 'mine' : ''}`}>
                <span class={s.winner === s.high ? 'win' : s.winner ? 'lose' : ''}>({s.highSeed}) {s.high}</span>
                <span class="pts">{s.winsHigh}–{s.winsLow}</span>
                <span class={s.winner === s.low ? 'win' : s.winner ? 'lose' : ''}>({s.lowSeed}) {s.low}</span>
              </div>
            ))}
          </div>
        );
      })}
    </Section>
  );
}
