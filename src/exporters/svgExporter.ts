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
    if (frame.clicked) [0.016, 0.08, 0.24, 0.4, 0.55].forEach(dt => add(frame.timeSec + dt));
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
  return `transform:matrix(${[a, b, c, d, tx, ty].map(n).join(',')})`;
}

function chrome(doc: SceneDocument, layout: Projection['layout']) {
  const { screenW: w, screenH: h, screenX: border, screenY: top, radius, unit } = layout;
  if (!border) return '';
  const arc = doc.deviceFrame === 'arc-browser';
  const browser = arc || doc.deviceFrame === 'macos-dark';
  let result = rect(-border, -top, w + 2 * border, h + top + border, radius, arc ? 'url(#sc-arc)' : doc.deviceFrame === 'floating-glass' ? 'url(#sc-frost)' : 'url(#sc-metal)',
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
  let art = rect(0, 0, w, h, pill ? 24 : 14, 'url(#sc-panel)', 'stroke="#778190" stroke-opacity=".58"');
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
  return `<g transform="translate(${n(width * item.position.x)} ${n(height * item.position.y)})"><g class="${id}"><svg x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}">${art}</svg></g></g>`;
}

export async function exportSceneAnimatedSvg(doc: SceneDocument, options: SvgExportOptions = {}): Promise<SvgExportResult> {
  const aspect = ASPECT_DIMENSIONS[doc.aspectRatio];
  const width = Math.round(options.width ?? (options.height ? options.height * aspect.width / aspect.height : aspect.width));
  const height = Math.round(options.height ?? width * aspect.height / aspect.width);
  const steps = Math.max(2, Math.min(600, Math.round(options.keyframeSteps ?? 32)));
  if (![width, height, steps, doc.durationSec].every(v => Number.isFinite(v) && v > 0)) throw new Error('Invalid SVG dimensions, sample count, or duration.');
  const active = doc.slides.find(s => s.id === doc.activeSlideId) ?? doc.slides[0];
  if (!active) throw new Error('A slide is required for SVG export.');
  const samples = sampleTimeline(doc, steps);
  const projections = samples.map(({ state }) => createDeviceProjection(doc, state.camera, width, height));
  const { layout } = projections[0];
  const { screenW: w, screenH: h, screenRadius: radius, unit } = layout;
  const css: string[] = ['text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}'];
  const animate: Animate = (name, values, timing = 'linear') => {
    // Drop the interior of constant runs while preserving the time where interpolation starts.
    const frames = values.map((v, i) => i > 0 && i < values.length - 1 && values[i - 1] === v && values[i + 1] === v
      ? '' : `${n(samples[i].percent)}%{${v}}`).join('');
    css.push(`.${name}{${values[0]};animation:${name} ${n(doc.durationSec)}s ${timing} infinite}@keyframes ${name}{${frames}}`);
  };
  animate('camera', projections.map((p, i) => cameraMatrix(p, samples[i].state.camera)));
  animate('cursor', samples.map(({ state: { cursor: c } }) => `opacity:${+c.visible};transform:translate(${n(c.x * w)}px,${n(c.y * h)}px) scale(${n(c.pressedScale * unit)})`));
  animate('pointer', samples.map(f => `opacity:${+(f.state.cursor.style === 'pointer')}`), 'steps(1,end)');
  animate('hand', samples.map(f => `opacity:${+(f.state.cursor.style === 'hand')}`), 'steps(1,end)');
  animate('ripple', samples.map(({ state: { cursor: c } }) => `opacity:${c.clickRippleProgress == null ? 0 : n(1 - c.clickRippleProgress)};transform:scale(${n(.12 + (c.clickRippleProgress ?? 0))})`));
  const bg = doc.background;
  const accent = color(bg.accentColor, '#62b7cf');
  const primary = color(bg.primaryColor, '#0c1018'), secondary = color(bg.secondaryColor, '#243347');
  const duration = n(doc.durationSec);
  let defs = `<linearGradient id="sc-bg" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="${primary}"/><stop offset="1" stop-color="${secondary}"/></linearGradient>
<radialGradient id="sc-aurora" cx=".25" cy=".28" r=".85"><stop stop-color="${accent}" stop-opacity="${n(bg.spotlightIntensity * .75)}"/><stop offset=".72" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<radialGradient id="sc-vignette" r=".72"><stop offset=".42" stop-opacity="0"/><stop offset="1" stop-opacity="${n(bg.vignette)}"/></radialGradient>
<linearGradient id="sc-card" x2=".85" y2="1"><stop stop-color="#b4f6c6"/><stop offset="1" stop-color="#58ac99"/></linearGradient>
<linearGradient id="sc-frost" x2=".6" y2="1"><stop stop-color="#def8fc" stop-opacity=".7"/><stop offset=".48" stop-color="#a6bcc6" stop-opacity=".17"/><stop offset="1" stop-color="#d9eaef" stop-opacity=".5"/></linearGradient>
<linearGradient id="sc-metal" x2=".3" y2="1"><stop stop-color="#55616e"/><stop offset=".24" stop-color="#2a2e37"/><stop offset="1" stop-color="#13171d"/></linearGradient>
<linearGradient id="sc-arc" x2="1" y2=".5"><stop stop-color="#536479"/><stop offset=".65" stop-color="#47485d"/><stop offset="1" stop-color="#725859"/></linearGradient>
<linearGradient id="sc-panel" x2=".6" y2="1"><stop stop-color="#323d49"/><stop offset="1" stop-color="#181d25"/></linearGradient>
<linearGradient id="sc-glass" x1="0" y1="0" x2="1" y2=".85"><stop stop-color="white" stop-opacity=".28"/><stop offset=".49" stop-color="white" stop-opacity="0"/><stop offset=".51" stop-color="white" stop-opacity=".12"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
<radialGradient id="sc-shadow"><stop stop-color="#000" stop-opacity=".8"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<clipPath id="screen">${rect(0, 0, w, h, radius, 'white')}</clipPath>`;
  const media = new Map<string, string>();
  const imageRef = async (id: string) => {
    if (!media.has(id)) {
      const slide = doc.slides.find(item => item.id === id);
      if (!slide) return '';
      const ref = 'slide' + media.size;
      media.set(id, ref);
      defs += `<g id="${ref}">${await slideArt(slide, w, h)}</g>`;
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
    animate(id + 'edge', states.map(o => `transform:translateX(${n(w * (o?.wipeSplitRatio ?? 0))}px)`));
    defs += `<clipPath id="${id}clip">${rect(0, 0, w, h, 0, 'white', `class="${id}area"`)}</clipPath>`;
    const after = await imageRef(item.secondarySlideId ?? doc.slides.find(slide => slide.id !== active.id)?.id ?? active.id);
    wipes += `<g class="${id}"><g clip-path="url(#${id}clip)">${after}</g><g class="${id}edge">` +
      rect(-4 * unit, 0, 8 * unit, h, 0, accent, 'opacity=".3"') + rect(-unit, 0, 2 * unit, h, 0, '#f4fffe') + '</g>' +
      label(16 * unit, h - 16 * unit, item.title, 12 * unit, 'white', 650) +
      label(w - 16 * unit, h - 16 * unit, item.subtitle || '', 12 * unit, 'white', 650, 'text-anchor="end"') + '</g>';
  }
  if (options.responsiveColorScheme !== false) css.push('@media (prefers-color-scheme: light){.device-edge{stroke:#e4e8eb;stroke-opacity:.85}}@media (prefers-color-scheme: dark){.device-edge{stroke:#98a4b1;stroke-opacity:.65}}');
  let device = chrome(doc, layout) + `<g clip-path="url(#screen)">${base}${wipes}` +
    rect(0, 0, w, h, 0, 'url(#sc-glass)', `opacity="${n(doc.glassReflection)}"`) + '</g>';
  if (doc.deviceFrame === 'iphone-pro') device += rect(w / 2 - 47 * unit, unit * 9, 94 * unit, unit * 24, unit * 12, '#06080b');
  device += '<g class="cursor"><circle class="ripple" r="25" fill="none" stroke="white" stroke-width="2"/>' +
    '<path class="pointer" d="M0 0 2 21l5-6 4 9 4-2-4-9 8 1z" fill="#fff" stroke="#17202c" stroke-width="1.4" stroke-linejoin="round"/>' +
    '<path class="hand" d="M0 10V1q2-4 4 0v8-3q2-3 4 0v3-2q2-3 4 0v3q2-3 4 0v6q0 7-7 7H6q-3 0-5-4l-5-8q-1-4 2-3z" fill="#fff" stroke="#17202c" stroke-width="1.4"/></g>';
  const grain = bg.noiseOpacity > 0 ? `<rect width="100%" height="100%" fill="url(#sc-grain)" opacity="${n(bg.noiseOpacity)}"/>` : '';
  if (grain) defs += '<pattern id="sc-grain" patternUnits="userSpaceOnUse" width="19" height="17"><path d="M1 2h1m5 1h1m5-2h1M3 8h1m7-2h1m5 3h1M1 13h1m5 1h1m4-2h1m4 4h1" fill="none" stroke="white"/></pattern>';
  const shadow = `<ellipse cx="${n(w / 2)}" cy="${n(h + layout.screenX + unit * 10)}" rx="${n(w * .62)}" ry="${n(h * .14)}" fill="url(#sc-shadow)" opacity="${n(doc.shadowIntensity)}"/>`;
  const stageUnit = Math.min(width, height) / 640;
  const mark = doc.watermark.enabled ? label(width - 20 * stageUnit, height - 18 * stageUnit, doc.watermark.text, 11 * stageUnit, '#fff', 600, 'text-anchor="end" opacity=".78"') : '';
  const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="sc-title"><title id="sc-title">${xml(doc.title)}</title><style>${css.join('\n')}</style><defs>${defs}</defs>
<rect width="100%" height="100%" fill="url(#sc-bg)"/><rect width="100%" height="100%" fill="url(#sc-aurora)"><animate attributeName="opacity" values="1;.68;1" dur="${duration}s" repeatCount="indefinite"/></rect>
<rect width="100%" height="100%" fill="url(#sc-vignette)"/>${grain}<g class="camera">${shadow}${device}</g>${hooks}${mark}</svg>`;
  const blob = new Blob([svgText], { type: 'image/svg+xml' });
  return { svgText, blob, filename: filenameFor(doc, 'svg'), byteLength: blob.size, width, height };
}
