// 實驗室：同一組亂數種子，比較「沒有修改」和「目前修改」各模擬 N 季的結果分布。
import { useMemo, useRef, useState } from 'preact/hooks';
import { buildLeague, dist, significant, type Dist, type LabSeason, type League } from '../engine';
import { runLab } from '../simClient';
import { fmt1, type Route } from './common';
import { Avatar, Section, TeamBadge, teamStyle } from './kit';
import type { Game } from './state';

const N_OPTIONS = [20, 50, 100, 200, 300, 500];
const BASE_COLOR = '#7f8bab';
const MOD_COLOR = '#ff8a1f';

interface LabResult { n: number; team: string; base: LabSeason[]; mod: LabSeason[]; track: string[] }

export function LabView({ game, league, go }: { game: Game; league: League; go: (r: Route) => void }) {
  const d = game.data!;
  const [n, setN] = useState(100);
  const [team, setTeam] = useState(d.settings.myTeam);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [res, setRes] = useState<LabResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useRef({ cancelled: false });
  const edited = Object.keys(d.edits).filter((id) => league.players.some((p) => p.id === id));

  const run = async () => {
    setErr(null); setRes(null);
    cancel.current = { cancelled: false };
    const base = buildLeague(d.world, d.base.teams, {}, d.rotations, d.settings);
    const start = (Math.random() * 2 ** 30) | 0;
    const seeds = Array.from({ length: n }, (_, i) => (start + i * 7919) | 0);
    const track = edited.slice(0, 20);
    setProgress({ done: 0, total: n * 2 });
    try {
      const b = await runLab(base, seeds, track, (x) => setProgress({ done: x, total: n * 2 }), cancel.current);
      if (cancel.current.cancelled) throw new Error('已取消');
      const m = await runLab(league, seeds, track, (x) => setProgress({ done: n + x, total: n * 2 }), cancel.current);
      if (cancel.current.cancelled) throw new Error('已取消');
      setRes({ n, team, base: b, mod: m, track });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  return (
    <div class="page">
      <section class="card hero" style={teamStyle(team)}>
        <div class="tiny strong" style={{ opacity: 0.8, letterSpacing: '0.1em' }}>實驗室</div>
        <h1>修改前後比較</h1>
        <p class="small" style={{ opacity: 0.85, margin: '6px 0 0' }}>用同一組亂數，把「沒有任何修改」和「目前的修改」各模擬 N 個完整賽季（含季後賽），看差別是真的還是運氣。</p>
      </section>

      <Section title="設定">
        <div class="stack">
          <label class="small muted">模擬季數</label>
          <div class="chips">{N_OPTIONS.map((x) => <button class={`chip ${x === n ? 'on' : ''}`} onClick={() => setN(x)}>{x}</button>)}</div>
          <label class="small muted">觀察球隊</label>
          <select value={team} onChange={(e) => setTeam((e.target as HTMLSelectElement).value)}>
            {league.teams.map((t) => <option value={t.name}>{t.name}</option>)}
          </select>
          <div class="small">
            目前修改了 <b>{edited.length}</b> 位球員
            {edited.length === 0 && <span class="muted">：先到球員頁改屬性或傾向，再回來比較。</span>}
          </div>
          {edited.length > 0 && (
            <div class="chips">
              {edited.slice(0, 12).map((id) => {
                const p = league.players.find((q) => q.id === id)!;
                return <button class="chip" onClick={() => go({ tab: 'player', id })}>{p.name}</button>;
              })}
            </div>
          )}
          {progress ? (
            <div class="stack">
              <div class="row-between small"><span>{progress.done < n ? '原始版本' : '修改版本'} 模擬中…</span><b>{progress.done}/{progress.total}</b></div>
              <div class="meter"><i style={{ width: `${(progress.done / progress.total) * 100}%`, background: 'linear-gradient(90deg,var(--accent),var(--accent2))' }} /></div>
              <button class="btn" onClick={() => { cancel.current.cancelled = true; }}>取消</button>
            </div>
          ) : (
            <button class="btn primary block" onClick={run}>開始模擬 {n} 季 × 2</button>
          )}
          {err && <p class="small" style={{ color: 'var(--bad)' }}>{err}</p>}
        </div>
      </Section>

      {res && <LabResults res={res} league={league} go={go} onTeam={(t) => setRes({ ...res, team: t })} />}
    </div>
  );
}

function rate(list: LabSeason[], f: (s: LabSeason) => boolean) { return list.filter(f).length / Math.max(1, list.length); }
const pctTxt = (v: number) => `${(v * 100).toFixed(0)}%`;

function LabResults({ res, league, go, onTeam }: { res: LabResult; league: League; go: (r: Route) => void; onTeam: (t: string) => void }) {
  const t = res.team;
  const bw = useMemo(() => dist(res.base.map((s) => s.wins[t] ?? 0)), [res, t]);
  const mw = useMemo(() => dist(res.mod.map((s) => s.wins[t] ?? 0)), [res, t]);
  const rows = [
    { k: '平均勝場', a: fmt1(bw.mean), b: fmt1(mw.mean), sig: significant(bw, mw), up: mw.mean > bw.mean },
    { k: '進季後賽', a: pctTxt(rate(res.base, (s) => s.playoff.includes(t))), b: pctTxt(rate(res.mod, (s) => s.playoff.includes(t))) },
    { k: '打進總冠軍賽', a: pctTxt(rate(res.base, (s) => s.finalist.includes(t))), b: pctTxt(rate(res.mod, (s) => s.finalist.includes(t))) },
    { k: '奪冠', a: pctTxt(rate(res.base, (s) => s.champion === t)), b: pctTxt(rate(res.mod, (s) => s.champion === t)) },
  ];
  const deltas = league.teams.map((tm) => {
    const a = dist(res.base.map((s) => s.wins[tm.name] ?? 0));
    const b = dist(res.mod.map((s) => s.wins[tm.name] ?? 0));
    return { team: tm.name, a, b, d: b.mean - a.mean, sig: significant(a, b) };
  }).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 8);

  return (
    <>
      <Section title={<span class="row-gap"><TeamBadge team={t} size={26} />{t}・{res.n} 季</span>}>
        <div class="row-gap small" style={{ marginBottom: 8 }}>
          <span class="row-gap"><i style={{ width: 10, height: 10, borderRadius: 3, background: BASE_COLOR, display: 'inline-block' }} />原始</span>
          <span class="row-gap"><i style={{ width: 10, height: 10, borderRadius: 3, background: MOD_COLOR, display: 'inline-block' }} />修改後</span>
        </div>
        <Histogram a={bw} b={mw} />
        <div class="row-between tiny muted" style={{ marginTop: 4 }}><span>{Math.min(bw.values[0], mw.values[0])} 勝</span><span>{Math.max(bw.values.at(-1)!, mw.values.at(-1)!)} 勝</span></div>
        <table class="table" style={{ marginTop: 10 }}>
          <thead><tr><th></th><th>原始</th><th>修改後</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr><td>{r.k}</td><td>{r.a}</td><td class="strong" style={{ color: MOD_COLOR }}>{r.b}{r.sig !== undefined && <span class={`tag ${r.sig ? (r.up ? 'good' : 'bad') : ''}`} style={{ marginLeft: 6 }}>{r.sig ? '顯著' : '可能是運氣'}</span>}</td></tr>)}
            <tr><td class="muted">勝場 10%–90%</td><td class="muted">{bw.p10}–{bw.p90}</td><td class="muted">{mw.p10}–{mw.p90}</td></tr>
          </tbody>
        </table>
      </Section>

      {res.track.length > 0 && (
        <Section title="被修改球員的數據">
          {res.track.map((id) => <PlayerDiff id={id} res={res} league={league} go={go} />)}
        </Section>
      )}

      <Section title="勝場變化最大的球隊">
        {deltas.map((x) => (
          <button class="list-row" style={{ padding: '9px 0' }} onClick={() => onTeam(x.team)}>
            <TeamBadge team={x.team} size={26} />
            <span class="grow ellip">{x.team}</span>
            <span class="muted small">{fmt1(x.a.mean)} → {fmt1(x.b.mean)}</span>
            <span class={`tag ${x.sig ? (x.d > 0 ? 'good' : 'bad') : ''}`}>{x.d > 0 ? '+' : ''}{fmt1(x.d)}</span>
          </button>
        ))}
        <p class="tiny muted" style={{ margin: '8px 0 0' }}>「顯著」代表差距大於兩倍標準誤（約 95% 信心）。點球隊可切換上方的觀察對象。</p>
      </Section>
    </>
  );
}

function Histogram({ a, b }: { a: Dist; b: Dist }) {
  const lo = Math.min(a.values[0] ?? 0, b.values[0] ?? 0);
  const hi = Math.max(a.values.at(-1) ?? 82, b.values.at(-1) ?? 82);
  const bins = 20;
  const width = Math.max(1, (hi - lo + 1) / bins);
  const count = (vals: number[]) => {
    const c = new Array(bins).fill(0);
    for (const v of vals) c[Math.min(bins - 1, Math.floor((v - lo) / width))]++;
    return c;
  };
  const ca = count(a.values), cb = count(b.values);
  const max = Math.max(1, ...ca, ...cb);
  return (
    <div class="hist">
      {ca.map((x, i) => (
        <div style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <i style={{ flex: 1, height: `${(x / max) * 100}%`, background: BASE_COLOR }} />
          <i style={{ flex: 1, height: `${(cb[i] / max) * 100}%`, background: MOD_COLOR }} />
        </div>
      ))}
    </div>
  );
}

const STATS: Array<[keyof LabSeason['players'][string], string, boolean?]> = [
  ['mpg', '分鐘'], ['ppg', '得分'], ['rpg', '籃板'], ['apg', '助攻'], ['spg', '抄截'], ['bpg', '阻攻'], ['tpaPg', '三分出手'], ['fgp', '命中率', true], ['tpp', '三分%', true],
];

function PlayerDiff({ id, res, league, go }: { id: string; res: LabResult; league: League; go: (r: Route) => void }) {
  const p = league.players.find((q) => q.id === id);
  if (!p) return null;
  const pick = (list: LabSeason[], k: keyof LabSeason['players'][string]) => dist(list.map((s) => s.players[id]?.[k]).filter((v): v is number => v !== undefined));
  return (
    <div style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <button class="row" style={{ background: 'none', border: 0, padding: 0, width: '100%', textAlign: 'left' }} onClick={() => go({ tab: 'player', id })}>
        <Avatar name={p.name} team={p.team} size={32} />
        <span class="grow strong ellip">{p.name}</span>
        <span class="muted small">{p.team}</span>
      </button>
      <table class="table">
        <thead><tr><th>每場</th><th>原始</th><th>修改後</th><th>差</th></tr></thead>
        <tbody>
          {STATS.map(([k, label, isPct]) => {
            const a = pick(res.base, k), b = pick(res.mod, k);
            const f = (v: number) => (isPct ? `${(v * 100).toFixed(1)}%` : fmt1(v));
            const dd = b.mean - a.mean;
            const sig = significant(a, b);
            return (
              <tr>
                <td>{label}</td><td>{f(a.mean)}</td><td class="strong">{f(b.mean)}</td>
                <td style={{ color: sig ? (dd > 0 ? 'var(--good)' : 'var(--bad)') : 'var(--muted)' }}>{dd > 0 ? '+' : ''}{isPct ? (dd * 100).toFixed(1) : fmt1(dd)}{sig ? '' : '*'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="tiny muted" style={{ margin: '4px 0 0' }}>* 差距在隨機誤差內</p>
    </div>
  );
}
