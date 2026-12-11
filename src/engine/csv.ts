// 讀取並驗證 players.csv。不補值、不改值：有問題就列出來，讓使用者決定。
import { ATTR_KEYS, POSITIONS, REQUIRED_COLUMNS, TEND_KEYS, type Player, type Position, type Ratings, type Team } from './types';

export interface ImportIssue {
  row?: number; // 1-based 資料列（不含標題）
  column?: string;
  message: string;
}

export interface ImportResult {
  ok: boolean;
  players: Player[];
  teams: Team[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
  extraColumns: string[];
}

/** RFC 4180 風格的 CSV 解析，支援引號與跨行欄位 */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const NUMERIC = ['age', 'height_cm', 'overall', 'potential', ...ATTR_KEYS, ...TEND_KEYS];
const RATING_RANGE = new Set<string>(['overall', 'potential', ...ATTR_KEYS, ...TEND_KEYS]);

export function importPlayersCsv(text: string): ImportResult {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const rows = parseCsv(text);
  if (rows.length < 2) {
    return { ok: false, players: [], teams: [], errors: [{ message: '檔案沒有資料列。' }], warnings, extraColumns: [] };
  }
  const header = rows[0].map((h) => h.trim());
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  const extraColumns = header.filter((h) => !REQUIRED_COLUMNS.includes(h));
  if (missing.length) {
    errors.push({ message: `缺少欄位：${missing.join('、')}` });
    return { ok: false, players: [], teams: [], errors, warnings, extraColumns };
  }
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  const players: Player[] = [];
  const seenIds = new Set<string>();
  const teamOrder: string[] = [];

  rows.slice(1).forEach((cells, i) => {
    const rowNo = i + 1;
    const get = (c: string) => (cells[idx[c]] ?? '').trim();
    let rowOk = true;
    for (const c of REQUIRED_COLUMNS) {
      if (get(c) === '') { errors.push({ row: rowNo, column: c, message: '空白' }); rowOk = false; }
    }
    const nums: Record<string, number> = {};
    for (const c of NUMERIC) {
      const raw = get(c);
      if (raw === '') continue;
      const v = Number(raw);
      if (!Number.isFinite(v) || !Number.isInteger(v)) {
        errors.push({ row: rowNo, column: c, message: `不是整數：「${raw}」` }); rowOk = false; continue;
      }
      if (RATING_RANGE.has(c) && (v < 0 || v > 99)) {
        errors.push({ row: rowNo, column: c, message: `超出 0–99：${v}` }); rowOk = false;
      }
      nums[c] = v;
    }
    const pos = get('position');
    if (pos && !POSITIONS.includes(pos as Position)) {
      errors.push({ row: rowNo, column: 'position', message: `無法辨識的位置：「${pos}」（需為 PG/SG/SF/PF/C）` }); rowOk = false;
    }
    const id = get('player_id');
    if (id && seenIds.has(id)) { errors.push({ row: rowNo, column: 'player_id', message: `重複的 player_id：${id}` }); rowOk = false; }
    seenIds.add(id);
    if (!rowOk) return;
    if (nums.potential < nums.overall) warnings.push({ row: rowNo, column: 'potential', message: 'potential 低於 overall' });
    const team = get('team');
    if (!teamOrder.includes(team)) teamOrder.push(team);
    const r = {} as Ratings;
    for (const k of [...ATTR_KEYS, ...TEND_KEYS]) r[k] = nums[k];
    players.push({
      id, name: get('name'), team, position: pos as Position,
      age: nums.age, height_cm: nums.height_cm, overall: nums.overall, potential: nums.potential, r,
    });
  });

  // 東西區：CSV 中先出現的一半球隊為東區（使用者決定，2026-12-11）
  const half = Math.ceil(teamOrder.length / 2);
  const teams: Team[] = teamOrder.map((name, i) => ({ name, conf: i < half ? 'E' : 'W' }));
  if (teamOrder.length !== 30) warnings.push({ message: `球隊數為 ${teamOrder.length}，不是 30 隊；賽程會依實際隊數調整。` });
  const counts = new Map<string, number>();
  for (const p of players) counts.set(p.team, (counts.get(p.team) ?? 0) + 1);
  for (const [t, n] of counts) if (n < 8) errors.push({ message: `「${t}」只有 ${n} 人，至少需要 8 人才能比賽。` });

  return { ok: errors.length === 0, players, teams, errors, warnings, extraColumns };
}
