import { useState } from 'preact/hooks';
import {
  editableValues, marketValue, POSITIONS, releasePlayer, STAT_KEYS, TRAINING_FOCUS, type AttrKey, type EditableKey, type TendKey, type TrainingFocus,
} from '../engine';
import { Collapse, fmt1, money, pct, perGame, seasonTotals, type Route } from './common';
import { Avatar, Ovr, RatingBar, TeamBadge, teamStyle } from './kit';
import { CATEGORIES, LABEL } from './labels';
import type { Game } from './state';

export function PlayerView({ game, id, go }: { game: Game; id: string; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const natural = w.players.find((p) => p.id === id);
  const p = game.player(id);
  const [confirm, setConfirm] = useState<null | 'revert' | 'release'>(null);
  if (!natural || !p) {
    const r = w.retired.find((x) => x.id === id);
    return <div class="page"><div class="card">{r ? `${r.name} 已於第 ${r.year} 季退休（${r.age} 歲）。` : '找不到球員。'}</div></div>;
  }
  const edit = d.edits[id] ?? {};
  const values = editableValues(p);
  const set = (k: EditableKey, v: string | number) => game.setEditValues(id, { ...values, [k]: v });
  const { reg, post } = seasonTotals(d.season);
  const r = perGame(reg.get(id));
  const po = perGame(post.get(id));
  const changed = Object.keys(edit).length;
  const c = w.contracts[id];
  const morale = w.morale[id] ?? 60;
  const isMine = p.team === d.settings.myTeam;
  const inj = d.season?.injured?.[id];
  const rep = w.draftReports[id];
  const career = w.careers[id] ?? [];

  return (
    <div class="page">
      <section class="card player-hero" style={teamStyle(p.team || 'FA')}>
        <div class="row">
          <Avatar name={p.name} team={p.team} size={66} />
          <div class="grow">
            <div class="name ellip">{p.name}</div>
            <div class="row-gap small" style={{ marginTop: 4 }}>
              <span class="tag">{p.position}</span><span class="tag">{p.age} 歲</span><span class="tag">{p.height_cm} cm</span>
              {p.team ? <button class="link small row-gap" onClick={() => go({ tab: 'team', team: p.team })}><TeamBadge team={p.team} size={18} />{p.team}</button> : <span class="tag warn">自由球員</span>}
            </div>
          </div>
          <Ovr v={p.overall} big />
        </div>
        <div class="kpis">
          <div class="kpi"><div class="v">{p.hiddenPot ? (rep ? `${rep.potRange[0]}–${rep.potRange[1]}` : '?') : p.potential}</div><div class="k">潛力{p.hiddenPot ? '（球探估計）' : ''}</div></div>
          <div class="kpi"><div class="v">{c ? money(c.salary) : '–'}</div><div class="k">{c ? `剩 ${c.years} 年${c.option ? (c.option === 'player' ? '・球員選項' : '・球隊選項') : ''}` : `行情 ${money(marketValue(p, w.rules))}`}</div></div>
          <div class="kpi"><div class="v" style={{ color: morale >= 60 ? 'var(--good)' : morale >= 35 ? 'var(--warn)' : 'var(--bad)' }}>{morale}</div><div class="k">士氣{morale < 30 ? '・要求交易' : ''}</div></div>
        </div>
        {p.draft && <p class="tiny muted" style={{ marginTop: 8 }}>第 {p.draft.year} 屆第 {p.draft.pick} 順位（{p.draft.team}）{rep ? `・選秀時天花板 ${rep.ceiling}、地板 ${rep.floor}` : ''}</p>}
        {inj && <p class="tag bad" style={{ marginTop: 8 }}>受傷：還要缺陣 {inj.games} 場</p>}
        {r.gp > 0 && (
          <div class="statline">
            <Stat k="出賽" v={String(r.gp)} /><Stat k="分鐘" v={fmt1(r.min)} /><Stat k="得分" v={fmt1(r.pts)} /><Stat k="籃板" v={fmt1(r.reb)} />
            <Stat k="助攻" v={fmt1(r.ast)} /><Stat k="抄截" v={fmt1(r.stl)} /><Stat k="阻攻" v={fmt1(r.blk)} /><Stat k="失誤" v={fmt1(r.tov)} />
            <Stat k="命中率" v={pct(r.line.fgm, r.line.fga)} /><Stat k="三分%" v={pct(r.line.tpm, r.line.tpa)} /><Stat k="罰球%" v={pct(r.line.ftm, r.line.fta)} /><Stat k="三分出手" v={fmt1(r.line.tpa / r.gp)} />
          </div>
        )}
        {po.gp > 0 && <p class="muted small">季後賽 {po.gp} 場：{fmt1(po.pts)} 分 {fmt1(po.reb)} 板 {fmt1(po.ast)} 助</p>}
        <div class="row-gap" style={{ marginTop: 12 }}>
          {!isMine && p.team && <button class="btn small blue" onClick={() => go({ tab: 'trade', team: p.team, get: id })}>交易這位球員</button>}
          {isMine && <button class="btn small" onClick={() => go({ tab: 'trade', give: id })}>拿去交易</button>}
          {isMine && (confirm === 'release'
            ? <span class="row-gap"><button class="btn small danger" onClick={() => { game.mutateWorld((ww) => { releasePlayer(ww, id); return `已釋出 ${p.name}`; }); setConfirm(null); }}>確定釋出</button><button class="btn small" onClick={() => setConfirm(null)}>取消</button></span>
            : <button class="btn small" onClick={() => setConfirm('release')}>釋出</button>)}
        </div>
        {changed > 0 && (
          <div class="edited-bar">
            <span>已修改 {changed} 個欄位</span>
            {confirm === 'revert'
              ? <span class="row-gap"><button class="btn small danger" onClick={() => { game.setEditValues(id, undefined); setConfirm(null); }}>確定還原</button><button class="btn small" onClick={() => setConfirm(null)}>取消</button></span>
              : <button class="btn small" onClick={() => setConfirm('revert')}>還原此球員</button>}
          </div>
        )}
      </section>

      {isMine && (
        <section class="card">
          <h3>訓練重點</h3>
          <div class="chips">
            <button class={`chip ${!w.training[id] ? 'on' : ''}`} onClick={() => game.mutateWorld((ww) => { delete ww.training[id]; })}>平均</button>
            {Object.entries(TRAINING_FOCUS).map(([k, v]) => (
              <button class={`chip ${w.training[id] === k ? 'on' : ''}`} onClick={() => game.mutateWorld((ww) => { ww.training[id] = k as TrainingFocus; })}>{v.label}</button>
            ))}
          </div>
          <p class="muted tiny">選中的分類成長 ×1.5，其他 ×0.8；休賽期生效。</p>
        </section>
      )}

      <Collapse title="基本資料" badge={countChanged(edit, ['name', 'position', 'age', 'height_cm', 'potential'])}>
        <label class="field"><span>名字</span><input value={p.name} onChange={(e) => set('name', (e.target as HTMLInputElement).value)} /></label>
        <label class="field"><span>位置</span>
          <select value={p.position} onChange={(e) => set('position', (e.target as HTMLSelectElement).value)}>
            {POSITIONS.map((x) => <option value={x}>{x}</option>)}
          </select>
        </label>
        <NumRow label="年齡" value={p.age} orig={natural.age} min={15} max={45} onChange={(v) => set('age', v)} />
        <NumRow label="身高 (cm)" value={p.height_cm} orig={natural.height_cm} min={160} max={240} onChange={(v) => set('height_cm', v)} />
        <NumRow label="潛力" value={p.potential} orig={natural.potential} min={0} max={99} onChange={(v) => set('potential', v)} />
        <p class="muted small">overall 不能直接改：改能力值後會自動重算。你的修改以「差值」保存，球員逐年成長或退化後，修改仍會疊加上去。</p>
      </Collapse>

      {CATEGORIES.map((cat) => {
        const avg = Math.round(cat.keys.reduce((s, k) => s + p.r[k], 0) / cat.keys.length);
        return (
          <Collapse title={<span class="row" style={{ gap: 10 }}><span style={{ minWidth: 72 }}>{cat.title}</span>{cat.title !== '傾向' && <><RatingBar v={avg} /><span class="num strong" style={{ width: 26 }}>{avg}</span></>}</span>} badge={countChanged(edit, cat.keys)}>
            {cat.keys.map((k: AttrKey | TendKey) => (
              <NumRow label={LABEL[k]} value={p.r[k]} orig={natural.r[k]} min={0} max={99} onChange={(v) => set(k, v)} slider />
            ))}
          </Collapse>
        );
      })}

      {career.length > 0 && (
        <Collapse title="生涯數據">
          <div class="scroll-x">
            <table class="table">
              <tr><th>季</th><th>球隊</th><th>場</th><th>分</th><th>板</th><th>助</th><th>命中</th><th>三分</th></tr>
              {career.map((c) => {
                const l = Object.fromEntries(STAT_KEYS.map((k, i) => [k, c.s[i]])) as Record<string, number>;
                const g = Math.max(1, l.gp);
                return <tr><td>{c.y}</td><td>{c.t}</td><td>{l.gp}</td><td>{fmt1(l.pts / g)}</td><td>{fmt1((l.orb + l.drb) / g)}</td><td>{fmt1(l.ast / g)}</td><td>{pct(l.fgm, l.fga)}</td><td>{pct(l.tpm, l.tpa)}</td></tr>;
              })}
            </table>
          </div>
        </Collapse>
      )}
    </div>
  );
}

function countChanged(edit: Record<string, unknown>, keys: string[]) {
  const n = keys.filter((k) => edit[k] !== undefined).length;
  return n ? <span class="badge">{n}</span> : null;
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div class="stat"><div class="v">{v}</div><div class="k">{k}</div></div>;
}

function NumRow(props: { label: string; value: number; orig: number; min: number; max: number; onChange: (v: number) => void; slider?: boolean }) {
  const { label, value, orig, min, max, onChange } = props;
  const clampV = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const changed = value !== orig;
  return (
    <div class={`num-row ${changed ? 'changed' : ''}`}>
      <div class="num-top">
        <span class="num-label">{label}</span>
        {changed && <button class="link small" onClick={() => onChange(orig)}>原 {orig} ↺</button>}
        <span class="stepper-in">
          <button aria-label={`${label} 減 1`} onClick={() => onChange(clampV(value - 1))}>−</button>
          <input type="number" inputMode="numeric" value={value} min={min} max={max}
            onChange={(e) => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v)) onChange(clampV(v)); }} />
          <button aria-label={`${label} 加 1`} onClick={() => onChange(clampV(value + 1))}>＋</button>
        </span>
      </div>
      {props.slider && <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(clampV(Number((e.target as HTMLInputElement).value)))} />}
    </div>
  );
}
