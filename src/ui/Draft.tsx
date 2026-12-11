import { useMemo, useState } from 'preact/hooks';
import {
  autoDraft, availableProspects, draftOnClock, finishDraft, makePick, MAX_WORKOUTS, mockDraft, poolRemaining, SCOUT_COST,
  scoutReport, type Prospect, type ScoutReport, type World,
} from '../engine';
import type { Route } from './common';
import { Avatar, gradeClass, Ovr, RatingBar, Section, Seg, TeamBadge } from './kit';
import type { Game } from './state';

const reportCache = new Map<string, ScoutReport>();
export function reportOf(w: World, p: Prospect): ScoutReport {
  const e = w.scouting.effort[p.id];
  const key = `${p.id}|${e?.watch ?? 0}|${e?.workout ?? 0}|${e?.interview ? 1 : 0}`;
  let r = reportCache.get(key);
  if (!r) { r = scoutReport(p, e); reportCache.set(key, r); }
  return r;
}

const boardScore = (r: ScoutReport) => 0.6 * r.estPotential + 0.4 * r.estOverall + (r.boom - r.bust) * 6;

export function DraftTab({ game, go }: { game: Game; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const [pos, setPos] = useState<string>('ALL');
  const [view, setView] = useState<'board' | 'mock' | 'order'>('board');
  const avail = w.draft ? availableProspects(w) : w.draftClass;
  const rows = useMemo(() => avail.map((p) => ({ p, r: reportOf(w, p) })).sort((a, b) => boardScore(b.r) - boardScore(a.r)), [w, avail.length]);
  const slot = draftOnClock(w);
  const myTurn = slot?.team === my;
  const myPicks = w.draft?.order.filter((s) => s.team === my && !w.draft!.made.some((m) => m.pick === s.pick)) ?? [];

  return (
    <div class="page">
      {!w.draft && (
        <section class="card hero" style={{ '--team-grad': 'linear-gradient(135deg,#2a1a5a,#0f3a6a)' } as Record<string, string>}>
          <div class="tiny strong" style={{ letterSpacing: '0.1em', opacity: 0.8 }}>第 {w.year} 屆選秀班</div>
          <h1>球探部門</h1>
          <div class="kpis">
            <div class="kpi"><div class="v">{w.scouting.points}</div><div class="k">剩餘球探點數</div></div>
            <div class="kpi"><div class="v">{w.scouting.workoutsUsed}/{MAX_WORKOUTS}</div><div class="k">試訓名額</div></div>
            <div class="kpi"><div class="v">{Math.max(0, poolRemaining(w.year))}</div><div class="k">新秀池剩餘</div></div>
          </div>
          <p class="small" style={{ marginTop: 10, opacity: 0.85 }}>看比賽 {SCOUT_COST.watch} 點、試訓 {SCOUT_COST.workout} 點、面談 {SCOUT_COST.interview} 點。投入越多，報告越準；真實潛力不會直接顯示。選秀大會在季後賽結束後舉行。</p>
        </section>
      )}

      {w.draft && <DraftRoom game={game} go={go} />}

      <Seg value={view} onChange={setView} options={[['board', '球探大板'], ['mock', '模擬選秀'], ...(w.draft ? [['order', '選秀順位'] as ['order', string]] : [])]} />

      {view === 'board' && (
        <>
          <div class="chips">{['ALL', 'PG', 'SG', 'SF', 'PF', 'C'].map((x) => <button class={`chip ${pos === x ? 'on' : ''}`} onClick={() => setPos(x)}>{x === 'ALL' ? '全部' : x}</button>)}</div>
          <div class="card flush">
            {rows.filter((x) => pos === 'ALL' || x.p.position === pos).slice(0, 60).map(({ p, r }, i) => (
              <div class="list-row">
                <span class="rank">{i + 1}</span>
                <button class="row grow" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => go({ tab: 'prospect', id: p.id })}>
                  <Avatar name={p.name} team="" size={36} />
                  <span class="grow">
                    <div class="ellip strong">{p.name}</div>
                    <div class="muted tiny">{p.position}・{p.age}歲・{p.height_cm}cm・{p.archetype}</div>
                    <div class="tiny"><span class="tag good">爆 {(r.boom * 100).toFixed(0)}%</span> <span class="tag bad">水 {(r.bust * 100).toFixed(0)}%</span> <span class="tag">信心 {r.confidence}</span></div>
                  </span>
                </button>
                <span class="ta-r">
                  <div class="strong num">{r.floor}–{r.ceiling}</div>
                  <div class="muted tiny">地板–天花板</div>
                </span>
                {myTurn && <button class="btn small primary" onClick={() => game.mutateWorld((ww) => { makePick(ww, p.id); return `你選了 ${p.name}`; })}>選</button>}
              </div>
            ))}
          </div>
        </>
      )}

      {view === 'mock' && <MockDraft game={game} go={go} />}

      {view === 'order' && w.draft && (
        <div class="card flush">
          {w.draft.order.map((s) => {
            const made = w.draft!.made.find((m) => m.pick === s.pick);
            const pl = made ? w.players.find((x) => x.id === made.playerId) : undefined;
            return (
              <div class={`list-row ${s.team === my ? 'mine' : ''}`}>
                <span class={`pick-pill ${s.team === my ? 'mine' : ''}`}>{s.pick}</span>
                <TeamBadge team={s.team} size={24} />
                <span class="grow"><div class="ellip small strong">{s.team}</div>{s.orig !== s.team && <div class="muted tiny">來自 {s.orig}</div>}</span>
                <span class="small ellip" style={{ maxWidth: 130 }}>{pl ? pl.name : slot?.pick === s.pick ? '選擇中…' : ''}</span>
              </div>
            );
          })}
        </div>
      )}
      {myPicks.length > 0 && !myTurn && <p class="muted small">你接下來的順位：{myPicks.map((s) => `#${s.pick}`).join('、')}</p>}
    </div>
  );
}

function DraftRoom({ game, go }: { game: Game; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const slot = draftOnClock(w);
  const recent = [...(w.draft?.made ?? [])].slice(-5).reverse();
  return (
    <>
      {w.draft && w.draft.made.length === 0 && (
        <Section title="樂透抽籤結果">
          {w.draft.lottery.slice(0, 14).map((l) => (
            <div class={`list-row ${l.team === my ? 'mine' : ''}`} style={{ padding: '7px 0' }}>
              <span class={`pick-pill ${l.after <= 4 ? 'mine' : ''}`}>{l.after}</span>
              <TeamBadge team={l.team} size={22} />
              <span class="grow small ellip">{l.team}</span>
              <span class="tiny muted">原第 {l.before}・頭籤 {l.odds.toFixed(1)}%</span>
              {l.after < l.before && <span class="tag good">↑{l.before - l.after}</span>}
              {l.after > l.before && <span class="tag bad">↓{l.after - l.before}</span>}
            </div>
          ))}
        </Section>
      )}
      <div class="clock">
        {slot ? (
          <>
            <div class="tiny strong" style={{ letterSpacing: '0.1em' }}>正在選秀 ON THE CLOCK</div>
            <div class="row" style={{ marginTop: 6 }}>
              <span class="pick-pill mine" style={{ height: 40, minWidth: 48, fontSize: 18 }}>#{slot.pick}</span>
              <TeamBadge team={slot.team} size={36} />
              <div class="grow"><div class="strong ellip">{slot.team}</div><div class="tiny muted">第 {slot.round} 輪{slot.orig !== slot.team ? `・來自 ${slot.orig}` : ''}</div></div>
            </div>
            {slot.team === my
              ? <p class="strong" style={{ color: 'var(--accent2)' }}>輪到你了！在下方大板按「選」。</p>
              : <div class="grid2" style={{ marginTop: 10 }}>
                  <button class="btn primary" onClick={() => game.mutateWorld((ww) => { autoDraft(ww, my, true); return '已模擬到你的順位'; })}>模擬到我的順位</button>
                  <button class="btn" onClick={() => game.mutateWorld((ww) => { autoDraft(ww, my, true); finishDraft(ww, d.settings); return '選秀結束'; })}>全部自動完成</button>
                </div>}
          </>
        ) : (
          <>
            <p class="strong">選秀結束！</p>
            <button class="btn primary block" onClick={() => game.mutateWorld((ww) => { finishDraft(ww, d.settings); return '進入續約階段'; })}>進入續約階段</button>
          </>
        )}
      </div>
      {recent.length > 0 && (
        <Section title="最新選秀">
          {recent.map((m) => {
            const p = w.players.find((x) => x.id === m.playerId);
            return p ? <button class="list-row" style={{ padding: '8px 0' }} onClick={() => go({ tab: 'player', id: p.id })}><span class="pick-pill">{m.pick}</span><TeamBadge team={m.team} size={22} /><span class="grow ellip small strong">{p.name}</span><span class="tag">{p.position}</span></button> : null;
          })}
        </Section>
      )}
    </>
  );
}

function MockDraft({ game, go }: { game: Game; go: (r: Route) => void }) {
  const w = game.data!.world;
  const my = game.data!.settings.myTeam;
  const list = useMemo(() => {
    if (w.draft) return mockDraft(w);
    // 賽季中：以聯盟共識排序，依目前戰績推估順位（不含樂透）
    const tmp = structuredClone(w);
    const teams = [...new Set(w.players.filter((p) => p.team).map((p) => p.team))];
    const strength = (t: string) => w.players.filter((p) => p.team === t).sort((a, b) => b.overall - a.overall).slice(0, 8).reduce((s, p) => s + p.overall, 0);
    const order = teams.sort((a, b) => strength(a) - strength(b));
    tmp.draft = { year: w.year, order: order.map((t, i) => ({ pick: i + 1, round: 1 as const, team: w.picks[`${w.year}-1-${t}`] ?? t, orig: t })), lottery: [], made: [] };
    return mockDraft(tmp);
  }, [w]);
  return (
    <div class="card flush">
      <p class="pad muted small" style={{ paddingBottom: 0 }}>依各隊需求與聯盟共識預測首輪（{w.draft ? '實際順位' : '以目前陣容強弱推估順位'}）。</p>
      {list.map((x) => (
        <button class={`list-row ${x.team === my ? 'mine' : ''}`} onClick={() => go({ tab: 'prospect', id: x.prospect.id })}>
          <span class={`pick-pill ${x.team === my ? 'mine' : ''}`}>{x.pick}</span>
          <TeamBadge team={x.team} size={24} />
          <span class="grow"><div class="ellip strong small">{x.prospect.name}</div><div class="muted tiny">{x.prospect.position}・{x.prospect.age}歲・{x.prospect.archetype}</div></span>
        </button>
      ))}
    </div>
  );
}

export function ProspectView({ game, id, go }: { game: Game; id: string; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const p = w.draftClass.find((x) => x.id === id);
  if (!p) return <div class="page"><div class="card">找不到這位新秀（可能已經被選走）。<button class="link" onClick={() => go({ tab: 'player', id })}>查看球員頁</button></div></div>;
  const r = reportOf(w, p);
  const e = w.scouting.effort[id] ?? { watch: 0, workout: 0, interview: false };
  const slot = draftOnClock(w);
  const taken = w.draft?.made.some((m) => m.playerId === id);
  const canPick = slot?.team === d.settings.myTeam && !taken;
  const spend = (kind: 'watch' | 'workout' | 'interview') => game.mutateWorld((ww) => {
    const cost = SCOUT_COST[kind];
    if (ww.scouting.points < cost) throw new Error('球探點數不足');
    if (kind === 'workout' && ww.scouting.workoutsUsed >= MAX_WORKOUTS) throw new Error('試訓名額已用完');
    const cur = (ww.scouting.effort[id] ??= { watch: 0, workout: 0, interview: false });
    if (kind === 'interview') { if (cur.interview) throw new Error('已經面談過了'); cur.interview = true; }
    else cur[kind] += 1;
    if (kind === 'workout') ww.scouting.workoutsUsed += 1;
    ww.scouting.points -= cost;
    return '球探報告已更新';
  });
  const scoutingOpen = !w.draft || !taken;
  return (
    <div class="page">
      <section class="card player-hero" style={{ '--team-grad': 'linear-gradient(135deg,#2a1a5a,#0f3a6a)' } as Record<string, string>}>
        <div class="row">
          <Avatar name={p.name} team="" size={64} />
          <div class="grow">
            <div class="name ellip">{p.name}</div>
            <div class="row-gap small" style={{ marginTop: 4 }}><span class="tag">{p.position}</span><span class="tag">{p.age} 歲</span><span class="tag">{p.height_cm} cm</span><span class="tag blue">{p.archetype}</span></div>
          </div>
          <Ovr v={r.estOverall} big label="估計" />
        </div>
        <div class="kpis">
          <div class="kpi"><div class="v">{r.ceiling}</div><div class="k">天花板</div></div>
          <div class="kpi"><div class="v">{r.floor}</div><div class="k">地板</div></div>
          <div class="kpi"><div class="v">{r.potentialRange[0]}–{r.potentialRange[1]}</div><div class="k">潛力估計</div></div>
        </div>
        <div class="grid2" style={{ marginTop: 10 }}>
          <div><div class="row-between small"><span>爆發機率</span><b class="ok">{(r.boom * 100).toFixed(0)}%</b></div><div class="meter"><i style={{ width: `${r.boom * 100}%`, background: 'var(--good)' }} /></div></div>
          <div><div class="row-between small"><span>水貨機率</span><b class="error">{(r.bust * 100).toFixed(0)}%</b></div><div class="meter"><i style={{ width: `${r.bust * 100}%`, background: 'var(--bad)' }} /></div></div>
        </div>
        <p class="tiny muted" style={{ marginTop: 8 }}>爆發＝巔峰總評 ≥ 85；水貨＝巔峰 &lt; 70。報告信心：{r.confidence}（看比賽 {e.watch} 次、試訓 {e.workout} 次{e.interview ? '、已面談' : ''}）。</p>
        {canPick && <button class="btn primary block" style={{ marginTop: 8 }} onClick={() => game.mutateWorld((ww) => { makePick(ww, id); return `你選了 ${p.name}`; })}>選這位新秀</button>}
      </section>

      <Section title="球探評語"><p>{r.comment}</p>{r.mental && <p class="small"><span class="tag blue">面談</span> {r.mental.note}（無形價值 {r.mental.intangibles}、拚勁 {r.mental.hustle}）</p>}</Section>

      {scoutingOpen && (
        <Section title={`投入球探資源（剩 ${w.scouting.points} 點）`}>
          <div class="grid3">
            <button class="btn small" onClick={() => spend('watch')}>看比賽<br />{SCOUT_COST.watch} 點</button>
            <button class="btn small" onClick={() => spend('workout')}>試訓<br />{SCOUT_COST.workout} 點</button>
            <button class="btn small" disabled={e.interview} onClick={() => spend('interview')}>面談<br />{SCOUT_COST.interview} 點</button>
          </div>
        </Section>
      )}

      <Section title="能力估計">
        {r.categories.map((c) => (
          <div class="row" style={{ padding: '7px 0', borderTop: '1px solid var(--line)' }}>
            <span style={{ width: 72 }} class="strong small">{c.title}</span>
            <RatingBar v={c.est} />
            <span class={gradeClass(c.grade)}>{c.grade}</span>
            <span class="tiny muted" style={{ width: 60, textAlign: 'right' }}>{c.low === c.high ? '' : `${c.low}~${c.high}`}</span>
          </div>
        ))}
      </Section>
    </div>
  );
}
