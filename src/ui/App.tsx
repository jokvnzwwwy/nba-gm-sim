import { useEffect, useState } from 'preact/hooks';
import type { Route } from './common';
import { ImportScreen } from './Import';
import { LeadersTab } from './Leaders';
import { PlayerView } from './PlayerView';
import { SeasonTab } from './SeasonTab';
import { SettingsTab } from './Settings';
import { StandingsTab } from './Standings';
import { TeamsTab, TeamView } from './Teams';
import { useGame } from './state';

const TABS: Array<{ tab: Route['tab']; label: string; icon: string }> = [
  { tab: 'season', label: '賽季', icon: '🏀' },
  { tab: 'standings', label: '戰績', icon: '📊' },
  { tab: 'teams', label: '球隊', icon: '👥' },
  { tab: 'leaders', label: '數據', icon: '🏅' },
  { tab: 'settings', label: '設定', icon: '⚙️' },
];

export function App() {
  const game = useGame();
  const [stack, setStack] = useState<Route[]>([{ tab: 'season' }]);
  const route = stack[stack.length - 1];
  const go = (r: Route) => { setStack((s) => [...s, r]); window.scrollTo(0, 0); history.pushState(null, ''); };
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  const switchTab = (tab: Route['tab']) => { setStack([{ tab } as Route]); window.scrollTo(0, 0); };

  useEffect(() => {
    const onPop = () => back();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (game.data === undefined) return <div class="page center muted">載入中…</div>;
  if (game.data === null || !game.league) return <ImportScreen game={game} />;
  const league = game.league;
  const season = game.data.season;
  const my = game.data.settings.myTeam;
  const sub = route.tab === 'team' || route.tab === 'player';
  const activeTab = stack[0].tab;
  const title = route.tab === 'team' ? route.team : route.tab === 'player' ? '球員' : TABS.find((t) => t.tab === route.tab)!.label;

  return (
    <div class="app">
      <header class="topbar">
        {sub ? <button class="back" onClick={() => history.back()}>‹ 返回</button> : <span />}
        <span class="title ellip">{title}</span>
        <span class="busy">{game.busy ? '模擬中…' : ''}</span>
      </header>
      {game.error && <div class="card error" onClick={() => game.setError(null)}>{game.error}（點一下關閉）</div>}
      <main>
        {route.tab === 'season' && season && <SeasonTab game={game} league={league} season={season} go={go} />}
        {route.tab === 'standings' && season && <StandingsTab league={league} season={season} my={my} go={go} />}
        {route.tab === 'teams' && <TeamsTab league={league} season={season} my={my} go={go} />}
        {route.tab === 'leaders' && <LeadersTab league={league} season={season} my={my} go={go} />}
        {route.tab === 'settings' && <SettingsTab game={game} league={league} />}
        {route.tab === 'team' && <TeamView game={game} league={league} team={route.team} go={go} />}
        {route.tab === 'player' && <PlayerView key={route.id} game={game} id={route.id} go={go} />}
      </main>
      <nav class="tabbar">
        {TABS.map((t) => (
          <button class={activeTab === t.tab ? 'on' : ''} onClick={() => switchTab(t.tab)}>
            <span class="icon">{t.icon}</span><span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
