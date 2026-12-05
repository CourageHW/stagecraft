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

const muted = '#a4b0c0';
const mint = '#8af2c6';
const end = 'text-anchor="end"';
const center = 'text-anchor="middle"';
const caps = 'letter-spacing="1.6"';

function glass(id: string, x: number, y: number, w: number, h: number, r = 12) {
  return rect(x, y, w, h, r, `url(#${id}-glass)`, 'stroke="#91acc7" stroke-opacity=".2"') +
    `<path class="screen-card-specular" d="M${x + r} ${y + .5}H${x + w - r}" stroke="url(#${id}-specular)" stroke-width="1"/>`;
}

function pill(x: number, y: number, w: number, h: number, text: string, ink: string, fill: string, size = 12) {
  return rect(x, y, w, h, h / 2, fill) + label(x + w / 2, y + (h + size * .72) / 2, text, size, ink, 700, center);
}

function grid(x: number, w: number, rows: number[]) {
  return `<path d="${rows.map(y => `M${x} ${y}h${w}`).join(' ')}" stroke="#9eb6c5" stroke-opacity=".14" stroke-dasharray="2 5"/>`;
}

function curve(id: string, path: string, fillPath: string, ink: string, className: string) {
  return `<g class="${className}"><path d="${fillPath}" fill="url(#${id}-chart-fill)"/>
    <path d="${path}" fill="none" stroke="${ink}" stroke-width="6" opacity=".65" filter="url(#${id}-chart-glow)"/>
    <path d="${path}" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/></g>`;
}

function nav(id: string, name: string, links: string[], ink: string) {
  return rect(0, 0, 160, 560, 0, `url(#${id}-glass)`) +
    '<path d="M159.5 0v560" stroke="#7188a2" stroke-opacity=".22"/>' +
    rect(17, 26, 25, 25, 8, ink) +
    '<path d="M23 42l6.5-11 6.5 11m-9-3h5" fill="none" stroke="#112226" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    label(48, 43, name, 15, '#f8fafc', 730) + label(20, 98, 'WORKSPACE', 9, muted, 680, caps) +
    links.map((text, i) => (i ? '' : glass(id, 12, 112, 136, 34, 7)) +
      rect(23, 124 + 39 * i, 9, 9, i % 2 ? 4 : 2, 'none', `stroke="${i ? '#72889d' : ink}" stroke-width="1.4"`) +
      label(44, 134 + 39 * i, text, 12, i ? muted : '#fff', i ? 540 : 650)).join('') +
    '<path d="M19 491h122" stroke="#7188a2" stroke-opacity=".24"/>' +
    rect(19, 510, 27, 27, 14, '#344054') + label(32.5, 528.5, 'S', 13, '#ecf4ff', 650, center) +
    label(55, 527, 'Studio team', 11, muted);
}

function analytics(id: string) {
  const revenue = 'M204 451 C224 449 235 437 252 438 S284 451 304 425 S334 405 355 409 S387 420 408 396 S448 406 470 385 S493 366 511 374 C533 385 541 353 562 353 S583 371 600 372 S640 368 670 358';
  const kpi = [
    ['NET REVENUE', '$128,430', '+18.6%', 'M0 23C9 22 12 12 21 15S32 19 42 11S54 14 68 2'],
    ['SUBSCRIBERS', '4,286', '+12.4%', 'M0 23C11 26 16 14 26 15S38 20 47 9S59 11 68 4'],
    ['API LATENCY', '38 ms', '−22.1%', 'M0 3C10 3 14 12 22 10S35 6 44 16S57 13 68 23'],
  ];
  return nav(id, 'Meridian OS', ['Overview', 'Activity', 'Reports', 'Team'], mint) +
    label(183, 43, 'WORKSPACE / ANALYTICS', 10, muted, 650, caps) +
    label(180, 108, 'Revenue overview', 39, '#f4faff', 680) +
    label(183, 134, 'Track revenue, subscriptions and system health.', 14, muted) +
    pill(819, 84, 113, 34, 'View report ↗', '#08291f', mint, 12) +
    kpi.map(([name, value, delta, sparkline], i) => {
      const x = 182 + i * 253;
      return glass(id, x, 155, 244, 93) + label(x + 16, 177, name, 9, muted, 680, caps) +
        label(x + 16, 215, value, 29, '#f4faff', 680) + label(x + 16, 234, delta, 11, mint, 650) +
        `<path class="kpi-sparkline" d="${sparkline}" transform="translate(${x + 157} 190)" fill="none" stroke="${mint}" stroke-width="1.8" stroke-linecap="round"/>`;
    }).join('') +
    glass(id, 182, 261, 509, 265) + label(203, 291, 'Net revenue', 17, '#f4faff', 680) +
    label(669, 290, 'JUN 01 – 30', 10, muted, 630, end) + grid(203, 466, [329, 368, 407, 446, 485]) +
    curve(id, revenue, revenue + 'V486H204Z', mint, 'revenue-curve') +
    '<path d="M562 353V485" stroke="#adebd4" stroke-opacity=".4" stroke-dasharray="3 4"/>' +
    `<circle class="chart-peak-halo" cx="562" cy="353" r="22" fill="url(#${id}-peak)"/><circle cx="562" cy="353" r="4" fill="#f7fff9" stroke="${mint}" stroke-width="2"/>` +
    `<g class="chart-tooltip" filter="url(#${id}-card-shadow)">${glass(id, 439, 309, 204, 38, 8)}` +
    label(541, 333, 'Jun 24 · $14,820 · +24.8%', 12, '#e5fff4', 680, center) + '</g>' +
    ['01 JUN', '08 JUN', '15 JUN', '22 JUN', '30 JUN'].map((t, i) => label(205 + i * 105, 508, t, 9, muted, 630)).join('') +
    glass(id, 705, 261, 227, 265) + label(723, 291, 'Recent activity', 16, '#f4faff', 680) +
    [['S', 'Stripe payout', 'Settled · 2m ago', '+$2,480', '#b0a4ff'], ['P', 'Pro subscription', 'New · 24m ago', '+$79', mint],
      ['R', 'Renewal', 'Paid · 1h ago', '+$399', '#9cdaff'], ['T', 'Team plan', 'Upgraded · 2h ago', '+$149', '#f8cda2']].map(([icon, name, detail, value, ink], i) => {
      const y = 304 + i * 51;
      return rect(716, y, 205, 43, 8, '#9fcae514') + rect(724, y + 9, 24, 24, 7, '#283547') +
        label(736, y + 26, icon, 11, ink, 750, center) + label(756, y + 18, name, 11) +
        label(756, y + 32, detail, 9, muted) + label(913, y + 25, value, 10, mint, 680, end);
    }).join('');
}

function mobile(id: string) {
  const cash = 'M29 499 C44 500 54 480 70 482 S101 499 120 475 S141 461 156 468 S176 483 192 458 S219 448 233 453 S251 467 270 445 S305 453 331 432';
  const actions = [['↑  Send', 24], ['+  Add money', 130], ['•••  More', 236]] as const;
  return `<defs>
    <linearGradient id="${id}-titanium" x1="0" y1="0" x2="1" y2=".9"><stop stop-color="#213d39"/><stop offset=".26" stop-color="#476e61"/><stop offset=".48" stop-color="#122c2c"/><stop offset=".7" stop-color="#254858"/><stop offset=".85" stop-color="#536b67"/><stop offset="1" stop-color="#12252b"/></linearGradient>
    <linearGradient id="${id}-gold" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#fff2b9"/><stop offset=".41" stop-color="#b68a4d"/><stop offset=".67" stop-color="#e2c187"/><stop offset="1" stop-color="#82623a"/></linearGradient>
    <pattern id="${id}-brushing" width="9" height="5" patternUnits="userSpaceOnUse"><path d="M0 .5h9M2 2.5h6M0 4.5h3" stroke="#e8ffef" stroke-opacity=".16" stroke-width=".5"/></pattern>
    <clipPath id="${id}-credit-card">${rect(24, 166, 312, 160, 17, 'white')}</clipPath>
    </defs>` +
    label(25, 67, 'Folio Reserve', 21, '#effbf4', 690) + pill(243, 49, 92, 23, 'PERSONAL', '#a4dbca', '#223c35', 9) +
    label(25, 107, 'AVAILABLE BALANCE', 10, '#97baac', 680, caps) +
    label(23, 148, '$24,864.80', 38, '#f3fff9', 710) +
    `<g class="titanium-card" filter="url(#${id}-card-shadow)"><g clip-path="url(#${id}-credit-card)">` +
    rect(24, 166, 312, 160, 17, `url(#${id}-titanium)`) +
    rect(24, 166, 312, 160, 17, `url(#${id}-brushing)`) +
    `<g class="card-guilloche" fill="none" stroke="#bafce9" stroke-width=".65" opacity=".3">${Array.from({ length: 16 }, (_, i) =>
      `<ellipse cx="${249 + i * 2}" cy="253" rx="${49 + i * 5}" ry="${28 + i * 3.4}" transform="rotate(${-21 + i * 3} 267 253)"/>`).join('')}</g></g>` +
    rect(24.5, 166.5, 311, 159, 17, 'none', `stroke="url(#${id}-specular)"`) +
    label(42, 198, 'FOLIO', 14, '#f0fff6', 760, 'letter-spacing="3"') +
    label(318, 197, 'TITANIUM', 9, '#dfede5', 650, `${caps} ${end}`) +
    rect(42, 220, 37, 29, 5, `url(#${id}-gold)`, 'class="emv-chip" stroke="#f1d796" stroke-width=".6"') +
    '<path d="M43 228h10l5 4h7l5-4h8m-35 12h10l5-4h7l5 4h8m-25-19v27m17-27v27" fill="none" stroke="#614628" stroke-width=".7"/>' +
    '<path class="nfc-icon" d="M88 231q3 3 0 6m4-8q5 5 0 10m4-12q7 7 0 14" fill="none" stroke="#e3f7ee" stroke-width="1.3" stroke-linecap="round"/>' +
    label(43, 293, '••••  4821', 20, '#ebf8f0', 620, 'letter-spacing="2"') +
    label(316, 301, 'VISA', 23, '#f0fff8', 800, `${end} font-style="italic"`) + '</g>' +
    actions.map(([text, x]) =>
      glass(id, x, 343, 100, 35, 17) + label(x + 50, 365, text, 12, '#eafff3', 640, center)).join('') +
    label(25, 419, 'Cash flow', 20, '#f0fff7', 680) + pill(259, 401, 76, 24, '+18.6%', '#a1f6cb', '#1b4237', 11) +
    grid(28, 304, [445, 474, 505]) + curve(id, cash, cash + 'V505H29Z', mint, 'cash-flow-curve') +
    label(25, 524, 'JUN 01', 9, muted, 640, caps) + label(335, 524, 'JUN 30', 9, muted, 640, `${end} ${caps}`) +
    label(25, 561, 'Creator payouts', 19, '#f0fff7', 680) +
    [['Stripe', '+$2,480', '#c0a9ff', '#362b52'], ['Polar', '+$1,140', '#9fcfff', '#223a54'], ['GitHub', '+$620', '#c2cdd6', '#2d3942']].map(([name, value, ink, fill], i) => {
      const y = 572 + i * 41;
      return glass(id, 24, y, 312, 36, 9) + rect(32, y + 6, 24, 24, 7, fill) +
        label(44, y + 22.5, name[0], 12, ink, 750, center) + label(64, y + 23, name, 13, '#e7f6ee', 580) +
        label(325, y + 23, value, 13, '#a1f6cb', 670, end);
    }).join('') + rect(123, 715, 114, 4, 2, '#e9fff4', 'class="home-indicator" opacity=".8"');
}

function search(id: string) {
  return nav(id, 'Aperture AI', ['Search', 'Library', 'Collections', 'Team'], '#98ccff') +
    label(184, 43, 'WORKSPACE / RESEARCH', 10, muted, 650, caps) +
    label(181, 102, 'Search your workspace', 38, '#f4faff', 680) +
    glass(id, 182, 122, 749, 48) +
    '<path d="M209 154l-5-5m2-6a6 6 0 1 0-12 0 6 6 0 0 0 12 0Z" fill="none" stroke="#a9cfff" stroke-width="1.7" stroke-linecap="round"/>' +
    label(221, 152, 'What drives expansion revenue?', 16, '#eef6ff', 540) +
    pill(839, 132, 78, 28, 'Ask AI ↗', '#d7eaff', '#253f61', 11) +
    `<g class="ai-synthesis"><rect x="184" y="191" width="745" height="148" rx="13" fill="#4a8bfb" opacity=".31" filter="url(#${id}-card-shadow)"/>` +
    glass(id, 182, 187, 749, 151, 13) +
    `<rect x="183" y="188" width="747" height="149" rx="12" fill="url(#${id}-peak)" opacity=".34"/>` +
    '<path d="M211 205q1 10 10 12-9 2-10 12-2-10-11-12 9-2 11-12Z" fill="#bddcff"/>' +
    label(233, 222, 'AI synthesis', 15, '#b9d9ff', 700) +
    label(204, 255, 'Team upgrades account for 64% of expansion revenue.', 23, '#f1f7ff', 660) +
    label(205, 280, 'Usage-based add-ons drove most of the remaining growth this quarter.', 14, '#c0cde2') +
    pill(203, 296, 129, 25, '1  Revenue review', '#cbe4ff', '#294260', 11) +
    pill(339, 296, 134, 25, '2  Cohort analysis', '#cbe4ff', '#294260', 11) + '</g>' +
    label(183, 369, 'SOURCE DOCUMENTS', 10, muted, 690, caps) +
    [['Q2 revenue review', 'Finance', 'Jun 24'], ['Expansion cohort analysis', 'Analytics', 'Jun 21'], ['Product usage and retention', 'Product', 'Jun 18']].map(([title, team, date], i) => {
      const y = 382 + i * 49;
      return glass(id, 182, y, 749, 42, 8) + rect(195, y + 8, 25, 25, 6, '#264263') +
        `<path d="M203 ${y + 15}h9v12h-9zm2 3h5m-5 3h5" fill="none" stroke="#a6d0ff"/>` +
        label(234, y + 26, title, 14) + label(735, y + 25, team, 12, muted) +
        label(910, y + 25, date, 12, muted, 550, end);
    }).join('');
}

function checkout(id: string) {
  return `<defs>
    <radialGradient id="${id}-lamp-studio" cx=".49" cy=".56" r=".62"><stop stop-color="#66482f"/><stop offset="1" stop-color="#171312"/></radialGradient>
    <linearGradient id="${id}-brass" x1="0" y1="0" x2="1" y2=".75"><stop stop-color="#4e2c1c"/><stop offset=".22" stop-color="#aa6e3b"/><stop offset=".43" stop-color="#ffe0a1"/><stop offset=".49" stop-color="#d4a469"/><stop offset=".72" stop-color="#986036"/><stop offset=".9" stop-color="#e0ad68"/><stop offset="1" stop-color="#62381f"/></linearGradient>
    <linearGradient id="${id}-lamp-cone" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffdf9a" stop-opacity=".56"/><stop offset="1" stop-color="#f69d4c" stop-opacity="0"/></linearGradient>
    <radialGradient id="${id}-lamp-pool"><stop stop-color="#ffd392" stop-opacity=".43"/><stop offset="1" stop-color="#e6a158" stop-opacity="0"/></radialGradient>
    <pattern id="${id}-brass-brush" patternUnits="userSpaceOnUse" width="13" height="4"><path d="M0 1h13m-11 2h8" stroke="#fff1b9" stroke-width=".45" stroke-opacity=".25"/></pattern>
    </defs>` +
    rect(0, 0, 497, 560, 0, `url(#${id}-lamp-studio)`) +
    label(33, 54, 'MAISON ORME', 17, '#f7e9d1', 620, 'letter-spacing="3.5"') +
    `<g class="architectural-lamp">
      <ellipse cx="236" cy="435" rx="204" ry="64" fill="url(#${id}-lamp-pool)"/>
      <path class="lamp-spotlight" d="M169 236H306L436 477H39Z" fill="url(#${id}-lamp-cone)" filter="url(#${id}-chart-glow)"/>
      <ellipse cx="242" cy="436" rx="114" ry="16" fill="#130b08" opacity=".68" filter="url(#${id}-chart-glow)"/>
      <path d="M232 423V233h12v190Z" fill="url(#${id}-brass)" stroke="#b08354" stroke-width=".6"/>
      <path d="M237 235v182" stroke="#ffe3a7" stroke-opacity=".58"/>
      <path d="M158 418q77-18 157 0v12q-78 15-157 0Z" fill="url(#${id}-brass)"/>
      <ellipse cx="236.5" cy="418" rx="78.5" ry="10" fill="url(#${id}-brass)" stroke="#f2c88a" stroke-opacity=".5"/>
      <path d="M153 226Q169 159 217 145l5-12h30l4 12q47 15 66 81l-5 10H158Z" fill="url(#${id}-brass)" stroke="#b88854"/>
      <path d="M153 226Q169 159 217 145l5-12h30l4 12q47 15 66 81l-5 10H158Z" fill="url(#${id}-brass-brush)"/>
      <ellipse cx="237.5" cy="231" rx="81" ry="10" fill="#a96134"/>
      <ellipse cx="237.5" cy="232" rx="69" ry="6" fill="#ffdc98" filter="url(#${id}-chart-glow)"/>
      <path d="M171 232q67 10 133 0" stroke="#ffe8b0" stroke-width="1.4" fill="none"/>
      <path d="M179 198q17-35 47-43" stroke="#ffedc0" stroke-opacity=".6" fill="none"/>
    </g>` +
    label(33, 505, 'The Arco Lamp', 29, '#fff1d7', 620) +
    label(34, 530, 'BRUSHED BRASS', 10, '#d4b892', 650, caps) +
    label(524, 58, 'SECURE CHECKOUT', 10, muted, 680, caps) +
    label(522, 105, 'Complete your order', 31, '#fff8ed', 680) +
    glass(id, 522, 129, 407, 111) + label(542, 159, 'Order summary', 17, '#fff8ed', 670) +
    label(542, 192, 'The Arco Lamp · Brass', 14, '#e8dacc', 550) +
    label(542, 215, 'Quantity 1', 12, muted) + label(909, 201, '€420.00', 24, '#fff3de', 670, end) +
    label(523, 272, 'Contact', 13, '#ece1d8', 600) + glass(id, 522, 282, 407, 42, 8) +
    label(539, 308, 'hello@studio.co', 14, '#ebded4') +
    glass(id, 522, 343, 407, 112) + label(542, 369, 'Total', 14, '#e8dacc', 630) +
    label(909, 370, '€420.00', 18, '#fff3de', 690, end) +
    rect(540, 389, 371, 47, 9, '#08090b', 'stroke="#716254" stroke-opacity=".7"') +
    label(725.5, 419, 'Pay with Apple Pay', 16, '#fffaf2', 680, center);
}

function benchmark(id: string, before: boolean) {
  const ink = before ? '#ff9a79' : mint;
  const latency = before
    ? 'M203 453C223 448 237 420 254 441S281 460 298 428S312 353 334 339S352 427 374 441S400 454 417 425S435 384 449 404S464 447 490 437S518 428 535 450S562 444 578 429S602 444 618 439S646 453 666 427'
    : 'M203 453C221 452 236 448 254 451S279 454 298 451S318 449 334 450S355 453 374 451S400 448 417 451S435 453 449 451S472 449 490 452S517 453 535 451S561 450 578 451S603 453 618 451S646 449 666 450';
  return nav(id, 'Relay', ['Performance', 'Traces', 'Deployments', 'Settings'], ink) +
    label(183, 43, 'INFRASTRUCTURE / PRODUCTION', 10, muted, 650, caps) +
    label(180, 104, 'Runtime performance', 37, '#f5faff', 680) +
    label(183, 132, 'Production requests across all regions', 14, muted) +
    pill(792, 83, 140, 33, before ? '⚠  High latency' : '●  65× faster', ink, before ? '#512c2a' : '#183e34', 12) +
    [['P95 LATENCY', before ? '2,480 ms' : '38 ms'], ['THROUGHPUT', before ? '128 req/s' : '941 req/s'], ['UPTIME', '99.99%']].map(([name, value], i) => {
      const x = 182 + i * 253;
      return glass(id, x, 155, 244, 94) + label(x + 16, 179, name, 10, muted, 670, caps) +
        label(x + 16, 224, value, 35, i ? '#eff7ff' : ink, 690);
    }).join('') +
    glass(id, 182, 263, 506, 264) + label(203, 293, 'Request latency', 17, '#f5faff', 660) +
    label(665, 292, 'P95 · LAST 60 MIN', 9, muted, 660, end) +
    grid(203, 463, [326, 367, 408, 450, 483]) + curve(id, latency, latency + 'V483H203Z', ink, 'latency-curve') +
    `<circle cx="${before ? 334 : 618}" cy="${before ? 339 : 451}" r="22" fill="url(#${id}-peak)"/>
    <circle cx="${before ? 334 : 618}" cy="${before ? 339 : 451}" r="3.5" fill="#fff" stroke="${ink}" stroke-width="1.5"/>` +
    ['12:00', '12:15', '12:30', '12:45', '13:00'].map((t, i) => label(204 + 106 * i, 508, t, 10, muted, 620)).join('') +
    glass(id, 702, 263, 230, 264) + label(719, 293, 'Request waterfall', 15, '#f5faff', 660) +
    `<g class="waterfall-bars">${['Resolve', 'Connect', 'Query', 'Render'].map((name, i) => {
      const y = 319 + i * 45;
      const segment = (before ? [[0, 109], [16, 144], [36, 155], [85, 113]] : [[0, 31], [10, 38], [28, 47], [56, 24]])[i];
      return label(719, y + 8, name, 11, '#d5e2ed', 560) + rect(719, y + 17, 196, 7, 3.5, '#253340') +
        rect(719 + segment[0], y + 17, segment[1], 7, 3.5, ink, `opacity="${n(.67 + i * .1)}"`);
    }).join('')}</g>`;
}

function screenDefs(id: string, ink: string, bottom: string) {
  return `<defs>
    <radialGradient id="${id}-studio" cx=".7" cy="0" r="1"><stop stop-color="${ink}" stop-opacity=".16"/><stop offset="1" stop-color="${bottom}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-glass" x1="0" y1="0" x2=".45" y2="1"><stop stop-color="#29394b"/><stop offset=".4" stop-color="#17222e"/><stop offset="1" stop-color="#121b26"/></linearGradient>
    <linearGradient id="${id}-specular"><stop stop-color="#dceeff" stop-opacity="0"/><stop offset=".36" stop-color="#dceeff" stop-opacity=".66"/><stop offset="1" stop-color="#dceeff" stop-opacity=".09"/></linearGradient>
    <linearGradient id="${id}-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${ink}" stop-opacity=".27"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></linearGradient>
    <radialGradient id="${id}-peak"><stop stop-color="${ink}" stop-opacity=".58"/><stop offset="1" stop-color="${ink}" stop-opacity="0"/></radialGradient>
    <filter id="${id}-chart-glow" x="-50%" y="-100%" width="200%" height="300%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="3.5"/></filter>
    <filter id="${id}-card-shadow" x="-25%" y="-55%" width="150%" height="210%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#04070d" flood-opacity=".7"/></filter>
    </defs>`;
}

export async function slideArt(slide: SlideMedia, width: number, height: number, id: string): Promise<string> {
  if (slide.kind === 'image' || slide.kind === 'video') {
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
  const ink = theme === 'ai-search' ? '#98caff' : theme === 'benchmark-before' ? '#ff9a79' : theme === 'commerce-checkout' ? '#ffcc96' : mint;
  const base = phone ? '#0a1816' : theme === 'commerce-checkout' ? '#151211' : '#0c131d';
  let art: string;
  switch (theme) {
    case 'fintech-mobile': art = mobile(id); break;
    case 'ai-search': art = search(id); break;
    case 'commerce-checkout': art = checkout(id); break;
    case 'benchmark-before': art = benchmark(id, true); break;
    case 'benchmark-after': art = benchmark(id, false); break;
    default: art = analytics(id); break;
  }
  const [artWidth, artHeight] = phone ? [360, 740] : [960, 560];
  return rect(0, 0, width, height, 0, base, 'class="screen-full-bleed"') +
    `<svg width="${n(width)}" height="${n(height)}" viewBox="0 0 ${artWidth} ${artHeight}" preserveAspectRatio="xMidYMid meet">` +
    screenDefs(id, ink, base) + rect(0, 0, artWidth, artHeight, 0, `url(#${id}-studio)`) + art + '</svg>';
}
