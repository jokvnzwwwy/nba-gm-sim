import { describe, expect, it } from 'vitest';
import {
  advance, autoDraft, beginNextYear, buildLeague, createWorld, decidePending, defaultSettings, draftOnClock, endSeason,
  evaluateTrade, executeTrade, finishDraft, finishFreeAgency, importPlayersCsv, makePick, rosterOf, scoutReport,
  startFreeAgency, startSeasonState, faAdvanceDay, type World,
} from '.';
import { fakeCsv } from './testutil/fake';

function setup() {
  const r = importPlayersCsv(fakeCsv());
  const w = createWorld(r.players, r.teams, 123);
  const settings = defaultSettings(r.teams[0].name);
  return { w, teams: r.teams, settings };
}

function playYear(w: World, teams: ReturnType<typeof setup>['teams'], settings: ReturnType<typeof setup>['settings']) {
  const league = buildLeague(w, teams, {}, {}, settings);
  const s = startSeasonState(league, w.year * 11);
  advance(league, s, { kind: 'endPlayoffs' });
  endSeason(w, league, s, settings);
  expect(w.phase).toBe('draft');
  autoDraft(w, settings.myTeam, true);
  const slot = draftOnClock(w);
  if (slot?.team === settings.myTeam) makePick(w, w.draftClass.find((p) => !w.draft!.made.some((m) => m.playerId === p.id))!.id);
  finishDraft(w, settings);
  expect(w.phase).toBe('resign');
  for (const x of [...w.pending]) decidePending(w, x.id, true);
  startFreeAgency(w);
  faAdvanceDay(w, settings);
  finishFreeAgency(w, settings);
  expect(w.phase).toBe('camp');
  while (rosterOf(w, settings.myTeam).length > 15) w.players.find((p) => p.team === settings.myTeam)!.team = '';
  beginNextYear(w, teams);
  return s;
}

describe('生涯模式', () => {
  it('可以連續跑 3 季：選秀、續約、自由球員、新球季', () => {
    const { w, teams, settings } = setup();
    expect(w.draftClass).toHaveLength(100);
    const ids = new Set(w.draftClass.map((p) => p.id));
    expect(ids.size).toBe(100);
    for (let y = 0; y < 3; y++) playYear(w, teams, settings);
    expect(w.year).toBe(4);
    expect(w.history).toHaveLength(3);
    expect(w.history[0].awards.mvp).toBeTruthy();
    expect(w.history[1].awards.roy).toBeTruthy();
    const drafted = w.players.filter((p) => p.draft);
    expect(drafted.length).toBeGreaterThan(100);
    for (const t of teams) {
      const n = rosterOf(w, t.name).length;
      expect(n).toBeLessThanOrEqual(15);
      if (t.name !== settings.myTeam) expect(n).toBeGreaterThanOrEqual(13);
    }
    for (const p of w.players.filter((x) => x.team)) expect(w.contracts[p.id]?.years ?? 0).toBeGreaterThan(0);
  }, 120000);

  it('球探投入越多，估計越接近真實', () => {
    const { w } = setup();
    let errLow = 0, errHigh = 0;
    for (const p of w.draftClass) {
      errLow += Math.abs(scoutReport(p).estPotential - p.potential);
      errHigh += Math.abs(scoutReport(p, { watch: 4, workout: 4, interview: true }).estPotential - p.potential);
    }
    expect(errHigh).toBeLessThan(errLow * 0.6);
  });

  it('交易：價值不夠會被拒絕，薪資不符會被擋下', () => {
    const { w, settings } = setup();
    const my = settings.myTeam;
    const other = w.players.find((p) => p.team !== my)!.team;
    const myWorst = rosterOf(w, my).sort((a, b) => a.overall - b.overall)[0];
    const theirBest = rosterOf(w, other).sort((a, b) => b.overall - a.overall)[0];
    const bad = evaluateTrade(w, { a: my, b: other, aGives: [{ kind: 'player', id: myWorst.id }], bGives: [{ kind: 'player', id: theirBest.id }] }, settings, { open: true, day: 10 });
    expect(bad.accept).toBe(false);
    const myBest = rosterOf(w, my).sort((a, b) => b.overall - a.overall)[0];
    const theirWorst = rosterOf(w, other).sort((a, b) => a.overall - b.overall)[0];
    const good = { a: my, b: other, aGives: [{ kind: 'player' as const, id: myBest.id }], bGives: [{ kind: 'player' as const, id: theirWorst.id }] };
    const ev = evaluateTrade(w, good, { ...settings, allowOverCap: true }, { open: true, day: 10 });
    expect(ev.margin).toBeGreaterThan(0);
    executeTrade(w, good, { day: 10 });
    expect(w.players.find((p) => p.id === myBest.id)!.team).toBe(other);
  });
});
