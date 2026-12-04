import { getSlideDataUrl, type SlideMedia } from '../core';

export const n = (value: number) => String(Math.round(value * 10000) / 10000);
export const xml = (value: string) => value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  .replace(/(https?):\/\//gi, '$1&#58;//');
export const color = (value: string | undefined, fallback: string) =>
  value && /^(?:#[a-f\d]{3,4}|#[a-f\d]{6}|#[a-f\d]{8}|[a-z]{1,22}|(?:rgba?|hsla?)\([\d%., /+-]+\))$/i.test(value) ? value : fallback;

export function rect(x: number, y: number, w: number, h: number, r: number, fill: string, attrs = '') {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}" ${attrs}/>`;
}
export function label(x: number, y: number, value: string, size: number, fill = '#f1f5f9', weight = 500, attrs = '') {
  return `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" font-weight="${weight}" fill="${fill}" ${attrs}>${xml(value)}</text>`;
}

const muted = '#96a1b1';
const line = '#303744';
const panel = '#191e26';
const edge = `stroke="${line}" stroke-width="1"`;

function spark(x: number, y: number, w: number, h: number, ink: string) {
  const points = [0.83, 0.76, 0.78, 0.63, 0.67, 0.51, 0.54, 0.34, 0.40, 0.29, 0.31, 0.17, 0.2, 0.04];
  const curve = points.map((v, i) => `${i ? 'L' : 'M'}${n(x + w * i / (points.length - 1))} ${n(y + h * v)}`).join('');
  return `<path d="${curve}V${y + h}H${x}Z" fill="${ink}" opacity=".09"/><path d="${curve}" fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;
}

function nav(name: string, active: string, ink: string) {
  const links = [active, 'Activity', 'Reports', 'Team'];
  return rect(0, 0, 156, 560, 0, '#10141a') + rect(22, 24, 25, 25, 7, ink) +
    '<path d="M28 42l6-12 6 12m-10-3h9" fill="none" stroke="#10141a" stroke-width="2"/>' +
    label(55, 42, name, 18, '#f8fafc', 650) + label(23, 99, 'WORKSPACE', 10, muted, 650, 'letter-spacing="1.4"') +
    links.map((s, i) => (i === 0 ? rect(12, 114, 132, 34, 6, '#202731') : '') +
      rect(23, 125 + 38 * i, 9, 9, i === 1 ? 5 : 2, 'none', `stroke="${i ? muted : ink}" stroke-width="1.6"`) +
      label(45, 135 + i * 38, s, 13, i ? muted : '#fff')).join('') +
    rect(22, 512, 27, 27, 14, '#34404e') + label(29, 530, 'A', 13) + label(59, 529, 'Studio team', 12, muted);
}

function dashboard(bench?: 'before' | 'after') {
  const ink = bench === 'before' ? '#ffa96e' : '#73e4bd';
  const metrics = bench
    ? [['P95 LATENCY', bench === 'before' ? '2480 ms' : '38 ms'], ['THROUGHPUT', bench === 'before' ? '128/s' : '941/s'], ['UPTIME', '99.99%']]
    : [['NET REVENUE', '$128,430'], ['SUBSCRIBERS', '4,286'], ['API LATENCY', '38 ms']];
  return nav(bench ? 'Relay' : 'Meridian', bench ? 'Performance' : 'Overview', ink) +
    label(190, 45, bench ? 'Infrastructure   /   Production' : 'Workspace   /   Analytics', 12, muted) +
    label(189, 104, bench ? 'Performance report' : 'Revenue overview', 37, '#fff', 650) +
    label(191, 133, bench ? 'Production measurements across all regions' : 'A live view of your business performance', 15, muted) +
    metrics.map(([k, v], i) => rect(190 + 251 * i, 165, 236, 100, 10, panel, edge) +
      label(207 + 251 * i, 192, k, 10, muted, 650, 'letter-spacing="1.4"') + label(207 + 251 * i, 236, v, 31, '#fff', 600)).join('') +
    rect(190, 286, 738, 238, 12, panel, edge) + label(213, 321, bench ? 'Request throughput' : 'Revenue growth', 18, '#fff', 600) +
    rect(795, 301, 109, 29, 6, '#242c35') + label(809, 320, 'Last 30 days', 12, muted) +
    [360, 397, 434, 471].map(y => `<path d="M212 ${y}H904" stroke="${line}" stroke-dasharray="3 5"/>`).join('') +
    spark(218, 349, 680, bench === 'before' ? 75 : 124, ink) +
    ['01 JUN', '08 JUN', '15 JUN', '22 JUN', '30 JUN'].map((t, i) => label(214 + 160 * i, 501, t, 10, muted)).join('');
}

function mobile() {
  return label(25, 64, 'FOLIO  /  FINANCE', 12, '#95a69e', 650, 'letter-spacing="2"') +
    label(25, 116, 'Your balance', 27, '#fcfffd', 550) + label(23, 168, '$24,864.80', 44, '#fcfffd', 700) +
    rect(25, 203, 310, 178, 20, 'url(#sc-card)') + label(46, 242, 'FOLIO', 16, '#103a2e', 750, 'letter-spacing="2"') +
    label(46, 328, '••••   4821', 25, '#103a2e', 650) + label(46, 357, 'STUDIO ACCOUNT', 11, '#245847', 650) +
    label(25, 435, 'Cash flow', 23, '#fff', 600) + label(247, 434, '+18.6%', 16, '#71dfae', 600) +
    spark(26, 458, 305, 78, '#71dfae') + label(25, 596, 'Recent activity', 21, '#fff', 600) +
    [['Linear', 'Subscription', '−$12'], ['Stripe payout', 'Transfer', '+$2,480']].map(([t, s, v], i) =>
      rect(25, 618 + i * 55, 36, 36, 10, '#273b34') + label(37, 642 + i * 55, t[0], 16, '#9ee7bd', 700) +
      label(73, 632 + i * 55, t, 15) + label(73, 650 + i * 55, s, 11, muted) + label(330, 642 + i * 55, v, 15, '#fff', 600, 'text-anchor="end"')).join('');
}

function search() {
  return nav('Aperture', 'Library', '#91cafa') + label(191, 46, 'Library   /   All documents', 12, muted) +
    label(189, 112, 'Knowledge library', 38, '#fff', 650) + label(191, 144, 'Search across your team’s projects and decisions.', 16, muted) +
    rect(190, 176, 738, 57, 11, panel, edge) + label(211, 211, '⌕    Find a document…', 18, muted) +
    label(191, 280, 'RECENT DOCUMENTS', 11, muted, 650, 'letter-spacing="1.5"') +
    ['Design system guidelines', 'Product roadmap', 'Release notes', 'Team handbook'].map((t, i) =>
      rect(190, 301 + i * 51, 738, 44, 7, panel) + rect(204, 312 + i * 51, 21, 21, 5, '#284358') + label(249, 329 + i * 51, t, 15) +
      label(828, 328 + i * 51, `Jun ${24 - i}`, 12, muted)).join('');
}

function checkout() {
  return rect(0, 0, 455, 560, 0, '#eff0eb') + label(48, 65, 'MAISON ORME', 18, '#313a30', 700) +
    label(48, 159, 'Order summary', 30, '#172319', 650) + label(48, 220, '€420.00', 50, '#172319', 650) +
    rect(49, 276, 72, 81, 8, '#d0d9c7') + '<path d="M66 292h15v46h25v8H66z" fill="#5f7359"/>' +
    label(141, 306, 'The Arco Lamp', 18, '#253523', 600) + label(141, 334, 'Brass  /  Quantity 1', 14, '#647461') +
    label(507, 82, 'Payment details', 32, '#fff', 650) +
    ['Email address', 'Card number', 'Name on card'].map((t, i) => label(508, 141 + i * 95, t, 14, muted) +
      rect(508, 155 + i * 95, 396, 47, 7, panel, edge) + label(526, 185 + i * 95, ['hello@studio.co', '••••   ••••   ••••   4821', 'Alex Morgan'][i], 16)).join('') +
    rect(508, 441, 396, 52, 9, '#bde0ab') + label(705, 474, 'Pay €420.00', 18, '#172319', 650, 'text-anchor="middle"');
}

export async function slideArt(slide: SlideMedia, width: number, height: number): Promise<string> {
  if (slide.kind === 'image') {
    let data = getSlideDataUrl(slide);
    // Nested SVG images may themselves contain resources. Flatten them in image mode first.
    if (/^data:image\/svg\+xml[;,]/i.test(data) && typeof Image !== 'undefined') {
      const image = new Image();
      image.src = data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = slide.naturalWidth;
      canvas.height = slide.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to embed this vector image.');
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      data = canvas.toDataURL('image/png');
    }
    if (/^data:image\/(?:png|jpe?g|webp|gif|avif|bmp|x-icon);base64,[a-z\d+/]+=*$/i.test(data)) {
      return `<image width="${n(width)}" height="${n(height)}" preserveAspectRatio="xMidYMid slice" href="${data}"/>`;
    }
  }
  const theme = slide.proceduralTheme;
  const phone = theme === 'fintech-mobile';
  let art: string;
  switch (theme) {
    case 'fintech-mobile': art = mobile(); break;
    case 'ai-search': art = search(); break;
    case 'commerce-checkout': art = checkout(); break;
    case 'benchmark-before': art = dashboard('before'); break;
    case 'benchmark-after': art = dashboard('after'); break;
    default: art = dashboard(); break;
  }
  return `<svg width="${n(width)}" height="${n(height)}" viewBox="0 0 ${phone ? '360 740' : '960 560'}" preserveAspectRatio="xMidYMid meet"><rect x="-300" y="-300" width="1600" height="1400" fill="#11151c"/>${art}</svg>`;
}
