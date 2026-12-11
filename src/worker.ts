// 模擬在 Web Worker 中執行，畫面不會卡住。
import { advance, runLabSeason, tryAiTrade, buildLeague, type LabSeason, type League, type SeasonState, type SimTarget, type Settings, type Team, type World, type Edits, type Rotation } from './engine';

export interface CareerCtx { world: World; teams: Team[]; edits: Edits; rotations: Record<string, Rotation>; settings: Settings }

export type WorkerRequest =
  | { id: number; type: 'advance'; ctx: CareerCtx; season: SeasonState; target: SimTarget }
  | { id: number; type: 'lab'; league: League; seeds: number[]; track: string[] };
export type WorkerResponse =
  | { id: number; type: 'progress'; games: number }
  | { id: number; type: 'done'; season: SeasonState; world: World; games: number }
  | { id: number; type: 'labProgress'; done: number }
  | { id: number; type: 'labDone'; results: LabSeason[] }
  | { id: number; type: 'error'; message: string };

const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  try {
    if (req.type === 'lab') {
      const out: LabSeason[] = [];
      for (const seed of req.seeds) {
        out.push(runLabSeason(req.league, seed, req.track));
        post({ id: req.id, type: 'labProgress', done: out.length });
      }
      post({ id: req.id, type: 'labDone', results: out });
      return;
    }
    const { ctx, season } = req;
    let league = buildLeague(ctx.world, ctx.teams, ctx.edits, ctx.rotations, ctx.settings);
    let last = 0;
    const games = advance(league, season, req.target, (n) => {
      if (n - last >= 40) { last = n; post({ id: req.id, type: 'progress', games: n }); }
    }, (day, rng) => {
      // AI 互相交易：交易截止日前，每 7 天有機會發生一次
      if (!ctx.settings.aiTrades || day >= (season.deadlineDay ?? 0) || day % 7 !== 0 || !rng.chance(0.5)) return;
      const text = tryAiTrade(ctx.world, ctx.settings, rng, day);
      if (text) {
        (season.transactions ??= []).push({ day, text });
        const fresh = buildLeague(ctx.world, ctx.teams, ctx.edits, ctx.rotations, ctx.settings);
        league.players = fresh.players; league.rotations = fresh.rotations;
      }
    });
    void league;
    post({ id: req.id, type: 'done', season, world: ctx.world, games });
  } catch (e) {
    post({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
