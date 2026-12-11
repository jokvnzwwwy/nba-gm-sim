import type { LabSeason, League, SeasonState, SimTarget, World } from './engine';
import type { CareerCtx, WorkerRequest, WorkerResponse } from './worker';

const makeWorker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
let main: Worker | null = null;
let seq = 0;

export function runSim(ctx: CareerCtx, season: SeasonState, target: SimTarget, onProgress: (games: number) => void): Promise<{ season: SeasonState; world: World }> {
  main ??= makeWorker();
  const id = ++seq;
  const w = main;
  return new Promise((resolve, reject) => {
    const handler = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.id !== id) return;
      if (m.type === 'progress') onProgress(m.games);
      else if (m.type === 'done') { w.removeEventListener('message', handler); resolve({ season: m.season, world: m.world }); }
      else if (m.type === 'error') { w.removeEventListener('message', handler); reject(new Error(m.message)); }
    };
    w.addEventListener('message', handler);
    w.postMessage({ id, type: 'advance', ctx, season, target } satisfies WorkerRequest);
  });
}

/** 實驗室：分給多個 Worker 平行模擬 */
export function runLab(league: League, seeds: number[], track: string[], onProgress: (done: number) => void, signal: { cancelled: boolean }): Promise<LabSeason[]> {
  const n = Math.max(1, Math.min(navigator.hardwareConcurrency || 2, 8, seeds.length));
  const chunks: number[][] = Array.from({ length: n }, () => []);
  seeds.forEach((s, i) => chunks[i % n].push(s));
  const done = new Array(n).fill(0);
  const workers = chunks.map(() => makeWorker());
  const cancelTimer = setInterval(() => { if (signal.cancelled) workers.forEach((w) => w.terminate()); }, 200);
  return Promise.all(chunks.map((seedsChunk, i) => new Promise<LabSeason[]>((resolve, reject) => {
    const id = ++seq;
    workers[i].onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.type === 'labProgress') { done[i] = m.done; onProgress(done.reduce((a, b) => a + b, 0)); }
      else if (m.type === 'labDone') { workers[i].terminate(); resolve(m.results); }
      else if (m.type === 'error') { workers[i].terminate(); reject(new Error(m.message)); }
    };
    workers[i].postMessage({ id, type: 'lab', league, seeds: seedsChunk, track } satisfies WorkerRequest);
  }))).then((parts) => parts.flat()).finally(() => clearInterval(cancelTimer));
}
