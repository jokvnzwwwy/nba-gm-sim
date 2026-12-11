// 模擬在 Web Worker 中執行，畫面不會卡住。
import { advance, type League, type SeasonState, type SimTarget } from './engine';

export type WorkerRequest = { id: number; type: 'advance'; league: League; season: SeasonState; target: SimTarget };
export type WorkerResponse =
  | { id: number; type: 'progress'; games: number }
  | { id: number; type: 'done'; season: SeasonState; games: number }
  | { id: number; type: 'error'; message: string };

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const post = (m: WorkerResponse) => (self as unknown as Worker).postMessage(m);
  try {
    let last = 0;
    const games = advance(req.league, req.season, req.target, (n) => {
      if (n - last >= 40) { last = n; post({ id: req.id, type: 'progress', games: n }); }
    });
    post({ id: req.id, type: 'done', season: req.season, games });
  } catch (e) {
    post({ id: req.id, type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
