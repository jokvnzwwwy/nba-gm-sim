// 歷史：歷屆冠軍、獎項、退休球員；聯盟動態；「更多」選單。
import type { League, SeasonState, World } from '../engine';
import type { Route } from './common';
import { Section, TeamBadge, teamStyle } from './kit';
import type { Game } from './state';

function nameOf(w: World, id?: string) {
  if (!id) return '–';
  return w.players.find((p) => p.id === id)?.name ?? w.retired.find((p) => p.id === id)?.name ?? id;
}

export function HistoryView({ game, go }: { game: Game; go: (r: Route) => void }) {
  const w = game.data!.world;
  const list = [...w.history].reverse();
  const titles = new Map<string, number>();
  for (const h of w.history) if (h.champion) titles.set(h.champion, (titles.get(h.champion) ?? 0) + 1);
  const link = (id?: string) => id ? <button class="link" onClick={() => go(w.players.some((p) => p.id === id) ? { tab: 'player', id } : { tab: 'history' })}>{nameOf(w, id)}</button> : '–';

  return (
    <div class="page">
      {list.length === 0 && <section class="card"><p class="muted">還沒有完成的賽季。打完一季並進入休賽期後，冠軍和獎項會記在這裡。</p></section>}
      {titles.size > 0 && (
        <Section title="冠軍次數">
          <div class="chips">{[...titles.entries()].sort((a, b) => b[1] - a[1]).map(([t, c]) => <button class="chip row-gap" onClick={() => go({ tab: 'team', team: t })}><TeamBadge team={t} size={18} />{t} ×{c}</button>)}</div>
        </Section>
      )}
      {list.map((h) => (
        <section class="card hero" style={h.champion ? teamStyle(h.champion) : undefined}>
          <div class="row">
            {h.champion && <TeamBadge team={h.champion} size={44} />}
            <div class="grow">
              <div class="tiny strong" style={{ opacity: 0.8 }}>第 {h.year} 季</div>
              <h2 style={{ margin: 0 }}>🏆 {h.champion ?? '–'}</h2>
              {h.runnerUp && <div class="small" style={{ opacity: 0.85 }}>總冠軍賽擊敗 {h.runnerUp}</div>}
            </div>
            {h.best && <div class="ta-r small"><div class="strong">{h.best.w}-{h.best.l}</div><div class="tiny" style={{ opacity: 0.8 }}>最佳戰績<br />{h.best.team}</div></div>}
          </div>
          <div class="awards">
            <div><span class="k">MVP</span>{link(h.awards.mvp)}</div>
            <div><span class="k">總冠軍賽 MVP</span>{link(h.awards.finalsMvp)}</div>
            <div><span class="k">最佳防守</span>{link(h.awards.dpoy)}</div>
            <div><span class="k">年度新人</span>{link(h.awards.roy)}</div>
          </div>
          {h.awards.allLeague.map((team, i) => team.length > 0 && (
            <div class="small" style={{ marginTop: 6 }}>
              <span class="tag">年度{['第一', '第二', '第三'][i]}隊</span>{' '}
              {team.map((id, j) => <>{j > 0 && '、'}{link(id)}</>)}
            </div>
          ))}
        </section>
      ))}
      {w.retired.length > 0 && (
        <Section title={`退休球員（${w.retired.length}）`}>
          {[...w.retired].reverse().slice(0, 60).map((r) => (
            <div class="row-between small" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}>
              <span class="ellip"><b>{r.name}</b> <span class="muted">{r.team || '自由球員'}</span></span>
              <span class="muted">第 {r.year} 季退休・{r.age} 歲・退休時 {r.overall}</span>
            </div>
          ))}
        </Section>
      )}
    </div>
  );
}

export function NewsView({ game, season }: { game: Game; season: SeasonState }) {
  const w = game.data!.world;
  const tx = [...(season.transactions ?? [])].reverse();
  const log = [...w.log].reverse();
  return (
    <div class="page">
      <Section title="本季交易與簽約">
        {tx.length === 0 && <p class="muted small">本季還沒有交易。</p>}
        {tx.map((t) => <div class="inbox-item"><span class="ic">🔁</span><span class="grow small">{t.text}</span><span class="muted tiny">第 {t.day} 天</span></div>)}
      </Section>
      <Section title="聯盟紀錄">
        {log.length === 0 && <p class="muted small">還沒有紀錄。</p>}
        {log.slice(0, 200).map((l) => <div class="inbox-item"><span class="ic">📰</span><span class="grow small">{l.text}</span><span class="muted tiny">第 {l.year} 季</span></div>)}
      </Section>
    </div>
  );
}

const MORE: Array<{ to: Route; ic: string; t: string; s: string }> = [
  { to: { tab: 'leaders' }, ic: '🏅', t: '數據排行', s: '得分、籃板、助攻、命中率' },
  { to: { tab: 'lab' }, ic: '🧪', t: '實驗室', s: '修改前後各模擬 N 季比較' },
  { to: { tab: 'history' }, ic: '🏆', t: '歷史與獎項', s: '歷屆冠軍、MVP、退休球員' },
  { to: { tab: 'news' }, ic: '📰', t: '聯盟動態', s: '交易、簽約、選秀紀錄' },
  { to: { tab: 'teams' }, ic: '🛡️', t: '所有球隊', s: '30 隊陣容與合約' },
  { to: { tab: 'settings' }, ic: '⚙️', t: '設定與存檔', s: '傷病、薪資上限、匯出匯入' },
];

export function MoreMenu({ game, league, go }: { game: Game; league: League; go: (r: Route) => void }) {
  const d = game.data!;
  return (
    <div class="page">
      <section class="card flush">
        {MORE.map((m) => (
          <button class="list-row" onClick={() => go(m.to)}>
            <span style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{m.ic}</span>
            <span class="grow"><div class="strong">{m.t}</div><div class="tiny muted">{m.s}</div></span>
            <span class="muted">›</span>
          </button>
        ))}
      </section>
      <p class="tiny muted ta-c">
        {league.teams.length} 隊・{d.world.players.filter((p) => p.team).length} 名球員・第 {d.world.year} 季<br />
        資料只存在這台裝置。
      </p>
    </div>
  );
}
