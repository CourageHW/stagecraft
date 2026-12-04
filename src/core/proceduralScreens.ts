import { createSurface, RasterCache, type Surface } from './canvas';
import { ScreenArt, mono, serif } from './screenArt';
import type { ImageCacheMap, ProceduralThemeId, SceneDocument, SlideMedia } from './types';

const white = '#f1f4f7', mute = '#9ca6b4', rule = '#323840', mint = '#9fe6cc';
const panel = '#1a2026';
const screens = new RasterCache<Surface>(15_000_000);
const urls = new RasterCache<string>(15_000_000);

function chart(a: ScreenArt, x: number, y: number, w: number, h: number, color: string, fill: string, seed = 2) {
  const points: number[][] = [];
  for (let i = 0; i <= 56; i++) {
    const t = i / 56;
    const v = .12 + t * .74 + .068 * Math.sin(i * .31 + seed) + .046 * Math.sin(i * 1.89 + seed) + .034 * Math.cos(i * .8);
    points.push([x + t * w, y + h * (1 - v)]);
  }
  const line = points.map(([px, py], i) => (i ? 'L' : 'M') + px.toFixed(2) + ' ' + py.toFixed(2)).join(' ');
  a.path(line + ' V' + (y + h) + ' H' + x + ' Z', a.gradient(x, y, x, y + h, [fill, panel]));
  a.path(line, 'none', color, 3);
  const end = points.at(-1)!;
  a.dot(end[0], end[1], 4.2, color);
}

function brand(a: ScreenArt, x: number, y: number, color: string) {
  a.path(`M${x} ${y+18} l10 -18 h7 l-10 18 z m10 0 l10 -18 h7 l-10 18 z`, color);
}

function analytics(a: ScreenArt) {
  a.rect(0, 0, 1200, 750, '#101418');
  a.rect(0, 0, 181, 750, '#161a1e');
  a.rect(180, 0, 1, 750, rule);
  brand(a, 20, 24, mint);
  a.text('Meridian', 55, 42, 24, white, 680);
  a.rect(14, 78, 152, 39, '#22282e', 6, rule);
  a.dot(32, 98, 8, '#ceb394'); a.text('Acme Studio', 47, 103, 14, white);
  a.text('WORKSPACE', 23, 166, 11, mute, 600, mono);
  ['Overview', 'Transactions', 'Customers', 'Products', 'Reports'].forEach((s, i) => {
    const y = 201 + i * 42;
    if (i === 0) { a.rect(12, y - 23, 156, 37, '#273930', 6); a.rect(12, y - 15, 3, 21, mint, 1); }
    const ink = i ? mute : mint;
    a.path([
      'M25 195 h6 v6 h-6 z M34 195 h6 v6 h-6 z M25 204 h6 v6 h-6 z M34 204 h6 v6 h-6 z',
      'M25 239 h14 l-4 -4 m4 11 h-14 l4 4', 'M26 291 q0 -9 7 -9 t7 9 M33 280 a4 4 0 1 1 .1 0',
      'M25 321 l8 -4 8 4 v10 l-8 4 -8 -4 z m0 0 8 4 8 -4',
      'M26 375 v-6 m6 6 v-11 m6 11 v-15',
    ][i], 'none', ink, 1.6);
    a.text(s, 53, y + 5, 15, i ? mute : white, i ? 480 : 620);
  });
  a.text('YOUR TEAM', 23, 455, 11, mute, 600, mono);
  a.dot(32, 486, 5, '#99b7da'); a.text('Engineering', 51, 492, 15, mute);
  a.dot(32, 528, 5, '#e0a775'); a.text('Growth', 51, 534, 15, mute);
  a.rect(16, 668, 148, 1, rule);
  a.dot(34, 710, 16, '#826e60'); a.text('AL', 25, 715, 13, white, 650);
  a.text('Alex Lee', 58, 708, 14, white); a.text('Workspace admin', 58, 726, 11, mute);

  a.text('Workspace   /   Analytics', 214, 37, 14, mute);
  a.dot(1069, 32, 4, mint); a.text('Systems live', 1081, 37, 13, mint);
  a.rect(181, 59, 1019, 1, rule);
  a.text('Revenue overview', 213, 116, 41, white, 650);
  a.text('A live picture of your business performance.', 215, 146, 17, mute);
  a.rect(985, 91, 178, 39, '#22272c', 7, rule); a.text('Last 30 days     ⌄', 1003, 117, 16, white);

  const tiles = [
    ['Total revenue', '$128,430', '↗ 18.6%', mint],
    ['Active subscribers', '4,286', '↗ 12.4%', '#b6c9f1'],
    ['API latency', '38 ms', '↓ 26.8%', '#efb37c'],
  ];
  tiles.forEach(([label, value, delta, ink], i) => {
    const x = 214 + i * 321;
    a.rect(x, 176, 306, 112, panel, 10, rule);
    a.text(label, x + 18, 206, 16, mute);
    a.text(value, x + 18, 260, 36, white, 610);
    a.text(delta, x + 208, 257, 15, ink, 600);
  });
  a.rect(214, 306, 627, 247, panel, 10, rule);
  a.text('Revenue growth', 235, 338, 20, white, 600);
  a.dot(714, 333, 4, mint); a.text('Net revenue', 725, 338, 13, mute);
  for (let i = 0; i < 4; i++) {
    const y = 365 + i * 46;
    a.text('$' + (15 - 5 * i) + 'k', 234, y + 4, 11, mute, 500, mono);
    a.rect(277, y, 539, .8, rule);
  }
  chart(a, 277, 360, 539, 142, mint, '#345d50');
  ['Jun 01', 'Jun 10', 'Jun 20', 'Jun 30'].forEach((s, i) => a.text(s, 275 + i * 166, 532, 12, mute, 500, mono));
  a.rect(857, 306, 305, 247, panel, 10, rule);
  a.text('Revenue mix', 876, 338, 20, white, 600);
  [['Subscriptions', '72%', mint, 185], ['Usage', '21%', '#8aa5d1', 86], ['Services', '7%', '#d7a775', 45]].forEach(([s, v, ink, length], i) => {
    const y = 378 + i * 59;
    a.text(String(s), 877, y, 16, white); a.text(String(v), 1104, y, 15, mute, 600, mono);
    a.rect(877, y + 12, 260, 6, '#2d343b', 3); a.rect(877, y + 12, Number(length), 6, String(ink), 3);
  });
  a.rect(214, 571, 948, 166, panel, 10, rule);
  a.text('Recent activity', 235, 603, 20, white, 600);
  a.rect(1037, 584, 105, 27, mint, 5); a.text('View report  ↗', 1048, 602, 13, '#18291f', 650);
  ['CUSTOMER', 'PLAN', 'STATUS', 'AMOUNT'].forEach((s, i) => a.text(s, [239, 616, 829, 1056][i], 637, 11, mute, 550, mono));
  [['Northstar Labs', 'Enterprise', '$2,400'], ['Fieldwork Co.', 'Growth', '$890']].forEach(([s, plan, v], i) => {
    const y = 669 + 42 * i;
    a.rect(235, y - 22, 902, 1, rule);
    a.rect(239, y - 13, 23, 23, i ? '#53665f' : '#6a607f', 5);
    a.text(s[0], 245, y + 4, 13, white, 650); a.text(s, 276, y + 4, 15, white);
    a.text(plan, 616, y + 4, 15, mute); a.dot(835, y, 4, mint); a.text('Paid', 848, y + 4, 14, mint);
    a.text(v, 1056, y + 4, 15, white, 550, mono);
  });
}

function banking(a: ScreenArt) {
  a.rect(0, 0, 450, 975, '#f6f4ed');
  const dark = '#202c29', quiet = '#63726b', copper = '#a76237';
  a.text('9:41', 35, 42, 17, dark, 700); a.text('▮▮▮   ▰', 351, 42, 17, dark, 700);
  a.text('folio.', 27, 105, 39, dark, 700, serif); a.dot(398, 91, 21, '#e4cdb5'); a.text('AK', 385, 98, 16, dark, 650);
  a.text('Available balance', 28, 159, 17, quiet);
  a.text('$24,864.80', 24, 221, 59, dark, 560);
  a.rect(28, 242, 211, 32, '#e0ece0', 16); a.text('↗  12.8% this month', 42, 264, 16, '#336747', 600);
  a.path('M264 266 l10 -3 9 2 11 -10 9 3 12 -5 8 4 13 -11 9 3 12 -8 8 3 14 -10 11 2 10 -4', 'none', '#56856b', 2.5);
  a.rect(26, 305, 398, 211, a.gradient(26, 304, 424, 511, ['#362a28', '#654b3c', '#be9466']), 24);
  for (let i = 0; i < 16; i++) {
    a.path(`M${88+i*12} 511 C ${318+i*6} 431 ${192+i*9} 380 ${317+i*6} 307`, 'none', '#b99874', .8);
  }
  a.text('Folio  /  Reserve', 49, 348, 22, '#fff1d8', 520, serif);
  a.rect(49, 376, 36, 27, '#c6a875', 6); a.path('M50 388 h35 M60 377 v26 M74 377 v26', 'none', '#806945');
  a.text('••••   4821', 48, 450, 25, '#fff1d8', 550, mono);
  a.text('AVERY KIM', 50, 487, 12, '#f2dfc7', 550, mono); a.text('VISA', 346, 488, 23, '#fff1df', 800);
  a.rect(26, 540, 192, 55, dark, 14); a.text('↗   Send', 75, 575, 20, white, 600);
  a.rect(230, 540, 194, 55, '#e5e7de', 14); a.text('↓   Add funds', 257, 575, 20, dark, 600);
  a.text('Creator payouts', 27, 650, 26, dark, 650); a.text('View all', 351, 648, 15, copper, 600);
  [['S', 'Stripe', 'Product sales', '+$2,480'], ['G', 'Gumroad', 'Digital goods', '+$890'], ['P', 'Patreon', 'Memberships', '+$342']].forEach(([icon, name, type, val], i) => {
    const y = 702 + i * 67;
    a.dot(50, y, 22, ['#d9d7ef', '#f3d5ca', '#e1d7bc'][i]);
    a.text(icon, 42, y + 7, 19, dark, 700); a.text(name, 86, y - 1, 18, dark, 650);
    a.text(type, 86, y + 19, 14, quiet); a.text(val, 329, y + 6, 18, '#346249', 650);
    a.rect(86, y + 33, 335, 1, '#dddfd5');
  });
  a.rect(15, 894, 420, 60, '#e9ebe3', 22);
  ['Home', 'Cards', 'Activity', 'Profile'].forEach((s, i) => a.text(s, 42 + i * 102, 930, 16, i ? quiet : dark, i ? 480 : 700));
  a.rect(165, 963, 120, 5, dark, 3);
}

function search(a: ScreenArt) {
  const slate = '#c9cace', dark = '#1d1f24', gold = '#e5bb83';
  a.rect(0, 0, 1200, 750, '#17191e');
  a.rect(0, 0, 224, 750, '#202227'); a.rect(223, 0, 1, 750, '#373a40');
  a.path('M35 19 Q36 36 53 38 Q36 39 35 56 Q34 39 17 38 Q34 36 35 19Z', gold);
  a.text('Aperture', 62, 47, 29, white, 570, serif);
  a.rect(17, 91, 190, 43, '#33353a', 7, '#484b52'); a.text('+   New thread', 34, 119, 17, white);
  a.text('LIBRARY', 24, 185, 12, mute, 600, mono);
  ['⌕   Search', '◈   Collections', '◷   History'].forEach((s, i) => a.text(s, 24, 224 + i * 43, 17, slate));
  a.rect(23, 349, 177, 1, rule); a.text('RECENT THREADS', 24, 388, 12, mute, 600, mono);
  ['Pricing research', 'Launch positioning', 'Retention signals'].forEach((s, i) => a.text(s, 26, 431 + i * 38, 15, mute));
  a.dot(40, 703, 15, '#836f58'); a.text('A', 35, 709, 15, white);
  a.text('Avery’s workspace', 66, 709, 15, white);

  a.text('Research   /   Synthesis', 265, 43, 15, mute);
  a.dot(1049, 37, 4, gold); a.text('Index online', 1061, 43, 14, gold);
  a.rect(224, 68, 976, 1, rule);
  a.text('Ask your workspace.', 281, 176, 59, '#f1e9db', 500, serif);
  a.text('Search across your connected knowledge.', 284, 218, 21, slate);
  a.rect(281, 265, 853, 104, '#25272d', 17, '#706454');
  a.path('M315 314 a10 10 0 1 1 1 0 m7 -1 9 9', 'none', gold, 2.5);
  a.text('What drives expansion revenue?', 354, 324, 25, white, 500);
  a.rect(1064, 292, 44, 44, gold, 12); a.text('↑', 1078, 322, 24, dark, 700);
  a.text('WORKSPACE SYNTHESIS', 283, 430, 13, gold, 600, mono);
  a.text('Expansion follows adoption.', 281, 479, 37, white, 530, serif);
  a.text('Accounts using three or more integrations expand 2.4× faster.', 282, 520, 21, slate);
  a.text('Customer interviews and billing data point to the same signal.', 282, 553, 21, slate);
  a.rect(281, 586, 851, 1, rule);
  [['01', 'Customer interviews', 'Research  ·  12 sources'], ['02', 'Expansion report', 'Analytics  ·  Q2 review'], ['03', 'Integration activity', 'Product  ·  Usage data']].forEach(([n, title, meta], i) => {
    const x = 281 + i * 288;
    a.rect(x, 612, 273, 100, '#24262c', 9, rule);
    a.text(n, x + 15, 637, 13, gold, 600, mono); a.text(title, x + 15, 669, 19, white, 590);
    a.text(meta, x + 15, 693, 14, mute);
  });
}

function commerce(a: ScreenArt) {
  const ink = '#342f28', quiet = '#746d62';
  a.rect(0, 0, 1200, 750, '#f4f0e6');
  a.text('Maison Orme', 46, 56, 38, ink, 500, serif);
  a.text('Objects       Lighting       Journal', 481, 46, 17, ink);
  a.text('Bag  (1)', 1079, 46, 17, ink);
  a.rect(0, 82, 1200, 1, '#d4ccbe');
  a.rect(34, 106, 620, 610, a.gradient(34, 106, 654, 720, ['#ece1c8', '#cbb798', '#bca07d']), 3);
  // Turned brass lamp, cast shadow and folded paper shade.
  a.path('M200 606 Q375 570 539 624 Q468 652 216 627Z', '#ab9378');
  a.path('M239 603 C244 581 313 582 319 564 L327 387 L352 387 L359 564 C365 584 433 582 438 603 Q343 624 239 603Z',
    a.gradient(239, 400, 438, 400, ['#73533b', '#d5bc87', '#93744e', '#e5cba0', '#725540']));
  a.path('M166 392 L262 219 Q339 191 415 218 L513 392 Q340 428 166 392Z',
    a.gradient(166, 218, 510, 391, ['#ece6d2', '#fff3d6', '#d0b890']));
  for (let i = 1; i < 25; i++) {
    const u = i / 25;
    a.path(`M${262+153*u} ${219-14*Math.sin(u*Math.PI)} L${166+347*u} ${392+17*Math.sin(u*Math.PI)}`, 'none', '#ccbea3', 1.4);
  }
  a.text('01  /  04', 60, 683, 15, ink, 500, mono);
  a.text('COLLECTION  /  LIGHTING', 704, 159, 14, quiet, 600, mono);
  a.text('The Arco Lamp', 699, 237, 61, ink, 500, serif);
  a.text('€  420', 703, 294, 32, ink, 500);
  a.rect(704, 331, 446, 1, '#cfc5b4');
  a.text('A warm pool of light in hand-finished brass', 704, 380, 21, quiet);
  a.text('and pleated Japanese paper.', 704, 412, 21, quiet);
  a.text('FINISH', 704, 472, 13, quiet, 600, mono); a.text('Brushed brass', 704, 501, 20, ink);
  ['#aa8654', '#80766b', '#cbbda6'].forEach((c, i) => a.dot(726 + i * 54, 547, 18, c));
  a.rect(704, 594, 446, 63, ink, 5); a.text('One-click checkout     →', 794, 635, 22, '#f8f3e8', 570);
  a.text('Complimentary shipping   ·   Made in Denmark', 716, 697, 17, quiet);
}

function benchmark(a: ScreenArt, fast: boolean) {
  const accent = fast ? '#a8ed91' : '#efa17e';
  a.rect(0, 0, 1200, 750, fast ? '#101914' : '#211d1c');
  a.rect(0, 0, 1200, 74, fast ? '#19241d' : '#2b2524');
  a.path('M35 23 l-12 17 h15 l-4 14 24 -25 h-17 l6 -6Z', accent);
  a.text('Relay', 69, 50, 31, white, 680);
  a.text('Observability     /     Performance', 194, 44, 17, mute);
  a.dot(1031, 38, 5, accent); a.text(fast ? 'Turbo online' : 'Legacy runtime', 1047, 44, 16, accent);
  a.text('REQUEST TELEMETRY', 59, 138, 15, accent, 600, mono);
  a.text('Response time', 55, 207, 54, white, 620);
  a.text('P95 across the production edge', 59, 247, 21, mute);
  a.text(fast ? '38' : '2480', 52, 393, 154, accent, 570);
  a.text('ms', fast ? 241 : 408, 390, 52, mute, 520, mono);
  a.rect(61, 422, 450, 1, rule);
  a.text(fast ? '↓ 98.5% since deployment' : '↑ Above latency budget', 61, 463, 20, accent);
  a.rect(571, 114, 567, 362, '#191e20', 14, '#3d4243');
  a.text('Request distribution', 600, 157, 23, white, 600);
  a.text('Last 60 minutes', 600, 187, 16, mute);
  for (let i = 0; i < 4; i++) a.rect(602, 221 + i * 55, 500, 1, rule);
  for (let i = 0; i < 42; i++) {
    const h = (fast ? 23 : 70) + (fast ? 29 : 106) * Math.abs(Math.sin(i * .43 + .2) * Math.cos(i * .12));
    a.rect(607 + i * 11.7, 397 - h, 7.5, h, i % 4 === 0 ? (fast ? '#679d61' : '#a47365') : accent, 2);
  }
  a.text('−60m', 601, 439, 14, mute, 500, mono); a.text('NOW', 1073, 439, 14, mute, 500, mono);
  a.text('Execution trace', 58, 536, 26, white, 610); a.text('PRODUCTION  /  US-EAST-1', 878, 534, 14, mute, 500, mono);
  const names = ['Edge dispatch', 'Cache lookup', 'Render response'];
  names.forEach((s, i) => {
    const y = 583 + i * 59;
    a.rect(60, y - 23, 1079, 1, rule); a.text('0' + (i + 1), 62, y + 8, 16, mute, 500, mono);
    a.text(s, 114, y + 8, 20, white);
    a.rect(435, y - 5, 486, 11, '#393c39', 5); a.rect(435, y - 5, (fast ? 23 : 197) + i * (fast ? 15 : 103), 11, accent, 5);
    a.text((fast ? [6, 11, 21] : [380, 722, 1378])[i] + ' ms', 1004, y + 7, 19, accent, 550, mono);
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

export function getProceduralSlideCanvas(theme: ProceduralThemeId, width?: number, height?: number): Surface {
  const s = size(theme, width, height);
  const key = [theme, s.width, s.height].join('/');
  const cached = screens.get(key);
  if (cached) return cached;
  const canvas = createSurface(s.width, s.height);
  const c = canvas.getContext('2d');
  if (c) {
    c.scale(s.width / s.viewW, s.height / s.viewH);
    draw(new ScreenArt(c), theme);
  }
  return screens.set(key, canvas, s.width * s.height);
}

export function getSlideDataUrl(slide: SlideMedia): string {
  if (slide.kind === 'image') return slide.imageDataUrl ?? '';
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
  const entries = await Promise.all(doc.slides.map(async (slide): Promise<readonly [string, CanvasImageSource] | null> => {
    if (slide.kind === 'procedural') {
      return [slide.id, getProceduralSlideCanvas(slide.proceduralTheme ?? 'saas-analytics', slide.naturalWidth, slide.naturalHeight)];
    }
    if (!slide.imageDataUrl) return null;
    if (typeof Image !== 'undefined') {
      const img = new Image();
      return new Promise(resolve => {
        img.onload = () => resolve([slide.id, img]);
        img.onerror = () => resolve(null);
        img.src = slide.imageDataUrl!;
      });
    }
    try {
      const blob = await (await fetch(slide.imageDataUrl)).blob();
      return [slide.id, await createImageBitmap(blob)];
    } catch { return null; }
  }));
  return new Map(entries.filter(entry => entry !== null));
}
