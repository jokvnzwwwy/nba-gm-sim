// 屬性 → 能力的換算、修改的套用、overall 重算。
import { ATTR_KEYS, TEND_KEYS, type AttrKey, type EditableKey, type Edits, type Player, type PlayerEdit, type Position, type Ratings } from './types';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const attrMean = (r: Record<AttrKey, number>) => ATTR_KEYS.reduce((s, k) => s + r[k], 0) / ATTR_KEYS.length;

/**
 * 修改後 overall = CSV 原值 + (修改後 36 項平均 − 原始 36 項平均)，四捨五入。
 * 沒改過能力值的球員，overall 與 CSV 完全一致。
 */
export function recomputeOverall(base: Player, r: Ratings): number {
  const delta = attrMean(r) - attrMean(base.r);
  if (Math.abs(delta) < 1e-9) return base.overall;
  return clamp(Math.round(base.overall + delta), 0, 99);
}

const NUM_FIELDS = ['age', 'height_cm', 'potential'] as const;

/** 套用修改（差值）。名字、位置為直接取代。 */
export function applyEdit(base: Player, edit: PlayerEdit | undefined): Player {
  if (!edit || Object.keys(edit).length === 0) return base;
  const r = { ...base.r };
  for (const k of [...ATTR_KEYS, ...TEND_KEYS]) if (edit[k] !== undefined) r[k] = clamp(Math.round(base.r[k] + Number(edit[k])), 0, 99);
  const p: Player = {
    ...base,
    r,
    name: edit.name !== undefined ? String(edit.name) : base.name,
    position: (edit.position as Position) ?? base.position,
    age: edit.age !== undefined ? base.age + Number(edit.age) : base.age,
    height_cm: edit.height_cm !== undefined ? base.height_cm + Number(edit.height_cm) : base.height_cm,
    potential: edit.potential !== undefined ? clamp(base.potential + Number(edit.potential), 0, 99) : base.potential,
  };
  p.overall = recomputeOverall(base, r);
  return p;
}

export function applyEdits(base: Player[], edits: Edits): Player[] {
  return base.map((p) => applyEdit(p, edits[p.id]));
}

/** 把畫面上的絕對值轉成差值；與原值相同的欄位會被移除。沒有差異就回傳 undefined。 */
export function editFromValues(base: Player, values: Partial<Record<EditableKey, string | number>>): PlayerEdit | undefined {
  const out: PlayerEdit = {};
  for (const [k, v] of Object.entries(values) as [EditableKey, string | number][]) {
    if (v === undefined) continue;
    if (k === 'name' || k === 'position') { if (v !== base[k]) out[k] = v; continue; }
    const orig = (NUM_FIELDS as readonly string[]).includes(k) ? (base as unknown as Record<string, number>)[k] : base.r[k as keyof Ratings];
    const d = Math.round(Number(v)) - orig;
    if (d !== 0) out[k] = d;
  }
  return Object.keys(out).length ? out : undefined;
}

/** 把有效球員的所有可編輯欄位讀成絕對值 */
export function editableValues(p: Player): Record<EditableKey, string | number> {
  const v: Record<string, string | number> = { name: p.name, position: p.position, age: p.age, height_cm: p.height_cm, potential: p.potential };
  for (const k of [...ATTR_KEYS, ...TEND_KEYS]) v[k] = p.r[k];
  return v as Record<EditableKey, string | number>;
}

/** 舊版（v1）存檔的修改是絕對值，轉成差值 */
export function absoluteEditToDelta(base: Player, abs: PlayerEdit): PlayerEdit | undefined {
  return editFromValues(base, abs);
}

/** 身高換算到 0–99：184 cm → 0，217 cm → 99（CSV 的範圍） */
export const heightScore = (cm: number) => clamp(((cm - 184) / (217 - 184)) * 99, 0, 99);

/** 組合能力（0–99）。權重即計畫書 2.1 節。 */
export interface Composite {
  finish: number; mid: number; three: number; post: number; drive: number;
  playmake: number; security: number; perD: number; intD: number;
  stealC: number; blockC: number; orebC: number; drebC: number; ft: number;
  shotIq: number; offCons: number; defCons: number; stamina: number; speed: number;
}

export function composite(p: Player): Composite {
  const r = p.r;
  const h = heightScore(p.height_cm);
  return {
    finish: 0.3 * r.layup + 0.2 * r.close_shot + 0.15 * r.driving_dunk + 0.1 * r.standing_dunk + 0.1 * r.strength + 0.1 * r.vertical + 0.05 * r.hands,
    mid: 0.6 * r.mid_range + 0.2 * r.shot_iq + 0.2 * r.offensive_consistency,
    three: 0.7 * r.three_point + 0.15 * r.shot_iq + 0.15 * r.offensive_consistency,
    post: 0.3 * r.post_control + 0.25 * r.post_hook + 0.25 * r.post_fade + 0.2 * r.strength,
    drive: 0.35 * r.ball_handle + 0.3 * r.speed_with_ball + 0.2 * r.agility + 0.15 * r.speed,
    playmake: 0.35 * r.pass_accuracy + 0.35 * r.pass_iq + 0.3 * r.vision,
    security: 0.4 * r.ball_handle + 0.3 * r.hands + 0.3 * r.pass_accuracy,
    perD: 0.45 * r.perimeter_defense + 0.2 * r.agility + 0.15 * r.speed + 0.2 * r.defensive_consistency,
    intD: 0.45 * r.interior_defense + 0.2 * r.strength + 0.15 * h + 0.2 * r.help_defense_iq,
    stealC: 0.6 * r.steal + 0.4 * r.pass_perception,
    blockC: 0.6 * r.block + 0.2 * r.vertical + 0.2 * h,
    orebC: 0.6 * r.offensive_rebound + 0.15 * r.strength + 0.15 * r.vertical + 0.1 * r.hustle,
    drebC: 0.6 * r.defensive_rebound + 0.15 * r.strength + 0.15 * r.vertical + 0.1 * r.hustle,
    ft: r.free_throw,
    shotIq: r.shot_iq,
    offCons: r.offensive_consistency,
    defCons: r.defensive_consistency,
    stamina: r.stamina,
    speed: r.speed,
  };
}
