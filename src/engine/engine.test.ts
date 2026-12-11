// 引擎單元測試：只用測試內產生的假資料，不讀任何球員檔案。
import { describe, expect, it } from 'vitest';
import {
  ATTR_KEYS, POSITIONS, REQUIRED_COLUMNS, Rng, TEND_KEYS, advance, applyEdit, autoRotation, importPlayersCsv,
  makeSchedule, newSeason, normalizeEdit, playerTotals, standings, type League, type Team,
} from '.';

function fakeCsv(teams = 30, perTeam = 12, seed = 1): string {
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

function leagueFrom(csv: string): League {
  const r = importPlayersCsv(csv);
  expect(r.ok).toBe(true);
  return {
    teams: r.teams,
    players: r.players,
    rotations: Object.fromEntries(r.teams.map((t) => [t.name, autoRotation(r.players.filter((p) => p.team === t.name))])),
  };
}

describe('CSV 匯入', () => {
  it('讀入正確的檔案，並依出現順序分東西區', () => {
    const r = importPlayersCsv(fakeCsv());
    expect(r.ok).toBe(true);
    expect(r.players).toHaveLength(360);
    expect(r.teams.filter((t) => t.conf === 'E').map((t) => t.name)[0]).toBe('T01');
    expect(r.teams.find((t) => t.name === 'T16')!.conf).toBe('W');
  });
  it('缺欄位時列出來，不補值', () => {
    const csv = fakeCsv(2).replace('three_point,', '');
    const r = importPlayersCsv(csv);
    expect(r.ok).toBe(false);
    expect(r.errors[0].message).toContain('three_point');
  });
  it('空白與超出範圍的值會報錯', () => {
    const lines = fakeCsv(2).split('\r\n');
    const cells = lines[1].split(',');
    cells[10] = ''; cells[11] = '120';
    lines[1] = cells.join(',');
    const r = importPlayersCsv(lines.join('\n'));
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.message).join()).toMatch(/空白/);
    expect(r.errors.map((e) => e.message).join()).toMatch(/0–99/);
  });
});

describe('修改與 overall 重算', () => {
  const base = importPlayersCsv(fakeCsv(1)).players[0];
  it('沒改能力時 overall 不變', () => {
    expect(applyEdit(base, { name: 'X' }).overall).toBe(base.overall);
  });
  it('能力平均提高 36 分，overall +1', () => {
    const p = applyEdit(base, { three_point: Math.min(99, base.r.three_point + 36) });
    const gained = Math.min(99, base.r.three_point + 36) - base.r.three_point;
    expect(p.overall).toBe(Math.round(base.overall + gained / 36));
  });
  it('normalizeEdit 去掉與原值相同的欄位', () => {
    expect(normalizeEdit(base, { layup: base.r.layup })).toBeUndefined();
    expect(normalizeEdit(base, { layup: base.r.layup + 1 })).toEqual({ layup: base.r.layup + 1 });
  });
});

describe('賽程', () => {
  it('每隊 82 場、主客各 41', () => {
    const teams: Team[] = Array.from({ length: 30 }, (_, i) => ({ name: `T${i}`, conf: i < 15 ? 'E' : 'W' }));
    const sch = makeSchedule(teams, new Rng(7));
    expect(sch).toHaveLength(1230);
    for (const t of teams) {
      expect(sch.filter((g) => g.home === t.name)).toHaveLength(41);
      expect(sch.filter((g) => g.away === t.name)).toHaveLength(41);
    }
    const days = new Map<number, Set<string>>();
    for (const g of sch) {
      const d = days.get(g.day) ?? new Set();
      expect(d.has(g.home) || d.has(g.away)).toBe(false);
      d.add(g.home); d.add(g.away); days.set(g.day, d);
    }
  });
});

describe('賽季', () => {
  it('完整跑完例行賽、附加賽、季後賽，並可重現', () => {
    const league = leagueFrom(fakeCsv());
    const a = newSeason(league, 42);
    advance(league, a, { kind: 'endPlayoffs' });
    expect(a.phase).toBe('done');
    expect(a.champion).toBeTruthy();
    const st = standings(league, a);
    for (const r of [...st.E, ...st.W]) expect(r.w + r.l).toBe(82);
    expect(a.seeds!.E).toHaveLength(8);
    expect(a.series.filter((s) => s.round === 1)).toHaveLength(8);
    const b = newSeason(league, 42);
    advance(league, b, { kind: 'days', n: 30 });
    advance(league, b, { kind: 'endPlayoffs' });
    expect(b.champion).toBe(a.champion);
    const tot = playerTotals(a, 'reg');
    const anyPlayer = [...tot.values()][0];
    expect(anyPlayer.gp).toBeGreaterThan(0);
    for (const g of a.results) {
      const h = g.box.filter(([id]) => league.players.find((p) => p.id === id)!.team === g.home).reduce((s, row) => s + (row[4] as number), 0);
      expect(h).toBe(g.hs); // 球員得分加總等於球隊得分
    }
  }, 60000);
  it('能力提高會讓球隊贏更多', () => {
    const league = leagueFrom(fakeCsv());
    const boosted: League = {
      ...league,
      players: league.players.map((p) => (p.team === 'T01' ? applyEdit(p, Object.fromEntries(ATTR_KEYS.map((k) => [k, Math.min(99, p.r[k] + 15)]))) : p)),
    };
    let base = 0, up = 0;
    for (let i = 0; i < 3; i++) {
      const s1 = newSeason(league, i); advance(league, s1, { kind: 'endRegular' });
      const s2 = newSeason(boosted, i); advance(boosted, s2, { kind: 'endRegular' });
      base += standings(league, s1).E.find((r) => r.team === 'T01')!.w;
      up += standings(boosted, s2).E.find((r) => r.team === 'T01')!.w;
    }
    expect(up).toBeGreaterThan(base + 20);
  }, 60000);
});
