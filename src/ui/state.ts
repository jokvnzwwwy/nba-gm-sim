// 遊戲狀態：讀寫 IndexedDB，組出「原始名單 + 我的修改」後的有效聯盟。
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  applyEdits, newSeason, normalizeEdit, reconcileRotation, type Edits, type ImportResult, type League,
  type PlayerEdit, type Rotation, type SeasonState, type SimTarget,
} from '../engine';
import { runSim } from '../simClient';
import { dbClear, dbGet, dbSet } from '../store/db';
import type { BaseData, GameData, Settings } from '../store/save';

const KEYS = ['base', 'edits', 'rotations', 'season', 'settings'] as const;

export function buildLeague(d: GameData): League {
  const teams = d.base.teams.map((t) => ({ ...t, conf: d.settings.confOverrides[t.name] ?? t.conf }));
  const players = applyEdits(d.base.players, d.edits);
  const rotations: Record<string, Rotation> = {};
  for (const t of teams) rotations[t.name] = reconcileRotation(d.rotations[t.name], players.filter((p) => p.team === t.name));
  return { teams, players, rotations };
}

const randomSeed = () => (Math.random() * 2 ** 31) | 0;

export function useGame() {
  const [data, setData] = useState<GameData | null | undefined>(undefined);
  const [busy, setBusy] = useState<{ games: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all(KEYS.map((k) => dbGet<unknown>(k))).then(([base, edits, rotations, season, settings]) => {
      if (!base) { setData(null); return; }
      setData({
        base: base as BaseData,
        edits: (edits as Edits) ?? {},
        rotations: (rotations as Record<string, Rotation>) ?? {},
        season: (season as SeasonState) ?? null,
        settings: (settings as Settings) ?? { myTeam: (base as BaseData).teams[0].name, confOverrides: {} },
      });
    }).catch((e) => { setError(`無法讀取本機資料：${e}`); setData(null); });
  }, []);

  const league = useMemo(() => (data ? buildLeague(data) : null), [data]);

  const update = useCallback(async (patch: Partial<GameData>) => {
    setData((d) => (d ? { ...d, ...patch } : d));
    for (const [k, v] of Object.entries(patch)) await dbSet(k, v);
  }, []);

  const replaceAll = useCallback(async (d: GameData) => {
    await dbClear();
    const season = d.season ?? newSeason(buildLeague(d), randomSeed());
    const full = { ...d, season };
    for (const k of KEYS) await dbSet(k, full[k]);
    setData(full);
  }, []);

  const importCsv = useCallback(async (res: ImportResult, fileName: string, myTeam: string, keepEdits: boolean) => {
    const base: BaseData = { players: res.players, teams: res.teams, fileName, importedAt: new Date().toISOString() };
    const prev = data;
    const ids = new Set(res.players.map((p) => p.id));
    const edits: Edits = {};
    if (keepEdits && prev) for (const [id, e] of Object.entries(prev.edits)) if (ids.has(id)) edits[id] = e;
    await replaceAll({ base, edits, rotations: {}, season: null, settings: { myTeam, confOverrides: {} } });
  }, [data, replaceAll]);

  const setEdit = useCallback((id: string, edit: PlayerEdit | undefined) => {
    if (!data) return;
    const base = data.base.players.find((p) => p.id === id)!;
    const norm = edit ? normalizeEdit(base, edit) : undefined;
    const edits = { ...data.edits };
    if (norm) edits[id] = norm; else delete edits[id];
    return update({ edits });
  }, [data, update]);

  const setRotation = useCallback((team: string, rot: Rotation | undefined) => {
    if (!data) return;
    const rotations = { ...data.rotations };
    if (rot) rotations[team] = rot; else delete rotations[team];
    return update({ rotations });
  }, [data, update]);

  const setSettings = useCallback((s: Partial<Settings>) => data && update({ settings: { ...data.settings, ...s } }), [data, update]);

  const startNewSeason = useCallback(() => {
    if (!league) return;
    return update({ season: newSeason(league, randomSeed()) });
  }, [league, update]);

  const simulate = useCallback(async (target: SimTarget) => {
    if (!data || !league || busy) return;
    const season = data.season ?? newSeason(league, randomSeed());
    setBusy({ games: 0 });
    try {
      const next = await runSim(league, season, target, (games) => setBusy({ games }));
      await update({ season: next });
    } catch (e) {
      setError(`模擬失敗：${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }, [data, league, busy, update]);

  const clearAll = useCallback(async () => { await dbClear(); setData(null); }, []);

  return { data, league, busy, error, setError, importCsv, setEdit, setRotation, setSettings, startNewSeason, simulate, replaceAll, clearAll };
}

export type Game = ReturnType<typeof useGame>;
