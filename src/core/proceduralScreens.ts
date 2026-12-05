import { createSurface, RasterCache, type Surface } from './canvas';
import { ScreenArt, mono, serif, spline, type Align } from './screenArt';
import type { ImageCacheMap, ProceduralThemeId, SceneDocument, SlideMedia } from './types';

const screens = new RasterCache<Surface>(15_000_000);
const urls = new RasterCache<string>(15_000_000);

// ── Shared palette & helpers ────────────────────────────────────────────────
const white = '#f4f6f8', soft = '#c4cbd5', mute = '#8b95a3', faint = '#5b6470';
const wa = (alpha: number) => `rgba(255,255,255,${alpha})`;
const rgba = (rgb: string, alpha: number) => `rgba(${rgb},${alpha})`;
const EMERALD = '52,211,153', CYAN = '34,211,238', AMBER = '251,191,36', INDIGO = '129,140,248';
type Pt = readonly [number, number];

/** Deterministic hash noise, so every render of a theme is pixel-identical. */
const noise = (i: number) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;

/** Layered glass surface: tonal fill, hairline edge and a 1px specular light-catch on the top edge. */
function glass(a: ScreenArt, x: number, y: number, w: number, h: number, r: number,
  fill: readonly string[] = ['#151b20', '#0f1317'], edge = .07, sheen = .09) {
  a.rect(x, y, w, h, a.gradient(x, y, x, y + h, fill), r, wa(edge));
  a.rect(x + r * .7, y + .5, w - r * 1.4, 1, a.gradient(x, 0, x + w, 0, [[0, wa(0)], [.25, wa(sheen)], [.75, wa(sheen)], [1, wa(0)]]));
}

function pill(a: ScreenArt, x: number, y: number, w: number, h: number, label: string, rgb: string, ink: string, size = 11.5, weight = 650) {
  a.rect(x, y, w, h, rgba(rgb, .14), h / 2, rgba(rgb, .3));
  a.text(label, x + w / 2, y + h / 2 + size * .36, size, ink, weight, undefined, { align: 'middle' });
}

function kbd(a: ScreenArt, x: number, y: number, w: number, label: string) {
  a.rect(x, y, w, 18, wa(.06), 5, wa(.09));
  a.text(label, x + w / 2, y + 12.6, 10, mute, 600, mono, { align: 'middle' });
}

function avatar(a: ScreenArt, cx: number, cy: number, r: number, initials: string, from: string, to: string, square = false) {
  const fill = a.gradient(cx - r, cy - r, cx + r, cy + r, [from, to]);
  if (square) a.rect(cx - r, cy - r, 2 * r, 2 * r, fill, r * .55, wa(.14)); else a.dot(cx, cy, r, fill, wa(.14));
  a.text(initials, cx, cy + r * .36, r * .78, '#ffffff', 700, undefined, { align: 'middle' });
}

function plot(values: readonly number[], x: number, y: number, w: number, h: number, min: number, max: number): Pt[] {
  return values.map((v, i) => [x + w * i / (values.length - 1), y + h * (1 - (v - min) / (max - min))] as const);
}

/** Smooth area series: gradient wash, soft bloom stroke, crisp line, optional glowing end node. */
function area(a: ScreenArt, pts: Pt[], base: number, rgb: string, line: string, width = 2, wash = .3, node = true) {
  const d = spline(pts), first = pts[0], last = pts.at(-1)!;
  const top = Math.min(...pts.map(p => p[1]));
  a.path(`${d} L${last[0]} ${base} L${first[0]} ${base} Z`, a.gradient(0, top, 0, base, [[0, rgba(rgb, wash)], [.6, rgba(rgb, wash * .25)], [1, rgba(rgb, 0)]]));
  a.path(d, 'none', rgba(rgb, .16), width * 3.4);
  a.path(d, 'none', line, width);
  if (node) { a.glow(last[0], last[1], width * 9, rgb, .55); a.dot(last[0], last[1], width * 1.25, '#ffffff'); }
}

const icons = {
  grid: (x: number, y: number) => `M${x + 1} ${y + 1} h6 v6 h-6 z m8 0 h6 v6 h-6 z m-8 8 h6 v6 h-6 z m8 0 h6 v6 h-6 z`,
  swap: (x: number, y: number) => `M${x + 1} ${y + 5} h13 l-3.5 -3.5 m3.5 3.5 l-3.5 3.5 M${x + 15} ${y + 11} h-13 l3.5 -3.5 m-3.5 3.5 l3.5 3.5`,
  users: (x: number, y: number) => circle(x + 8, y + 5, 3.5) + ` M${x + 1.5} ${y + 15} c0 -4 3 -6 6.5 -6 s6.5 2 6.5 6`,
  box: (x: number, y: number) => `M${x + 8} ${y + 1} l7 3.5 v8 l-7 3.5 -7 -3.5 v-8 z m-7 3.5 l7 3.5 7 -3.5 m-7 3.5 v8`,
  bars: (x: number, y: number) => `M${x + 2} ${y + 15} v-6 M${x + 8} ${y + 15} v-10 M${x + 14} ${y + 15} v-13`,
  search: (x: number, y: number) => circle(x + 7, y + 7, 5.2) + ` M${x + 10.8} ${y + 10.8} l4 4`,
  bell: (x: number, y: number) => `M${x + 2} ${y + 12} h12 l-1.6 -2.2 v-3.8 a4.4 4.4 0 0 0 -8.8 0 v3.8 z M${x + 6.3} ${y + 14.6} h3.4`,
  home: (x: number, y: number) => `M${x + 1.5} ${y + 15} v-8 l6.5 -5.5 6.5 5.5 v8 z m5 0 v-5 h3 v5`,
  book: (x: number, y: number) => `M${x + 2} ${y + 2.5} h4.5 a2 2 0 0 1 2 2 v10.5 a2 2 0 0 0 -2 -2 h-4.5 z M${x + 14} ${y + 2.5} h-4.5 a2 2 0 0 0 -1.5 .7`,
  spark: (x: number, y: number) => `M${x + 8} ${y + 1} C${x + 9} ${y + 6} ${x + 10} ${y + 7} ${x + 15} ${y + 8} C${x + 10} ${y + 9} ${x + 9} ${y + 10} ${x + 8} ${y + 15} C${x + 7} ${y + 10} ${x + 6} ${y + 9} ${x + 1} ${y + 8} C${x + 6} ${y + 7} ${x + 7} ${y + 6} ${x + 8} ${y + 1} Z`,
  download: (x: number, y: number) => `M${x + 8} ${y + 1.5} v9 l-3.5 -3.5 m3.5 3.5 l3.5 -3.5 M${x + 2} ${y + 13.5} h12`,
  lock: (x: number, y: number) => `M${x + 3} ${y + 7} h10 v8 h-10 z M${x + 5} ${y + 7} v-2.5 a3 3 0 0 1 6 0 v2.5`,
  chevron: (x: number, y: number) => `M${x} ${y - 4} l4 4 -4 4`,
  bolt: (x: number, y: number) => `M${x + 9} ${y + 1} l-6 8 h4.5 l-1.5 6 6 -8 h-4.5 z`,
  shield: (x: number, y: number) => `M${x + 8} ${y + 1} l6 2.4 v4.6 c0 3.8 -2.6 6.2 -6 7.4 c-3.4 -1.2 -6 -3.6 -6 -7.4 v-4.6 z`,
  warn: (x: number, y: number) => `M${x + 8} ${y + 1.5} l7 12.5 h-14 z M${x + 8} ${y + 6} v4 M${x + 8} ${y + 12} v.2`,
  copy: (x: number, y: number) => `M${x + 5} ${y + 5} h9 v9 h-9 z M${x + 2} ${y + 11} v-9 h9`,
  refresh: (x: number, y: number) => `M${x + 13.5} ${y + 8} a5.5 5.5 0 1 1 -1.6 -3.9 M${x + 12.5} ${y + 1.5} v3.2 h-3.2`,
  thumb: (x: number, y: number) => `M${x + 2} ${y + 7} h3 v8 h-3 z M${x + 5} ${y + 7} l3 -5.5 c1.6 0 2 1 1.6 2.6 l-.6 2.4 h4 a1.4 1.4 0 0 1 1.4 1.7 l-1.2 5.2 a1.4 1.4 0 0 1 -1.4 1.1 h-6.8`,
};
type IconName = keyof typeof icons;
const icon = (a: ScreenArt, name: IconName, x: number, y: number, ink: string, width = 1.5) => a.path(icons[name](x, y), 'none', ink, width);

function crumb(a: ScreenArt, x: number, y: number, parts: readonly [string, number][]) {
  let at = x;
  parts.forEach(([label, w], i) => {
    const last = i === parts.length - 1;
    a.text(label, at, y, 13, last ? white : mute, last ? 600 : 500);
    at += w;
    if (!last) { icon(a, 'chevron', at + 7, y - 4.5, faint, 1.4); at += 22; }
  });
}

function statusDot(a: ScreenArt, x: number, y: number, rgb: string, r = 3.5) {
  a.glow(x, y, r * 4, rgb, .5);
  a.dot(x, y, r, `rgb(${rgb})`);
}

// ── 1. Meridian OS — SaaS analytics ─────────────────────────────────────────
function analytics(a: ScreenArt) {
  a.rect(0, 0, 1200, 750, '#090c0f');
  a.glow(860, 30, 560, EMERALD, .07, 1.5, .75);
  a.glow(1200, 760, 420, '99,102,241', .05);

  // Frosted sidebar
  a.rect(0, 0, 208, 750, a.gradient(0, 0, 0, 750, ['#10151a', '#0b0f12']));
  a.glow(20, 10, 260, EMERALD, .05);
  a.rect(207.5, 0, 1, 750, wa(.06));
  a.rect(20, 20, 28, 28, a.gradient(20, 20, 48, 48, ['#6ee7b7', '#10b981', '#047857']), 8, wa(.25));
  a.path('M27.5 40 l6 -12 h4 l-6 12 z m7.5 0 l6 -12 h4 l-6 12 z', '#032a1d');
  a.text('Meridian', 58, 39.5, 17, white, 650, undefined, { tracking: -.2 });
  a.rect(142, 26, 26, 17, wa(.06), 5, wa(.09)); a.text('OS', 155, 38.2, 9.5, soft, 700, mono, { align: 'middle' });

  glass(a, 14, 64, 180, 48, 11, ['rgba(255,255,255,.055)', 'rgba(255,255,255,.025)'], .08, .12);
  avatar(a, 37, 88, 13, 'AS', '#f59e0b', '#db2777', true);
  a.text('Acme Studio', 60, 85, 13.5, white, 600); a.text('Pro · 12 seats', 60, 101, 11, mute);
  a.path('M174 84 l4 -4 4 4 M174 92 l4 4 4 -4', 'none', mute, 1.4);

  a.rect(14, 124, 180, 32, wa(.03), 9, wa(.06));
  icon(a, 'search', 25, 132, faint, 1.4); a.text('Search', 48, 144.5, 12.5, faint);
  kbd(a, 158, 131, 28, '⌘K');

  a.text('MENU', 22, 186, 10, faint, 600, mono, { tracking: 1.4 });
  const nav: [string, IconName, string?][] = [['Overview', 'grid'], ['Transactions', 'swap', '24'], ['Customers', 'users'], ['Products', 'box'], ['Reports', 'bars']];
  nav.forEach(([label, ic, badge], i) => {
    const yc = 214 + i * 38, on = i === 0;
    if (on) {
      a.glow(60, yc, 120, EMERALD, .17, 1.4, .45);
      a.rect(12, yc - 17, 184, 34, a.gradient(12, 0, 196, 0, [rgba(EMERALD, .17), rgba(EMERALD, .04)]), 9, rgba(EMERALD, .22));
      a.rect(12, yc - 9, 2.5, 18, '#34d399', 1.2);
    }
    icon(a, ic, 25, yc - 8, on ? '#6ee7b7' : mute, 1.5);
    a.text(label, 52, yc + 4.6, 13.5, on ? white : soft, on ? 600 : 500);
    if (badge) { a.rect(164, yc - 9, 24, 18, wa(.07), 9); a.text(badge, 176, yc + 4, 10.5, soft, 650, mono, { align: 'middle' }); }
  });

  a.text('TEAMS', 22, 420, 10, faint, 600, mono, { tracking: 1.4 });
  [['Engineering', '#818cf8', '18'], ['Growth', '#fbbf24', '7'], ['Design', '#f472b6', '5']].forEach(([team, color, count], i) => {
    const yc = 446 + i * 32;
    a.rect(25, yc - 5, 10, 10, color, 3);
    a.text(team, 52, yc + 4.5, 13, soft); a.text(count, 188, yc + 4.5, 11, faint, 600, mono, { align: 'end' });
  });

  glass(a, 14, 586, 180, 74, 12, ['rgba(52,211,153,.08)', 'rgba(52,211,153,.02)'], .08, .12);
  a.text('API usage', 28, 610, 12, soft, 550); a.text('72%', 180, 610, 12, '#6ee7b7', 650, mono, { align: 'end' });
  a.rect(28, 622, 152, 5, wa(.07), 3); a.rect(28, 622, 109, 5, a.gradient(28, 0, 137, 0, ['#0f766e', '#34d399']), 3);
  a.text('7.2M of 10M calls', 28, 646, 11, mute);

  a.rect(14, 676, 180, 1, wa(.06));
  avatar(a, 34, 708, 15, 'AL', '#64748b', '#334155');
  a.dot(45, 719, 4, '#34d399', '#0b0f12', 2);
  a.text('Alex Lee', 58, 704, 13, white, 600); a.text('Workspace admin', 58, 721, 11, mute);
  a.path('M176 708 h.1 M182 708 h.1 M188 708 h.1', 'none', mute, 2.6);

  // Top bar
  crumb(a, 232, 36, [['Workspace', 70], ['Analytics', 0]]);
  a.rect(904, 20, 132, 28, rgba(EMERALD, .08), 14, rgba(EMERALD, .2));
  statusDot(a, 920, 34, EMERALD, 3.2); a.text('All systems live', 931, 38.4, 12, '#6ee7b7', 550);
  [1052, 1088].forEach((x, i) => {
    a.rect(x, 18, 32, 32, wa(.03), 9, wa(.07));
    icon(a, i ? 'bell' : 'search', x + 8, 26, soft, 1.5);
    if (i) a.dot(x + 22, 25, 3.2, '#34d399', '#090c0f', 1.5);
  });
  avatar(a, 1146, 34, 16, 'AL', '#64748b', '#334155');
  a.rect(208, 64, 992, 1, wa(.06));

  // Header
  a.text('Revenue overview', 232, 114, 30, white, 650, undefined, { tracking: -.7 });
  a.text('A live picture of your business performance across every workspace.', 232, 140, 14, mute);
  a.rect(876, 94, 186, 34, wa(.035), 10, wa(.07));
  ['7D', '30D', '90D', '12M'].forEach((s, i) => {
    const x = 879 + i * 45.5;
    if (i === 1) { a.rect(x, 97, 44, 28, a.gradient(0, 97, 0, 125, [wa(.13), wa(.07)]), 8, wa(.1)); a.rect(x + 8, 97.5, 28, 1, wa(.2)); }
    a.text(s, x + 22, 115.5, 11.5, i === 1 ? white : mute, 600, mono, { align: 'middle' });
  });
  glass(a, 1074, 94, 96, 34, 10, ['rgba(255,255,255,.07)', 'rgba(255,255,255,.035)'], .1, .14);
  icon(a, 'download', 1088, 103, soft, 1.5); a.text('Export', 1110, 115.5, 12.5, white, 600);

  // KPI cards with inline sparklines
  const kpis: [string, string, string, string, string, number[]][] = [
    ['Total revenue', '$128,430', '↗ 18.6%', EMERALD, '#6ee7b7', [4, 5, 4.6, 6, 5.8, 7, 6.6, 8, 7.7, 9.1, 8.8, 10.4]],
    ['Active subscribers', '4,286', '↗ 12.4%', INDIGO, '#a5b4fc', [5, 5.4, 5.2, 6.1, 6.4, 6.2, 7.2, 7.1, 7.9, 8.3, 8.2, 9.2]],
    ['API latency · p95', '38 ms', '↘ 26.8%', AMBER, '#fcd34d', [9.4, 9, 9.6, 8.1, 8.4, 7.2, 7.5, 6.1, 6.4, 5.2, 5.5, 4.4]],
  ];
  kpis.forEach(([label, value, delta, rgb, ink, series], i) => {
    const x = 232 + i * 318, y = 156;
    glass(a, x, y, 302, 118, 14);
    a.glow(x + 240, y + 70, 90, rgb, .06);
    a.text(label, x + 18, y + 29, 12.5, mute, 550);
    a.dot(x + 280, y + 25, 3, rgba(rgb, .9)); a.glow(x + 280, y + 25, 10, rgb, .4);
    a.text(value, x + 18, y + 70, 30, white, 650, undefined, { tracking: -.9 });
    pill(a, x + 18, y + 84, 66, 20, delta, rgb, ink, 11);
    a.text('vs last 30d', x + 92, y + 98, 11.5, faint);
    area(a, plot(series, x + 176, y + 46, 108, 40, 3, 11), y + 92, rgb, ink, 1.7, .32);
  });

  // Hero revenue chart
  glass(a, 232, 290, 620, 272, 16);
  a.text('Revenue growth', 252, 322, 15.5, white, 600);
  a.text('Net revenue · Jun 1 – Jun 30', 252, 342, 12.5, mute);
  a.rect(698, 315, 14, 3, '#34d399', 1.5); a.text('This period', 718, 320, 12, soft);
  a.rect(796, 315, 14, 3, wa(.25), 1.5); a.text('Prior', 816, 320, 12, mute);
  const X0 = 290, X1 = 830, Y0 = 368, Y1 = 520, max = 20;
  [20, 15, 10, 5, 0].forEach((v, k) => {
    const y = Y0 + (Y1 - Y0) * k / 4;
    a.rect(X0, y, X1 - X0, 1, wa(k === 4 ? .09 : .045));
    a.text(v ? '$' + v + 'k' : '$0', X0 - 12, y + 3.5, 10.5, faint, 500, mono, { align: 'end' });
  });
  const revenue = [6.2, 6.9, 6.6, 7.5, 8.2, 7.8, 8.6, 9.3, 9, 9.8, 10.6, 10.1, 10.9, 11.7, 11.2, 12.1, 12.8, 12.3, 13.1, 13.6, 13.2, 13.9, 14.4, 14.82, 14.1, 13.7, 14.2, 13.9, 14.4, 14.6];
  const prior = revenue.map((v, i) => v * .74 + .9 * Math.sin(i * .7) - .3);
  const pts = plot(revenue, X0, Y0, X1 - X0, Y1 - Y0, 0, max);
  a.path(spline(plot(prior, X0, Y0, X1 - X0, Y1 - Y0, 0, max)), 'none', wa(.2), 1.3);
  area(a, pts, Y1, EMERALD, a.gradient(X0, 0, X1, 0, ['#14b8a6', '#34d399', '#6ee7b7']), 2.4, .34, false);
  const [px, py] = pts[23];
  a.glow(px, py, 70, EMERALD, .32);
  a.rect(px - .5, Y0 - 8, 1, Y1 - Y0 + 8, a.gradient(0, Y0, 0, Y1, [wa(0), wa(.38), wa(.05)]));
  a.dot(px, py, 11, rgba(EMERALD, .18));
  a.dot(px, py, 5.5, '#090c0f', '#6ee7b7', 2.4);
  a.dot(px, py, 2, '#d1fae5');
  // Floating dark-glass tooltip
  const tw = 178, th = 62, tx = px - tw - 18, ty = 344;
  a.glow(tx + tw / 2, ty + th / 2 + 14, 120, '0,0,0', .6, 1, .45);
  a.rect(tx, ty, tw, th, a.gradient(0, ty, 0, ty + th, ['rgba(36,42,49,.94)', 'rgba(20,24,29,.94)']), 12, wa(.11));
  a.rect(tx + 10, ty + .5, tw - 20, 1, a.gradient(tx, 0, tx + tw, 0, [wa(0), wa(.22), wa(0)]));
  a.text('JUN 24 · TUE', tx + 14, ty + 21, 10, mute, 600, mono, { tracking: .8 });
  a.dot(tx + 18, ty + 42, 3.5, '#34d399');
  a.text('$14,820', tx + 28, ty + 47.5, 17.5, white, 650, undefined, { tracking: -.3 });
  pill(a, tx + tw - 70, ty + 32, 58, 20, '+24.8%', EMERALD, '#6ee7b7', 11);
  a.path(`M${tx + tw} ${ty + th / 2 - 6} l6 6 -6 6`, 'rgba(26,31,37,.94)');
  a.rect(tx + tw + 6, ty + th / 2 - .5, px - tx - tw - 12, 1, a.gradient(tx + tw, 0, px, 0, [wa(.18), wa(0)]));
  ['Jun 01', 'Jun 08', 'Jun 15', 'Jun 22', 'Jun 30'].forEach((s, i) => {
    const x = X0 + (X1 - X0) * [0, 7, 14, 21, 29][i] / 29;
    a.text(s, x, 544, 10.5, faint, 500, mono, { align: (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') as Align });
  });

  // Revenue mix
  glass(a, 868, 290, 302, 272, 16);
  a.text('Revenue mix', 888, 322, 15.5, white, 600);
  a.text('$128.4k', 1150, 322, 13, white, 600, mono, { align: 'end' });
  a.text('By product line', 888, 342, 12.5, mute);
  const mix: [string, string, string, string, number][] = [
    ['Subscriptions', '$92,470', '72%', EMERALD, .72], ['Usage', '$26,970', '21%', INDIGO, .21], ['Services', '$8,990', '7%', AMBER, .07],
  ];
  let sx = 888;
  mix.forEach(([, , , rgb, share]) => { const w = 262 * share - 3; a.rect(sx, 362, w, 8, `rgb(${rgb})`, 3); sx += w + 3; });
  mix.forEach(([name, amount, pct, rgb, share], i) => {
    const y = 404 + i * 48, fw = Math.max(20, 262 * share);
    a.dot(892, y - 4, 3.5, `rgb(${rgb})`);
    a.text(name, 904, y, 13.5, white, 550);
    a.text(amount, 1108, y, 12, soft, 500, mono, { align: 'end' });
    a.text(pct, 1150, y, 12, mute, 600, mono, { align: 'end' });
    a.rect(888, y + 13, 262, 6, wa(.05), 3);
    a.rect(888, y + 13, fw, 6, a.gradient(888, 0, 888 + fw, 0, [rgba(rgb, .25), `rgb(${rgb})`]), 3);
    a.glow(888 + fw - 3, y + 16, 18, rgb, .6);
    a.dot(888 + fw - 3, y + 16, 1.6, '#ffffff');
  });
  a.rect(888, 528, 262, 1, wa(.06));
  a.text('Net revenue retention', 888, 548, 12, mute); a.text('118%', 1150, 548, 12.5, '#6ee7b7', 650, mono, { align: 'end' });

  // Recent activity
  glass(a, 232, 578, 938, 156, 16);
  a.text('Recent activity', 252, 607, 15.5, white, 600);
  statusDot(a, 386, 602, EMERALD, 3); a.text('Live', 395, 606.5, 11.5, '#6ee7b7', 600);
  a.glow(1102, 612, 70, EMERALD, .25, 1.4, .5);
  a.rect(1046, 590, 108, 30, a.gradient(0, 590, 0, 620, ['#86efc8', '#34d399']), 8);
  a.rect(1054, 590.5, 92, 1, wa(.7));
  a.text('View report ↗', 1100, 609.5, 12.5, '#03271b', 700, undefined, { align: 'middle' });
  ['CUSTOMER', 'PLAN', 'STATUS', 'DATE'].forEach((s, i) => a.text(s, [252, 560, 714, 858][i], 642, 10, faint, 600, mono, { tracking: 1 }));
  a.text('AMOUNT', 1150, 642, 10, faint, 600, mono, { align: 'end', tracking: 1 });
  a.rect(252, 653, 898, 1, wa(.06));
  const rows: [string, string, string, string, string, string, string, string][] = [
    ['NL', 'Northstar Labs', 'Enterprise', 'Paid', 'Jun 24, 09:42', '$2,400.00', '#8b5cf6', '#4338ca'],
    ['FC', 'Fieldwork Co.', 'Growth', 'Pending', 'Jun 24, 08:15', '$890.00', '#f59e0b', '#e11d48'],
  ];
  rows.forEach(([ini, name, plan, status, date, amount, c1, c2], i) => {
    const yc = 677 + i * 36;
    if (i) a.rect(252, yc - 18, 898, 1, wa(.045));
    avatar(a, 264, yc, 12, ini, c1, c2, true);
    a.text(name, 286, yc + 4.6, 13.5, white, 550);
    const pw = plan.length * 7 + 16;
    a.rect(560, yc - 10, pw, 20, wa(.04), 6, wa(.08)); a.text(plan, 560 + pw / 2, yc + 4, 11.5, soft, 550, undefined, { align: 'middle' });
    const rgb = status === 'Paid' ? EMERALD : AMBER;
    statusDot(a, 718, yc, rgb, 3.2); a.text(status, 729, yc + 4.4, 12.5, status === 'Paid' ? '#6ee7b7' : '#fcd34d', 550);
    a.text(date, 858, yc + 4.2, 12, mute, 500, mono);
    a.text(amount, 1150, yc + 4.4, 13, white, 600, mono, { align: 'end' });
  });
}

// ── 2. Folio Reserve — iOS 26 dark titanium wealth ─────────────────────────
function banking(a: ScreenArt) {
  const green = '#6ee7b7';
  a.rect(0, 0, 450, 975, '#030605');
  a.glow(225, -20, 400, '16,185,129', .3, 1.2, .85);
  a.glow(400, 160, 200, '45,212,191', .08);
  a.glow(225, 990, 320, '16,185,129', .07, 1.3, .5);

  // iOS status bar
  a.text('9:41', 66, 38, 16.5, '#ffffff', 650, undefined, { align: 'middle' });
  [4, 6.5, 9, 11.5].forEach((h, i) => a.rect(322 + i * 5, 37 - h, 3.2, h, '#ffffff', 1));
  a.text('5G', 344, 37.5, 12.5, '#ffffff', 700);
  a.rect(372.5, 26.5, 25, 12, 'none', 3.8, wa(.45));
  a.rect(374.5, 28.5, 19, 8, '#ffffff', 2.2);
  a.rect(399, 30, 2, 5, wa(.45), 1);

  // Header
  avatar(a, 45, 86, 19, 'AK', '#34d399', '#0f766e');
  a.text('Good evening', 74, 81, 12.5, mute); a.text('Avery Kim', 74, 99, 16, '#ffffff', 600);
  [[368, 'bell'], [410, 'scan']].forEach(([bx, kind]) => {
    const x = Number(bx);
    a.dot(x, 86, 19, a.gradient(0, 67, 0, 105, [wa(.11), wa(.04)]), wa(.12));
    if (kind === 'bell') { icon(a, 'bell', x - 8, 78, '#ffffff', 1.6); a.dot(x + 7, 77, 3.6, '#34d399', '#030605', 1.5); }
    else a.path(`M${x - 7} ${86 - 3} v-4 h4 M${x + 3} ${79} h4 v4 M${x + 7} ${89} v4 h-4 M${x - 3} ${93} h-4 v-4 M${x - 6} 86 h12`, 'none', '#ffffff', 1.6);
  });

  // Balance
  a.text('Total balance · USD', 24, 146, 13.5, mute, 500);
  a.text('$24,864.80', 22, 197, 50, a.gradient(0, 160, 0, 200, ['#ffffff', '#d5efe4']), 650, undefined, { tracking: -1.8 });
  a.glow(110, 229, 90, '16,185,129', .18, 1.3, .4);
  a.rect(24, 214, 172, 30, 'rgba(16,185,129,.17)', 15, 'rgba(52,211,153,.36)');
  a.path('M38 234 l8 -8 m-5.5 0 h5.5 v5.5', 'none', green, 1.8);
  a.text('+18.6% this month', 54, 233.6, 13, green, 650);
  a.text('+$3,902.14', 426, 233.6, 13, '#9fb3ab', 600, undefined, { align: 'end' });

  // Titanium & emerald holographic reserve card
  const cx = 26, cy = 262, cw = 398, ch = 250;
  a.glow(225, cy + ch + 4, 220, '0,0,0', .85, 1, .22);
  a.glow(225, cy + ch - 6, 210, '16,185,129', .26, 1, .2);
  a.clip(cx, cy, cw, ch, 22, () => {
    a.rect(cx, cy, cw, ch, a.gradient(cx, cy, cx + cw, cy + ch, [
      [0, '#0d1513'], [.16, '#22302b'], [.3, '#56645e'], [.43, '#a9b6b0'], [.5, '#6f7d77'], [.64, '#23302b'], [.82, '#3f4c47'], [1, '#101917']]));
    a.rect(cx, cy, cw, ch, a.gradient(cx + cw, cy, cx, cy + ch, [
      [0, 'rgba(16,185,129,.32)'], [.28, 'rgba(52,211,153,.04)'], [.45, 'rgba(45,212,191,.22)'], [.6, 'rgba(167,243,208,.06)'], [.8, 'rgba(16,185,129,.2)'], [1, 'rgba(6,95,70,.35)']]));
    for (let i = 0; i < 125; i++) {
      const n = noise(i), y = cy + i * 2 + n * 1.4;
      a.rect(cx, y, cw, .55, i % 3 ? wa(.025 + n * .045) : `rgba(0,0,0,${.05 + n * .07})`);
    }
    for (let k = 0; k < 18; k++) {
      for (const dir of [1, -1]) {
        const wave: Pt[] = [];
        for (let s = 0; s <= 40; s++) {
          const x = cx + cw * s / 40, t = s / 40;
          wave.push([x, cy + 150 + dir * (26 + k * 2.2) * Math.sin(t * Math.PI * 2.2 + k * .21) * (.55 + .45 * Math.cos(t * Math.PI * 1.3)) + (k - 9) * 1.6]);
        }
        a.path(spline(wave), 'none', wa(dir > 0 ? .075 : .05), .7);
      }
    }
    for (let k = 0; k < 20; k++) {
      const t = k / 20 * Math.PI * 2;
      a.dot(352 + 26 * Math.cos(t), 330 + 26 * Math.sin(t), 44, 'none', wa(.045), .6);
    }
    const streak = (mx: number, half: number, alpha: number) => {
      a.path(`M${mx + 60 - half} ${cy} L${mx + 60 + half} ${cy} L${mx - 40 + half} ${cy + ch} L${mx - 40 - half} ${cy + ch} Z`,
        a.gradient(mx - half * 1.6, cy + ch / 2 - half * .7, mx + half * 1.6, cy + ch / 2 + half * .7, [[0, wa(0)], [.5, wa(alpha)], [1, wa(0)]]));
    };
    streak(150, 56, .2); streak(236, 16, .14);
    a.rect(cx, cy, cw, 96, a.gradient(0, cy, 0, cy + 96, [wa(.12), wa(0)]));
    a.rect(cx, cy + 150, cw, 100, a.gradient(0, cy + 150, 0, cy + ch, ['rgba(0,0,0,0)', 'rgba(0,0,0,.32)']));
  });
  a.rect(cx + .5, cy + .5, cw - 1, ch - 1, 'none', 21.5, a.gradient(cx, cy, cx + cw, cy + ch, [wa(.42), wa(.08), wa(.22), wa(.05)]));

  a.text('FOLIO', 50, 303, 15, '#ffffff', 800, undefined, { tracking: 3.6 });
  a.rect(122, 290, 1, 16, wa(.35));
  a.text('RESERVE', 132, 302.5, 10, wa(.75), 650, undefined, { tracking: 2.8 });
  [4, 8, 12].forEach(r => a.path(`M${390} ${296 - r} a${r} ${r} 0 0 1 0 ${2 * r}`, 'none', wa(.85), 1.7));
  a.path('M388 296 h.1', 'none', wa(.85), 2.4);
  // EMV chip with contact pads
  a.rect(50, 330, 50, 38, a.gradient(50, 330, 100, 368, [[0, '#fbe9b0'], [.3, '#d9b15e'], [.52, '#f8de97'], [.78, '#a8822f'], [1, '#e9c978']]), 7, 'rgba(90,62,15,.6)');
  a.path('M50 343 h15 M50 356 h15 M85 343 h15 M85 356 h15 M65 330 v38 M85 330 v38 M65 349.5 h20', 'none', 'rgba(92,64,18,.55)', .9);
  a.rect(65, 340, 20, 19, 'none', 4, 'rgba(92,64,18,.55)', .9);
  a.rect(56, 330.6, 38, 1, 'rgba(255,250,225,.85)');
  a.text('••••  4821', 50, 428, 22, wa(.94), 600, mono, { tracking: 1.5 });
  a.text('CARDHOLDER', 50, 466, 8, wa(.55), 650, undefined, { tracking: 1.6 });
  a.text('AVERY KIM', 50, 486, 13.5, '#ffffff', 600, mono, { tracking: 2 });
  a.text('VALID THRU', 200, 466, 8, wa(.55), 650, undefined, { tracking: 1.6 });
  a.text('09/29', 200, 486, 13.5, '#ffffff', 600, mono, { tracking: 1 });
  a.text('VISA', 400, 482, 30, '#ffffff', 800, undefined, { align: 'end', tracking: -.4 });
  a.text('RESERVE', 400, 499, 8.5, wa(.75), 700, undefined, { align: 'end', tracking: 3 });

  // Frosted action buttons
  const actions: [string, (x: number, y: number) => string][] = [
    ['Send', (x, y) => `M${x - 4} ${y + 4} l8 -8 m-6 0 h6 v6`],
    ['Transfer', (x, y) => `M${x - 5} ${y - 3} h10 l-3 -3 M${x + 5} ${y + 3} h-10 l3 3`],
    ['Insights', (x, y) => `M${x - 5} ${y + 5} v-4 M${x} ${y + 5} v-10 M${x + 5} ${y + 5} v-6`],
  ];
  actions.forEach(([label, glyph], i) => {
    const x = 26 + i * 138, y = 532;
    glass(a, x, y, 122, 60, 18, ['rgba(255,255,255,.09)', 'rgba(255,255,255,.035)'], .11, .2);
    a.dot(x + 30, y + 30, 16, 'rgba(16,185,129,.18)', 'rgba(52,211,153,.38)');
    a.path(glyph(x + 30, y + 30), 'none', green, 1.8);
    a.text(label, x + 54, y + 35, 14, '#ffffff', 600);
  });

  // Cash flow
  glass(a, 26, 610, 398, 110, 20, ['rgba(255,255,255,.06)', 'rgba(255,255,255,.02)'], .08, .14);
  a.text('Cash flow', 44, 638, 14.5, '#ffffff', 600); a.text('Last 30 days', 44, 656, 11.5, mute);
  a.text('+$6,240', 406, 638, 15, green, 650, undefined, { align: 'end' }); a.text('Net inflow', 406, 656, 11.5, mute, 500, undefined, { align: 'end' });
  const flow = [3, 3.6, 3.2, 4.4, 4.1, 5.2, 4.8, 5.9, 5.5, 6.6, 6.2, 7.4, 7.9, 7.4, 8.6, 9.3];
  area(a, plot(flow, 44, 664, 362, 42, 2, 10), 710, '16,185,129', a.gradient(44, 0, 406, 0, ['#14b8a6', '#34d399', '#a7f3d0']), 2.2, .36);

  // Creator payouts
  a.text('Creator payouts', 26, 750, 18, '#ffffff', 650, undefined, { tracking: -.3 });
  a.text('See all', 424, 750, 13.5, '#34d399', 600, undefined, { align: 'end' });
  const payouts: [string, string, string, string, string][] = [
    ['Stripe', 'Product sales · Today', '+$2,480.00', '#7a73ff', '#4338ca'],
    ['Polar', 'Subscriptions · Yesterday', '+$1,140.00', '#3b82f6', '#1e3a8a'],
    ['GitHub Sponsors', 'Monthly sponsors · Jun 1', '+$620.00', '#f472b6', '#be185d'],
  ];
  payouts.forEach(([name, sub, amount, c1, c2], i) => {
    const yc = 786 + i * 44, tx = 44, ty = yc;
    a.rect(26, yc - 18, 36, 36, a.gradient(26, yc - 18, 62, yc + 18, [c1, c2]), 10, wa(.14));
    if (i === 2) a.path(`M${tx} ${ty + 6} c-6 -4 -8 -7 -8 -10 a4 4 0 0 1 8 -1 a4 4 0 0 1 8 1 c0 3 -2 6 -8 10 z`, '#ffffff');
    else a.text(name[0], tx, ty + 6, 17, '#ffffff', 800, undefined, { align: 'middle' });
    a.text(name, 74, yc - 2, 15, '#ffffff', 600); a.text(sub, 74, yc + 14.5, 12, mute);
    a.text(amount, 424, yc + 5, 15, green, 650, undefined, { align: 'end' });
    if (i < 2) a.rect(74, yc + 22, 350, .7, wa(.07));
  });

  // Translucent iOS tab bar & home indicator
  a.rect(0, 880, 450, 95, a.gradient(0, 880, 0, 930, ['rgba(3,6,5,0)', 'rgba(3,6,5,.85)']));
  a.glow(225, 930, 220, '0,0,0', .5, 1, .2);
  glass(a, 18, 902, 414, 58, 29, ['rgba(34,42,39,.82)', 'rgba(20,26,24,.82)'], .12, .22);
  const tabs: [string, (x: number, y: number) => string][] = [
    ['Home', (x, y) => `M${x - 7} ${y + 7} v-7 l7 -6 7 6 v7 z`],
    ['Cards', (x, y) => `M${x - 8.5} ${y - 6} h17 v12 h-17 z M${x - 8.5} ${y - 2} h17`],
    ['Activity', (x, y) => `M${x - 9} ${y + 1} h4 l2.5 -6 4 11 2.5 -5 h5`],
    ['Profile', (x, y) => circle(x, y - 3, 3.6) + ` M${x - 7} ${y + 8} c0 -4 3 -6 7 -6 s7 2 7 6`],
  ];
  tabs.forEach(([label, glyph], i) => {
    const x = 18 + 414 * (i + .5) / 4, on = i === 0;
    if (on) a.rect(x - 46, 907, 92, 48, a.gradient(0, 907, 0, 955, [rgba(EMERALD, .2), rgba(EMERALD, .1)]), 24, rgba(EMERALD, .22));
    a.path(glyph(x, 924), 'none', on ? green : mute, 1.7);
    a.text(label, x, 948, 10.5, on ? green : mute, 600, undefined, { align: 'middle' });
  });
  a.rect(158, 965, 134, 5, wa(.92), 2.5);
}

// ── 3. Aperture AI Workspace — Raycast / Linear command workspace ──────────
function search(a: ScreenArt) {
  const cyan = '#67e8f9', amber = '#f5c26b', body = '#aab2bf';
  a.rect(0, 0, 1200, 750, '#08090c');
  a.glow(760, 50, 560, CYAN, .07, 1.6, .7);
  a.glow(1160, 740, 400, '245,180,80', .05);

  // Translucent sidebar
  a.rect(0, 0, 232, 750, a.gradient(0, 0, 0, 750, ['rgba(255,255,255,.035)', 'rgba(255,255,255,.012)']));
  a.rect(231.5, 0, 1, 750, wa(.06));
  a.dot(36, 40, 14, a.gradient(22, 26, 50, 54, ['#67e8f9', '#38bdf8', '#f5b450']));
  const blades: string[] = [];
  for (let k = 0; k < 6; k++) {
    const t = k * Math.PI / 3;
    blades.push(`M${(36 + 5.5 * Math.cos(t)).toFixed(2)} ${(40 + 5.5 * Math.sin(t)).toFixed(2)} L${(36 + 14 * Math.cos(t + 1.15)).toFixed(2)} ${(40 + 14 * Math.sin(t + 1.15)).toFixed(2)}`);
  }
  a.path(blades.join(' '), 'none', '#08090c', 1.6);
  a.text('Aperture', 60, 46, 17, white, 650, undefined, { tracking: -.2 });
  pill(a, 144, 32, 24, 17, 'AI', CYAN, cyan, 9.5, 700);

  glass(a, 16, 72, 200, 38, 10, ['rgba(255,255,255,.08)', 'rgba(255,255,255,.035)'], .1, .16);
  a.path('M32 91 h10 M37 86 v10', 'none', white, 1.6);
  a.text('New thread', 50, 95.5, 13.5, white, 600);
  kbd(a, 176, 82, 30, '⌘N');

  const nav: [string, IconName][] = [['Home', 'home'], ['Search', 'search'], ['Library', 'book'], ['Agents', 'spark']];
  nav.forEach(([label, ic], i) => {
    const yc = 146 + i * 36, on = i === 1;
    if (on) {
      a.glow(70, yc, 120, CYAN, .13, 1.4, .4);
      a.rect(12, yc - 16, 208, 32, a.gradient(12, 0, 220, 0, [rgba(CYAN, .14), rgba(CYAN, .03)]), 8, rgba(CYAN, .22));
    }
    icon(a, ic, 24, yc - 8, on ? cyan : mute, 1.5);
    a.text(label, 50, yc + 4.6, 13.5, on ? white : soft, on ? 600 : 500);
  });

  a.text('PINNED', 22, 312, 10, faint, 600, mono, { tracking: 1.4 });
  [['Q2 board prep', cyan], ['Pricing research', amber], ['Launch positioning', '#c4b5fd']].forEach(([label, ink], i) => {
    const yc = 340 + i * 32;
    a.text('#', 26, yc + 4.5, 14, ink, 700, mono);
    a.text(label, 50, yc + 4.5, 13, soft);
  });

  a.text('SOURCES', 22, 456, 10, faint, 600, mono, { tracking: 1.4 });
  [['Notion', 'N', '#f4f4f5', '#a1a1aa', '#111'], ['Linear', 'L', '#818cf8', '#4f46e5', '#fff'], ['Stripe', 'S', '#8b85ff', '#5b50f0', '#fff'], ['Drive', 'D', '#fbbf24', '#16a34a', '#fff']]
    .forEach(([name, letter, c1, c2, ink], i) => {
      const yc = 484 + i * 32;
      a.rect(24, yc - 10, 20, 20, a.gradient(24, yc - 10, 44, yc + 10, [c1, c2]), 5, wa(.12));
      a.text(letter, 34, yc + 4, 11, ink, 800, undefined, { align: 'middle' });
      a.text(name, 54, yc + 4.5, 13, soft);
      statusDot(a, 204, yc, EMERALD, 2.6);
    });

  a.rect(16, 676, 200, 1, wa(.06));
  avatar(a, 36, 708, 15, 'AV', '#f59e0b', '#e11d48');
  a.text('Avery’s workspace', 60, 704, 13, white, 600); a.text('4.1k docs indexed', 60, 721, 11, mute);

  // Top bar
  crumb(a, 260, 38, [['Research', 60], ['Expansion revenue', 0]]);
  glass(a, 968, 22, 134, 28, 14, ['rgba(255,255,255,.06)', 'rgba(255,255,255,.025)'], .09, .14);
  a.dot(984, 36, 4.5, a.gradient(979, 31, 989, 41, ['#67e8f9', '#f5b450']));
  a.text('Aperture-4 · Deep', 996, 40.2, 11.5, soft, 550);
  glass(a, 1110, 22, 60, 28, 9, ['rgba(255,255,255,.09)', 'rgba(255,255,255,.04)'], .1, .18);
  a.text('Share', 1140, 40.4, 12, white, 600, undefined, { align: 'middle' });
  a.rect(232, 62, 968, 1, wa(.06));

  // Focused, glowing search field
  a.glow(717, 108, 480, CYAN, .1, 1, .16);
  a.rect(259, 75, 916, 66, 'none', 18, rgba(CYAN, .1), 6);
  a.rect(264, 80, 906, 56, a.gradient(0, 80, 0, 136, ['#14181e', '#0e1116']), 14, 'rgba(103,232,249,.6)', 1.2);
  a.rect(290, 80.5, 854, 1, a.gradient(264, 0, 1170, 0, [rgba(CYAN, 0), rgba(CYAN, .5), wa(.3), rgba(CYAN, 0)]));
  icon(a, 'search', 284, 100, cyan, 1.8);
  a.text('What drives expansion revenue in Q2?', 314, 114, 16.5, white, 500);
  a.rect(624, 98, 1.6, 21, cyan, 1);
  pill(a, 956, 94, 110, 28, '◆  Deep research', CYAN, cyan, 11.5, 600);
  a.glow(1144, 108, 34, CYAN, .4);
  a.dot(1144, 108, 16, a.gradient(1128, 92, 1160, 124, ['#a5f3fc', '#22d3ee', '#0e7490']));
  a.path('M1144 114 v-11 m-4.5 4.5 l4.5 -4.5 4.5 4.5', 'none', '#04222a', 2);
  kbd(a, 1078, 99, 36, '⌘ ↵');

  // Filter chips
  const chips: [string, number][] = [['All sources', 88], ['Docs · 128', 84], ['Issues · 42', 84], ['Metrics · 16', 94], ['Calls · 9', 74]];
  let chipX = 264;
  chips.forEach(([label, w], i) => {
    a.rect(chipX, 152, w, 26, i ? wa(.035) : wa(.11), 13, i ? wa(.07) : wa(.16));
    a.text(label, chipX + w / 2, 169.2, 11.5, i ? mute : white, i ? 500 : 600, undefined, { align: 'middle' });
    chipX += w + 8;
  });
  a.text('186 sources · 0.84 s', 1170, 169.2, 11, faint, 500, mono, { align: 'end' });

  // Live AI answer synthesis card
  a.glow(564, 196, 320, CYAN, .07, 1, .35);
  a.rect(264, 192, 600, 414, a.gradient(0, 192, 0, 606, ['rgba(24,28,35,.97)', 'rgba(14,16,21,.97)']), 16, wa(.08));
  a.glow(440, 193, 170, CYAN, .2, 1.6, .2); a.glow(700, 193, 150, '245,180,80', .16, 1.6, .2);
  a.rect(282, 192, 564, 1.6, a.gradient(282, 0, 846, 0, [[0, rgba(CYAN, 0)], [.22, rgba(CYAN, .95)], [.62, 'rgba(245,180,80,.9)'], [1, 'rgba(245,180,80,0)']]));
  a.path(icons.spark(284, 217), a.gradient(284, 217, 300, 233, ['#a5f3fc', '#f5c26b']));
  a.text('AI Answer', 308, 230, 13.5, white, 650);
  a.text('Synthesized from 12 sources · just now', 382, 230, 12, mute);
  pill(a, 740, 214, 104, 22, 'High confidence', CYAN, cyan, 10.5, 600);
  a.text('Expansion follows integration depth.', 288, 274, 23, white, 650, undefined, { tracking: -.5 });
  a.text('Accounts connecting three or more tools in their first 60 days drove', 288, 302, 14, body);
  a.text('most of Q2 expansion — and usage add-ons are now the fastest lever.', 288, 324, 14, body);
  a.rect(288, 344, 552, 1, wa(.06));
  const bullets: [string, string, string, number, string, string][] = [
    ['Accounts with 3+ integrations expand 2.4× faster', 'Median time to expansion: 74 days vs. 178 for single-tool accounts.', 'Q2 Revenue.pdf', 120, '#f87171', 'P'],
    ['Usage add-ons drove 61% of net new ARR', 'Metered API overages outpaced seat growth for a third straight month.', 'Stripe Metrics', 112, '#8b85ff', 'S'],
    ['Onboarding friction delays the second integration', '38% of trials stall at the OAuth step flagged in the onboarding audit.', 'Linear #482', 94, '#818cf8', 'L'],
  ];
  bullets.forEach(([title, detail, source, w, tint, glyph], i) => {
    const yc = 378 + i * 62;
    a.dot(299, yc - 5, 10.5, rgba(CYAN, .1), rgba(CYAN, .35));
    a.text(String(i + 1), 299, yc - 1, 10.5, cyan, 700, mono, { align: 'middle' });
    a.text(title, 320, yc, 14, white, 600);
    a.text(detail, 320, yc + 21, 12.5, mute);
    const x = 840 - w;
    a.rect(x, yc - 16, w, 22, wa(.045), 7, wa(.1));
    a.rect(x + 6, yc - 11, 12, 12, tint, 3);
    a.text(glyph, x + 12, yc - 2, 8, '#fff', 800, undefined, { align: 'middle' });
    a.text(source, x + 23, yc - 1, 11, soft, 550);
  });
  a.rect(288, 556, 552, 1, wa(.06));
  [['↳  Break down by segment', 168], ['↳  Draft a board summary', 166]].forEach(([label, w], i) => {
    const x = 288 + i * 176;
    a.rect(x, 568, Number(w), 26, rgba(CYAN, .05), 13, rgba(CYAN, .18));
    a.text(String(label), x + 12, 585, 11.5, soft, 550);
  });
  (['copy', 'refresh', 'thumb'] as IconName[]).forEach((ic, i) => icon(a, ic, 776 + i * 24, 573, faint, 1.4));

  // Sources rail
  glass(a, 880, 192, 290, 414, 16, ['rgba(255,255,255,.04)', 'rgba(255,255,255,.015)']);
  a.text('Cited sources', 900, 222, 14, white, 650);
  pill(a, 1128, 208, 26, 18, '12', CYAN, cyan, 10, 700);
  const sources: [string, string, string, string, number][] = [
    ['Q2 Revenue.pdf', 'Finance · 18 pages', '#f87171', 'P', .96],
    ['Stripe Metrics', 'Billing · live', '#8b85ff', 'S', .91],
    ['Linear #482', 'Onboarding audit', '#818cf8', 'L', .84],
    ['Customer interviews', 'Research · 12 calls', amber, 'R', .78],
    ['Integration usage', 'Product analytics', '#34d399', 'A', .71],
  ];
  sources.forEach(([title, meta, tint, glyph, score], i) => {
    const yc = 260 + i * 58;
    if (i) a.rect(900, yc - 29, 250, 1, wa(.05));
    a.rect(900, yc - 15, 30, 30, a.gradient(900, yc - 15, 930, yc + 15, [tint, '#1f2937']), 8, wa(.12));
    a.text(glyph, 915, yc + 4.5, 12.5, '#fff', 800, undefined, { align: 'middle' });
    a.text(title, 942, yc - 2, 13, white, 600);
    a.text(meta, 942, yc + 14, 11.5, mute);
    a.rect(1112, yc - 2, 38, 4, wa(.07), 2);
    a.rect(1112, yc - 2, 38 * score, 4, a.gradient(1112, 0, 1150, 0, ['#0e7490', '#67e8f9']), 2);
  });
  glass(a, 900, 556, 250, 34, 10, ['rgba(255,255,255,.06)', 'rgba(255,255,255,.03)'], .09, .14);
  a.text('Open all sources  →', 1025, 577.5, 12, soft, 600, undefined, { align: 'middle' });

  // Recent documents
  glass(a, 264, 622, 906, 112, 16, ['rgba(255,255,255,.035)', 'rgba(255,255,255,.012)']);
  a.text('Recent documents', 284, 650, 14, white, 650);
  a.text('View all', 1150, 650, 12, mute, 550, undefined, { align: 'end' });
  [['Expansion playbook', 'Notion · edited 2h ago', '#e4e4e7'], ['Q2 pricing review', 'Drive · edited yesterday', amber], ['Retention signals', 'Linear · 6 linked issues', '#818cf8']]
    .forEach(([title, meta, tint], i) => {
      const x = 284 + i * 294, y = 666;
      a.rect(x, y, 278, 52, wa(.03), 10, wa(.06));
      a.rect(x + 12, y + 12, 22, 28, wa(.06), 4, wa(.12));
      a.path(`M${x + 17} ${y + 22} h12 M${x + 17} ${y + 27} h12 M${x + 17} ${y + 32} h8`, 'none', tint, 1.2);
      a.text(title, x + 46, y + 23, 13, white, 600);
      a.text(meta, x + 46, y + 40, 11.5, mute);
    });
}

// ── 4. Maison Orme — sculptural studio hardware ─────────────────────────────
function commerce(a: ScreenArt) {
  const ink = '#2a251f', quiet = '#776d5f', brass = '226,190,128';
  // Warm studio set
  a.rect(0, 0, 640, 750, a.gradient(0, 0, 0, 750, [[0, '#efe6d8'], [.74, '#ded1bc'], [.745, '#cfbfa5'], [1, '#bcab8f']]));
  a.glow(320, 290, 300, '255,247,232', .65, 1, 1.1);
  a.path('M292 0 L348 0 L540 620 L100 620 Z', a.gradient(0, 0, 0, 620, [[0, 'rgba(255,246,226,.55)'], [.55, 'rgba(255,240,214,.16)'], [1, 'rgba(255,236,205,0)']]));
  a.rect(0, 0, 640, 750, a.radial(320, 330, 560, [[0, 'rgba(90,68,40,0)'], [.62, 'rgba(90,68,40,0)'], [1, 'rgba(70,52,30,.3)']]));
  a.glow(320, 640, 280, '255,238,206', .45, 1.2, .26);

  // Travertine plinth
  a.glow(348, 612, 200, '72,50,26', .5, 1, .15);
  a.path(`M200 472 L200 606 A120 22 0 0 0 440 606 L440 472 Z`, a.gradient(200, 0, 440, 0, [[0, '#ad9b82'], [.2, '#e2d7c5'], [.42, '#f4ede1'], [.72, '#d4c6af'], [1, '#9f8c71']]));
  for (let i = 0; i < 8; i++) a.rect(200, 500 + i * 13 + noise(i) * 5, 240, .7, `rgba(130,108,80,${.05 + noise(i + 9) * .08})`);
  a.path(ellipse(320, 472, 120, 22), a.gradient(200, 450, 440, 494, ['#f9f4ec', '#e8ddcb']));
  a.path('M200 472 A120 22 0 0 0 440 472', 'none', wa(.75), .9);
  a.glow(410, 474, 82, '255,214,140', .55, 1, .24);

  // Light falling from the shade
  a.path('M356 302 L472 302 L512 476 L318 476 Z', a.gradient(0, 302, 0, 476, [[0, 'rgba(255,222,160,.38)'], [1, 'rgba(255,222,160,0)']]));
  // Brass base & arched stem
  a.glow(264, 470, 56, '70,48,20', .4, 1, .22);
  a.path('M220 469 v-6 A42 8 0 0 1 304 463 v6 A42 8 0 0 1 220 469 Z', a.gradient(220, 0, 304, 0, ['#5e4219', '#c9a05a', '#f4dca0', '#a77c39', '#4e3613']));
  a.path(ellipse(262, 463, 42, 8), a.gradient(220, 455, 304, 471, ['#e9cc8c', '#fbe9bd', '#b88d45']));
  a.path(ellipse(262, 463, 9, 2.4), '#7a5624');
  const stem = 'M262 462 C262 330 280 222 350 205 C390 196 412 212 414 234';
  a.path(stem, 'none', '#6b4b1d', 6); a.path(stem, 'none', '#c69a53', 3.6); a.path(stem, 'none', '#f8e3ab', 1.1);
  // Dome shade with brushed rings and a crisp curved specular
  const dome = 'M352 300 C352 262 380 238 414 238 C448 238 476 262 476 300 Z';
  a.path(dome, a.gradient(352, 0, 476, 0, [[0, '#3f2a10'], [.15, '#83592a'], [.32, '#d4a961'], [.42, '#fff2c8'], [.5, '#e3bf78'], [.74, '#90652a'], [1, '#36240c']]));
  a.path(dome, a.gradient(0, 238, 0, 300, [[0, 'rgba(255,240,200,.25)'], [.55, 'rgba(0,0,0,0)'], [1, 'rgba(40,24,4,.35)']]));
  for (let k = 0; k < 11; k++) {
    const y = 246 + k * 5, half = 62 * Math.sqrt(Math.max(0, 1 - ((300 - y) / 62) ** 2));
    a.path(`M${414 - half} ${y} Q414 ${y - 3} ${414 + half} ${y}`, 'none', 'rgba(255,236,192,.13)', .5);
  }
  a.path('M366 296 C364 268 384 248 408 243 C390 253 376 270 374 296 Z', a.gradient(366, 243, 380, 296, [wa(.95), wa(.25), wa(0)]));
  a.path('M454 254 C464 264 470 278 471 294', 'none', 'rgba(255,240,205,.35)', 1.2);
  a.path(ellipse(414, 300, 62, 6), a.gradient(352, 0, 476, 0, ['#ffe7ac', '#fffaf0', '#ffd88a']));
  a.path('M352 300 A62 6 0 0 0 476 300', 'none', '#5a3d14', 1.1);
  a.glow(414, 306, 74, '255,214,140', .55, 1, .32);
  a.dot(414, 236, 5, a.gradient(409, 231, 419, 241, ['#fff0c2', '#b88a43']));

  // Editorial chrome
  a.text('MAISON ORME', 40, 48, 13, ink, 700, undefined, { tracking: 3.6 });
  [['Objects', 384], ['Lighting', 452], ['Journal', 528]].forEach(([s, x], i) => {
    a.text(String(s), Number(x), 48, 12.5, i === 1 ? ink : quiet, i === 1 ? 600 : 500);
    if (i === 1) a.rect(Number(x), 56, 50, 1.2, ink);
  });
  a.text('NO. 04 — LIGHTING', 40, 650, 10.5, quiet, 600, mono, { tracking: 1.6 });
  a.text('01 / 04', 600, 650, 10.5, quiet, 600, mono, { align: 'end' });
  a.text('The Arco Lamp', 40, 690, 34, ink, 500, serif, { tracking: -.4 });
  a.text('Brushed brass · Hand-turned in Copenhagen', 40, 715, 13, quiet);
  a.text('€420.00', 600, 690, 26, ink, 500, undefined, { align: 'end', tracking: -.4 });
  a.text('Incl. VAT · Free delivery', 600, 715, 11.5, quiet, 500, undefined, { align: 'end' });

  // Obsidian checkout panel
  a.rect(640, 0, 560, 750, a.gradient(640, 0, 1200, 750, ['#131315', '#0a0a0c']));
  a.glow(640, 380, 320, brass, .06, .6, 1.4);
  a.rect(640, 0, 1, 750, wa(.07));
  a.text('Checkout', 680, 58, 22, '#ffffff', 650, undefined, { tracking: -.4 });
  icon(a, 'lock', 1040, 44, mute, 1.3); a.text('Secure checkout', 1160, 56, 12, mute, 500, undefined, { align: 'end' });
  [['Cart', 680, true], ['Details', 752, true], ['Payment', 834, false]].forEach(([label, x, done], i) => {
    const px = Number(x);
    a.dot(px + 5, 86, 5, done ? rgba(brass, .2) : `rgb(${brass})`, done ? rgba(brass, .5) : undefined);
    a.text(String(label), px + 16, 90, 12, done ? mute : '#ffffff', done ? 500 : 600);
    if (i < 2) a.rect(px + (i ? 64 : 48), 86, 18, 1, wa(.15));
  });

  glass(a, 680, 108, 480, 70, 14, ['rgba(255,255,255,.05)', 'rgba(255,255,255,.02)']);
  a.rect(694, 119, 48, 48, a.gradient(694, 119, 742, 167, ['#f1e8d9', '#d5c4a7']), 10);
  a.path('M704 154 C704 142 712 135 718 135 C724 135 732 142 732 154 Z', a.gradient(704, 0, 732, 0, ['#6b4b1d', '#f4dca0', '#8a6228']));
  a.rect(712, 158, 12, 2, '#a07a3c', 1);
  a.text('The Arco Lamp', 756, 139, 14, '#ffffff', 600); a.text('Brushed brass · Qty 1', 756, 158, 12, mute);
  a.text('€420.00', 1144, 148, 14, '#ffffff', 600, undefined, { align: 'end' });

  a.rect(680, 194, 480, 46, a.gradient(0, 194, 0, 240, ['#ffffff', '#e9e9ee']), 11);
  a.text('Express  ·  Apple Pay', 920, 222.5, 15, '#0a0a0c', 650, undefined, { align: 'middle' });
  a.rect(680, 266, 176, 1, wa(.08)); a.rect(984, 266, 176, 1, wa(.08));
  a.text('or pay with card', 920, 270.5, 11.5, faint, 500, undefined, { align: 'middle' });

  const field = (y: number, h: number, focus = false) => {
    if (focus) { a.glow(920, y + h / 2, 280, brass, .1, 1, .3); a.rect(676, y - 4, 488, h + 8, 'none', 13, rgba(brass, .14), 4); }
    a.rect(680, y, 480, h, a.gradient(0, y, 0, y + h, ['#18181b', '#141416']), 10, focus ? rgba(brass, .8) : wa(.1), focus ? 1.2 : 1);
    a.rect(690, y + .5, 460, 1, wa(.05));
  };
  a.text('Email', 680, 298, 12, mute, 550);
  field(306, 42); a.text('hello@studio.co', 696, 332, 14, '#ffffff');
  a.text('Card information', 680, 372, 12, mute, 550);
  field(380, 84, true);
  a.rect(680, 422, 480, 1, wa(.08)); a.rect(920, 422, 1, 42, wa(.08));
  a.text('5218  9340  2271  4821', 696, 406.5, 15, '#ffffff', 500, mono);
  a.rect(1060, 392, 30, 19, '#ffffff', 4); a.text('VISA', 1075, 405, 8.5, '#1a1f71', 800, undefined, { align: 'middle' });
  a.rect(1094, 392, 30, 19, '#1c1c1f', 4, wa(.12));
  a.dot(1105.5, 401.5, 6, 'rgba(235,0,27,.95)'); a.dot(1112.5, 401.5, 6, 'rgba(247,158,27,.9)');
  a.rect(1128, 392, 30, 19, '#2e77bc', 4); a.text('AMEX', 1143, 404.6, 7.5, '#ffffff', 800, undefined, { align: 'middle' });
  a.text('09 / 29', 696, 448.5, 15, '#ffffff', 500, mono);
  a.text('•••', 936, 448.5, 15, '#ffffff', 500, mono);
  a.rect(1118, 435, 26, 17, 'none', 3, mute, 1.2); a.rect(1118, 439, 26, 3, mute); a.rect(1134, 445, 6, 3, `rgb(${brass})`, 1);
  a.text('Name on card', 680, 488, 12, mute, 550);
  field(496, 42); a.text('Avery Kim', 696, 522, 14, '#ffffff');

  a.rect(680, 556, 480, 1, wa(.07));
  a.text('Subtotal', 680, 582, 13, mute); a.text('€420.00', 1160, 582, 13, soft, 500, undefined, { align: 'end' });
  a.text('Shipping', 680, 604, 13, mute); a.text('Complimentary', 1160, 604, 13, `rgb(${brass})`, 550, undefined, { align: 'end' });
  a.text('Total', 680, 634, 15, '#ffffff', 650); a.text('€420.00', 1160, 634, 18, '#ffffff', 650, undefined, { align: 'end', tracking: -.3 });

  a.glow(920, 690, 280, brass, .3, 1, .25);
  a.rect(680, 654, 480, 50, a.gradient(0, 654, 0, 704, ['#f6deaa', '#d7ad66']), 12);
  a.rect(692, 654.5, 456, 1, wa(.75));
  icon(a, 'lock', 860, 670, '#2a1d08', 1.6);
  a.text('Pay €420.00', 934, 684.5, 15.5, '#2a1d08', 700, undefined, { align: 'middle' });
  a.text('Payments are encrypted and processed securely.', 920, 730, 11, faint, 500, undefined, { align: 'middle' });
}

// ── 5 & 6. Relay Engine — Legacy vs Turbo ──────────────────────────────────
function benchmark(a: ScreenArt, fast: boolean) {
  const RED = '244,63,94';
  const acc = fast ? EMERALD : '255,122,89', acc2 = fast ? CYAN : AMBER;
  const accInk = fast ? '#6ee7b7' : '#ff9b7a';
  a.rect(0, 0, 1200, 750, fast ? '#040c0a' : '#0e0807');
  a.glow(260, 200, 480, acc, fast ? .11 : .12, 1.3, 1);
  a.glow(1000, 120, 420, fast ? CYAN : RED, fast ? .06 : .07, 1.3, .9);

  // Top bar
  a.rect(0, 0, 1200, 64, wa(.02)); a.rect(0, 64, 1200, 1, wa(.06));
  a.rect(32, 18, 28, 28, a.gradient(32, 18, 60, 46, [`rgb(${acc2})`, `rgb(${acc})`]), 8, wa(.25));
  a.path(icons.bolt(38, 24), fast ? '#032a1d' : '#3a0f05');
  a.text('Relay Engine', 72, 38, 15.5, white, 650);
  a.rect(178, 22, 1, 20, wa(.1));
  a.text('Production · us-east-1', 192, 37.5, 12.5, mute, 500, mono);
  pill(a, 382, 21, 96, 22, fast ? 'Turbo v2.0' : 'Legacy v1.8', acc, accInk, 11, 650);
  const status = fast ? 'All systems operational' : 'Degraded performance';
  const sw = fast ? 182 : 166;
  a.rect(1168 - sw, 20, sw, 26, rgba(fast ? EMERALD : RED, .1), 13, rgba(fast ? EMERALD : RED, .3));
  statusDot(a, 1168 - sw + 15, 33, fast ? EMERALD : RED, 3.4);
  a.text(status, 1168 - sw + 26, 37.4, 12, fast ? '#6ee7b7' : '#fb7185', 600);

  // Hero metric
  glass(a, 32, 84, 392, 324, 18, fast ? ['rgba(16,40,32,.9)', 'rgba(8,20,16,.9)'] : ['rgba(44,22,18,.9)', 'rgba(22,12,10,.9)'], .08, .12);
  a.glow(150, 190, 200, acc, .14, 1.2, .8);
  a.text('P95 LATENCY', 56, 120, 11, accInk, 650, mono, { tracking: 1.6 });
  a.text('GET /api/checkout', 400, 120, 11, mute, 500, mono, { align: 'end' });
  a.text(fast ? '38' : '2,480', 50, 222, 92, a.gradient(0, 150, 0, 222, fast ? ['#d1fae5', '#34d399', '#22d3ee'] : ['#fde68a', '#ff7a59', '#f43f5e']), 700, undefined, { tracking: -4 });
  a.text('ms', fast ? 168 : 312, 220, 28, mute, 550, mono);
  if (fast) {
    a.glow(110, 263, 80, EMERALD, .45, 1.4, .5);
    a.rect(52, 248, 118, 30, 'rgba(16,185,129,.2)', 15, 'rgba(110,231,183,.6)');
    a.path(icons.bolt(62, 255), '#6ee7b7');
    a.text('65× faster', 82, 268, 13.5, '#d1fae5', 700);
    a.text('↓ 98.5% vs legacy runtime', 184, 268, 12.5, mute);
  } else {
    a.glow(112, 263, 76, RED, .35, 1.4, .5);
    a.rect(52, 248, 122, 30, 'rgba(244,63,94,.18)', 15, 'rgba(251,113,133,.6)');
    icon(a, 'warn', 62, 255, '#fda4af', 1.6);
    a.text('Bottleneck', 84, 268, 13.5, '#fecdd3', 700);
    a.text('↑ 3.1× over latency budget', 188, 268, 12.5, '#fcd34d');
  }
  a.rect(56, 298, 344, 1, wa(.07));
  const stats: [string, string, string][] = fast
    ? [['THROUGHPUT', '48.6k rps', white], ['ERROR RATE', '0.01%', '#6ee7b7'], ['CPU', '22%', white]]
    : [['THROUGHPUT', '1.2k rps', white], ['ERROR RATE', '4.82%', '#fb7185'], ['CPU', '97%', '#fcd34d']];
  stats.forEach(([label, value, ink], i) => {
    a.text(label, 56 + i * 118, 326, 9.5, faint, 600, mono, { tracking: 1.2 });
    a.text(value, 56 + i * 118, 352, 20, ink, 650, undefined, { tracking: -.4 });
  });
  if (fast) {
    a.glow(64, 380, 30, EMERALD, .55);
    a.path(icons.shield(56, 371), 'rgba(16,185,129,.3)', '#6ee7b7', 1.5);
    a.path('M60.5 379.5 l2.5 2.5 4.5 -5', 'none', '#d1fae5', 1.5);
    a.text('99.99% SLA', 82, 385, 14, '#d1fae5', 700);
    a.text('met · 30 days · 0 incidents', 170, 385, 12, mute);
  } else {
    a.path(icons.shield(56, 371), 'rgba(244,63,94,.15)', '#fb7185', 1.5);
    a.path('M64 375 l-2 4 3 1 -2 4', 'none', '#fb7185', 1.3);
    a.text('97.21% SLA', 82, 385, 14, '#fda4af', 700);
    a.text('breached · 3 open incidents', 170, 385, 12, mute);
  }

  // Latency chart (shared 0–3 s scale so the contrast is honest)
  glass(a, 440, 84, 728, 324, 18, ['rgba(255,255,255,.04)', 'rgba(255,255,255,.012)']);
  a.text('Latency', 464, 118, 15, white, 650);
  a.text('P95 · last 60 minutes · 1-min buckets', 464, 138, 12, mute);
  const X0 = 508, X1 = 1144, Y0 = 166, Y1 = 372, sc = (ms: number) => Y1 - (Y1 - Y0) * ms / 3000;
  ['3.0s', '2.0s', '1.0s', '0'].forEach((s, k) => {
    const y = Y0 + (Y1 - Y0) * k / 3;
    a.rect(X0, y, X1 - X0, 1, wa(k === 3 ? .09 : .045));
    a.text(s, X0 - 10, y + 3.5, 10.5, faint, 500, mono, { align: 'end' });
  });
  const legacy = Array.from({ length: 60 }, (_, i) => {
    const n = noise(i * 3.1), spike = n > .84 ? 700 + noise(i) * 520 : 0;
    return Math.min(2960, 1500 + 520 * Math.sin(i * .21) + 380 * Math.sin(i * .9 + 1) + (n - .5) * 560 + spike);
  });
  const legacyPts = plot(legacy, X0, Y0, X1 - X0, Y1 - Y0, 0, 3000).map(([x]: Pt, i) => [x, sc(legacy[i])] as const);
  const jag = legacyPts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const slo = sc(800);
  if (!fast) {
    a.rect(X0, Y0, X1 - X0, sc(2500) - Y0, rgba(RED, .05));
    a.text('OVERLOAD ≥ 2.5 s', X0, Y0 - 9, 9.5, '#fb7185', 650, mono, { tracking: 1.4, opacity: .8 });
    a.path(jag + ` L${X1} ${Y1} L${X0} ${Y1} Z`, a.gradient(0, Y0, 0, Y1, [[0, 'rgba(255,122,89,.36)'], [1, 'rgba(255,122,89,0)']]));
    a.path(jag, 'none', 'rgba(255,122,89,.2)', 5);
    a.path(jag, 'none', a.gradient(0, Y0, 0, Y1, ['#f43f5e', '#ff7a59', '#fbbf24']), 1.6);
    legacyPts.forEach(([x, y], i) => { if (legacy[i] > 2450) { a.glow(x, y, 14, RED, .6); a.dot(x, y, 2.6, '#fb7185'); } });
  } else {
    a.path(jag, 'none', 'rgba(255,122,89,.22)', 1.2);
    const [gx, gy] = legacyPts[31];
    a.rect(gx - 62, gy - 30, 124, 22, 'rgba(10,16,14,.92)', 11, 'rgba(255,122,89,.3)');
    a.text('Legacy · 2,480 ms', gx, gy - 15, 10.5, 'rgba(255,155,122,.85)', 600, mono, { align: 'middle' });
    const turbo = Array.from({ length: 60 }, (_, i) => 36 + 4 * Math.sin(i * .35) + 2 * Math.sin(i * 1.3));
    const turboPts = turbo.map((v, i) => [X0 + (X1 - X0) * i / 59, sc(v * 3.2)] as const);
    area(a, turboPts, Y1, EMERALD, a.gradient(X0, 0, X1, 0, ['#34d399', '#6ee7b7', '#67e8f9']), 2.4, .5);
    const [lx, ly] = turboPts[59];
    a.glow(lx - 60, ly - 30, 50, EMERALD, .25);
    a.rect(lx - 108, ly - 44, 96, 26, 'rgba(6,40,30,.92)', 13, 'rgba(110,231,183,.55)');
    a.text('p95 · 38 ms', lx - 60, ly - 26.5, 11.5, '#d1fae5', 650, mono, { align: 'middle' });
  }
  for (let x = X0; x < X1; x += 10) a.rect(x, slo, 5, 1.2, fast ? 'rgba(110,231,183,.35)' : 'rgba(251,113,133,.85)');
  a.rect(X1 - 84, slo - 22, 84, 18, fast ? 'rgba(6,20,16,.92)' : 'rgba(30,12,12,.92)', 9, fast ? 'rgba(110,231,183,.3)' : 'rgba(251,113,133,.45)');
  a.text('SLO 800 ms', X1 - 42, slo - 9.5, 10, fast ? 'rgba(110,231,183,.7)' : '#fb7185', 650, mono, { align: 'middle' });
  ['−60m', '−45m', '−30m', '−15m', 'now'].forEach((s, i) => a.text(s, X0 + (X1 - X0) * i / 4, 392, 10.5, faint, 500, mono, { align: (i === 0 ? 'start' : i === 4 ? 'end' : 'middle') as Align }));
  const lx = fast ? 1000 : 984;
  a.rect(lx, 112, 14, 3, fast ? '#34d399' : '#ff7a59', 1.5); a.text(fast ? 'Turbo' : 'P95', lx + 20, 117, 12, soft);
  a.rect(lx + (fast ? 70 : 58), 112, 14, 3, fast ? 'rgba(255,122,89,.4)' : '#fb7185', 1.5);
  a.text(fast ? 'Legacy' : 'SLO breach', lx + (fast ? 90 : 78), 117, 12, mute);

  // Request waterfall
  glass(a, 32, 424, 1136, 304, 18, ['rgba(255,255,255,.04)', 'rgba(255,255,255,.012)']);
  a.text('Request waterfall', 56, 458, 15, white, 650);
  a.text('GET /api/checkout · trace 7f3a…c91', 56, 478, 11.5, mute, 500, mono);
  a.text('TRACE TOTAL', 1144, 450, 9.5, faint, 600, mono, { align: 'end', tracking: 1.2 });
  a.text(fast ? '15.4 ms' : '2,480 ms', 1144, 474, 19, fast ? '#6ee7b7' : '#ff9b7a', 700, undefined, { align: 'end', tracking: -.3 });
  const T0 = 400, T1 = 1040, span = fast ? 20 : 2500;
  const ticks = fast ? [0, 5, 10, 15, 20] : [0, 500, 1000, 1500, 2000, 2500];
  ticks.forEach(t => {
    const x = T0 + (T1 - T0) * t / span;
    a.rect(x, 506, 1, 204, wa(.04));
    a.text(fast ? t + ' ms' : t >= 1000 ? (t / 1000).toFixed(1) + ' s' : t + ' ms', x, 500, 9.5, faint, 500, mono, { align: t ? 'middle' : 'start' });
  });
  const rows: [string, string, number, string, boolean?][] = fast ? [
    ['Edge dispatch', 'edge-pop', 1.2, '1.2 ms'], ['Auth (cached)', 'auth-svc', 2.4, '2.4 ms'], ['DB query (pooled)', 'pg-replica', 6.8, '6.8 ms'],
    ['Warm isolate', 'turbo-rt', .9, '0.9 ms'], ['Render (streamed)', 'ssr', 4.1, '4.1 ms'],
  ] : [
    ['Edge dispatch', 'edge-pop', 42, '42 ms'], ['Auth middleware', 'auth-svc', 188, '188 ms'], ['DB Lock', 'pg-primary', 1420, '1,420 ms', true],
    ['Cold Boot', 'lambda', 680, '680 ms', true], ['Render response', 'ssr', 150, '150 ms'],
  ];
  let start = 0;
  rows.forEach(([name, svc, dur, label, stalled], i) => {
    const yc = 534 + i * 40, x = T0 + (T1 - T0) * start / span, w = Math.max(4, (T1 - T0) * dur / span);
    if (i) a.rect(56, yc - 20, 1088, 1, wa(.04));
    a.text('0' + (i + 1), 56, yc + 4.5, 11, faint, 500, mono);
    a.text(name, 84, yc + 4.5, 13.5, stalled ? '#fecdd3' : white, 550);
    a.text(svc, 240, yc + 4.5, 11, mute, 500, mono);
    a.rect(T0, yc - 7, T1 - T0, 14, wa(.025), 4);
    if (fast) {
      a.glow(x + w / 2, yc, Math.max(24, w * .6), EMERALD, .22, 1, .35);
      a.rect(x, yc - 7, w, 14, a.gradient(x, 0, x + w, 0, ['#10b981', '#34d399', '#67e8f9']), 4);
      a.rect(x + 2, yc - 6.5, Math.max(1, w - 4), 1, wa(.45));
    } else if (stalled) {
      const rgb = i === 2 ? RED : AMBER;
      a.glow(x + w / 2, yc, w * .55, rgb, .18, 1, .25);
      a.clip(x, yc - 7, w, 14, 4, () => {
        a.rect(x, yc - 7, w, 14, a.gradient(x, 0, x + w, 0, [rgba(rgb, .75), `rgb(${rgb})`]));
        for (let h = x - 14; h < x + w; h += 8) a.path(`M${h} ${yc + 7} l14 -14`, 'none', 'rgba(0,0,0,.28)', 2.6);
      });
      a.text(i === 2 ? 'LOCK WAIT' : 'COLD START', x + 10, yc + 3.6, 9, '#ffffff', 700, mono, { tracking: 1.2 });
    } else {
      a.rect(x, yc - 7, w, 14, a.gradient(x, 0, x + w, 0, ['rgba(255,122,89,.55)', '#ff9b7a']), 4);
    }
    if (stalled) icon(a, 'warn', 1052, yc - 8, i === 2 ? '#fb7185' : '#fcd34d', 1.4);
    a.text(label, 1144, yc + 4.8, 13, fast ? '#6ee7b7' : stalled ? (i === 2 ? '#fb7185' : '#fcd34d') : soft, 600, mono, { align: 'end' });
    start += dur;
  });
}

function draw(a: ScreenArt, theme: ProceduralThemeId) {
  switch (theme) {
    case 'saas-analytics': return analytics(a);
    case 'fintech-mobile': return banking(a);
    case 'ai-search': return search(a);
    case 'commerce-checkout': return commerce(a);
    case 'benchmark-before': case 'benchmark-after': return benchmark(a, theme === 'benchmark-after');
  }
}

function size(theme: ProceduralThemeId, width?: number, height?: number) {
  const mobile = theme === 'fintech-mobile';
  return {
    width: Math.max(1, Math.round(width || (mobile ? 900 : 1600))),
    height: Math.max(1, Math.round(height || (mobile ? 1950 : 1000))),
    viewW: mobile ? 450 : 1200, viewH: mobile ? 975 : 750,
  };
}

/** Web fonts settle after first paint; a raster drawn before then is redrawn once they arrive. */
function fontsReady() {
  return typeof document === 'undefined' || !document.fonts || document.fonts.status === 'loaded';
}

async function settleFonts(timeout = 1500) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const faces = ['500 16px Inter', '600 16px Inter', '700 16px Inter', '500 16px "JetBrains Mono"', '600 16px "JetBrains Mono"'];
  await Promise.race([
    Promise.all(faces.map(f => document.fonts.load(f).catch(() => []))).then(() => document.fonts.ready),
    new Promise(resolve => setTimeout(resolve, timeout)),
  ]);
}

export function getProceduralSlideCanvas(theme: ProceduralThemeId, width?: number, height?: number): Surface {
  const s = size(theme, width, height);
  const key = [theme, s.width, s.height].join('/');
  const ready = fontsReady();
  const cached = screens.get(key) ?? (ready ? undefined : screens.get(key + '/fallback'));
  if (cached) return cached;
  const canvas = createSurface(s.width, s.height);
  const c = canvas.getContext('2d');
  if (c) {
    c.scale(s.width / s.viewW, s.height / s.viewH);
    draw(new ScreenArt(c), theme);
  }
  // Keep a fallback-font raster under its own key so it is replaced once fonts arrive.
  return screens.set(ready || !c ? key : key + '/fallback', canvas, s.width * s.height);
}

export function getSlideDataUrl(slide: SlideMedia): string {
  if (slide.kind === 'image') return slide.imageDataUrl ?? '';
  if (slide.kind === 'video') return slide.posterDataUrl ?? slide.imageDataUrl ?? '';
  const theme = slide.proceduralTheme ?? 'saas-analytics';
  const s = size(theme, slide.naturalWidth, slide.naturalHeight);
  const key = [theme, s.width, s.height].join('/');
  const cached = urls.get(key);
  if (cached) return cached;
  let url = '';
  if (typeof document !== 'undefined') {
    try {
      const canvas = getProceduralSlideCanvas(theme, s.width, s.height);
      if ('toDataURL' in canvas) url = canvas.toDataURL('image/png');
    } catch { /* A synchronous vector representation is available below. */ }
  }
  if (!url || !/^data:image\/png;base64,.+/i.test(url)) {
    const art = new ScreenArt(null);
    draw(art, theme);
    url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg(s.width, s.height, s.viewW, s.viewH));
  }
  return urls.set(key, url, s.width * s.height);
}

export async function preloadSceneImages(doc: SceneDocument): Promise<ImageCacheMap> {
  if (doc.slides.some(slide => slide.kind === 'procedural')) await settleFonts();
  const map: ImageCacheMap = new Map();
  await Promise.all(doc.slides.map(async (slide): Promise<void> => {
    if (slide.kind === 'procedural') {
      map.set(slide.id, getProceduralSlideCanvas(slide.proceduralTheme ?? 'saas-analytics', slide.naturalWidth, slide.naturalHeight));
      return;
    }
    if (slide.kind === 'video') {
      const posterUrl = slide.posterDataUrl ?? slide.imageDataUrl;
      let posterImg: HTMLImageElement | null = null;
      if (posterUrl && typeof Image !== 'undefined') {
        posterImg = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = posterUrl;
        });
        if (posterImg) map.set(`${slide.id}::poster`, posterImg);
      }
      if (slide.videoUrl && typeof document !== 'undefined') {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        if (/^https?:/i.test(slide.videoUrl)) video.crossOrigin = 'anonymous';
        video.preload = 'auto';
        video.loop = slide.videoLoop !== false;
        const loaded = await new Promise<HTMLVideoElement | null>((resolve) => {
          let done = false;
          const finish = (v: HTMLVideoElement | null) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(v);
          };
          const timer = setTimeout(() => finish(video.readyState >= 2 && video.videoWidth > 0 ? video : null), 4500);
          const readyCheck = () => {
            if (video.readyState >= 2 && video.videoWidth > 0) finish(video);
          };
          video.onloadeddata = readyCheck;
          video.oncanplay = readyCheck;
          video.onerror = () => finish(null);
          video.src = slide.videoUrl!;
          try {
            video.load();
          } catch {
            finish(null);
          }
        });
        if (loaded) {
          map.set(slide.id, loaded);
          return;
        }
      }
      if (posterImg) map.set(slide.id, posterImg);
      return;
    }
    if (!slide.imageDataUrl) return;
    if (typeof Image !== 'undefined') {
      const img = new Image();
      const loaded = await new Promise<HTMLImageElement | null>(resolve => {
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = slide.imageDataUrl!;
      });
      if (loaded) map.set(slide.id, loaded);
      return;
    }
    try {
      const blob = await (await fetch(slide.imageDataUrl)).blob();
      map.set(slide.id, await createImageBitmap(blob));
    } catch { /* ignore */ }
  }));
  return map;
}
