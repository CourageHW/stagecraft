import {
  ASPECT_DIMENSIONS, createDeviceProjection, evaluateSceneAtTime,
  type EvaluatedCameraState, type EvaluatedSceneState, type HookOverlayItem,
  type SceneDocument, type SvgExportOptions, type SvgExportResult,
} from '../core';
import { filenameFor } from './exportUtils';
import { color, label, n, rect, slideArt, xml } from './svgArtwork';

interface Sample { percent: number; state: EvaluatedSceneState }
type Animate = (name: string, values: string[], timing?: string) => void;

function sampleTimeline(doc: SceneDocument, steps: number): Sample[] {
  const times = new Set(Array.from({ length: steps + 1 }, (_, i) => doc.durationSec * i / steps));
  const add = (t: number) => times.add(Math.max(0, Math.min(doc.durationSec, t)));
  for (const frame of doc.cameraTrack) add(frame.timeSec);
  for (const frame of doc.cursorTrack) {
    add(frame.timeSec);
    if (frame.clicked) [-0.001, 0.016, 0.08, 0.24, 0.4, 0.48].forEach(dt => add(frame.timeSec + dt));
  }
  for (const item of doc.overlayTrack) {
    [item.startSec - 0.001, item.startSec, item.startSec + 0.08, item.startSec + 0.2, item.endSec - 0.12, item.endSec, item.endSec + 0.001].forEach(add);
  }
  return [...times].sort((a, b) => a - b).map(t => ({
    percent: t / doc.durationSec * 100, state: evaluateSceneAtTime(doc, t),
  }));
}

type Projection = ReturnType<typeof createDeviceProjection>;

function cameraMatrix(projection: Projection, camera: EvaluatedCameraState) {
  const { screenW, screenH } = projection.layout;
  const [tl, tr, br, bl] = projection.screenQuad;
  // Average opposite edges to fit an affine plane to the renderer's perspective quad.
  // Keep the authored focus point pinned to exactly the same stage pixel as the canvas.
  const a = (tr.x - tl.x + br.x - bl.x) / (2 * screenW);
  const b = (tr.y - tl.y + br.y - bl.y) / (2 * screenW);
  const c = (bl.x - tl.x + br.x - tr.x) / (2 * screenH);
  const d = (bl.y - tl.y + br.y - tr.y) / (2 * screenH);
  const focus = projection.normalizedScreenToCanvas(camera.focusX, camera.focusY);
  const tx = focus.x - a * screenW * camera.focusX - c * screenH * camera.focusY;
  const ty = focus.y - b * screenW * camera.focusX - d * screenH * camera.focusY;
  return [a, b, c, d, tx, ty] as const;
}

type Affine = ReturnType<typeof cameraMatrix>;

const matrixStyle = (values: Affine) => `transform:matrix(${values.map(n).join(',')})`;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function hardware(doc: SceneDocument, projections: Projection[], matrices: Affine[], samples: Sample[], animate: Animate) {
  const { screenX: border, screenY: top, screenW: w, screenH: h, radius, thickness, unit } = projections[0].layout;
  if (!thickness) return { depth: '', glint: '' };
  // Convert the projected front-to-back vector into the affine face's local coordinates.
  const offsets = projections.map((projection, i) => {
    const [a, b, c, d] = matrices[i];
    const { width, height } = projection.layout;
    const front = projection.projectDevice(width / 2, height / 2);
    const back = projection.projectDevice(width / 2, height / 2, -thickness * 1.85);
    const x = back.x - front.x, y = back.y - front.y;
    const det = a * d - b * c;
    return Math.abs(det) < 1e-9 ? { x: 0, y: 0 } : {
      x: Math.max(-thickness * 3, Math.min(thickness * 3, (d * x - c * y) / det)),
      y: Math.max(-thickness * 3, Math.min(thickness * 3, (a * y - b * x) / det)),
    };
  });
  const width = w + 2 * border, height = h + top + border;
  const layers = [
    ['sc-depth-back', 1, 'sc-titanium-dark'],
    ['sc-depth-wall', .69, 'sc-titanium'],
    ['sc-depth-cut', .34, 'sc-titanium-bright'],
    ['sc-depth-chamfer', .13, 'sc-titanium-dark'],
  ] as const;
  let depth = layers.map(([name, amount, gradient]) => {
    animate(name, offsets.map(({ x, y }) => `transform:translate(${n(x * amount)}px,${n(y * amount)}px)`));
    return rect(-border, -top, width, height, radius, `url(#${gradient})`,
      `class="device-sidewall ${name}" stroke="#090c12" stroke-opacity=".52" stroke-width="${n(unit * .38)}"`);
  }).join('');
  if (doc.deviceFrame === 'iphone-pro') {
    depth += (['volume', 'power'] as const).map((side, i) => {
      const direction = i ? 1 : -1;
      const name = `sc-button-${side}`;
      animate(name, offsets.map(({ x, y }) =>
        `opacity:${n(clamp01(direction * x / (unit * 1.9)))};transform:translate(${n(x * .72)}px,${n(y * .72)}px)`));
      const left = i ? w + border - unit * 1.9 : -border - unit * 2.5;
      const buttons = i ? [[.216, 62]] : [[.133, 25], [.186, 42], [.251, 42]];
      return `<g class="side-buttons ${name}">` + buttons.map(([pos, length]) =>
        rect(left, h * pos, 4.4 * unit, length * unit, 1.8 * unit, 'url(#sc-titanium-bright)',
          `stroke="#242a33" stroke-width="${n(unit * .58)}"`) +
        `<path d="M${n(left + unit)} ${n(h * pos + 2 * unit)}v${n((length - 4) * unit)}" stroke="#f3e5d3" stroke-opacity=".77" stroke-width="${n(unit * .62)}"/>`).join('') + '</g>';
    }).join('');
  }
  const perimeter = 2 * (width + height - 4 * radius) + 2 * Math.PI * radius;
  animate('sc-rim-glint', samples.map(({ state: { camera } }) =>
    `stroke-dashoffset:${n(perimeter * (.05 - camera.rotateYDeg / 112 + camera.rotateXDeg / 170))}px`));
  const glint = rect(-border + .5 * unit, -top + .5 * unit, width - unit, height - unit, radius - .5 * unit, 'none',
    `stroke="url(#sc-rim-light)" stroke-width="${n(unit * .85)}"`) +
    [.078, .023].map((length, i) => rect(-border + .5 * unit, -top + .5 * unit, width - unit, height - unit, radius - .5 * unit, 'none',
      `class="sc-rim-glint" stroke="${i ? '#fff8ee' : '#c7eaff'}" stroke-width="${n(unit * (i ? .72 : 1.75))}" stroke-opacity="${i ? '.95' : '.6'}" stroke-linecap="round" stroke-dasharray="${n(perimeter * length)} ${n(perimeter * (1 - length))}"` +
      (i ? '' : ' filter="url(#sc-rim-bloom)"'))).join('');
  return { depth, glint };
}

function chrome(doc: SceneDocument, layout: Projection['layout']) {
  const { screenW: w, screenH: h, screenX: border, screenY: top, radius, unit } = layout;
  if (!border) return '';
  const arc = doc.deviceFrame === 'arc-browser';
  const browser = arc || doc.deviceFrame === 'macos-dark';
  const phone = doc.deviceFrame === 'iphone-pro';
  let result = rect(-border, -top, w + 2 * border, h + top + border, radius, arc ? 'url(#sc-arc)' : doc.deviceFrame === 'floating-glass' ? 'url(#sc-frost)' : phone ? 'url(#sc-phone-bezel)' : 'url(#sc-metal)',
    'class="device-edge" stroke="#6f7886" stroke-opacity=".6"');
  if (browser) {
    result += ['#ff6665', '#ffbe49', '#54d68b'].map((fill, i) =>
      `<circle cx="${n((11 + i * 11) * unit)}" cy="${n(-top * .5)}" r="${n(3.6 * unit)}" fill="${fill}"/>`).join('');
    const bw = w * .48;
    result += rect((w - bw) / 2, -top * .83, bw, top * .66, unit * 5, arc ? '#413e51' : '#171a21') +
      `<svg x="${n((w - bw) / 2)}" y="${n(-top * .83)}" width="${n(bw)}" height="${n(top * .66)}">` +
      label(bw / 2, top * .46, (doc.browserUrl || 'stagecraft.studio').replace(/^https?:\/\//i, ''), unit * 11, '#d6dbe1', 500, 'text-anchor="middle"') + '</svg>';
    if (arc) result += rect(w - unit * 20, -top * .7, unit * 12, unit * 10, unit * 2, 'none', 'stroke="#b0aabd"');
  }
  return result;
}

function dynamicIsland(w: number, unit: number) {
  const lens = w / 2 + 32 * unit;
  const y = 21 * unit;
  return `<g class="dynamic-island">` +
    rect(w / 2 - 47 * unit, 9 * unit, 94 * unit, 24 * unit, 12 * unit, 'url(#sc-island)',
      `stroke="#858b98" stroke-opacity=".48" stroke-width="${n(unit * .62)}"`) +
    rect(w / 2 - 24 * unit, y - 1.1 * unit, 22 * unit, 2.2 * unit, 1.1 * unit, '#161c27') +
    `<circle class="camera-lens-ring" cx="${n(lens)}" cy="${n(y)}" r="${n(5.2 * unit)}" fill="url(#sc-lens)" stroke="#59708c" stroke-opacity=".76" stroke-width="${n(.65 * unit)}"/>
    <circle cx="${n(lens - unit)}" cy="${n(y - 1.4 * unit)}" r="${n(unit)}" fill="#a0ddff" opacity=".73"/></g>`;
}

function cyclorama(width: number, height: number, duration: number) {
  const size = Math.min(width, height);
  const orbs = [[.12, .28, .056], [.24, .67, .032], [.81, .25, .043], [.91, .57, .067], [.74, .74, .047]];
  return `<g class="studio-cyclorama">
    <rect width="100%" height="100%" fill="url(#sc-bg)"/>
    <rect width="100%" height="100%" fill="url(#sc-aurora)"><animate attributeName="opacity" values="1;.76;1" dur="${n(duration)}s" repeatCount="indefinite"/></rect>
    <ellipse cx="${n(width * .15)}" cy="${n(height * .11)}" rx="${n(width * .56)}" ry="${n(height * .76)}" fill="url(#sc-tungsten)"/>
    <path class="studio-key-beam" d="M${n(-width * .24)} 0 ${n(width * .21)} ${n(-height * .12)} ${n(width * .69)} ${n(height * .95)} ${n(width * .15)} ${n(height * .91)}Z" fill="url(#sc-beam)" filter="url(#sc-beam-blur)"/>
    <ellipse cx="${n(width * .84)}" cy="${n(height * .43)}" rx="${n(width * .55)}" ry="${n(height * .68)}" fill="url(#sc-cobalt)"/>
    <rect class="studio-floor" width="100%" height="100%" fill="url(#sc-floor)"/>
    <ellipse cx="${n(width * .57)}" cy="${n(height * .83)}" rx="${n(width * .55)}" ry="${n(height * .13)}" fill="url(#sc-floor-wash)"/>
    ${orbs.map(([x, y, radius], i) => {
      const cx = n(width * x), cy = n(height * y), r = n(size * radius);
      const drift = `${n(size * (.022 + i * .004) * (i % 2 ? -1 : 1))} ${n(size * (i % 2 ? .029 : -.018))}`;
      return `<g class="studio-bokeh" opacity=".46">
        <animateTransform attributeName="transform" type="translate" values="0 0;${drift};0 0" keyTimes="0;.5;1" calcMode="spline" keySplines=".42 0 .58 1;.42 0 .58 1" dur="${n(duration * (1.4 + i * .23))}s" repeatCount="indefinite"/>
        <animate attributeName="opacity" values=".32;.62;.32" dur="${n(duration * (1.7 + i * .19))}s" repeatCount="indefinite"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#sc-bokeh-${i < 2 ? 'warm' : 'cool'})" filter="url(#sc-bokeh-blur)"/>
      </g>`;
    }).join('')}
    <rect width="100%" height="100%" fill="url(#sc-vignette)"/>
  </g>`;
}

function hookIcon(item: HookOverlayItem) {
  const paths = {
    stripe: 'M7 20c4 2 12 2 12-4 0-4-8-3-8-6 0-2 5-2 7-1V5C12 3 6 5 6 10c0 5 8 4 8 7 0 1-4 2-7 0z',
    star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    bolt: 'M14 1 4 14h7l-1 9 11-15h-8z',
    check: 'M3 12l6 6L22 5l-2-2L9 13l-4-4z',
    bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zm5 2a3 3 0 0 0 6 0z',
    search: 'M10 2a8 8 0 1 0 4.8 14.4L21 23l2-2-6.4-6.4A8 8 0 0 0 10 2zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
    trend: 'M2 17l7-7 4 4 6-7h-5V4h10v10h-3V9l-8 9-4-4-5 5z',
  };
  return `<path d="${paths[item.icon ?? 'bolt']}" fill="currentColor" fill-rule="evenodd"/>`;
}

function overlayArt(item: HookOverlayItem, idx: number, samples: Sample[], animate: Animate, width: number, height: number) {
  const id = `hook${idx}`;
  const states = samples.map(s => s.state.overlays.find(o => o.item.id === item.id));
  const ink = color(item.accentColor, '#8beaaf');
  const scale = Math.min(width / (width < height ? 420 : 950), height / 500);
  const search = item.kind === 'search-bar', metric = item.kind === 'metric-badge', pill = item.kind === 'callout-pill';
  const w = search ? 384 : pill ? Math.min(440, Math.max(140, 76 + item.title.length * 9.5)) : metric ? 286 : 356;
  const h = metric ? 120 : search || pill ? 48 : 78;
  animate(id, states.map(o => `opacity:${n(o?.opacity ?? 0)};transform:translateY(${n((o?.translateY ?? 0) * scale)}px) scale(${n((o?.scale ?? 1) * scale)})`));
  const r = pill ? 24 : 14;
  let art = rect(0, 0, w, h, r, 'url(#sc-panel)', 'class="frosted-card" stroke="#a8c3df" stroke-opacity=".4" filter="url(#sc-card-shadow)"') +
    `<path class="card-specular" d="M.5 ${r}Q.5 .5 ${r} .5H${w - r}Q${w - .5} .5 ${w - .5} ${r}" fill="none" stroke="url(#sc-panel-light)" stroke-width="1"/>`;
  if (search) {
    const query = item.typingQuery || item.title;
    const characters = Array.from(query).length || 1;
    const tw = Math.min(w - 66, characters * 9);
    const fractions = states.map(o => item.typingQuery ? Math.min(1, Array.from(o?.typedText ?? '').length / characters) : 1);
    animate(id + 'type', fractions.map(f => `transform:scaleX(${n(f)})`), 'steps(1,end)');
    animate(id + 'caret', states.map((o, i) => `opacity:${o?.caretVisible ? 1 : 0};transform:translateX(${n(tw * fractions[i])}px)`), 'steps(1,end)');
    art += '<g transform="translate(15 13) scale(.88)" color="#b6c0ce">' + hookIcon({ ...item, icon: 'search' }) + '</g>' +
      `<g transform="translate(48 0)"><clipPath id="${id}clip"><rect class="${id}type" width="${n(tw + 1)}" height="48"/></clipPath>` +
      label(0, 30, query, 16, '#fff', 500, `clip-path="url(#${id}clip)" textLength="${n(tw)}" lengthAdjust="spacingAndGlyphs"`) +
      rect(2, 13, 1.6, 23, 0, ink, `class="${id}caret"`) + '</g>';
  } else if (metric) {
    animate(id + 'bar', states.map(o => `transform:scaleX(${n(o?.barFillProgress ?? 0)})`));
    const values = states.map(o => (item.metricPrefix || '') + Math.round(o?.currentMetricValue ?? 0).toLocaleString('en-US') + (item.metricSuffix || ''));
    const unique = [...new Set(values)];
    animate(id + 'digits', values.map(v => `transform:translateY(${-unique.indexOf(v) * 40}px)`), 'steps(1,end)');
    art += label(16, 24, item.title, 13, '#c9d0d9', 650) +
      `<svg x="16" y="33" width="254" height="38"><g class="${id}digits">` +
      unique.map((v, i) => label(0, 30 + i * 40, v, 29, '#fff', 650)).join('') + '</g></svg>' +
      rect(16, 78, 254, 8, 4, '#343d47') + `<g transform="translate(16 78)">` +
      rect(0, 0, 254, 8, 4, ink, `class="${id}bar"`) + '</g>' +
      `<g transform="translate(16 92)">` + rect(0, 0, 254 * Math.max(0, Math.min(1, item.comparisonRatio ?? .28)), 4, 2, '#738194', `class="${id}bar"`) + '</g>' +
      label(16, 111, item.subtitle || 'Comparison', 10, '#adb8c4');
  } else {
    art += rect(12, pill ? 9 : 16, pill ? 30 : 42, pill ? 30 : 42, pill ? 15 : 10, ink) +
      `<g transform="translate(${pill ? '18 15' : '21 25'}) scale(${pill ? '.75' : '1'})" color="#15202b">${hookIcon(item)}</g>`;
    if (pill) art += label(52, 30, item.title, 15, '#fff', 650);
    else art += label(67, 22, item.appName || 'Notification', 10, ink, 700, 'letter-spacing=".8"') +
      label(67, 43, item.title, 16, '#fff', 650) + label(67, 62, item.subtitle || '', 12, '#b5bfcd') +
      label(w - 13, 22, item.badgeText || '', 10, '#cdd4de', 500, 'text-anchor="end"');
  }
  return `<g transform="translate(${n(width * item.position.x)} ${n(height * item.position.y)})"><g class="${id}"><g transform="translate(${-w / 2} ${-h / 2})">${art}</g></g></g>`;
}

function studioDefs(stageUnit: number, unit: number, accent: string) {
  return `
<radialGradient id="sc-tungsten"><stop stop-color="#ffd2a2" stop-opacity=".48"/><stop offset=".32" stop-color="#cf9065" stop-opacity=".26"/><stop offset="1" stop-color="#a85c35" stop-opacity="0"/></radialGradient>
<linearGradient id="sc-beam" x1=".16" y1="0" x2=".7" y2="1"><stop stop-color="#ffe1b4" stop-opacity=".29"/><stop offset=".46" stop-color="#ffc68d" stop-opacity=".16"/><stop offset="1" stop-color="#e58159" stop-opacity="0"/></linearGradient>
<radialGradient id="sc-cobalt"><stop stop-color="#64c7ff" stop-opacity=".39"/><stop offset=".42" stop-color="#426cff" stop-opacity=".29"/><stop offset="1" stop-color="#2439b9" stop-opacity="0"/></radialGradient>
<linearGradient id="sc-floor" x1="0" y1="0" x2="0" y2="1"><stop offset=".59" stop-color="#08090f" stop-opacity="0"/><stop offset=".72" stop-color="#131925" stop-opacity=".42"/><stop offset=".89" stop-color="#080c14" stop-opacity=".83"/><stop offset="1" stop-color="#05070d" stop-opacity=".96"/></linearGradient>
<radialGradient id="sc-floor-wash"><stop stop-color="#6a9ac3" stop-opacity=".22"/><stop offset=".66" stop-color="#366181" stop-opacity=".08"/><stop offset="1" stop-color="#366181" stop-opacity="0"/></radialGradient>
<radialGradient id="sc-bokeh-warm"><stop stop-color="#fff4de" stop-opacity=".29"/><stop offset=".71" stop-color="#ffce9c" stop-opacity=".16"/><stop offset=".88" stop-color="#ffce9c" stop-opacity=".4"/><stop offset="1" stop-color="#ffce9c" stop-opacity="0"/></radialGradient>
<radialGradient id="sc-bokeh-cool"><stop stop-color="#daeaff" stop-opacity=".29"/><stop offset=".71" stop-color="#8bbcff" stop-opacity=".16"/><stop offset=".88" stop-color="#8bbcff" stop-opacity=".4"/><stop offset="1" stop-color="#8bbcff" stop-opacity="0"/></radialGradient>
<radialGradient id="sc-spill"><stop offset=".31" stop-color="${accent}" stop-opacity=".7"/><stop offset=".67" stop-color="#6fdafe" stop-opacity=".35"/><stop offset="1" stop-color="#4f82ff" stop-opacity="0"/></radialGradient>
<linearGradient id="sc-floor-fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".12"/><stop offset=".86" stop-color="#fff" stop-opacity=".52"/><stop offset="1" stop-color="#fff" stop-opacity=".86"/></linearGradient>
<linearGradient id="sc-floor-contact" x2="1" y2="0"><stop stop-color="#75beff" stop-opacity="0"/><stop offset=".3" stop-color="#75beff" stop-opacity=".49"/><stop offset=".58" stop-color="${accent}" stop-opacity=".8"/><stop offset="1" stop-color="#ffe1bc" stop-opacity="0"/></linearGradient>
<linearGradient id="sc-titanium" x1="0" y1=".08" x2="1" y2=".85"><stop stop-color="#67574f"/><stop offset=".24" stop-color="#2e333d"/><stop offset=".63" stop-color="#111625"/><stop offset=".84" stop-color="#333f55"/><stop offset="1" stop-color="#687a8e"/></linearGradient>
<linearGradient id="sc-titanium-dark" x1="0" y1="0" x2=".86" y2="1"><stop stop-color="#37313a"/><stop offset=".31" stop-color="#151922"/><stop offset=".78" stop-color="#0b101a"/><stop offset="1" stop-color="#46566d"/></linearGradient>
<linearGradient id="sc-titanium-bright" x1=".04" y1="0" x2=".9" y2="1"><stop stop-color="#fff0dc"/><stop offset=".23" stop-color="#a99895"/><stop offset=".55" stop-color="#303b4c"/><stop offset=".77" stop-color="#809bb6"/><stop offset="1" stop-color="#46566a"/></linearGradient>
<linearGradient id="sc-rim-light" x1="0" y1="0" x2="1" y2=".9"><stop stop-color="#fff1d8" stop-opacity=".88"/><stop offset=".33" stop-color="#fff1d8" stop-opacity=".08"/><stop offset=".68" stop-color="#99d2ff" stop-opacity=".23"/><stop offset="1" stop-color="#b7ddff" stop-opacity=".74"/></linearGradient>
<linearGradient id="sc-phone-bezel" x1="0" y1="0" x2="1" y2=".9"><stop stop-color="#8d817c"/><stop offset=".25" stop-color="#2f2d34"/><stop offset=".47" stop-color="#0b0d14"/><stop offset=".72" stop-color="#353c4d"/><stop offset="1" stop-color="#62748b"/></linearGradient>
<linearGradient id="sc-island" x1="0" y1="0" x2=".2" y2="1"><stop stop-color="#111722"/><stop offset=".47" stop-color="#020306"/><stop offset="1" stop-color="#0b0d13"/></linearGradient>
<radialGradient id="sc-lens" cx=".37" cy=".28" r=".67"><stop stop-color="#89d4f5"/><stop offset=".29" stop-color="#2f5b86"/><stop offset=".64" stop-color="#10162f"/><stop offset=".83" stop-color="#040810"/><stop offset="1" stop-color="#46536b"/></radialGradient>
<linearGradient id="sc-panel" x1="0" y1="0" x2=".36" y2="1"><stop stop-color="#697b8e" stop-opacity=".96"/><stop offset=".27" stop-color="#394b61" stop-opacity=".94"/><stop offset=".63" stop-color="#253242" stop-opacity=".94"/><stop offset="1" stop-color="#151d2a" stop-opacity=".97"/></linearGradient>
<linearGradient id="sc-panel-light"><stop stop-color="#b4d8fb" stop-opacity=".18"/><stop offset=".36" stop-color="#fcfeff" stop-opacity=".9"/><stop offset="1" stop-color="#b0dbff" stop-opacity=".23"/></linearGradient>
<linearGradient id="sc-fresnel" x1="0" y1="0" x2="1" y2="0">
  <stop stop-color="#fff" stop-opacity="0"/><stop offset=".23" stop-color="#a5daff" stop-opacity=".06"/>
  <stop offset=".39" stop-color="#e1f5ff" stop-opacity=".37"/><stop offset=".46" stop-color="#e1f5ff" stop-opacity=".07"/>
  <stop offset=".49" stop-color="#f3fbff" stop-opacity=".5"/><stop offset=".52" stop-color="#f3fbff" stop-opacity=".07"/>
  <stop offset=".55" stop-color="#fff0d8" stop-opacity=".22"/><stop offset=".64" stop-color="#a5daff" stop-opacity=".08"/>
  <stop offset=".83" stop-color="#a5daff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
</linearGradient>
<filter id="sc-beam-blur" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="${n(52 * stageUnit)}"/></filter>
<filter id="sc-bokeh-blur" x="-35%" y="-35%" width="170%" height="170%"><feGaussianBlur stdDeviation="${n(3.2 * stageUnit)}"/></filter>
<filter id="sc-screen-spill" x="-55%" y="-80%" width="210%" height="260%"><feGaussianBlur stdDeviation="${n(34 * stageUnit)}"/></filter>
<filter id="sc-mirror-blur" x="-65%" y="-150%" width="230%" height="400%"><feGaussianBlur stdDeviation="${n(4.5 * stageUnit)}"/></filter>
<filter id="sc-rim-bloom" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n(2.1 * unit)}"/></filter>
<filter id="sc-wipe-bloom" x="-150%" y="-10%" width="400%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${n(9 * unit)}"/></filter>
<filter id="sc-card-shadow" x="-35%" y="-70%" width="170%" height="250%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="7" stdDeviation="11" flood-color="#030711" flood-opacity=".78"/></filter>
<filter id="sc-cursor-shadow" x="-50%" y="-50%" width="200%" height="210%" color-interpolation-filters="sRGB"><feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#050810" flood-opacity=".83"/></filter>`;
}

function livingMotionSvg(doc: SceneDocument, w: number, h: number, unit: number): string {
  const cfg = doc.livingMotion;
  if (!cfg || cfg.kind === 'none' || cfg.intensity <= 0) return '';
  const k = clamp01(cfg.intensity);
  const dur = n(Math.max(3, doc.durationSec));
  if (cfg.kind === 'steam-pour') {
    const wisps = [0, 1, 2, 3, 4].map((i) => {
      const bx = w * (0.43 + (i - 2) * 0.045);
      const sw = w * (0.032 + (i % 2) * 0.014);
      const d = `M${n(bx)} ${n(h * 0.72)} C${n(bx + sw)} ${n(h * 0.54)} ${n(bx - sw)} ${n(h * 0.34)} ${n(bx + sw * 0.4)} ${n(h * 0.12)}`;
      const t = n(3.2 + (i % 3) * 0.9);
      const begin = n(-i * 0.75);
      return `<path d="${d}" fill="none" stroke="#fff3e2" stroke-width="${n(w * (0.022 + (i % 2) * 0.01))}" stroke-linecap="round" filter="url(#sc-rim-bloom)" opacity="0">
        <animate attributeName="opacity" values="0;${n(0.22 * k)};${n(0.14 * k)};0" dur="${t}s" begin="${begin}s" repeatCount="indefinite"/>
        <animateTransform attributeName="transform" type="translate" values="0 ${n(h * 0.06)};${n((i % 2 ? 1 : -1) * w * 0.018)} ${n(-h * 0.08)}" dur="${t}s" begin="${begin}s" repeatCount="indefinite"/>
      </path>`;
    }).join('');
    const pour = `<line x1="${n(w * 0.515)}" y1="${n(h * 0.47)}" x2="${n(w * 0.515)}" y2="${n(h * 0.73)}" stroke="#ffd490" stroke-width="${n(Math.max(2, w * 0.008))}" stroke-linecap="round" opacity="${n(0.28 * k)}">
      <animate attributeName="opacity" values="${n(0.14 * k)};${n(0.38 * k)};${n(0.14 * k)}" dur="1.8s" repeatCount="indefinite"/>
    </line>
    <ellipse cx="${n(w * 0.515)}" cy="${n(h * 0.74)}" rx="${n(w * 0.075)}" ry="${n(h * 0.045)}" fill="#ffc46b" filter="url(#sc-rim-bloom)" opacity="${n(0.22 * k)}">
      <animate attributeName="opacity" values="${n(0.12 * k)};${n(0.3 * k)};${n(0.12 * k)}" dur="2.4s" repeatCount="indefinite"/>
    </ellipse>`;
    return `<g class="sc-living-motion sc-living-steam">${wisps}${pour}</g>`;
  }
  if (cfg.kind === 'studio-caustics') {
    const bands = [0, 1].map((i) => {
      const tint = i ? '#8ce0ff' : '#ffe6c6';
      const bw = w * (0.14 + i * 0.05);
      return `<rect x="${n(-bw)}" y="0" width="${n(bw)}" height="${n(h)}" fill="${tint}" opacity="${n((i ? 0.14 : 0.11) * k)}" filter="url(#sc-rim-bloom)">
        <animateTransform attributeName="transform" type="translate" values="${n(-w * 0.15)} 0;${n(w * 1.35)} 0" dur="${n(4.6 + i * 1.4)}s" begin="${n(-i * 2.1)}s" repeatCount="indefinite"/>
      </rect>`;
    }).join('');
    return `<g class="sc-living-motion sc-living-caustics">${bands}</g>`;
  }
  const motes = [0, 1, 2, 3, 4, 5].map((i) => {
    const cx = w * (0.14 + ((i * 0.618) % 0.74));
    const cy = h * (0.2 + ((i * 0.37) % 0.65));
    return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n((1.8 + (i % 3) * 0.9) * unit)}" fill="#fff2dd" opacity="0">
      <animate attributeName="opacity" values="0;${n(0.35 * k)};0" dur="${dur}s" begin="${n(-i * 0.9)}s" repeatCount="indefinite"/>
      <animateTransform attributeName="transform" type="translate" values="0 ${n(h * 0.06)};${n((i % 2 ? 1 : -1) * w * 0.025)} ${n(-h * 0.08)}" dur="${dur}s" begin="${n(-i * 0.9)}s" repeatCount="indefinite"/>
    </circle>`;
  }).join('');
  return `<g class="sc-living-motion sc-living-ambient">${motes}</g>`;
}

export async function exportSceneAnimatedSvg(doc: SceneDocument, options: SvgExportOptions = {}): Promise<SvgExportResult> {
  const aspect = ASPECT_DIMENSIONS[doc.aspectRatio];
  const width = Math.round(options.width ?? (options.height ? options.height * aspect.width / aspect.height : aspect.width));
  const height = Math.round(options.height ?? width * aspect.height / aspect.width);
  const steps = Math.max(2, Math.min(600, Math.round(options.keyframeSteps ?? 48)));
  if (![width, height, steps, doc.durationSec].every(v => Number.isFinite(v) && v > 0)) throw new Error('Invalid SVG dimensions, sample count, or duration.');
  const active = doc.slides.find(s => s.id === doc.activeSlideId) ?? doc.slides[0];
  if (!active) throw new Error('A slide is required for SVG export.');
  const samples = sampleTimeline(doc, steps);
  const projections = samples.map(({ state }) => createDeviceProjection(doc, state.camera, width, height));
  const matrices = projections.map((p, i) => cameraMatrix(p, samples[i].state.camera));
  const { layout } = projections[0];
  const { screenW: w, screenH: h, screenRadius: radius, unit } = layout;
  const stageUnit = Math.min(width, height) / 640;
  const css: string[] = ['text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}'];
  const animate: Animate = (name, values, timing = 'linear') => {
    // Drop the interior of constant runs while preserving the time where interpolation starts.
    const frames = values.map((v, i) => i > 0 && i < values.length - 1 && values[i - 1] === v && values[i + 1] === v
      ? '' : `${n(samples[i].percent)}%{${v}}`).join('');
    css.push(`.${name}{${values[0]};animation:${name} ${n(doc.durationSec)}s ${timing} infinite}@keyframes ${name}{${frames}}`);
  };
  animate('camera', matrices.map(matrixStyle));
  const { depth, glint } = hardware(doc, projections, matrices, samples, animate);
  animate('sc-glass-sweep', samples.map(({ state: { camera } }) => {
    const sweepX = w * (.47 + camera.rotateYDeg / 112 - camera.rotateXDeg / 160) + h * .15;
    const tilt = (Math.abs(camera.rotateXDeg) + Math.abs(camera.rotateYDeg)) / 45;
    return `opacity:${n(clamp01(doc.glassReflection * (1.1 + tilt)))};transform:translateX(${n(sweepX)}px) skewX(${n(-18 + camera.rotateXDeg * .14 + camera.rotateZDeg * .28)}deg)`;
  }));
  const floorY = h + layout.screenX;
  animate('sc-floor-reflection', matrices.map(([a, b, c, d, tx, ty]) => {
    const reflectedC = c * .22, reflectedD = -.49 * Math.abs(d);
    return matrixStyle([a, b, reflectedC, reflectedD,
      tx + (c - reflectedC) * floorY, ty + (d - reflectedD) * floorY + stageUnit * 5]);
  }));
  animate('cursor', samples.map(({ state: { cursor: c } }) => `opacity:${+c.visible};transform:translate(${n(c.x * w)}px,${n(c.y * h)}px) scale(${n(c.pressedScale * unit)})`));
  animate('pointer', samples.map(f => `opacity:${+(f.state.cursor.style === 'pointer')}`), 'steps(1,end)');
  animate('hand', samples.map(f => `opacity:${+(f.state.cursor.style === 'hand')}`), 'steps(1,end)');
  const clicks = doc.cursorTrack.filter(key => key.clicked).sort((a, b) => a.timeSec - b.timeSec);
  animate('sc-click-origin', samples.map(({ state: { timeSec } }) => {
    const click = clicks.findLast(key => key.timeSec <= timeSec);
    return `transform:translate(${n((click?.x ?? 0) * w)}px,${n((click?.y ?? 0) * h)}px)`;
  }), 'steps(1,end)');
  for (const [name, delay] of [['ripple', 0], ['sc-ripple-inner', .19]] as const) {
    animate(name, samples.map(({ state: { cursor: c } }) => {
      const progress = c.clickRippleProgress ?? -1;
      const t = clamp01((progress - delay) / (1 - delay));
      return `opacity:${c.visible && progress >= delay ? n((1 - t) * .9) : 0};transform:scale(${n(unit * (.17 + .95 * (1 - (1 - t) ** 2)))})`;
    }));
  }
  const bg = doc.background;
  const accent = color(bg.accentColor, '#62b7cf');
  const primary = color(bg.primaryColor, '#0c1018'), secondary = color(bg.secondaryColor, '#243347');
  const reflectionTop = h * .64;
  let defs = `<linearGradient id="sc-bg" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${primary}"/><stop offset="1" stop-color="${secondary}"/></linearGradient>
<radialGradient id="sc-aurora" cx=".25" cy=".28" r=".85"><stop stop-color="${accent}" stop-opacity="${n(bg.spotlightIntensity * .75)}"/><stop offset=".72" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<radialGradient id="sc-vignette" r=".72"><stop offset=".42" stop-opacity="0"/><stop offset="1" stop-opacity="${n(bg.vignette)}"/></radialGradient>
<linearGradient id="sc-frost" x2=".6" y2="1"><stop stop-color="#def8fc" stop-opacity=".7"/><stop offset=".48" stop-color="#a6bcc6" stop-opacity=".17"/><stop offset="1" stop-color="#d9eaef" stop-opacity=".5"/></linearGradient>
<linearGradient id="sc-metal" x2=".3" y2="1"><stop stop-color="#55616e"/><stop offset=".24" stop-color="#2a2e37"/><stop offset="1" stop-color="#13171d"/></linearGradient>
<linearGradient id="sc-arc" x2="1" y2=".5"><stop stop-color="#536479"/><stop offset=".65" stop-color="#47485d"/><stop offset="1" stop-color="#725859"/></linearGradient>
<radialGradient id="sc-shadow"><stop stop-color="#000" stop-opacity=".8"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<clipPath id="screen">${rect(0, 0, w, h, radius, 'white')}</clipPath>
<mask id="sc-floor-fade-mask" maskUnits="userSpaceOnUse" x="0" y="${n(reflectionTop)}" width="${n(w)}" height="${n(floorY - reflectionTop)}" mask-type="alpha">
  ${rect(0, reflectionTop, w, floorY - reflectionTop, 0, 'url(#sc-floor-fade)')}
</mask>` + studioDefs(stageUnit, unit, accent);
  const media = new Map<string, string>();
  const imageRef = async (id: string) => {
    if (!media.has(id)) {
      const slide = doc.slides.find(item => item.id === id);
      if (!slide) return '';
      const ref = 'slide' + media.size;
      media.set(id, ref);
      defs += `<g id="${ref}">${await slideArt(slide, w, h, ref)}</g>`;
    }
    return `<use href="#${media.get(id)}"/>`;
  };
  const base = await imageRef(active.id);
  let wipes = '', hooks = '';
  for (const [i, item] of doc.overlayTrack.entries()) {
    if (item.kind !== 'wipe-compare') {
      hooks += overlayArt(item, i, samples, animate, width, height);
      continue;
    }
    const id = 'wipe' + i;
    const states = samples.map(f => f.state.overlays.find(o => o.item.id === item.id));
    animate(id, states.map(o => `opacity:${n(o?.opacity ?? 0)}`));
    animate(id + 'area', states.map(o => `transform:scaleX(${n(o?.wipeSplitRatio ?? 0)})`));
    animate(id + 'edge', states.map(o => {
      const split = o?.wipeSplitRatio ?? 0;
      return `opacity:${n(clamp01(Math.min(split, 1 - split) * 75))};transform:translateX(${n(w * split)}px)`;
    }));
    defs += `<clipPath id="${id}clip">${rect(0, 0, w, h, 0, 'white', `class="${id}area"`)}</clipPath>`;
    const after = await imageRef(item.secondarySlideId ?? doc.slides.find(slide => slide.id !== active.id)?.id ?? active.id);
    const laser = color(item.accentColor, accent);
    wipes += `<g class="${id}"><g clip-path="url(#${id}clip)">${after}</g><g class="${id}edge wipe-laser">` +
      rect(-18 * unit, 0, 36 * unit, h, 0, laser, 'opacity=".54" filter="url(#sc-wipe-bloom)"') +
      rect(-4 * unit, 0, 8 * unit, h, 0, laser, 'opacity=".76"') + rect(-.9 * unit, 0, 1.8 * unit, h, 0, '#f4fffe') + '</g>' +
      label(16 * unit, h - 16 * unit, item.title, 12 * unit, 'white', 650) +
      label(w - 16 * unit, h - 16 * unit, item.subtitle || '', 12 * unit, 'white', 650, 'text-anchor="end"') + '</g>';
  }
  if (options.responsiveColorScheme !== false) css.push('@media (prefers-color-scheme: light){.device-edge{stroke:#e4e8eb;stroke-opacity:.85}}@media (prefers-color-scheme: dark){.device-edge{stroke:#98a4b1;stroke-opacity:.65}}');
  let device = depth + chrome(doc, layout) + `<g id="sc-display" clip-path="url(#screen)">${base}${wipes}${livingMotionSvg(doc, w, h, unit)}` +
    rect(-w * .36, 0, w * .72, h, 0, 'url(#sc-fresnel)', 'class="sc-glass-sweep"') + '</g>' + glint;
  if (doc.deviceFrame === 'iphone-pro') device += dynamicIsland(w, unit);
  device += '<g class="sc-click-origin" fill="none" stroke="#e7fbff">' +
    '<circle class="ripple" r="29" stroke-width="1.5"/><circle class="sc-ripple-inner" r="25" stroke-width="2"/></g>' +
    '<g class="cursor" filter="url(#sc-cursor-shadow)">' +
    '<path class="pointer" d="M0 0 2 21l5-6 4 9 4-2-4-9 8 1z" fill="#fff" stroke="#17202c" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path class="hand" d="M0 10V1q2-4 4 0v8-3q2-3 4 0v3-2q2-3 4 0v3q2-3 4 0v6q0 7-7 7H6q-3 0-5-4l-5-8q-1-4 2-3z" fill="#fff" stroke="#17202c" stroke-width="1.4"/></g>';
  const grain = bg.noiseOpacity > 0 ? `<rect width="100%" height="100%" fill="url(#sc-grain)" opacity="${n(bg.noiseOpacity)}"/>` : '';
  if (grain) defs += '<pattern id="sc-grain" patternUnits="userSpaceOnUse" width="19" height="17"><path d="M1 2h1m5 1h1m5-2h1M3 8h1m7-2h1m5 3h1M1 13h1m5 1h1m4-2h1m4 4h1" fill="none" stroke="white"/></pattern>';
  const spill = `<g class="screen-spill-halo" filter="url(#sc-screen-spill)" opacity="${n(.32 + clamp01(bg.spotlightIntensity) * .38)}"><g class="camera">
    <ellipse cx="${n(w * .53)}" cy="${n(h * .51)}" rx="${n(w * .7)}" ry="${n(h * .64)}" fill="url(#sc-spill)"/>
  </g></g>`;
  const reflection = `<g class="floor-mirror" filter="url(#sc-mirror-blur)" opacity=".42"><g class="sc-floor-reflection"><g mask="url(#sc-floor-fade-mask)">
    <use href="#sc-display"/>${rect(0, h - 1.5 * unit, w, floorY - h + 1.5 * unit, 0, 'url(#sc-floor-contact)')}
  </g></g></g>`;
  const shadow = `<g class="camera"><ellipse cx="${n(w / 2)}" cy="${n(floorY + unit * 10)}" rx="${n(w * .62)}" ry="${n(h * .14)}" fill="url(#sc-shadow)" opacity="${n(doc.shadowIntensity)}"/></g>`;
  const mark = doc.watermark.enabled ? label(width - 20 * stageUnit, height - 18 * stageUnit, doc.watermark.text, 11 * stageUnit, '#fff', 600, 'text-anchor="end" opacity=".78"') : '';
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="sc-title"><title id="sc-title">${xml(doc.title)}</title><style>${css.join('\n')}</style><defs>${defs}</defs>
${cyclorama(width, height, doc.durationSec)}${grain}${spill}${shadow}${reflection}<g class="camera studio-device">${device}</g>${hooks}${mark}</svg>`;
  const blob = new Blob([svgText], { type: 'image/svg+xml' });
  return { svgText, blob, filename: filenameFor(doc, 'svg'), byteLength: blob.size, width, height };
}
