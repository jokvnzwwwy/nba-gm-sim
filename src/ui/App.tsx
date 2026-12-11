import { useEffect, useState } from 'preact/hooks';
import type { Route } from './common';
import { DraftTab, ProspectView } from './Draft';
import { HistoryView, MoreMenu, NewsView } from './History';
import { ImportScreen } from './Import';
import { LabView } from './Lab';
import { LeadersTab } from './Leaders';
import { FreeAgentsView, MarketTab, TradeBuilder } from './Market';
import { Office } from './Office';
import { PlayerView } from './PlayerView';
import { TeamsList, TeamView } from './Roster';
import { SettingsTab } from './Settings';
import { StandingsTab } from './Standings';
import { Icon } from './kit';
import { useGame } from './state';

type MainTab = 'office' | 'standings' | 'roster' | 'draft' | 'market' | 'more';
const TABS: Array<{ tab: MainTab; label: string }> = [
  { tab: 'office', label: '辦公室' },
  { tab: 'standings', label: '戰績' },
  { tab: 'roster', label: '陣容' },
  { tab: 'draft', label: '選秀' },
  { tab: 'market', label: '市場' },
  { tab: 'more', label: '更多' },
];

const SUB_TITLE: Partial<Record<Route['tab'], string>> = {
  player: '球員', prospect: '新秀報告', leaders: '數據排行', lab: '實驗室', history: '歷史與獎項', settings: '設定',
  trade: '交易', freeagents: '自由球員', news: '聯盟動態', teams: '所有球隊',
};
const PHASE_SHORT = { regular: '', draft: '選秀', resign: '續約', freeagency: '自由市場', camp: '訓練營' } as const;

export function App() {
  const game = useGame();
  const [stack, setStack] = useState<Route[]>([{ tab: 'office' }]);
  const route = stack[stack.length - 1];
  const go = (r: Route) => { setStack((s) => [...s, r]); window.scrollTo(0, 0); history.pushState(null, ''); };
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const switchTab = (tab: MainTab) => { setStack([{ tab } as Route]); window.scrollTo(0, 0); };

  useEffect(() => {
    const onPop = () => back();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (game.data === undefined) return <div class="page center muted">載入中…</div>;
  if (game.data === null || !game.league) return <ImportScreen game={game} />;
  const d = game.data;
  const league = game.league;
  const season = d.season;
  const my = d.settings.myTeam;
  const w = d.world;
  const isMain = TABS.some((t) => t.tab === route.tab);
  const activeTab = stack[0].tab;
  const title = route.tab === 'team' ? route.team : isMain ? TABS.find((t) => t.tab === route.tab)!.label : SUB_TITLE[route.tab] ?? '';
  const phase = w.phase === 'regular'
    ? (season?.phase === 'regular' ? `第 ${season.day} 天` : season?.phase === 'playin' ? '附加賽' : season?.phase === 'playoffs' ? '季後賽' : '季末')
    : PHASE_SHORT[w.phase];
  const draftDot = w.phase === 'draft' && w.draft?.order[w.draft.made.length]?.team === my;
  const officeDot = w.phase === 'resign' && w.pending.length > 0;

  return (
    <div class="app">
      <header class="topbar">
        {!isMain ? <button class="back" onClick={() => history.back()}>‹ 返回</button> : <span class="tiny strong muted">GM</span>}
        <span class="title ellip">{title}</span>
        <span class="right">{game.busy ? <b>模擬中 {game.busy.games}</b> : <>第 {w.year} 季<br /><b>{phase}</b></>}</span>
      </header>
      {game.error && <div class="card error" onClick={() => game.setError(null)}>{game.error}（點一下關閉）</div>}
      <main>
        {route.tab === 'office' && season && <Office game={game} league={league} season={season} go={go} />}
        {route.tab === 'standings' && season && <StandingsTab league={league} season={season} my={my} go={go} />}
        {route.tab === 'roster' && <TeamView game={game} league={league} team={my} go={go} />}
        {route.tab === 'draft' && <DraftTab game={game} go={go} />}
        {route.tab === 'market' && <MarketTab game={game} go={go} />}
        {route.tab === 'more' && <MoreMenu game={game} league={league} go={go} />}
        {route.tab === 'teams' && <div class="page"><TeamsList league={league} season={season} my={my} go={go} /></div>}
        {route.tab === 'team' && <TeamView key={route.team} game={game} league={league} team={route.team} go={go} />}
        {route.tab === 'player' && <PlayerView key={route.id} game={game} id={route.id} go={go} />}
        {route.tab === 'prospect' && <ProspectView key={route.id} game={game} id={route.id} go={go} />}
        {route.tab === 'trade' && <TradeBuilder game={game} go={go} team={route.team} give={route.give} get={route.get} />}
        {route.tab === 'freeagents' && <FreeAgentsView game={game} go={go} />}
        {route.tab === 'leaders' && <LeadersTab league={league} season={season} my={my} go={go} />}
        {route.tab === 'lab' && <LabView game={game} league={league} go={go} />}
        {route.tab === 'history' && <HistoryView game={game} go={go} />}
        {route.tab === 'news' && season && <NewsView game={game} season={season} />}
        {route.tab === 'settings' && <SettingsTab game={game} league={league} />}
      </main>
      {game.toast && <div class="toast" onClick={() => game.setToast(null)}>{game.toast}</div>}
      <nav class="tabbar">
        {TABS.map((t) => (
          <button class={activeTab === t.tab ? 'on' : ''} onClick={() => switchTab(t.tab)}>
            <Icon name={t.tab} />
            {((t.tab === 'draft' && draftDot) || (t.tab === 'office' && officeDot)) && <span class="dot" />}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
