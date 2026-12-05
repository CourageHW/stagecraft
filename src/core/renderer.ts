import { isLightBackdrop, renderBackground, withAlpha } from './backgrounds';
import { createSurface, type PaintContext, type Surface } from './canvas';
import { drawChassis, drawDeviceMesh, drawRimGlint, getDeviceTexture, outline, polygon, sampleScreenTone } from './device';
import { evaluateSceneAtTime } from './evaluator';
import { isVideoSource, renderLivingMotionFx, syncVideoSlideTime } from './livingMotion';
import { frostedBadge, renderOverlay } from './overlays';
import { getProceduralSlideCanvas } from './proceduralScreens';
import { createDeviceProjection, type DeviceProjection } from './projection3d';
import {
  ASPECT_DIMENSIONS, type AspectRatioPreset, type EvaluatedOverlayState, type EvaluatedSceneState,
  type ExportResolutionScale, type Point2D, type RenderFrameOptions, type SceneDocument,
  type SlideMedia, type StageHitMap,
} from './types';

export function computeExportDimensions(aspectRatio: AspectRatioPreset, resolution: ExportResolutionScale) {
  const base = ASPECT_DIMENSIONS[aspectRatio];
  const scale = resolution === '4k' ? 2 : resolution === '720p' ? 2 / 3 : 1;
  return { width: 2 * Math.round(base.width * scale / 2), height: 2 * Math.round(base.height * scale / 2) };
}

type Camera = EvaluatedSceneState['camera'];

function bounds(points: Point2D[]) {
  const xs = points.map(v => v.x), ys = points.map(v => v.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, spanX: maxX - minX, spanY: maxY - minY };
}

/** Bottom edge of the chassis in canvas space, with the outward (downward) unit normal. */
function bottomEdge(p: DeviceProjection) {
  const { width: w, height: h, thickness: t } = p.layout;
  const a = p.projectDevice(0, h, -t / 2), b = p.projectDevice(w, h, -t / 2);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
  let nx = -dy, ny = dx;
  if (ny < 0) { nx = -nx; ny = -ny; }
  return { a, b, len, dx, dy, nx, ny };
}

function ellipse(c: PaintContext, x: number, y: number, rx: number, ry: number, angle: number, stops: [number, string][], alpha: number) {
  if (alpha <= 0 || rx <= 0 || ry <= 0) return;
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [t, color] of stops) g.addColorStop(t, color);
  c.globalAlpha *= alpha; c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
}

/** Coloured bounce light from the glowing display onto the cyclorama behind and below the device. */
function spill(c: PaintContext, p: DeviceProjection, rgb: [number, number, number], height: number, strength: number, light: boolean) {
  const box = bounds(p.screenQuad), color = 'rgb(' + rgb.map(Math.round).join(',') + ')';
  const fade = withAlpha(color, 0);
  c.save();
  c.globalCompositeOperation = light ? 'multiply' : 'screen';
  if (light) strength *= .35;
  ellipse(c, box.cx, box.cy + box.spanY * .06, box.spanX * .78, box.spanY * .78, 0, [[0, color], [.45, withAlpha(color, .45)], [1, fade]], .2 * strength);
  ellipse(c, box.cx, box.maxY + height * .045, box.spanX * .62, height * .085, 0, [[0, color], [.5, withAlpha(color, .35)], [1, fade]], .32 * strength);
  c.restore();
}

/** Ambient lift + tilt-reactive softbox cast shadow (tiers 1 and 2; contact AO is drawn later). */
function castShadows(c: PaintContext, p: DeviceProjection, camera: Camera, width: number, height: number, intensity: number) {
  if (intensity <= 0) return;
  const box = bounds(p.screenQuad), edge = bottomEdge(p);
  const ry = camera.rotateYDeg / 35, rx = camera.rotateXDeg / 35;
  const black: [number, string][] = [[0, 'rgba(0,0,0,.7)'], [.5, 'rgba(0,0,0,.26)'], [1, 'rgba(0,0,0,0)']];
  // Ambient lift: the broad, soft darkening a large object casts on a lit floor.
  ellipse(c, box.cx, box.maxY + height * .05, Math.max(1, box.spanX * .66), Math.max(1, height * .1), 0, black, .55 * intensity);
  // Softbox cast shadow, displaced away from the upper-left key light and swung by the tilt.
  const shift = height * (.02 - ry * .035);
  ellipse(c, (edge.a.x + edge.b.x) / 2 + shift, (edge.a.y + edge.b.y) / 2 + height * (.04 + rx * .02),
    Math.max(1, edge.len * .54), Math.max(1, height * (.045 + Math.abs(rx) * .02)), Math.atan2(edge.dy, edge.dx), black, .6 * intensity);
  // Shape-accurate soft shadow of the chassis, blurred cheaply at 1/8 resolution and upscaled.
  const k = 1 / 8, sw = Math.max(1, Math.ceil(width * k)), sh = Math.max(1, Math.ceil(height * k));
  const r = scratch('shadow', sw, sh);
  if (!r) return;
  const blur = Math.min(width, height) * (.03 + .015 * (Math.abs(rx) + Math.abs(ry))) * k;
  r.ctx.setTransform(k, 0, 0, k, height * (.014 - ry * .03) * k, height * (.028 + rx * .018) * k);
  r.ctx.filter = 'blur(' + blur.toFixed(2) + 'px)';
  r.ctx.fillStyle = '#000'; polygon(r.ctx, outline(p, -p.layout.thickness)); r.ctx.fill();
  r.ctx.filter = 'none';
  c.save(); c.globalAlpha *= .72 * intensity; c.imageSmoothingEnabled = true;
  c.drawImage(r.surface, 0, 0, width, height); c.restore();
}

const scratchSurfaces = new Map<string, Surface>();
/** Reusable, cleared low-resolution offscreen surface. */
function scratch(name: string, w: number, h: number) {
  let surface = scratchSurfaces.get(name);
  if (!surface) { surface = createSurface(w, h); scratchSurfaces.set(name, surface); }
  if (surface.width !== w) surface.width = w;
  if (surface.height !== h) surface.height = h;
  const ctx = surface.getContext('2d') as PaintContext | null;
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none';
  ctx.clearRect(0, 0, w, h);
  return { surface, ctx };
}

/** Tier 3: tight ambient-occlusion contact shadow hugging the lower edge. */
function contactShadow(c: PaintContext, p: DeviceProjection, height: number, intensity: number) {
  if (intensity <= 0) return;
  const e = bottomEdge(p);
  ellipse(c, (e.a.x + e.b.x) / 2 + e.nx * height * .012, (e.a.y + e.b.y) / 2 + e.ny * height * .012,
    e.len * .5, height * .011, Math.atan2(e.dy, e.dx), [[0, 'rgba(0,0,0,.85)'], [.6, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']], .75 * intensity);
}

/** Polished studio floor: a mirrored, blurred and gradient-masked copy of the display's lower edge. */
function floorReflection(c: PaintContext, p: DeviceProjection, texture: Surface, width: number, height: number, strength: number) {
  if (strength <= 0) return;
  const s = .25, mw = Math.max(1, Math.ceil(width * s)), mh = Math.max(1, Math.ceil(height * s));
  const scratchSurface = scratch('mirror', mw, mh);
  if (!scratchSurface) return;
  const { surface, ctx: r } = scratchSurface;
  const e = bottomEdge(p), front = p.projectDevice(0, p.layout.height, 0);
  const gap = height * .014;
  // Mirror line runs parallel to the bottom edge, one gap below it.
  const ox = front.x + e.nx * gap, oy = front.y + e.ny * gap;
  const a = e.dx * e.dx - e.dy * e.dy, b = 2 * e.dx * e.dy, d = -a;
  const tx = ox - (a * ox + b * oy), ty = oy - (b * ox + d * oy);
  const fadeLen = Math.max(1, bounds(p.screenQuad).spanY * .3);
  // Only the band that survives the fade needs rasterising.
  r.save();
  r.setTransform(s, 0, 0, s, 0, 0);
  const far = { x: e.nx * fadeLen, y: e.ny * fadeLen }, ext = e.len;
  polygon(r, [
    { x: ox - e.dx * ext, y: oy - e.dy * ext }, { x: ox + e.dx * ext * 2, y: oy + e.dy * ext * 2 },
    { x: ox + e.dx * ext * 2 + far.x, y: oy + e.dy * ext * 2 + far.y }, { x: ox - e.dx * ext + far.x, y: oy - e.dy * ext + far.y },
  ]);
  r.clip();
  r.setTransform(a * s, b * s, b * s, d * s, tx * s, ty * s);
  polygon(r, outline(p)); r.clip();
  r.filter = 'blur(' + Math.max(.4, height * s * .0022).toFixed(2) + 'px)';
  drawDeviceMesh(r, texture, p, 4);
  r.filter = 'none';
  r.restore();
  r.setTransform(s, 0, 0, s, 0, 0);
  const mask = r.createLinearGradient(ox, oy, ox + far.x, oy + far.y);
  mask.addColorStop(0, 'rgba(0,0,0,.85)'); mask.addColorStop(.28, 'rgba(0,0,0,.36)'); mask.addColorStop(1, 'rgba(0,0,0,0)');
  r.globalCompositeOperation = 'destination-in'; r.fillStyle = mask; r.fillRect(0, 0, width, height);
  r.globalCompositeOperation = 'source-over';
  c.save();
  c.globalAlpha *= strength; c.imageSmoothingEnabled = true;
  c.drawImage(surface, 0, 0, width, height);
  c.restore();
}

/** Cover-glass optics: multi-band fresnel reflection that sweeps with the camera, plus softbox lip. */
function material(c: PaintContext, p: DeviceProjection, doc: SceneDocument, camera: Camera) {
  if (doc.glassReflection <= 0) return;
  const corners = p.screenQuad, { x: left, y: top } = corners[0], { x: right, y: bottom } = corners[2];
  const facing = Math.max(0, Math.min(1, p.rotateVector(0, 0, 1).z));
  const fresnel = 1 + Math.min(.8, (1 - facing) * 7);
  const k = doc.glassReflection * fresnel;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const center = Math.max(.14, Math.min(.82, .34 + camera.rotateYDeg / 70 - camera.rotateXDeg / 110 + (camera.focusX - .5) * .12));
  const light = c.createLinearGradient(left, top, right, bottom * .75 + top * .25);
  const stops: [number, number][] = [
    [0, .12], [center - .2, 0], [center - .05, .1], [center - .012, .3], [center, .36], [center + .02, .14],
    [center + .07, 0], [center + .13, .0], [center + .145, .12], [center + .16, 0], [1, .07],
  ];
  for (const [t, a] of stops) light.addColorStop(clamp(t), 'rgba(238,246,255,' + (a * k).toFixed(4) + ')');
  c.save(); c.fillStyle = light; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  // Overhead softbox caught along the top lip of the glass.
  const lip = c.createLinearGradient(left, top, corners[3].x, corners[3].y);
  lip.addColorStop(0, 'rgba(255,255,255,' + (.18 * k).toFixed(4) + ')'); lip.addColorStop(.16, 'rgba(255,255,255,0)');
  lip.addColorStop(.85, 'rgba(120,190,255,0)'); lip.addColorStop(1, 'rgba(120,190,255,' + (.1 * k).toFixed(4) + ')');
  c.fillStyle = lip; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.restore();
}

function compare(c: PaintContext, p: DeviceProjection, overlay: EvaluatedOverlayState, texture: Surface, steps: number) {
  const t = overlay.wipeSplitRatio, point = p.normalizedScreenToCanvas;
  if (t <= 0) return;
  c.save(); c.globalAlpha *= overlay.opacity;
  polygon(c, [point(0, 0), point(t, 0), point(t, 1), point(0, 1)]); c.clip();
  drawDeviceMesh(c, texture, p, steps); c.restore();
}

const smooth = (v: number, a: number, b: number) => { const x = Math.max(0, Math.min(1, (v - a) / (b - a))); return x * x * (3 - 2 * x); };

/** Radiant optical laser divider: wide bloom, crisp core, travelling specular sparks and a glass handle. */
function wipeBeam(c: PaintContext, p: DeviceProjection, overlay: EvaluatedOverlayState, unit: number, timeSec: number, zoom: number) {
  const t = overlay.wipeSplitRatio, point = p.normalizedScreenToCanvas;
  if (t <= 0 || overlay.opacity <= 0) return;
  const accent = overlay.item.accentColor ?? '#acffe3';
  const u = unit * Math.max(.8, Math.min(1.8, Math.sqrt(zoom)));
  c.save(); c.globalAlpha *= overlay.opacity;
  frostedBadge(c, point(.03, .045).x, point(.03, .045).y, overlay.item.title, u, accent, 'left', smooth(t, .05, .2));
  const right = point(.97, .045);
  frostedBadge(c, right.x, right.y, overlay.item.subtitle ?? 'Before', u, '#c7ced6', 'right', smooth(1 - t, .05, .2));
  if (t >= 1) { c.restore(); return; }
  const a = point(t, 0), b = point(t, 1);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, dx = (b.x - a.x) / len, dy = (b.y - a.y) / len;
  const w = Math.max(1, len * .0045);
  c.lineCap = 'round';
  c.globalCompositeOperation = 'screen';
  // Bloom built from stacked translucent strokes (a gaussian-like falloff without costly shadow blur).
  for (const [lw, alpha] of [[w * 11, .035], [w * 7, .05], [w * 4.4, .09], [w * 2.6, .2], [w * 1.5, .45]] as const) {
    c.strokeStyle = withAlpha(accent, alpha); c.lineWidth = lw;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }
  c.strokeStyle = '#f7fff9'; c.lineWidth = w * .6;
  c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  // Specular sparks travelling along the split with anamorphic streaks.
  for (let i = 0; i < 6; i++) {
    const s = (i * .618034 + timeSec * .23 + t * .7) % 1;
    const flicker = .55 + .45 * Math.sin(timeSec * 7.3 + i * 2.1);
    const x = a.x + (b.x - a.x) * s, y = a.y + (b.y - a.y) * s;
    const r = w * (2.6 + 1.8 * flicker);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,' + (.95 * flicker).toFixed(3) + ')'); g.addColorStop(.35, withAlpha(accent, .55 * flicker)); g.addColorStop(1, withAlpha(accent, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    const sl = w * 11 * flicker, sx = -dy * sl, sy = dx * sl;
    const streak = c.createLinearGradient(x - sx, y - sy, x + sx, y + sy);
    streak.addColorStop(0, withAlpha(accent, 0)); streak.addColorStop(.5, 'rgba(255,255,255,' + (.6 * flicker).toFixed(3) + ')'); streak.addColorStop(1, withAlpha(accent, 0));
    c.strokeStyle = streak; c.lineWidth = Math.max(.6, w * .35);
    c.beginPath(); c.moveTo(x - sx, y - sy); c.lineTo(x + sx, y + sy); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
  // Frosted glass grab handle at the midpoint.
  const m = point(t, .5), hr = 13 * u;
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 12 * u; c.shadowOffsetY = 4 * u;
  c.fillStyle = 'rgba(18,22,28,.62)'; c.beginPath(); c.arc(m.x, m.y, hr, 0, Math.PI * 2); c.fill();
  c.shadowColor = withAlpha(accent, .8); c.shadowBlur = 10 * u; c.shadowOffsetY = 0;
  const rim = c.createLinearGradient(m.x, m.y - hr, m.x, m.y + hr);
  rim.addColorStop(0, 'rgba(255,255,255,.8)'); rim.addColorStop(1, withAlpha(accent, .6));
  c.strokeStyle = rim; c.lineWidth = Math.max(1, 1.3 * u); c.stroke();
  c.shadowBlur = 0; c.shadowColor = 'transparent';
  c.strokeStyle = '#f5fbff'; c.lineWidth = Math.max(1, 1.6 * u); c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(m.x - 3 * u, m.y - 4.5 * u); c.lineTo(m.x - 7 * u, m.y); c.lineTo(m.x - 3 * u, m.y + 4.5 * u);
  c.moveTo(m.x + 3 * u, m.y - 4.5 * u); c.lineTo(m.x + 7 * u, m.y); c.lineTo(m.x + 3 * u, m.y + 4.5 * u);
  c.stroke();
  c.restore();
}

function cursor(c: PaintContext, p: DeviceProjection, doc: SceneDocument, state: EvaluatedSceneState, unit: number) {
  const { cursor: cur } = state;
  if (!cur.visible) return;
  const pointer = p.normalizedScreenToCanvas(cur.x, cur.y);
  c.save();
  if (cur.clickRippleProgress !== null) {
    const clicked = doc.cursorTrack.reduce<typeof doc.cursorTrack[number] | undefined>((last, k) =>
      k.clicked && k.timeSec <= state.timeSec && (!last || last.timeSec <= k.timeSec) ? k : last, undefined);
    const origin = clicked ? p.normalizedScreenToCanvas(clicked.x, clicked.y) : pointer;
    const t = cur.clickRippleProgress;
    // Soft glow pulse.
    const pulse = (1 - t) * (1 - t);
    const gr = (10 + 26 * Math.sqrt(t)) * unit;
    const glow = c.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, gr);
    glow.addColorStop(0, 'rgba(225,244,255,' + (.42 * pulse).toFixed(3) + ')');
    glow.addColorStop(.5, 'rgba(150,210,255,' + (.18 * pulse).toFixed(3) + ')');
    glow.addColorStop(1, 'rgba(150,210,255,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(origin.x, origin.y, gr, 0, Math.PI * 2); c.fill();
    // Luminous dual rings.
    for (const [delay, reach, weight] of [[0, 30, 2.6], [.17, 20, 1.8]] as const) {
      if (t < delay) continue;
      const v = (t - delay) / (1 - delay), ease = 1 - (1 - v) ** 3;
      c.beginPath(); c.arc(origin.x, origin.y, (5 + reach * ease) * unit, 0, 2 * Math.PI);
      c.shadowColor = 'rgba(160,220,255,' + ((1 - v) * .9).toFixed(3) + ')'; c.shadowBlur = 8 * unit;
      c.strokeStyle = 'rgba(240,250,255,' + ((1 - v) * .95).toFixed(3) + ')'; c.lineWidth = Math.max(.7, (weight - v * 1.4) * unit); c.stroke();
    }
    c.shadowBlur = 0; c.shadowColor = 'transparent';
  }
  // Velocity banking: lean into horizontal motion, pivoting on the hotspot.
  const bank = Math.max(-.26, Math.min(.26, cur.velocityX * .32 + cur.velocityY * .05));
  const elevation = Math.max(.35, Math.min(1, (cur.pressedScale - .7) / .3));
  c.translate(pointer.x, pointer.y); c.rotate(bank); c.scale(unit * cur.pressedScale, unit * cur.pressedScale);
  const d = cur.style === 'hand'
    ? 'M0 11 V1 Q1 -2 3 1 L3 9 V7 Q4 4 6 7 V9 Q7 5 9 8 V10 Q11 7 12 10 L12 16 Q12 20 9 23 H2 L-6 15 Q-7 12 -4 12 L0 15Z'
    : 'M0 0 L1 23 L7 17 L12 26 L16 24 L11 15 L20 15Z';
  const path = new Path2D(d);
  // Two-tier elevation shadow: wide soft lift + tight contact.
  c.fillStyle = '#fafbfd';
  c.shadowColor = 'rgba(0,0,0,' + (.32 * elevation + .1).toFixed(3) + ')'; c.shadowBlur = unit * 7 * elevation;
  c.shadowOffsetX = unit * 1.6 * elevation; c.shadowOffsetY = unit * 4.5 * elevation; c.fill(path);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = unit * 1.2; c.shadowOffsetX = 0; c.shadowOffsetY = unit * .6; c.fill(path);
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  const body = c.createLinearGradient(0, 0, 0, 26);
  body.addColorStop(0, '#ffffff'); body.addColorStop(1, '#e6eaf0');
  c.fillStyle = body; c.fill(path);
  c.strokeStyle = '#141a22'; c.lineWidth = 1.3; c.lineJoin = 'round'; c.stroke(path); c.restore();
}

function reticle(c: PaintContext, pos: Point2D, unit: number) {
  c.save(); c.translate(pos.x, pos.y); c.scale(unit, unit);
  c.strokeStyle = '#ffad65'; c.lineWidth = 1.5; c.shadowColor = '#202329'; c.shadowBlur = 3;
  c.beginPath(); c.arc(0, 0, 9, 0, Math.PI * 2); c.stroke(); c.beginPath();
  for (let i = 0; i < 4; i++) { c.moveTo(5, 0); c.lineTo(16, 0); c.rotate(Math.PI / 2); }
  c.stroke(); c.restore();
}

export function renderSceneFrame(c: PaintContext, doc: SceneDocument, timeSec: number, options: RenderFrameOptions): StageHitMap {
  const { width, height } = options;
  const state = evaluateSceneAtTime(doc, timeSec);
  const p = createDeviceProjection(doc, state.camera, width, height);
  const slide = doc.slides.find(s => s.id === doc.activeSlideId) ?? doc.slides[0];
  function textureFor(s?: SlideMedia) {
    let source = s && options.imageCache?.get(s.id);
    const fallbackSource = s ? options.imageCache?.get(`${s.id}::poster`) : undefined;
    if (s && isVideoSource(source) && options.quality !== 'export') {
      void syncVideoSlideTime(source, s, state.timeSec, false);
    }
    if (!source && s?.kind === 'procedural') source = getProceduralSlideCanvas(s.proceduralTheme ?? 'saas-analytics', s.naturalWidth, s.naturalHeight);
    return getDeviceTexture(doc, s, source, p.layout, fallbackSource);
  }
  const texture = textureFor(slide);
  const unit = Math.max(.35, Math.min(width, height) / 650);
  const tilt = Math.abs(state.camera.rotateXDeg) + Math.abs(state.camera.rotateYDeg);
  const steps = tilt < .001 ? 1 : options.quality === 'export' ? 12 : 8;
  const lightBackdrop = isLightBackdrop(doc.background);
  c.save();
  try {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
    renderBackground(c, width, height, doc.background, { timeSec: state.timeSec, camera: state.camera });
    if (doc.shadowIntensity > 0 || doc.glassReflection > 0) {
      const tone = sampleScreenTone(texture, p.layout);
      if (tone) spill(c, p, tone, height, .55 + .45 * doc.glassReflection, lightBackdrop);
    }
    castShadows(c, p, state.camera, width, height, doc.shadowIntensity * (lightBackdrop ? .6 : 1));
    if (doc.shadowIntensity > 0) {
      floorReflection(c, p, texture, width, height,
        Math.min(.45, .2 + .5 * doc.glassReflection) * Math.min(1, doc.shadowIntensity * 1.4) * (lightBackdrop ? .5 : 1));
    }
    contactShadow(c, p, height, doc.shadowIntensity * (lightBackdrop ? .6 : 1));
    if (doc.motionBlur > 0 && state.camera.velocityMagnitude > .03) {
      const past = evaluateSceneAtTime(doc, state.timeSec - doc.motionBlur / 48);
      const trail = createDeviceProjection(doc, past.camera, width, height);
      c.save(); polygon(c, outline(trail)); c.clip();
      c.globalAlpha = Math.min(.16, state.camera.velocityMagnitude * .1) * doc.motionBlur;
      drawDeviceMesh(c, texture, trail, 4); c.restore();
    }
    const profile = outline(p);
    if (p.layout.thickness) drawChassis(c, p, doc.deviceFrame, unit);
    c.save(); polygon(c, profile); c.clip(); drawDeviceMesh(c, texture, p, steps);
    const wipes: EvaluatedOverlayState[] = [];
    for (const o of state.overlays) {
      if (o.item.kind !== 'wipe-compare') continue;
      const second = doc.slides.find(s => s.id === o.item.secondarySlideId);
      if (second) { compare(c, p, o, textureFor(second), steps); wipes.push(o); }
    }
    renderLivingMotionFx(c, p, doc.livingMotion, state.timeSec, unit);
    material(c, p, doc, state.camera);
    for (const o of wipes) wipeBeam(c, p, o, unit, state.timeSec, state.camera.zoom);
    c.restore();
    if (doc.deviceFrame !== 'none') drawRimGlint(c, p, doc.deviceFrame, unit);
    cursor(c, p, doc, state, unit);
    for (const o of state.overlays) renderOverlay(c, o, width, height);
    if (doc.watermark.enabled && doc.watermark.text) {
      c.font = '550 ' + Math.round(12 * unit) + 'px Inter, Arial, sans-serif'; c.textAlign = 'right';
      c.shadowColor = '#111'; c.shadowBlur = unit * 5; c.fillStyle = 'rgba(255,255,255,.8)';
      c.fillText(doc.watermark.text, width - 16 * unit, height - 15 * unit);
    }
    if (options.showTargetReticle) reticle(c, p.normalizedScreenToCanvas(options.showTargetReticle.x, options.showTargetReticle.y), unit);
  } finally { c.restore(); }
  return p;
}
