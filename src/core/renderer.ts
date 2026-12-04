import { renderBackground } from './backgrounds';
import type { PaintContext, Surface } from './canvas';
import { drawDeviceMesh, getDeviceTexture, outline, polygon } from './device';
import { evaluateSceneAtTime } from './evaluator';
import { renderOverlay } from './overlays';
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

function floor(c: PaintContext, p: DeviceProjection, width: number, height: number, intensity: number) {
  if (intensity <= 0) return;
  const vertices = p.screenQuad;
  const xs = vertices.map(v => v.x), ys = vertices.map(v => v.y);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = Math.max(...ys);
  const span = Math.max(...xs) - Math.min(...xs);
  c.save(); c.translate(x, y + height * .032); c.scale(Math.max(1, span * .58), Math.max(1, height * .065));
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, 'rgba(0,0,0,.73)'); g.addColorStop(.5, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'transparent');
  c.globalAlpha = intensity; c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
  c.save();
  c.shadowColor = 'rgba(0,0,0,' + (.76 * intensity) + ')'; c.shadowBlur = Math.min(width, height) * .033;
  c.shadowOffsetY = height * .022; c.fillStyle = '#161619'; polygon(c, outline(p, -p.layout.thickness)); c.fill(); c.restore();
}

function material(c: PaintContext, p: DeviceProjection, doc: SceneDocument, camera: EvaluatedSceneState['camera']) {
  const corners = p.screenQuad, { x: left, y: top } = corners[0], { x: right, y: bottom } = corners[2];
  if (doc.glassReflection > 0) {
    const light = c.createLinearGradient(left, top, right, bottom * .75 + top * .25);
    const center = Math.max(.17, Math.min(.8, .34 + camera.rotateYDeg / 110 - camera.rotateXDeg / 160));
    light.addColorStop(0, 'rgba(255,255,255,.13)');
    light.addColorStop(center - .13, 'transparent'); light.addColorStop(center, 'rgba(238,247,255,.27)');
    light.addColorStop(center + .085, 'rgba(220,239,252,.09)'); light.addColorStop(center + .1, 'transparent');
    light.addColorStop(1, 'rgba(225,238,251,.06)');
    c.save(); c.globalAlpha *= doc.glassReflection; c.fillStyle = light;
    c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
  }
}

function compare(c: PaintContext, p: DeviceProjection, overlay: EvaluatedOverlayState, texture: Surface, steps: number) {
  const t = overlay.wipeSplitRatio, point = p.normalizedScreenToCanvas;
  if (t <= 0) return;
  c.save(); c.globalAlpha *= overlay.opacity;
  polygon(c, [point(0, 0), point(t, 0), point(t, 1), point(0, 1)]); c.clip();
  drawDeviceMesh(c, texture, p, steps); c.restore();
  if (t >= 1) return;
  const a = point(t, 0), b = point(t, 1);
  c.save(); c.globalAlpha *= overlay.opacity; c.strokeStyle = overlay.item.accentColor ?? '#acffe3';
  const width = Math.max(1, Math.hypot(b.x-a.x, b.y-a.y) * .0045);
  c.shadowBlur = width * 4; c.shadowColor = c.strokeStyle; c.lineWidth = width;
  c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  c.shadowBlur = 0; c.strokeStyle = '#f6fff7'; c.lineWidth = width * .4; c.stroke(); c.restore();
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
    for (const delay of [0, .19]) {
      if (t < delay) continue;
      const v = (t - delay) / (1 - delay);
      c.beginPath(); c.arc(origin.x, origin.y, (5 + 28 * (1 - (1-v)**2)) * unit, 0, 2*Math.PI);
      c.strokeStyle = 'rgba(237,249,255,' + ((1-v)*.93) + ')'; c.lineWidth = Math.max(.7, (2.4-v) * unit); c.stroke();
    }
  }
  c.translate(pointer.x, pointer.y); c.scale(unit * cur.pressedScale, unit * cur.pressedScale);
  c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = unit * 3; c.shadowOffsetY = 2 * unit;
  const d = cur.style === 'hand'
    ? 'M0 11 V1 Q1 -2 3 1 L3 9 V7 Q4 4 6 7 V9 Q7 5 9 8 V10 Q11 7 12 10 L12 16 Q12 20 9 23 H2 L-6 15 Q-7 12 -4 12 L0 15Z'
    : 'M0 0 L1 23 L7 17 L12 26 L16 24 L11 15 L20 15Z';
  const path = new Path2D(d);
  c.fillStyle = '#fafbfd'; c.fill(path); c.shadowBlur = 0; c.shadowOffsetY = 0;
  c.strokeStyle = '#182029'; c.lineWidth = 1.3; c.lineJoin = 'round'; c.stroke(path); c.restore();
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
    if (!source && s?.kind === 'procedural') source = getProceduralSlideCanvas(s.proceduralTheme ?? 'saas-analytics', s.naturalWidth, s.naturalHeight);
    return getDeviceTexture(doc, s, source, p.layout);
  }
  const texture = textureFor(slide);
  const unit = Math.max(.35, Math.min(width, height) / 650);
  const tilt = Math.abs(state.camera.rotateXDeg) + Math.abs(state.camera.rotateYDeg);
  const steps = tilt < .001 ? 1 : options.quality === 'export' ? 12 : 8;
  c.save();
  try {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
    renderBackground(c, width, height, doc.background);
    floor(c, p, width, height, doc.shadowIntensity);
    if (doc.motionBlur > 0 && state.camera.velocityMagnitude > .03) {
      const past = evaluateSceneAtTime(doc, state.timeSec - doc.motionBlur / 48);
      const trail = createDeviceProjection(doc, past.camera, width, height);
      c.save(); polygon(c, outline(trail)); c.clip();
      c.globalAlpha = Math.min(.16, state.camera.velocityMagnitude * .1) * doc.motionBlur;
      drawDeviceMesh(c, texture, trail, 4); c.restore();
    }
    const profile = outline(p);
    if (p.layout.thickness) {
      for (const [depth, color] of [[1, '#272729'], [.65, '#636365'], [.3, '#919191']] as const) {
        polygon(c, outline(p, -depth * p.layout.thickness)); c.fillStyle = color; c.fill();
      }
    }
    c.save(); polygon(c, profile); c.clip(); drawDeviceMesh(c, texture, p, steps);
    for (const o of state.overlays) {
      if (o.item.kind !== 'wipe-compare') continue;
      const second = doc.slides.find(s => s.id === o.item.secondarySlideId);
      if (second) compare(c, p, o, textureFor(second), steps);
    }
    material(c, p, doc, state.camera); c.restore();
    if (doc.deviceFrame !== 'none') {
      polygon(c, profile); c.strokeStyle = 'rgba(239,243,248,.4)'; c.lineWidth = Math.max(.65, unit * .72); c.stroke();
    }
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
