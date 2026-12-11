import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { emptyLine, playerTotals, type SeasonState, type StatLine } from '../engine';

export type Route =
  | { tab: 'office' } | { tab: 'standings' } | { tab: 'roster' } | { tab: 'draft' } | { tab: 'market' } | { tab: 'more' }
  | { tab: 'team'; team: string } | { tab: 'player'; id: string } | { tab: 'prospect'; id: string }
  | { tab: 'leaders' } | { tab: 'lab' } | { tab: 'history' } | { tab: 'settings' } | { tab: 'trade'; team?: string; give?: string; get?: string }
  | { tab: 'freeagents' } | { tab: 'news' } | { tab: 'teams' };

export function Collapse(props: { title: ComponentChildren; badge?: ComponentChildren; open?: boolean; children: ComponentChildren }) {
  const [open, setOpen] = useState(props.open ?? false);
  return (
    <section class="card collapse">
      <button class="collapse-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="grow" style={{ textAlign: 'left' }}>{props.title}</span>
        <span class="row-gap">{props.badge}<span class="chev">{open ? '▾' : '▸'}</span></span>
      </button>
      {open && <div class="collapse-body">{props.children}</div>}
    </section>
  );
}

export const fmt1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '–');
export const pct = (m: number, a: number) => (a ? `${((m / a) * 100).toFixed(1)}%` : '–');

export interface PerGame { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fgp: number; tpp: number; ftp: number; tpm: number; line: StatLine }

export function perGame(l: StatLine | undefined): PerGame {
  const line = l ?? emptyLine();
  const g = Math.max(1, line.gp);
  return {
    gp: line.gp, min: line.min / g, pts: line.pts / g, reb: (line.orb + line.drb) / g, ast: line.ast / g,
    stl: line.stl / g, blk: line.blk / g, tov: line.tov / g, tpm: line.tpm / g,
    fgp: line.fga ? line.fgm / line.fga : NaN, tpp: line.tpa ? line.tpm / line.tpa : NaN, ftp: line.fta ? line.ftm / line.fta : NaN,
    line,
  };
}

const cache = new WeakMap<SeasonState, { reg: Map<string, StatLine>; post: Map<string, StatLine>; n: number }>();
export function seasonTotals(s: SeasonState | null) {
  if (!s) return { reg: new Map<string, StatLine>(), post: new Map<string, StatLine>() };
  const c = cache.get(s);
  if (c && c.n === s.results.length) return c;
  const v = { reg: playerTotals(s, 'reg'), post: playerTotals(s, 'post'), n: s.results.length };
  cache.set(s, v);
  return v;
}

export const money = (m: number) => `${m.toFixed(1)}M`;
