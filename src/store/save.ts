// 存檔格式：可匯出成一個 JSON 檔，在手機與電腦之間搬移。
import type { Edits, Player, Rotation, SeasonState, Settings, Team, World } from '../engine';
export type { Settings };

export interface BaseData {
  players: Player[]; // CSV 原始值，匯入後不再修改
  teams: Team[];
  fileName: string;
  importedAt: string;
}

export interface GameData {
  base: BaseData;
  edits: Edits;
  rotations: Record<string, Rotation>;
  season: SeasonState | null;
  settings: Settings;
  world: World;
}

export interface SaveFile {
  app: 'nba-gm-sim';
  version: 1 | 2;
  kind: 'full' | 'edits';
  exportedAt: string;
  base?: BaseData;
  edits: Edits;
  rotations: Record<string, Rotation>;
  season?: SeasonState | null;
  settings: Settings;
  world?: World;
}

export function makeSaveFile(d: GameData, kind: 'full' | 'edits'): SaveFile {
  const f: SaveFile = { app: 'nba-gm-sim', version: 2, kind, exportedAt: new Date().toISOString(), edits: d.edits, rotations: d.rotations, settings: d.settings };
  if (kind === 'full') { f.base = d.base; f.season = d.season; f.world = d.world; }
  return f;
}

/** 讀入存檔。只含修改的存檔會套用到目前的原始名單上。 */
export function readSaveFile(text: string, current: GameData | null): { data?: GameData; error?: string; note?: string } {
  let f: SaveFile;
  try { f = JSON.parse(text); } catch { return { error: '不是有效的 JSON 檔。' }; }
  if (f?.app !== 'nba-gm-sim') return { error: '這不是本遊戲的存檔。' };
  if (f.version !== 1 && f.version !== 2) return { error: `不支援的存檔版本：${f.version}` };
  if (f.kind === 'full') {
    if (!f.base) return { error: '完整存檔缺少原始名單。' };
    // 第一版存檔沒有 world，讀入後由 migrate() 建立並把修改轉成差值
    return { data: { base: f.base, edits: f.edits ?? {}, rotations: f.rotations ?? {}, season: f.season ?? null, settings: f.settings, world: f.world as World } };
  }
  if (!current) return { error: '這是「只有修改」的存檔，請先匯入 players.csv 或完整存檔。' };
  if (f.version === 1) return { error: '這是舊版「只有修改」的存檔，請改用完整存檔。' };
  const ids = new Set(current.world.players.map((p) => p.id));
  const edits: Edits = {};
  let skipped = 0;
  for (const [id, e] of Object.entries(f.edits ?? {})) { if (ids.has(id)) edits[id] = e; else skipped++; }
  return {
    data: { ...current, edits, rotations: f.rotations ?? current.rotations, settings: { ...current.settings, ...f.settings } },
    note: skipped ? `有 ${skipped} 位球員在目前名單中找不到，已略過。` : undefined,
  };
}
