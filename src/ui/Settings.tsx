import { useState } from 'preact/hooks';
import type { League } from '../engine';
import { makeSaveFile, readSaveFile } from '../store/save';
import { ImportScreen } from './Import';
import type { Game } from './state';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsTab({ game, league }: { game: Game; league: League }) {
  const d = game.data!;
  const [confirm, setConfirm] = useState<null | 'revert' | 'clear' | 'season'>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reimport, setReimport] = useState(false);
  const editCount = Object.keys(d.edits).length;
  const stamp = new Date().toISOString().slice(0, 10);

  if (reimport) {
    return (
      <div class="page">
        <button class="btn small" onClick={() => setReimport(false)}>← 返回設定</button>
        <ImportScreen game={game} replacing onDone={() => { setReimport(false); setMsg('已重新匯入名單。'); }} />
      </div>
    );
  }

  const ask = (kind: 'revert' | 'clear' | 'season', label: string, run: () => unknown) => confirm === kind ? (
    <div class="confirm">
      <span>確定要{label}？</span>
      <button class="btn small danger" onClick={async () => { await run(); setConfirm(null); setMsg(`已${label}。`); }}>確定</button>
      <button class="btn small" onClick={() => setConfirm(null)}>取消</button>
    </div>
  ) : <button class="btn block" onClick={() => setConfirm(kind)}>{label}</button>;

  return (
    <div class="page">
      {msg && <div class="card ok">{msg}</div>}
      <div class="card">
        <h3>我的球隊</h3>
        <select value={d.settings.myTeam} onChange={(e) => game.setSettings({ myTeam: (e.target as HTMLSelectElement).value })}>
          {league.teams.map((t) => <option value={t.name}>{t.name}</option>)}
        </select>
      </div>

      <div class="card">
        <h3>存檔</h3>
        <p class="muted small">存檔可以在手機和電腦之間搬移。完整存檔包含原始名單；只匯出修改則不含名單，需要對方裝置已有同一份名單。</p>
        <button class="btn primary block" onClick={() => download(`nba-gm-完整存檔-${stamp}.json`, JSON.stringify(makeSaveFile(d, 'full')))}>匯出完整存檔</button>
        <button class="btn block" onClick={() => download(`nba-gm-修改-${stamp}.json`, JSON.stringify(makeSaveFile(d, 'edits')))}>只匯出修改（{editCount} 位球員）</button>
        <label class="btn block file">
          匯入存檔
          <input type="file" accept=".json,application/json" onChange={async (e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (!f) return;
            const out = readSaveFile(await f.text(), d);
            if (out.error || !out.data) { setMsg(out.error ?? '讀取失敗'); return; }
            await game.replaceAll(out.data);
            setMsg(`存檔已匯入。${out.note ?? ''}`);
          }} />
        </label>
      </div>

      <div class="card">
        <h3>修改與賽季</h3>
        <p class="muted small">目前有 {editCount} 位球員被修改。原始名單（{d.base.fileName}）永遠保留，可一鍵還原。</p>
        {ask('revert', '還原所有球員修改', () => game.replaceAll({ ...d, edits: {} }))}
        {ask('season', '重新開始本賽季', () => game.startNewSeason())}
        <button class="btn block" onClick={() => setReimport(true)}>重新匯入 players.csv</button>
      </div>

      <div class="card">
        <h3>東西區</h3>
        <p class="muted small">點一下切換。改動會在下一個新賽季的賽程生效。</p>
        <div class="chips">
          {league.teams.map((t) => (
            <button class={`chip ${t.conf === 'E' ? 'east' : 'west'}`} onClick={() => game.setSettings({ confOverrides: { ...d.settings.confOverrides, [t.name]: t.conf === 'E' ? 'W' : 'E' } })}>
              {t.conf === 'E' ? '東' : '西'} · {t.name}
            </button>
          ))}
        </div>
      </div>

      <div class="card">
        <h3>資料</h3>
        <p class="muted small">所有資料只存在這台裝置的瀏覽器裡，不會上傳。</p>
        {ask('clear', '刪除這台裝置上的所有資料', () => game.clearAll())}
      </div>
    </div>
  );
}
