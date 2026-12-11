// 測試用假資料產生器（不讀任何真實檔案）
import { ATTR_KEYS, POSITIONS, REQUIRED_COLUMNS, Rng, TEND_KEYS } from '..';

export function fakeCsv(teams = 30, perTeam = 12, seed = 1): string {
  const rng = new Rng(seed);
  const lines = [REQUIRED_COLUMNS.join(',')];
  let id = 1;
  for (let t = 1; t <= teams; t++) {
    for (let i = 0; i < perTeam; i++) {
      const pos = POSITIONS[i % 5];
      const ovr = 60 + rng.int(30);
      const vals: (string | number)[] = [id, `P${id}`, `T${String(t).padStart(2, '0')}`, pos, 20 + rng.int(14), 185 + rng.int(30), ovr, ovr + rng.int(5)];
      for (let k = 0; k < ATTR_KEYS.length; k++) vals.push(Math.min(99, Math.max(30, ovr + rng.int(21) - 10)));
      for (let k = 0; k < TEND_KEYS.length; k++) vals.push(rng.int(100));
      lines.push(vals.join(','));
      id++;
    }
  }
  return '﻿' + lines.join('\r\n');
}

