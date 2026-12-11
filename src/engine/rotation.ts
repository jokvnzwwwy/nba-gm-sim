// 自動排先發與輪替：依位置與 overall。使用者可手動調整順序。
import { POSITIONS, type Player, type Rotation } from './types';

/** 依上場順序（第 1–12 位）分配的目標上場分鐘，總和 240 */
export const MINUTES_TEMPLATE = [34, 33, 33, 31, 30, 22, 18, 15, 12, 8, 4, 0, 0, 0, 0];

export function autoRotation(roster: Player[]): Rotation {
  const left = [...roster].sort((a, b) => b.overall - a.overall);
  const starters: Player[] = [];
  for (const pos of POSITIONS) {
    const i = left.findIndex((p) => p.position === pos);
    if (i >= 0) starters.push(left.splice(i, 1)[0]);
  }
  while (starters.length < 5 && left.length) starters.push(left.shift()!);
  return { order: [...starters, ...left].map((p) => p.id), manual: false };
}

/** 確保輪替與目前名單一致：移除不在隊上的人，補上新加入的人 */
export function reconcileRotation(rot: Rotation | undefined, roster: Player[]): Rotation {
  if (!rot || !rot.manual) return autoRotation(roster);
  const ids = new Set(roster.map((p) => p.id));
  const order = rot.order.filter((id) => ids.has(id));
  const rest = roster.filter((p) => !order.includes(p.id)).sort((a, b) => b.overall - a.overall);
  return { order: [...order, ...rest.map((p) => p.id)], manual: true };
}

export function targetMinutes(rot: Rotation): Map<string, number> {
  const m = new Map<string, number>();
  rot.order.forEach((id, i) => m.set(id, MINUTES_TEMPLATE[i] ?? 0));
  return m;
}
