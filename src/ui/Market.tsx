import { useMemo, useState } from 'preact/hooks';
import {
  askingSalary, capSpace, desiredYears, evaluateTrade, executeTrade, freeAgents, makeOffer, MODE_LABEL, offerProblem, pickLabel,
  playerReaction, playerValue, rosterOf, signFreeAgentNow, teamMode, type TradeAsset, type TradeProposal, type TradeWindow, type World,
} from '../engine';
import { money, type Route } from './common';
import { Avatar, Ovr, Section, Seg, TeamBadge } from './kit';
import type { Game } from './state';

export function tradeWindow(game: Game): TradeWindow {
  const d = game.data!;
  const s = d.season;
  if (d.world.phase !== 'regular') return { open: true, day: 0 };
  if (!s || s.phase !== 'regular') return { open: false, why: '季後賽期間不能交易', day: s?.day ?? 0 };
  if (s.day >= (s.deadlineDay ?? 0)) return { open: false, why: `已過交易截止日（第 ${s.deadlineDay} 天），休賽期再交易`, day: s.day };
  return { open: true, day: s.day };
}

export function MarketTab({ game, go }: { game: Game; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const win = tradeWindow(game);
  const fas = freeAgents(w).length;
  return (
    <div class="page">
      <section class="card hero" style={{ '--team-grad': 'linear-gradient(135deg,#0f4a3a,#123a6a)' } as Record<string, string>}>
        <h1>交易與簽約</h1>
        <div class="kpis">
          <div class="kpi"><div class="v" style={{ color: win.open ? 'var(--good)' : 'var(--bad)' }}>{win.open ? '開放' : '關閉'}</div><div class="k">交易窗口</div></div>
          <div class="kpi"><div class="v">{money(capSpace(w, d.settings.myTeam))}</div><div class="k">薪資空間</div></div>
          <div class="kpi"><div class="v">{fas}</div><div class="k">自由球員</div></div>
        </div>
        {!win.open && <p class="small" style={{ marginTop: 8 }}>{win.why}</p>}
      </section>
      <div class="grid2">
        <button class="btn blue" onClick={() => go({ tab: 'trade' })}>🔁 建立交易</button>
        <button class="btn" onClick={() => go({ tab: 'freeagents' })}>✍️ 自由球員</button>
      </div>
      <Section title="各隊動向">
        {[...new Set(w.players.filter((p) => p.team && p.team !== d.settings.myTeam).map((p) => p.team))].sort().map((t) => (
          <button class="list-row" style={{ padding: '8px 0' }} onClick={() => go({ tab: 'trade', team: t })}>
            <TeamBadge team={t} size={26} /><span class="grow ellip small strong">{t}</span>
            <span class={`tag ${teamMode(w, t) === 'contend' ? 'warn' : teamMode(w, t) === 'rebuild' ? 'blue' : ''}`}>{MODE_LABEL[teamMode(w, t)]}</span>
            <span class="muted tiny">空間 {money(capSpace(w, t))}</span>
          </button>
        ))}
      </Section>
    </div>
  );
}

const key = (a: TradeAsset) => (a.kind === 'player' ? `p:${a.id}` : `k:${a.key}`);

export function TradeBuilder({ game, go, team, give, get }: { game: Game; go: (r: Route) => void; team?: string; give?: string; get?: string }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const others = [...new Set(w.players.filter((p) => p.team && p.team !== my).map((p) => p.team))].sort();
  const [partner, setPartner] = useState(team ?? others[0]);
  const [mine, setMine] = useState<TradeAsset[]>(give ? [{ kind: 'player', id: give }] : []);
  const [theirs, setTheirs] = useState<TradeAsset[]>(get ? [{ kind: 'player', id: get }] : []);
  const [side, setSide] = useState<'mine' | 'theirs'>(get ? 'mine' : 'theirs');
  const win = tradeWindow(game);
  const prop: TradeProposal = { a: my, b: partner, aGives: mine, bGives: theirs };
  const ev = useMemo(() => evaluateTrade(w, prop, d.settings, win), [w, partner, mine, theirs, win.open, win.day]);
  const toggle = (list: TradeAsset[], set: (x: TradeAsset[]) => void, a: TradeAsset) => set(list.some((x) => key(x) === key(a)) ? list.filter((x) => key(x) !== key(a)) : [...list, a]);
  const pct = Math.max(0, Math.min(100, 50 + ev.margin * 4));

  const suggest = () => {
    // 從我方找最便宜、能讓對方接受的組合
    const cands = rosterOf(w, my).filter((p) => !mine.some((x) => x.kind === 'player' && x.id === p.id)).sort((a, b) => playerValue(w, a) - playerValue(w, b));
    for (const p of cands) {
      const tryProp = { ...prop, aGives: [...mine, { kind: 'player' as const, id: p.id }] };
      if (evaluateTrade(w, tryProp, d.settings, win).accept) { setMine(tryProp.aGives); return; }
    }
    const picks = Object.entries(w.picks).filter(([, o]) => o === my).map(([k]) => k).sort();
    for (const k of picks) {
      const tryProp = { ...prop, aGives: [...mine, { kind: 'pick' as const, key: k }] };
      if (evaluateTrade(w, tryProp, d.settings, win).accept) { setMine(tryProp.aGives); return; }
    }
    game.setToast('找不到對方能接受的簡單組合，試著加入更多資產');
  };

  const Assets = ({ t, list, set }: { t: string; list: TradeAsset[]; set: (x: TradeAsset[]) => void }) => (
    <div class="stack">
      {rosterOf(w, t).sort((a, b) => b.overall - a.overall).map((p) => {
        const a: TradeAsset = { kind: 'player', id: p.id };
        const on = list.some((x) => key(x) === key(a));
        const c = w.contracts[p.id];
        return (
          <button class={`asset ${on ? 'on' : ''}`} onClick={() => toggle(list, set, a)}>
            <Ovr v={p.overall} unknown={false} />
            <span class="grow"><div class="ellip">{p.name}</div><div class="muted tiny">{p.position}・{p.age}歲・{c ? `${money(c.salary)}×${c.years}` : ''}</div></span>
            <span>{on ? '✓' : '+'}</span>
          </button>
        );
      })}
      {Object.entries(w.picks).filter(([, o]) => o === t).map(([k]) => k).sort().map((k) => {
        const a: TradeAsset = { kind: 'pick', key: k };
        const on = list.some((x) => key(x) === key(a));
        return <button class={`asset ${on ? 'on' : ''}`} onClick={() => toggle(list, set, a)}><span class="pick-pill">🎟️</span><span class="grow ellip tiny">{pickLabel(k)}</span><span>{on ? '✓' : '+'}</span></button>;
      })}
    </div>
  );

  const label = (a: TradeAsset) => a.kind === 'player' ? w.players.find((p) => p.id === a.id)?.name ?? '' : pickLabel(a.key);

  return (
    <div class="page">
      <section class="card">
        <label class="field"><span>交易對象</span>
          <select value={partner} onChange={(e) => { setPartner((e.target as HTMLSelectElement).value); setTheirs([]); }}>
            {others.map((t) => <option value={t}>{t}（{MODE_LABEL[teamMode(w, t)]}）</option>)}
          </select>
        </label>
        <div class="trade-cols">
          <div><div class="row-gap"><TeamBadge team={my} size={22} /><b class="small">你送出</b></div>
            <div class="stack small" style={{ marginTop: 6 }}>{mine.length ? mine.map((a) => <span class="tag" style={{ whiteSpace: 'normal' }}>{label(a)}</span>) : <span class="muted tiny">尚未選擇</span>}</div></div>
          <div><div class="row-gap"><TeamBadge team={partner} size={22} /><b class="small">你得到</b></div>
            <div class="stack small" style={{ marginTop: 6 }}>{theirs.length ? theirs.map((a) => <span class="tag" style={{ whiteSpace: 'normal' }}>{label(a)}</span>) : <span class="muted tiny">尚未選擇</span>}</div></div>
        </div>
        <div style={{ marginTop: 14 }}>
          <div class="row-between small"><span>對方接受度</span><b style={{ color: ev.accept ? 'var(--good)' : 'var(--warn)' }}>{ev.accept ? '會接受' : '還不夠'}</b></div>
          <div class="meter"><i style={{ width: `${pct}%`, background: ev.accept ? 'var(--good)' : 'linear-gradient(90deg,var(--bad),var(--warn))' }} /></div>
        </div>
        {ev.problems.map((x) => <p class="error small">⚠️ {x}</p>)}
        {ev.problems.length === 0 && ev.reasons.map((x) => <p class="muted small">{x}</p>)}
        <div class="grid2" style={{ marginTop: 8 }}>
          <button class="btn" onClick={suggest} disabled={!theirs.length}>對方想要什麼？</button>
          <button class="btn primary" disabled={!ev.accept} onClick={() => game.mutateWorld((ww) => {
            executeTrade(ww, prop, { day: win.day });
            setMine([]); setTheirs([]);
            return '交易完成！';
          })}>送出交易</button>
        </div>
      </section>
      <Seg value={side} onChange={setSide} options={[['theirs', `${partner} 的資產`], ['mine', '我的資產']]} />
      {side === 'theirs' ? <Assets t={partner} list={theirs} set={setTheirs} /> : <Assets t={my} list={mine} set={setMine} />}
    </div>
  );
}

export function FreeAgentsView({ game, go }: { game: Game; go: (r: Route) => void }) {
  const d = game.data!;
  const w = d.world;
  const my = d.settings.myTeam;
  const [sel, setSel] = useState<string | null>(null);
  const list = freeAgents(w).sort((a, b) => b.overall - a.overall);
  const inFA = w.phase === 'freeagency';
  return (
    <div class="page">
      <section class="card">
        <div class="row-between"><b>{inFA ? `自由市場 第 ${w.fa?.day}/${w.fa?.maxDays} 天` : '賽季中簽約'}</b><span class="muted small">空間 {money(capSpace(w, my))}・名單 {rosterOf(w, my).length}/15</span></div>
        <p class="muted small">{inFA ? '出價後要等球員決定（回到辦公室按「前進一天」）。其他球隊也會出價。' : '賽季中只能用薪資空間或最低薪資（1 年）簽人。'}</p>
      </section>
      <div class="card flush">
        {list.slice(0, 80).map((p) => (
          <div>
            <div class="list-row">
              <Avatar name={p.name} team="" size={34} />
              <button class="grow" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => go({ tab: 'player', id: p.id })}>
                <div class="ellip strong">{p.name}</div>
                <div class="muted tiny">{p.position}・{p.age}歲・要求 {money(askingSalary(w, p))}×{desiredYears(p)}{w.fa?.offers[p.id]?.length ? `・${w.fa.offers[p.id].length} 份報價` : ''}</div>
              </button>
              <Ovr v={p.overall} unknown={false} />
              <button class="btn small" onClick={() => setSel(sel === p.id ? null : p.id)}>{sel === p.id ? '收起' : inFA ? '出價' : '簽約'}</button>
            </div>
            {sel === p.id && <OfferForm game={game} w={w} id={p.id} onDone={() => setSel(null)} />}
          </div>
        ))}
        {!list.length && <p class="pad muted">目前沒有自由球員。</p>}
      </div>
    </div>
  );
}

function OfferForm({ game, w, id, onDone }: { game: Game; w: World; id: string; onDone: () => void }) {
  const d = game.data!;
  const my = d.settings.myTeam;
  const p = w.players.find((x) => x.id === id)!;
  const ask = askingSalary(w, p);
  const [salary, setSalary] = useState(Math.round(ask * 10) / 10);
  const [years, setYears] = useState(desiredYears(p));
  const inFA = w.phase === 'freeagency';
  const prob = offerProblem(w, my, salary, d.settings, p);
  const mine = w.fa?.offers[id]?.find((o) => o.team === my);
  return (
    <div class="pad" style={{ background: 'rgba(5,8,16,0.4)' }}>
      <div class="row-between">
        <span class="small">年薪</span>
        <span class="stepper-in">
          <button onClick={() => setSalary(Math.max(w.rules.minSalary, Math.round((salary - 0.5) * 10) / 10))}>−</button>
          <input type="number" step="0.1" value={salary} onChange={(e) => setSalary(Number((e.target as HTMLInputElement).value))} />
          <button onClick={() => setSalary(Math.min(w.rules.maxSalary, Math.round((salary + 0.5) * 10) / 10))}>＋</button>
        </span>
      </div>
      {inFA && <label class="field"><span>年數</span><select value={years} onChange={(e) => setYears(Number((e.target as HTMLSelectElement).value))}>{[1, 2, 3, 4, 5].map((n) => <option value={n}>{n} 年</option>)}</select></label>}
      <p class="small">球員反應：<b>{playerReaction(w, p, salary)}</b></p>
      {prob && <p class="error small">{prob}</p>}
      {mine && <p class="muted small">你目前的報價：{money(mine.salary)}×{mine.years}</p>}
      <button class="btn primary block" disabled={!!prob} onClick={() => game.mutateWorld((ww) => {
        if (inFA) { makeOffer(ww, my, id, salary, years); onDone(); return `已向 ${p.name} 出價`; }
        const err = signFreeAgentNow(ww, my, id, d.settings, salary);
        if (err) throw new Error(err);
        onDone();
        return `簽下 ${p.name}`;
      })}>{inFA ? '送出報價' : '簽約（1 年）'}</button>
    </div>
  );
}
