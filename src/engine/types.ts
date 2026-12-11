// 模擬引擎的資料型別。引擎不碰 DOM，可在 Web Worker 或 Node 執行。

export const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'] as const;
export type Position = (typeof POSITIONS)[number];

/** 36 項能力值，順序與 players.csv 相同 */
export const ATTR_KEYS = [
  'layup', 'standing_dunk', 'driving_dunk', 'close_shot', 'mid_range', 'three_point',
  'free_throw', 'post_hook', 'post_fade', 'post_control', 'draw_foul', 'shot_iq',
  'ball_handle', 'speed_with_ball', 'hands', 'pass_accuracy', 'pass_iq', 'vision',
  'offensive_consistency', 'interior_defense', 'perimeter_defense', 'steal', 'block',
  'offensive_rebound', 'defensive_rebound', 'help_defense_iq', 'pass_perception',
  'defensive_consistency', 'speed', 'agility', 'strength', 'vertical', 'stamina',
  'intangibles', 'hustle', 'durability',
] as const;
export type AttrKey = (typeof ATTR_KEYS)[number];

export const TEND_KEYS = [
  'tend_shot', 'tend_three', 'tend_mid', 'tend_drive', 'tend_post', 'tend_pass',
  'tend_steal', 'tend_block',
] as const;
export type TendKey = (typeof TEND_KEYS)[number];

export const BASIC_KEYS = [
  'player_id', 'name', 'team', 'position', 'age', 'height_cm', 'overall', 'potential',
] as const;

export const REQUIRED_COLUMNS: readonly string[] = [...BASIC_KEYS, ...ATTR_KEYS, ...TEND_KEYS];

export type Ratings = Record<AttrKey | TendKey, number>;

export interface Player {
  id: string;
  name: string;
  team: string;
  position: Position;
  age: number;
  height_cm: number;
  overall: number;
  potential: number;
  r: Ratings;
  /** 選秀資訊（由本遊戲產生的新秀才有） */
  draft?: { year: number; pick: number; team: string };
  /** 潛力是否對玩家隱藏（新秀進聯盟後，隨上場逐年揭露） */
  hiddenPot?: boolean;
  /** 已在聯盟打了幾季 */
  seasons?: number;
}

/** 可以由使用者修改的欄位 */
export type EditableKey = 'name' | 'position' | 'age' | 'height_cm' | 'potential' | AttrKey | TendKey;
/** 修改以「差值」儲存（名字、位置除外），所以球員逐年成長後，你的修改仍疊加在上面 */
export type PlayerEdit = Partial<Record<EditableKey, string | number>>;
export type Edits = Record<string, PlayerEdit>;

export type Conference = 'E' | 'W';

export interface Team {
  name: string;
  conf: Conference;
}

export interface Rotation {
  /** 依上場順序排列的球員 id，前 5 位為先發 */
  order: string[];
  /** 使用者是否手動調整過 */
  manual: boolean;
}

export interface Tactics {
  pace: number; // -2..2
  three: number; // -2..2
  defense: number; // -2..2 防守積極度
}

export interface League {
  teams: Team[];
  players: Player[]; // 已套用修改的「有效」球員
  rotations: Record<string, Rotation>;
  tactics?: Record<string, Tactics>;
  /** 是否啟用傷病 */
  injuries?: boolean;
}

export const STAT_KEYS = [
  'gp', 'gs', 'min', 'pts', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta',
  'orb', 'drb', 'ast', 'stl', 'blk', 'tov', 'pf',
] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type StatLine = Record<StatKey, number>;

export interface GameResult {
  id: number;
  day: number;
  home: string;
  away: string;
  hs: number;
  as: number;
  ot: number;
  kind: 'reg' | 'playin' | 'playoff';
  /** 每位球員的數據 [playerId, ...STAT_KEYS 的值] */
  box: Array<[string, ...number[]]>;
}

export interface ScheduledGame {
  id: number;
  day: number;
  home: string;
  away: string;
}

export interface Series {
  id: string;
  round: number; // 1–4，4 為總冠軍賽
  conf: Conference | 'F';
  high: string; // 高種子（主場優勢）
  low: string;
  highSeed: number;
  lowSeed: number;
  winsHigh: number;
  winsLow: number;
  games: number[]; // GameResult id
  winner?: string;
}

export interface PlayInGame {
  id: string;
  conf: Conference;
  home: string;
  away: string;
  homeSeed: number;
  awaySeed: number;
  gameId?: number;
  winner?: string;
  loser?: string;
}

export type Phase = 'regular' | 'playin' | 'playoffs' | 'done';

export interface SeasonState {
  seed: number;
  rngState: number;
  phase: Phase;
  day: number;
  schedule: ScheduledGame[];
  results: GameResult[];
  playIn: PlayInGame[];
  series: Series[];
  champion?: string;
  seeds?: Record<Conference, string[]>; // 季後賽 1–8 種子
  /** 傷兵：球員 id → 剩餘缺陣場數 */
  injured?: Record<string, { games: number; level: 1 | 2 | 3 }>;
  /** 交易紀錄（AI 互相交易也會記錄） */
  transactions?: Array<{ day: number; text: string }>;
  /** 交易截止日 */
  deadlineDay?: number;
}

export interface StandingRow {
  team: string;
  conf: Conference;
  w: number;
  l: number;
  pf: number;
  pa: number;
  home: [number, number];
  away: [number, number];
  confRec: [number, number];
  streak: number; // 正數連勝，負數連敗
  last10: [number, number];
  gb: number;
  rank: number;
}
