import type { League, SeasonState, SimTarget } from './engine';
import type { WorkerRequest, WorkerResponse } from './worker';

let worker: Worker | null = null;
let seq = 0;

export function runSim(league: League, season: SeasonState, target: SimTarget, onProgress: (games: number) => void): Promise<SeasonState> {
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const id = ++seq;
  const w = worker;
  return new Promise((resolve, reject) => {
    const handler = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress(m.games);
      else {
        w.removeEventListener('message', handler);
        if (m.type === 'done') resolve(m.season); else reject(new Error(m.message));
      }
    };
    w.addEventListener('message', handler);
    w.postMessage({ id, type: 'advance', league, season, target } satisfies WorkerRequest);
  });
}
