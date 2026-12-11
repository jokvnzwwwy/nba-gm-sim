// 遊戲狀態：讀寫 IndexedDB，組出「世界 + 我的修改」後的聯盟。
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  absoluteEditToDelta, buildLeague, createWorld, defaultSettings, editFromValues, startSeasonState,
  type EditableKey, type Edits, type ImportResult, type League, type Player, type Rotation, type SeasonState,
  type Settings, type SimTarget, type World,
} from '../engine';
import { runSim } from '../simClient';
import { dbClear, dbGet, dbSet } from '../store/db';
import type { BaseData, GameData } from '../store/save';

const KEYS = ['base', 'edits', 'rotations', 'season', 'settings', 'world'] as const;
const randomSeed = () => (Math.random() * 2 ** 31) | 0;

/** 舊版（第一階段）資料：修改是絕對值、沒有世界 → 轉換 */
export function migrate(raw: Partial<GameData> & { base: BaseData }): GameData {
  const base = raw.base;
  let edits = raw.edits ?? {};
  let world = raw.world;
  if (!world) {
    world = createWorld(base.players, base.teams, randomSeed());
    const converted: Edits = {};
    for (const [id, e] of Object.entries(edits)) {
      const bp = base.players.find((p) => p.id === id);
      const d = bp ? absoluteEditToDelta(bp, e) : undefined;
      if (d) converted[id] = d;
    }
    edits = converted;
  }
  const s = raw.settings as Partial<Settings> | undefined;
  const settings: Settings = { ...defaultSettings(s?.myTeam ?? base.teams[0].name), ...s };
  return { base, edits, rotations: raw.rotations ?? {}, season: raw.season ?? null, settings, world };
}

export function leagueOf(d: GameData): League {
  return buildLeague(d.world, d.base.teams, d.edits, d.rotations, d.settings);
}

export function useGame() {
  const [data, setData] = useState<GameData | null | undefined>(undefined);
  const [busy, setBusy] = useState<{ games: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    Promise.all(KEYS.map((k) => dbGet<unknown>(k))).then(async ([base, edits, rotations, season, settings, world]) => {
      if (!base) { setData(null); return; }
      const d = migrate({ base: base as BaseData, edits: edits as Edits, rotations: rotations as Record<string, Rotation>, season: season as SeasonState, settings: settings as Settings, world: world as World });
      if (!world) for (const k of KEYS) await dbSet(k, d[k]);
      if (!d.season) { d.season = startSeasonState(leagueOf(d), randomSeed()); await dbSet('season', d.season); }
      setData(d);
    }).catch((e) => { setError(`無法讀取本機資料：${e}`); setData(null); });
  }, []);

  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); } }, [toast]);

  const league = useMemo(() => (data ? leagueOf(data) : null), [data]);

  const update = useCallback(async (patch: Partial<GameData>) => {
    setData((d) => (d ? { ...d, ...patch } : d));
    for (const [k, v] of Object.entries(patch)) await dbSet(k, v);
  }, []);

  const replaceAll = useCallback(async (raw: GameData) => {
    const d = migrate(raw);
    if (!d.season) d.season = startSeasonState(leagueOf(d), randomSeed());
    await dbClear();
    for (const k of KEYS) await dbSet(k, d[k]);
    setData(d);
  }, []);

  /** 修改世界：複製一份 → 執行 → 存檔 */
  const mutateWorld = useCallback(async (fn: (w: World, d: GameData) => void | string, extra?: (d: GameData, w: World) => Partial<GameData>) => {
    if (!data) return;
    const w = structuredClone(data.world);
    try {
      const msg = fn(w, data);
      await update({ world: w, ...(extra ? extra(data, w) : {}) });
      if (typeof msg === 'string' && msg) setToast(msg);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, [data, update]);

  const importCsv = useCallback(async (res: ImportResult, fileName: string, myTeam: string, keepEdits: boolean) => {
    const base: BaseData = { players: res.players, teams: res.teams, fileName, importedAt: new Date().toISOString() };
    const ids = new Set(res.players.map((p) => p.id));
    const edits: Edits = {};
    if (keepEdits && data) for (const [id, e] of Object.entries(data.edits)) if (ids.has(id)) edits[id] = e;
    const world = createWorld(base.players, base.teams, randomSeed());
    await replaceAll({ base, edits, rotations: {}, season: null, settings: defaultSettings(myTeam), world });
  }, [data, replaceAll]);

  /** 畫面給的是絕對值；存成相對於目前自然能力的差值 */
  const setEditValues = useCallback((id: string, values: Partial<Record<EditableKey, string | number>> | undefined) => {
    if (!data) return;
    const wp = data.world.players.find((p) => p.id === id);
    if (!wp) return;
    const edits = { ...data.edits };
    const d = values ? editFromValues(wp, values) : undefined;
    if (d) edits[id] = d; else delete edits[id];
    return update({ edits });
  }, [data, update]);

  const setRotation = useCallback((team: string, rot: Rotation | undefined) => {
    if (!data) return;
    const rotations = { ...data.rotations };
    if (rot) rotations[team] = rot; else delete rotations[team];
    return update({ rotations });
  }, [data, update]);

  const setSettings = useCallback((s: Partial<Settings>) => data && update({ settings: { ...data.settings, ...s } }), [data, update]);

  const restartSeason = useCallback(() => {
    if (!league) return;
    return update({ season: startSeasonState(league, randomSeed()) });
  }, [league, update]);

  const simulate = useCallback(async (target: SimTarget) => {
    if (!data || !data.season || busy) return;
    setBusy({ games: 0 });
    try {
      const ctx = { world: data.world, teams: data.base.teams, edits: data.edits, rotations: data.rotations, settings: data.settings };
      const out = await runSim(ctx, data.season, target, (games) => setBusy({ games }));
      await update({ season: out.season, world: out.world });
    } catch (e) {
      setError(`模擬失敗：${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(null);
    }
  }, [data, busy, update]);

  const newSeasonAfterCamp = useCallback(async (w: World) => {
    if (!data) return;
    const d2: GameData = { ...data, world: w };
    await update({ world: w, season: startSeasonState(leagueOf(d2), randomSeed()) });
  }, [data, update]);

  const resetCareer = useCallback(async () => {
    if (!data) return;
    await replaceAll({ ...data, world: createWorld(data.base.players, data.base.teams, randomSeed()), season: null, rotations: {} });
  }, [data, replaceAll]);

  const clearAll = useCallback(async () => { await dbClear(); setData(null); }, []);

  const player = useCallback((id: string): Player | undefined => league?.players.find((p) => p.id === id) ?? data?.world.players.find((p) => p.id === id), [league, data]);

  return {
    data, league, busy, error, setError, toast, setToast, importCsv, setEditValues, setRotation, setSettings, restartSeason,
    simulate, replaceAll, clearAll, mutateWorld, update, newSeasonAfterCamp, resetCareer, player,
  };
}

export type Game = ReturnType<typeof useGame>;
