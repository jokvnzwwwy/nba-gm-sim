// 共用視覺元件：球隊徽章、評分徽章、球員頭像、能力條。全部為原創設計。
import type { ComponentChildren } from 'preact';

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

/** 依隊名產生固定的兩種球隊配色 */
export function teamColors(team: string): [string, string] {
  const h = hash(team);
  const hue = h % 360;
  const hue2 = (hue + 25 + ((h >> 9) % 140)) % 360;
  return [`hsl(${hue} 70% 42%)`, `hsl(${hue2} 75% 55%)`];
}
export const teamGrad = (team: string) => { const [a, b] = teamColors(team); return `linear-gradient(135deg, ${a}, ${b})`; };
export const teamStyle = (team: string) => ({ '--team-grad': teamGrad(team) } as Record<string, string>);

export function teamAbbr(team: string) {
  const chars = [...team];
  return chars.length >= 3 ? chars[0] + chars[chars.length - 1] : team;
}

export function TeamBadge({ team, size = 34 }: { team: string; size?: number }) {
  if (!team) return <span class="badge-team" style={{ width: size, height: size, background: '#39425a', fontSize: size * 0.34 }}>FA</span>;
  return <span class="badge-team" style={{ width: size, height: size * 1.08, background: teamGrad(team), fontSize: size * 0.36 }}>{teamAbbr(team)}</span>;
}

export function tierClass(v: number) {
  return v >= 90 ? 't-dia' : v >= 85 ? 't-ame' : v >= 78 ? 't-gold' : v >= 70 ? 't-silver' : 't-bronze';
}

export function Ovr({ v, big, label, unknown }: { v: number; big?: boolean; label?: string; unknown?: boolean }) {
  return (
    <span class={`ovr ${big ? 'big' : ''} ${unknown ? 't-unknown' : tierClass(v)}`}>
      {unknown ? '?' : v}
      {big && <small>{label ?? '總評'}</small>}
    </span>
  );
}

/** 原創剪影頭像：球隊色球衣 + 名字首字 */
export function Avatar({ name, team, size = 40 }: { name: string; team: string; size?: number }) {
  const [a, b] = team ? teamColors(team) : ['#39425a', '#58627d'];
  const skin = ['#f1c9a5', '#d9a77c', '#b07a52', '#8a5a3a', '#5e3b26'][hash(name) % 5];
  const initial = [...name][0] ?? '?';
  return (
    <span class="avatar" style={{ width: size, height: size, background: `linear-gradient(160deg, ${b}55, #0b1020)` }}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="15" r="7.5" fill={skin} />
        <path d="M6 40c1-9 7-14 14-14s13 5 14 14z" fill={a} />
        <path d="M14 27l6 6 6-6" fill="none" stroke={b} stroke-width="2" />
        <text x="20" y="38" text-anchor="middle" font-size="7" font-weight="900" fill="#fff" opacity="0.85">{initial}</text>
      </svg>
    </span>
  );
}

export function RatingBar({ v, max = 99 }: { v: number; max?: number }) {
  const color = v >= 85 ? 'linear-gradient(90deg,#8a6bff,#c4a2ff)' : v >= 75 ? 'linear-gradient(90deg,#2fd58b,#8ff0c4)' : v >= 60 ? 'linear-gradient(90deg,#4c8dff,#8fb6ff)' : 'linear-gradient(90deg,#ff5468,#ff8a95)';
  return <span class="bar"><i style={{ width: `${(v / max) * 100}%`, background: color }} /></span>;
}

export function gradeClass(g: string) {
  return g.startsWith('A') ? 'grade g-a' : g.startsWith('B') ? 'grade g-b' : g.startsWith('C') ? 'grade g-c' : 'grade g-d';
}

export function Section({ title, right, children, class: cls }: { title: ComponentChildren; right?: ComponentChildren; children: ComponentChildren; class?: string }) {
  return (
    <section class={`card ${cls ?? ''}`}>
      <div class="row-between" style={{ marginBottom: 10 }}><h3 style={{ margin: 0 }}>{title}</h3>{right}</div>
      {children}
    </section>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return <div class="seg">{options.map(([v, l]) => <button class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export const ICONS: Record<string, string> = {
  office: 'M3 21V9l9-6 9 6v12H3zm6 0v-6h6v6',
  standings: 'M4 20V10m6 10V4m6 16v-8m4 8H2',
  roster: 'M9 11a4 4 0 100-8 4 4 0 000 8zm-7 10c0-4 3-7 7-7s7 3 7 7m1-10a3 3 0 100-6m2 16c0-3-1-5-3-6',
  draft: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z',
  market: 'M4 7h13l-3-3m6 13H7l3 3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};

export function Icon({ name }: { name: string }) {
  return <svg viewBox="0 0 24 24"><path d={ICONS[name]} /></svg>;
}
