import { useState } from 'preact/hooks';
import { importPlayersCsv, type ImportResult } from '../engine';
import type { Game } from './state';
import { readSaveFile } from '../store/save';

export function ImportScreen({ game, onDone, replacing }: { game: Game; onDone?: () => void; replacing?: boolean }) {
  const [res, setRes] = useState<ImportResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [myTeam, setMyTeam] = useState('');
  const [keepEdits, setKeepEdits] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const onCsv = async (f: File) => {
    setMsg(null);
    const r = importPlayersCsv(await f.text());
    setRes(r); setFileName(f.name);
    if (r.teams[0]) setMyTeam(r.teams[0].name);
  };
  const onSave = async (f: File) => {
    const out = readSaveFile(await f.text(), game.data ?? null);
    if (out.error || !out.data) { setMsg(out.error ?? '讀取失敗'); return; }
    await game.replaceAll(out.data);
    onDone?.();
  };

  return (
    <div class="page">
      {!replacing && (
        <div class="card hero">
          <h1>籃球總經理模擬</h1>
          <p>第一次使用，請匯入你的 <code>players.csv</code>。名單只會存在這台裝置，不會上傳到任何地方。</p>
        </div>
      )}
      <div class="card">
        <label class="btn primary block file">
          選擇 players.csv
          <input type="file" accept=".csv,text/csv" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) onCsv(f); }} />
        </label>
        {!replacing && (
          <label class="btn block file">
            或匯入存檔（.json）
            <input type="file" accept=".json,application/json" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) onSave(f); }} />
          </label>
        )}
        {msg && <p class="error">{msg}</p>}
      </div>

      {res && (
        <div class="card">
          <h2>{fileName}</h2>
          {res.ok ? (
            <p class="ok">✓ 讀取成功：{res.players.length} 位球員、{res.teams.length} 隊。</p>
          ) : (
            <p class="error">無法匯入，請修正以下問題後再試（不會自動補值或改值）：</p>
          )}
          {res.errors.length > 0 && (
            <ul class="issues">
              {res.errors.slice(0, 50).map((e) => <li>{e.row ? `第 ${e.row} 列` : ''}{e.column ? `「${e.column}」` : ''} {e.message}</li>)}
              {res.errors.length > 50 && <li>…還有 {res.errors.length - 50} 個問題</li>}
            </ul>
          )}
          {res.warnings.length > 0 && (
            <ul class="issues warn">{res.warnings.slice(0, 20).map((e) => <li>{e.row ? `第 ${e.row} 列 ` : ''}{e.message}</li>)}</ul>
          )}
          {res.extraColumns.length > 0 && <p class="muted">未使用的欄位：{res.extraColumns.join('、')}</p>}
          {res.ok && (
            <>
              <label class="field">
                <span>你要控制的球隊</span>
                <select value={myTeam} onChange={(e) => setMyTeam((e.target as HTMLSelectElement).value)}>
                  {res.teams.map((t) => <option value={t.name}>{t.name}（{t.conf === 'E' ? '東區' : '西區'}）</option>)}
                </select>
              </label>
              <p class="muted">東西區依 CSV 中球隊出現的順序：前 {Math.ceil(res.teams.length / 2)} 隊為東區，之後可在設定調整。</p>
              {replacing && (
                <label class="check"><input type="checkbox" checked={keepEdits} onChange={(e) => setKeepEdits((e.target as HTMLInputElement).checked)} /> 保留 player_id 相同球員的修改</label>
              )}
              {replacing && <p class="muted">重新匯入會清除目前賽季與輪替設定。</p>}
              <button class="btn primary block" onClick={async () => { await game.importCsv(res, fileName, myTeam, keepEdits); onDone?.(); }}>開始</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
