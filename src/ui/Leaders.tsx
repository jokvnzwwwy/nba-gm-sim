import { useState } from 'preact/hooks';
import type { League, SeasonState } from '../engine';
import { fmt1, perGame, seasonTotals, type PerGame, type Route } from './common';

type Key = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'tpm' | 'fgp' | 'tpp' | 'ftp';
const CATS: Array<{ k: Key; label: string; pctStat?: boolean }> = [
  { k: 'pts', label: '得分' }, { k: 'reb', label: '籃板' }, { k: 'ast', label: '助攻' },
  { k: 'stl', label: '抄截' }, { k: 'blk', label: '阻攻' }, { k: 'tpm', label: '三分命中' },
  { k: 'fgp', label: '命中率', pctStat: true }, { k: 'tpp', label: '三分%', pctStat: true }, { k: 'ftp', label: '罰球%', pctStat: true },
];

export function LeadersTab({ league, season, my, go }: { league: League; season: SeasonState | null; my: string; go: (r: Route) => void }) {
  const [kind, setKind] = useState<'reg' | 'post'>('reg');
  const [cat, setCat] = useState<Key>('pts');
  const totals = seasonTotals(season)[kind];
  const byId = new Map(league.players.map((p) => [p.id, p]));
  const maxGp = Math.max(0, ...[...totals.values()].map((l) => l.gp));
  const minGp = kind === 'reg' ? Math.ceil(maxGp * 0.5) : 1;
  const def = CATS.find((c) => c.k === cat)!;
  const qual = (pg: PerGame) => {
    if (pg.gp < minGp) return false;
    if (cat === 'fgp') return pg.line.fga / pg.gp >= 5;
    if (cat === 'tpp') return pg.line.tpa / pg.gp >= 2;
    if (cat === 'ftp') return pg.line.fta / pg.gp >= 2;
    return true;
  };
  const rows = [...totals.entries()].map(([id, l]) => ({ id, pg: perGame(l) })).filter((x) => qual(x.pg))
    .sort((a, b) => (b.pg[cat] as number) - (a.pg[cat] as number)).slice(0, 15);

  return (
    <div class="page">
      <div class="seg">
        <button class={kind === 'reg' ? 'on' : ''} onClick={() => setKind('reg')}>例行賽</button>
        <button class={kind === 'post' ? 'on' : ''} onClick={() => setKind('post')}>季後賽</button>
      </div>
      <div class="chips">
        {CATS.map((c) => <button class={c.k === cat ? 'chip on' : 'chip'} onClick={() => setCat(c.k)}>{c.label}</button>)}
      </div>
      <div class="card flush">
        {rows.length === 0 && <p class="pad muted">還沒有數據，先模擬幾天。</p>}
        {rows.map(({ id, pg }, i) => {
          const p = byId.get(id);
          if (!p) return null;
          const v = pg[cat] as number;
          return (
            <button class={`list-row ${p.team === my ? 'mine' : ''}`} onClick={() => go({ tab: 'player', id })}>
              <span class="muted">{i + 1}</span>
              <span class="ellip">{p.name}<span class="muted small"> {p.team}</span></span>
              <span class="muted small">{pg.gp} 場</span>
              <span class="strong">{def.pctStat ? `${(v * 100).toFixed(1)}%` : fmt1(v)}</span>
            </button>
          );
        })}
      </div>
      {kind === 'reg' && <p class="muted small">排行門檻：出賽至少 {minGp} 場。</p>}
    </div>
  );
}
