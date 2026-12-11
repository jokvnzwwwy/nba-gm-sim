import { useState } from 'preact/hooks';
import { POSITIONS, type AttrKey, type EditableKey, type PlayerEdit, type TendKey } from '../engine';
import { Collapse, fmt1, ovrClass, pct, perGame, seasonTotals, type Route } from './common';
import { CATEGORIES, LABEL } from './labels';
import type { Game } from './state';

export function PlayerView({ game, id, go }: { game: Game; id: string; go: (r: Route) => void }) {
  const d = game.data!;
  const base = d.base.players.find((p) => p.id === id);
  const p = game.league!.players.find((x) => x.id === id);
  const [confirmRevert, setConfirmRevert] = useState(false);
  if (!base || !p) return <div class="page"><p>找不到球員。</p></div>;
  const edit: PlayerEdit = d.edits[id] ?? {};
  const set = (k: EditableKey, v: string | number) => game.setEdit(id, { ...edit, [k]: v });
  const { reg, post } = seasonTotals(d.season);
  const r = perGame(reg.get(id));
  const po = perGame(post.get(id));
  const changed = Object.keys(edit).length;

  return (
    <div class="page">
      <div class="card">
        <div class="row-between">
          <div>
            <h2>{p.name}</h2>
            <div class="muted">{p.position} · {p.age} 歲 · {p.height_cm} cm · <button class="link" onClick={() => go({ tab: 'team', team: p.team })}>{p.team}</button></div>
          </div>
          <div class="ovr-box">
            <div class={ovrClass(p.overall)}>{p.overall}</div>
            <div class="muted small">潛力 {p.potential}</div>
            {p.overall !== base.overall && <div class="muted small">原 {base.overall}</div>}
          </div>
        </div>
        {r.gp > 0 && (
          <div class="statline">
            <Stat k="出賽" v={String(r.gp)} /><Stat k="分鐘" v={fmt1(r.min)} /><Stat k="得分" v={fmt1(r.pts)} />
            <Stat k="籃板" v={fmt1(r.reb)} /><Stat k="助攻" v={fmt1(r.ast)} /><Stat k="抄截" v={fmt1(r.stl)} />
            <Stat k="阻攻" v={fmt1(r.blk)} /><Stat k="失誤" v={fmt1(r.tov)} /><Stat k="命中率" v={pct(r.line.fgm, r.line.fga)} />
            <Stat k="三分%" v={pct(r.line.tpm, r.line.tpa)} /><Stat k="罰球%" v={pct(r.line.ftm, r.line.fta)} /><Stat k="三分出手" v={fmt1(r.line.tpa / r.gp)} />
          </div>
        )}
        {po.gp > 0 && <p class="muted small">季後賽 {po.gp} 場：{fmt1(po.pts)} 分 {fmt1(po.reb)} 板 {fmt1(po.ast)} 助</p>}
        {changed > 0 && (
          <div class="edited-bar">
            <span>已修改 {changed} 個欄位</span>
            {confirmRevert
              ? <span class="row-gap"><button class="btn small danger" onClick={() => { game.setEdit(id, undefined); setConfirmRevert(false); }}>確定還原</button><button class="btn small" onClick={() => setConfirmRevert(false)}>取消</button></span>
              : <button class="btn small" onClick={() => setConfirmRevert(true)}>還原此球員</button>}
          </div>
        )}
      </div>

      <Collapse title="基本資料" badge={countChanged(edit, ['name', 'position', 'age', 'height_cm', 'potential'])}>
        <label class="field"><span>名字</span><input value={p.name} onChange={(e) => set('name', (e.target as HTMLInputElement).value)} /></label>
        {edit.name !== undefined && <Orig v={base.name} onReset={() => set('name', base.name)} />}
        <label class="field"><span>位置</span>
          <select value={p.position} onChange={(e) => set('position', (e.target as HTMLSelectElement).value)}>
            {POSITIONS.map((x) => <option value={x}>{x}</option>)}
          </select>
        </label>
        <NumRow label="年齡" value={p.age} orig={base.age} min={15} max={45} onChange={(v) => set('age', v)} />
        <NumRow label="身高 (cm)" value={p.height_cm} orig={base.height_cm} min={160} max={240} onChange={(v) => set('height_cm', v)} />
        <NumRow label="潛力" value={p.potential} orig={base.potential} min={0} max={99} onChange={(v) => set('potential', v)} />
        <p class="muted small">overall 不能直接改：改能力值後會自動重算（CSV 原值 + 36 項平均的變化）。</p>
      </Collapse>

      {CATEGORIES.map((c) => (
        <Collapse title={c.title} badge={countChanged(edit, c.keys)}>
          {c.keys.map((k: AttrKey | TendKey) => (
            <NumRow label={LABEL[k]} value={p.r[k]} orig={base.r[k]} min={0} max={99} onChange={(v) => set(k, v)} slider />
          ))}
        </Collapse>
      ))}
    </div>
  );
}

function countChanged(edit: PlayerEdit, keys: string[]) {
  const n = keys.filter((k) => (edit as Record<string, unknown>)[k] !== undefined).length;
  return n ? <span class="badge">{n}</span> : null;
}

function Stat({ k, v }: { k: string; v: string }) {
  return <div class="stat"><div class="v">{v}</div><div class="k">{k}</div></div>;
}

function Orig({ v, onReset }: { v: string | number; onReset: () => void }) {
  return <div class="orig">原值 {v} <button class="link" onClick={onReset}>還原</button></div>;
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
        <span class="stepper">
          <button aria-label={`${label} 減 1`} onClick={() => onChange(clampV(value - 1))}>−</button>
          <input type="number" inputMode="numeric" value={value} min={min} max={max}
            onChange={(e) => { const v = Number((e.target as HTMLInputElement).value); if (Number.isFinite(v)) onChange(clampV(v)); }} />
          <button aria-label={`${label} 加 1`} onClick={() => onChange(clampV(value + 1))}>＋</button>
        </span>
      </div>
      {props.slider && (
        <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(clampV(Number((e.target as HTMLInputElement).value)))} />
      )}
    </div>
  );
}
