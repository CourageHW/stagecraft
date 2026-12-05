import { createSurface, RasterCache, type PaintContext, type Surface } from './canvas';
import { isVideoSource } from './livingMotion';
import type { DeviceLayout, DeviceProjection, Vec3 } from './projection3d';
import type { DeviceFrameStyle, SceneDocument, SlideMedia, Point2D } from './types';

const textures = new RasterCache<Surface>(18_000_000);
let liveVideoTexture: Surface | null = null;
let liveVideoValidKey = '';
const sources = new WeakMap<object, number>();
let serial = 0;

type RGB = [number, number, number];

function roundBox(c: PaintContext, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color;
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}

function linear(c: PaintContext, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [t, color] of stops) g.addColorStop(t, color);
  return g;
}

function radial(c: PaintContext, x: number, y: number, r: number, stops: [number, string][]) {
  const g = c.createRadialGradient(x, y, 0, x, y, Math.max(.001, r));
  for (const [t, color] of stops) g.addColorStop(t, color);
  return g;
}

function trafficLight(c: PaintContext, x: number, y: number, color: string, rim: string) {
  c.fillStyle = radial(c, x - 1.2, y - 1.6, 6.2, [[0, '#ffffff66'], [.32, color], [1, rim]]);
  c.beginPath(); c.arc(x, y, 4.6, 0, Math.PI * 2); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = .6; c.stroke();
}

function chrome(c: PaintContext, doc: SceneDocument, l: DeviceLayout) {
  const { width: w, screenY: top, unit: u } = l;
  if (doc.deviceFrame === 'iphone-pro') {
    // Dynamic Island: glossy sapphire pill with a camera lens ring and a crisp glint.
    const iw = 94 * u, ih = 26 * u, ix = w / 2 - iw / 2, iy = l.screenY + 10 * u;
    roundBox(c, ix, iy, iw, ih, ih / 2, linear(c, 0, iy, 0, iy + ih, [[0, '#121317'], [.45, '#050507'], [1, '#0b0c10']]));
    c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = .9 * u;
    c.beginPath(); c.roundRect(ix + .5 * u, iy + .5 * u, iw - u, ih - u, ih / 2); c.stroke();
    c.fillStyle = linear(c, ix, iy, ix, iy + ih * .5, [[0, 'rgba(255,255,255,.10)'], [1, 'rgba(255,255,255,0)']]);
    c.beginPath(); c.roundRect(ix + 8 * u, iy + 1.6 * u, iw - 16 * u, ih * .38, ih * .2); c.fill();
    const lx = w / 2 + 31 * u, ly = iy + ih / 2;
    c.fillStyle = radial(c, lx, ly, 6.6 * u, [[0, '#1d2a4a'], [.5, '#0c1222'], [.78, '#2a2f3a'], [.9, '#5b6270'], [1, '#0a0b0e']]);
    c.beginPath(); c.arc(lx, ly, 6 * u, 0, Math.PI * 2); c.fill();
    c.fillStyle = radial(c, lx, ly, 3 * u, [[0, '#2a3f78'], [.6, '#101a33'], [1, '#05070d']]);
    c.beginPath(); c.arc(lx, ly, 3 * u, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(190,215,255,.75)';
    c.beginPath(); c.arc(lx - 1.3 * u, ly - 1.4 * u, .9 * u, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(140,120,255,.35)';
    c.beginPath(); c.arc(lx + 1.1 * u, ly + 1.2 * u, .55 * u, 0, Math.PI * 2); c.fill();
    // Home indicator.
    const hw = l.screenW * .34, hh = 4.6 * u, hy = l.screenY + l.screenH - 8.5 * u - hh;
    c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.roundRect(w / 2 - hw / 2 - .6 * u, hy - .6 * u, hw + 1.2 * u, hh + 1.2 * u, hh); c.fill();
    c.fillStyle = 'rgba(248,249,252,.86)'; c.beginPath(); c.roundRect(w / 2 - hw / 2, hy, hw, hh, hh / 2); c.fill();
    return;
  }
  if (doc.deviceFrame !== 'macos-dark' && doc.deviceFrame !== 'arc-browser') return;
  const arc = doc.deviceFrame === 'arc-browser';
  // Title bar: machined satin gradient, hairline separator and a polished top lip.
  c.fillStyle = arc
    ? linear(c, 0, 0, 0, top, [[0, 'rgba(255,255,255,.07)'], [1, 'rgba(255,255,255,0)']])
    : linear(c, 0, 0, 0, top, [[0, '#34353c'], [.55, '#2a2b31'], [1, '#232429']]);
  c.beginPath(); c.roundRect(0, 0, w, top, [l.radius, l.radius, 0, 0]); c.fill();
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(l.screenX, top - .9 * u, l.screenW, .9 * u);
  c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(l.screenX, top - 1.8 * u, l.screenW, .9 * u);
  c.fillStyle = linear(c, 0, 0, w, 0, [[0, 'rgba(255,255,255,0)'], [.3, 'rgba(255,255,255,.22)'], [.7, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']]);
  c.fillRect(l.radius, .4 * u, w - 2 * l.radius, .8 * u);
  c.save(); c.scale(u, u);
  const row = top / u, ww = w / u;
  const middle = row / 2 + 1;
  trafficLight(c, 19, middle, '#ff6159', '#c9372f');
  trafficLight(c, 33, middle, '#ffbd2e', '#c98e14');
  trafficLight(c, 47, middle, '#28c941', '#1a9a2d');
  const barW = Math.min(ww * .46, 420);
  const bar = linear(c, 0, middle - 10, 0, middle + 10, arc ? [[0, '#343941'], [1, '#272b31']] : [[0, '#3d3f46'], [1, '#33353b']]);
  roundBox(c, ww / 2 - barW / 2, middle - 10, barW, 20, arc ? 10 : 6, bar);
  c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = .7;
  c.beginPath(); c.roundRect(ww / 2 - barW / 2 + .35, middle - 9.65, barW - .7, 19.3, arc ? 9.65 : 5.65); c.stroke();
  c.fillStyle = '#d4d7de'; c.font = '500 11px Inter, "SF Pro Text", system-ui, sans-serif'; c.textAlign = 'center';
  c.fillText(doc.browserUrl ?? '', ww / 2, middle + 3.7, barW - 16);
  c.strokeStyle = '#a7aab0'; c.lineWidth = 1.4; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
  c.moveTo(83, middle - 4); c.lineTo(79, middle); c.lineTo(83, middle + 4);
  c.moveTo(96, middle - 4); c.lineTo(100, middle); c.lineTo(96, middle + 4);
  c.moveTo(ww - 24, middle); c.lineTo(ww - 14, middle); c.moveTo(ww - 19, middle - 5); c.lineTo(ww - 19, middle + 5); c.stroke();
  c.restore();
}

function frontPlate(c: PaintContext, doc: SceneDocument, l: DeviceLayout) {
  const { width: w, height: h, radius: r, unit: u } = l;
  const style = doc.deviceFrame;
  if (style === 'iphone-pro') {
    // Brushed Grade-5 titanium band, polished chamfer, then a concentric black glass bezel.
    c.fillStyle = linear(c, 0, 0, w, h, [[0, '#d2cbc2'], [.22, '#8e8882'], [.48, '#c3bcb3'], [.74, '#6f6a66'], [1, '#cdc6bd']]);
    c.fillRect(0, 0, w, h);
    c.save(); c.globalAlpha = .08; c.strokeStyle = '#fff'; c.lineWidth = .35 * u;
    c.beginPath();
    for (let y = 0; y < h; y += 2.2 * u) { c.moveTo(0, y); c.lineTo(w, y + .4 * u); }
    c.stroke(); c.restore();
    const band = 2.3 * u;
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = .7 * u;
    c.beginPath(); c.roundRect(band * .35, band * .35, w - band * .7, h - band * .7, r - band * .35); c.stroke();
    roundBox(c, band, band, w - 2 * band, h - 2 * band, r - band, linear(c, 0, 0, w, h, [[0, '#0b0b0d'], [.5, '#030304'], [1, '#09090b']]));
    c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = .55 * u;
    c.beginPath(); c.roundRect(band + .5 * u, band + .5 * u, w - 2 * band - u, h - 2 * band - u, r - band - .5 * u); c.stroke();
    // Inner screen bezel ring.
    c.strokeStyle = 'rgba(0,0,0,.9)'; c.lineWidth = 1.4 * u;
    c.beginPath(); c.roundRect(l.screenX - .7 * u, l.screenY - .7 * u, l.screenW + 1.4 * u, l.screenH + 1.4 * u, l.screenRadius + .7 * u); c.stroke();
    return;
  }
  if (style === 'floating-glass') {
    // Thick optical glass: bright refracted edges, cool body tint, inner caustic line.
    c.fillStyle = linear(c, 0, 0, w, h, [[0, '#dbe7ec'], [.18, '#7f8f98'], [.5, '#2b343d'], [.82, '#6e7f89'], [1, '#c9d8df']]);
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 1.1 * u;
    c.beginPath(); c.roundRect(.8 * u, .8 * u, w - 1.6 * u, h - 1.6 * u, r - .8 * u); c.stroke();
    c.strokeStyle = 'rgba(160,235,255,.35)'; c.lineWidth = .8 * u;
    c.beginPath(); c.roundRect(l.screenX - 2.4 * u, l.screenY - 2.4 * u, l.screenW + 4.8 * u, l.screenH + 4.8 * u, l.screenRadius + 2.4 * u); c.stroke();
    return;
  }
  if (style === 'arc-browser') {
    // Tinted prism glass with a faint chromatic sheen.
    c.fillStyle = linear(c, 0, 0, w, h, [[0, '#5f6f7b'], [.3, '#46505e'], [.62, '#3a3a48'], [.85, '#4d5c6a'], [1, '#6a7d80']]);
    c.fillRect(0, 0, w, h);
    c.fillStyle = linear(c, 0, 0, w, 0, [[0, 'rgba(120,220,255,.10)'], [.5, 'rgba(255,255,255,0)'], [1, 'rgba(200,150,255,.10)']]);
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = .9 * u;
    c.beginPath(); c.roundRect(.6 * u, .6 * u, w - 1.2 * u, h - 1.2 * u, r - .6 * u); c.stroke();
    return;
  }
  // Space Black machined aluminium.
  c.fillStyle = linear(c, 0, 0, w * .4, h, [[0, '#303138'], [.5, '#222329'], [1, '#1b1c21']]);
  c.fillRect(0, 0, w, h);
}

export function getDeviceTexture(
  doc: SceneDocument,
  slide: SlideMedia | undefined,
  source: CanvasImageSource | undefined,
  l: DeviceLayout,
  fallbackSource?: CanvasImageSource,
) {
  if (source && !sources.has(source)) sources.set(source, ++serial);
  const factor = Math.min(
    Math.max(1, (slide?.naturalWidth || l.screenW) / l.screenW),
    4096 / Math.max(l.width, l.height), Math.sqrt(8_000_000 / (l.width * l.height)),
  );
  const width = Math.max(1, Math.round(l.width * factor)), height = Math.max(1, Math.round(l.height * factor));
  const liveVideo = isVideoSource(source);
  const key = JSON.stringify([doc.deviceFrame, doc.browserUrl, source && sources.get(source), width, height, l.screenW, l.screenH]);
  if (!liveVideo) {
    const cached = textures.get(key);
    if (cached) return cached;
  }
  const videoReady = liveVideo && source.readyState >= 2 && source.videoWidth > 0 && source.videoHeight > 0;
  if (liveVideo && !videoReady && liveVideoTexture && liveVideoValidKey === key) {
    // Keep the last decoded video frame visible while the decoder seeks.
    return liveVideoTexture;
  }
  let texture: Surface;
  if (liveVideo) {
    if (!liveVideoTexture) liveVideoTexture = createSurface(width, height);
    if (liveVideoTexture.width !== width) liveVideoTexture.width = width;
    if (liveVideoTexture.height !== height) liveVideoTexture.height = height;
    texture = liveVideoTexture;
  } else {
    texture = createSurface(width, height);
  }
  const c = texture.getContext('2d');
  if (!c) return texture;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, width, height);
  c.scale(width / l.width, height / l.height);
  frontPlate(c, doc, l);
  c.save();
  c.beginPath(); c.roundRect(l.screenX, l.screenY, l.screenW, l.screenH, l.screenRadius); c.clip();
  c.fillStyle = '#13171c'; c.fillRect(l.screenX, l.screenY, l.screenW, l.screenH);
  const drawable = liveVideo ? (videoReady ? source : fallbackSource) : source;
  if (drawable) {
    const drawIsVideo = isVideoSource(drawable);
    const sw = (drawIsVideo ? drawable.videoWidth : 0) || slide?.naturalWidth || l.screenW;
    const sh = (drawIsVideo ? drawable.videoHeight : 0) || slide?.naturalHeight || l.screenH;
    const scale = Math.max(l.screenW / sw, l.screenH / sh);
    c.drawImage(drawable, l.screenX + (l.screenW - sw * scale) / 2, l.screenY + (l.screenH - sh * scale) / 2, sw * scale, sh * scale);
    if (liveVideo && videoReady) {
      if (liveVideoValidKey !== key) tones.delete(texture);
      liveVideoValidKey = key;
    }
  }
  // Optical depth: the panel sits a hair beneath the cover glass, so its edge falls off softly.
  if (doc.deviceFrame !== 'none') {
    const e = 5 * l.unit;
    c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = e;
    c.beginPath(); c.roundRect(l.screenX - e / 2, l.screenY - e / 2, l.screenW + e, l.screenH + e, l.screenRadius + e / 2); c.stroke();
  }
  c.restore();
  chrome(c, doc, l);
  return liveVideo ? texture : textures.set(key, texture, width * height);
}

const tones = new WeakMap<object, RGB>();
/** Average emitted colour of the display, weighted toward bright pixels; used for light spill. */
export function sampleScreenTone(texture: Surface, l: DeviceLayout): RGB | undefined {
  const known = tones.get(texture);
  if (known) return known;
  try {
    const probe = createSurface(8, 6);
    const c = probe.getContext('2d', { willReadFrequently: true } as CanvasRenderingContext2DSettings) as PaintContext | null;
    if (!c) return;
    const kx = texture.width / l.width, ky = texture.height / l.height;
    c.drawImage(texture, l.screenX * kx, l.screenY * ky, l.screenW * kx, l.screenH * ky, 0, 0, 8, 6);
    const data = c.getImageData(0, 0, 8, 6).data;
    let r = 0, g = 0, b = 0, total = 0;
    for (let i = 0; i < data.length; i += 4) {
      const lum = (data[i] * .3 + data[i + 1] * .59 + data[i + 2] * .11) / 255;
      const sat = (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])) / 255;
      const weight = .05 + lum * lum + sat * .8;
      r += data[i] * weight; g += data[i + 1] * weight; b += data[i + 2] * weight; total += weight;
    }
    if (!total) return;
    const avg: RGB = [r / total, g / total, b / total];
    const peak = Math.max(1, ...avg);
    const tone = avg.map(v => Math.min(255, v / peak * 235 + 10)) as RGB;
    tones.set(texture, tone);
    return tone;
  } catch { return; }
}

export function outline(p: DeviceProjection, z = 0) {
  const { radius: r, width: w, height: h } = p.layout;
  const points: Point2D[] = [];
  for (const [x, y, start] of [[w - r, r, -90], [w - r, h - r, 0], [r, h - r, 90], [r, r, 180]]) {
    for (let i = 0; i <= 7; i++) {
      const angle = (start + i * 90 / 7) * Math.PI / 180;
      points.push(p.projectDevice(x + r * Math.cos(angle), y + r * Math.sin(angle), z));
    }
  }
  return points;
}

export function polygon(c: PaintContext, points: Point2D[]) {
  c.beginPath(); c.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i].x, points[i].y);
  c.closePath();
}

/** Each triangle interpolates UVs affinely between exact perspective-projected grid vertices. */
export function drawDeviceMesh(c: PaintContext, texture: Surface, p: DeviceProjection, subdivisions: number) {
  const { width: w, height: h } = texture;
  const cols = subdivisions;
  const rows = subdivisions === 1 ? 1 : Math.max(4, Math.min(14, Math.round(cols * h / w)));
  const stepX = w / cols, stepY = h / rows;
  const grid = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) =>
    p.projectDevice(i * p.layout.width / cols, j * p.layout.height / rows)));
  if (subdivisions === 1) {
    const [tl, tr] = grid[0], bl = grid[1][0];
    c.save(); c.transform((tr.x-tl.x)/w, (tr.y-tl.y)/w, (bl.x-tl.x)/h, (bl.y-tl.y)/h, tl.x, tl.y);
    c.drawImage(texture, 0, 0); c.restore();
    return;
  }

  function triangle(a: Point2D, b: Point2D, d: Point2D, x: number, y: number, sign: number) {
    // a is the right-angle vertex. b is the adjacent horizontal, d the vertical vertex.
    const ax = (b.x - a.x) / (stepX * sign), ay = (b.y - a.y) / (stepX * sign);
    const bx = (d.x - a.x) / (stepY * sign), by = (d.y - a.y) / (stepY * sign);
    const edges = [a, b, d];
    const winding = Math.sign((b.x-a.x)*(d.y-a.y) - (b.y-a.y)*(d.x-a.x));
    const normals = edges.map((pt, i) => {
      const next = edges[(i + 1) % 3], dx = next.x - pt.x, dy = next.y - pt.y;
      const k = winding / (Math.hypot(dx, dy) || 1);
      return { x: dy * k, y: -dx * k };
    });
    // Offset every clip edge by a fraction of one output pixel to hide antialiasing cracks.
    const clip = edges.map((pt, i) => {
      const prev = normals[(i + 2) % 3], next = normals[i];
      const k = .72 / Math.max(.02, 1 + prev.x * next.x + prev.y * next.y);
      return { x: pt.x + k*(prev.x + next.x), y: pt.y + k*(prev.y + next.y) };
    });
    c.save(); polygon(c, clip); c.clip();
    c.transform(ax, ay, bx, by, a.x - ax * x - bx * y, a.y - ay * x - by * y);
    const pad = 3 / Math.max(.001, Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)));
    const left = Math.max(0, Math.min(x, x + stepX * sign) - pad);
    const top = Math.max(0, Math.min(y, y + stepY * sign) - pad);
    const width = Math.min(w, Math.max(x, x + stepX * sign) + pad) - left;
    const height = Math.min(h, Math.max(y, y + stepY * sign) + pad) - top;
    c.drawImage(texture, left, top, width, height, left, top, width, height);
    c.restore();
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const tr = grid[j][i+1], bl = grid[j+1][i];
      triangle(grid[j][i], tr, bl, i * stepX, j * stepY, 1);
      triangle(grid[j+1][i+1], bl, tr, (i+1) * stepX, (j+1) * stepY, -1);
    }
  }
}

/* ------------------------------------------------------------------------------------------------
 * Physically lit chassis: an extruded rounded-rect prism whose side walls are shaded per facet with
 * a warm key light (upper-left, front), a cool rim light (lower-right, behind) and Blinn-Phong
 * specular evaluated against the true perspective eye vector. Because both the light and the eye are
 * at finite distances, the glint slides along each bevel as rotateX / rotateY change.
 * ---------------------------------------------------------------------------------------------- */

interface Material {
  base: RGB; spec: RGB; rim: RGB; ambient: number; gloss: number; chamferGloss: number;
  specStrength: number; alpha: number; prism?: boolean;
}

const MATERIALS: Record<Exclude<DeviceFrameStyle, 'none'>, Material> = {
  'macos-dark': { base: [44, 45, 51], spec: [236, 241, 252], rim: [96, 160, 255], ambient: .34, gloss: 26, chamferGloss: 90, specStrength: .85, alpha: 1 },
  'arc-browser': { base: [64, 78, 94], spec: [225, 242, 255], rim: [110, 215, 255], ambient: .4, gloss: 48, chamferGloss: 110, specStrength: .95, alpha: .94, prism: true },
  'iphone-pro': { base: [152, 146, 138], spec: [255, 249, 240], rim: [130, 185, 255], ambient: .36, gloss: 18, chamferGloss: 70, specStrength: .75, alpha: 1 },
  'floating-glass': { base: [128, 166, 182], spec: [255, 255, 255], rim: [120, 230, 255], ambient: .45, gloss: 70, chamferGloss: 140, specStrength: 1.1, alpha: .62, prism: true },
};

interface RingSample { x: number; y: number; nx: number; ny: number; s: number }

/** Perimeter samples of the rounded rectangle, clockwise from the top edge, with outward normals. */
function ring(l: DeviceLayout): RingSample[] {
  const { width: w, height: h } = l;
  const r = Math.min(l.radius, w / 2, h / 2);
  const out: RingSample[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / (Math.max(w, h) / 22)));
    for (let i = 0; i < n; i++) out.push({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n, nx, ny, s: 0 });
  };
  const corner = (cx: number, cy: number, start: number) => {
    const n = r > 0 ? 9 : 1;
    for (let i = 0; i < n; i++) {
      const a = (start + i * 90 / n) * Math.PI / 180;
      out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a), s: 0 });
    }
  };
  edge(r, 0, w - r, 0, 0, -1); corner(w - r, r, -90);
  edge(w, r, w, h - r, 1, 0); corner(w - r, h - r, 0);
  edge(w - r, h, r, h, 0, 1); corner(r, h - r, 90);
  edge(0, h - r, 0, r, -1, 0); corner(r, r, 180);
  return out;
}

function norm(v: Vec3): Vec3 {
  const k = 1 / (Math.hypot(v.x, v.y, v.z) || 1);
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const RIM_DIR = norm({ x: .78, y: .52, z: -.18 });

/** Lit colour of a surface element with local normal n at local point (x, y, z). */
function shade(p: DeviceProjection, m: Material, n: Vec3, x: number, y: number, z: number, gloss: number, extra = 0) {
  const N = norm(p.rotateVector(n.x, n.y, n.z));
  const P = p.toEye(x, y, z), D = p.cameraDistance;
  const V = norm({ x: -P.x, y: -P.y, z: D - P.z });
  const facing = dot(N, V);
  const Lp = { x: -.85 * D, y: -1.05 * D, z: 1.15 * D };
  const L = norm({ x: Lp.x - P.x, y: Lp.y - P.y, z: Lp.z - P.z });
  const H = norm({ x: L.x + V.x, y: L.y + V.y, z: L.z + V.z });
  const diffuse = Math.max(0, dot(N, L));
  const spec = Math.pow(Math.max(0, dot(N, H)), gloss) * m.specStrength + extra;
  const rim = Math.pow(Math.max(0, dot(N, RIM_DIR)), 2) * .6;
  const fres = Math.pow(1 - Math.max(0, Math.min(1, facing)), 3) * .35;
  const light = m.ambient + (1 - m.ambient) * diffuse;
  let tint: RGB = [0, 0, 0];
  if (m.prism) {
    const phase = Math.atan2(N.y, N.x) * 2 + N.z * 3;
    tint = [Math.sin(phase) * 22, Math.sin(phase + 2.1) * 18, Math.sin(phase + 4.2) * 26];
  }
  const rgb = [0, 1, 2].map(i => Math.max(0, Math.min(255, Math.round(
    m.base[i] * light + m.spec[i] * (spec + fres) + m.rim[i] * rim + tint[i])))) as RGB;
  return { rgb, facing, spec };
}

const css = (rgb: RGB, a = 1) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';

function quad(c: PaintContext, pts: Point2D[], color: string, seam: number) {
  polygon(c, pts); c.fillStyle = color; c.fill();
  if (seam > 0) { c.strokeStyle = color; c.lineWidth = seam; c.stroke(); }
}

/** Extruded machined body: back plate, chamfers, side walls, antenna bands and hardware buttons. */
export function drawChassis(c: PaintContext, p: DeviceProjection, style: DeviceFrameStyle, unit: number) {
  const l = p.layout, T = l.thickness;
  if (style === 'none' || T <= 0) return;
  const m = MATERIALS[style];
  const samples = ring(l);
  const seam = m.alpha < 1 ? 0 : Math.max(.5, unit * .55);
  c.save();
  c.lineJoin = 'round';
  // Back plate fills any sub-pixel gaps between facets.
  polygon(c, outline(p, -T)); c.fillStyle = css(m.base.map(v => Math.round(v * .32)) as RGB, Math.min(1, m.alpha + .2)); c.fill();
  const front = T * .16, back = T * .86;
  const bands: [number, number, number, number][] = [
    // z0, z1, normal z tilt, gloss
    [0, -front, .95, m.chamferGloss],
    [-front, -back, 0, m.gloss],
    [-back, -T, -.9, m.gloss],
  ];
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    let nx = a.nx + b.nx, ny = a.ny + b.ny;
    const k = 1 / (Math.hypot(nx, ny) || 1); nx *= k; ny *= k;
    for (const [z0, z1, tilt, gloss] of bands) {
      const zm = (z0 + z1) / 2;
      const { rgb, facing } = shade(p, m, { x: nx, y: ny, z: tilt }, mx, my, zm, gloss);
      if (facing < -.02) continue;
      quad(c, [p.projectDevice(a.x, a.y, z0), p.projectDevice(b.x, b.y, z0), p.projectDevice(b.x, b.y, z1), p.projectDevice(a.x, a.y, z1)],
        css(rgb, m.alpha), seam);
    }
  }
  if (style === 'iphone-pro') {
    titaniumDetails(c, p, m, T, unit);
  } else if (style === 'macos-dark') {
    // A machined seam line separating the chamfer from the anodized wall.
    seamLine(c, p, samples, -front, 'rgba(0,0,0,.35)', Math.max(.5, unit * .45));
  }
  c.restore();
}

function seamLine(c: PaintContext, p: DeviceProjection, samples: RingSample[], z: number, color: string, width: number) {
  c.strokeStyle = color; c.lineWidth = width; c.beginPath();
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    const n = p.rotateVector(a.nx + b.nx, a.ny + b.ny, 0);
    const P = p.toEye((a.x + b.x) / 2, (a.y + b.y) / 2, z);
    if (n.x * -P.x + n.y * -P.y + n.z * (p.cameraDistance - P.z) <= 0) continue;
    const s = p.projectDevice(a.x, a.y, z), e = p.projectDevice(b.x, b.y, z);
    c.moveTo(s.x, s.y); c.lineTo(e.x, e.y);
  }
  c.stroke();
}

function titaniumDetails(c: PaintContext, p: DeviceProjection, m: Material, T: number, unit: number) {
  const l = p.layout, { width: w, height: h, radius: r, unit: u } = l;
  // Antenna micro-bands: thin polymer breaks in the titanium frame.
  const bandW = 2.6 * u;
  const antenna: [number, number, number, number][] = [
    [r * 1.15, 0, 0, -1], [w - r * 1.15, 0, 0, -1], [r * 1.15, h, 0, 1], [w - r * 1.15, h, 0, 1],
    [0, h * .13, -1, 0], [w, h * .13, 1, 0], [0, h * .86, -1, 0], [w, h * .86, 1, 0],
  ];
  for (const [x, y, nx, ny] of antenna) {
    const { facing, rgb } = shade(p, m, { x: nx, y: ny, z: 0 }, x, y, -T / 2, m.gloss);
    if (facing <= 0) continue;
    const dx = ny !== 0 ? bandW / 2 : 0, dy = nx !== 0 ? bandW / 2 : 0;
    const dark = rgb.map(v => Math.round(v * .38 + 18)) as RGB;
    quad(c, [p.projectDevice(x - dx, y - dy, -T * .1), p.projectDevice(x + dx, y + dy, -T * .1),
      p.projectDevice(x + dx, y + dy, -T * .9), p.projectDevice(x - dx, y - dy, -T * .9)], css(dark), 0);
  }
  // Physical hardware: Action + volume rocker on the left, side button + Camera Control on the right.
  const bump = 1.9 * u;
  const buttons: [number, number, number, boolean][] = [
    [-1, .175, .215, false], [-1, .255, .325, false], [-1, .345, .415, false],
    [1, .27, .385, false], [1, .565, .625, true],
  ];
  for (const [side, t0, t1, sapphire] of buttons) {
    const x0 = side < 0 ? -bump : w, x1 = side < 0 ? 0 : w + bump;
    const y0 = h * t0, y1 = h * t1, zf = -T * .3, zb = -T * .72;
    const faces: { n: Vec3; pts: [number, number, number][] }[] = [
      { n: { x: side, y: 0, z: 0 }, pts: side < 0
        ? [[x0, y0, zf], [x0, y1, zf], [x0, y1, zb], [x0, y0, zb]]
        : [[x1, y0, zf], [x1, y1, zf], [x1, y1, zb], [x1, y0, zb]] },
      { n: { x: 0, y: -1, z: 0 }, pts: [[x0, y0, zf], [x1, y0, zf], [x1, y0, zb], [x0, y0, zb]] },
      { n: { x: 0, y: 1, z: 0 }, pts: [[x0, y1, zf], [x1, y1, zf], [x1, y1, zb], [x0, y1, zb]] },
      { n: { x: 0, y: 0, z: 1 }, pts: [[x0, y0, zf], [x1, y0, zf], [x1, y1, zf], [x0, y1, zf]] },
      { n: { x: 0, y: 0, z: -1 }, pts: [[x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb]] },
    ];
    const material = sapphire ? { ...m, base: [40, 40, 44] as RGB, gloss: 90, specStrength: 1.2 } : m;
    for (const f of faces) {
      const cx = f.pts.reduce((s, q) => s + q[0], 0) / 4, cy = f.pts.reduce((s, q) => s + q[1], 0) / 4, cz = f.pts.reduce((s, q) => s + q[2], 0) / 4;
      const { rgb, facing } = shade(p, material, f.n, cx, cy, cz, material.gloss, f.n.x === side ? .06 : 0);
      if (facing <= 0) continue;
      quad(c, f.pts.map(q => p.projectDevice(q[0], q[1], q[2])), css(rgb), Math.max(.4, unit * .35));
    }
  }
}

/** Crisp specular glint travelling along the polished front chamfer as the device turns. */
export function drawRimGlint(c: PaintContext, p: DeviceProjection, style: DeviceFrameStyle, unit: number) {
  if (style === 'none') return;
  const m = MATERIALS[style], samples = ring(p.layout);
  c.save(); c.lineCap = 'round';
  const width = Math.max(.6, unit * (style === 'floating-glass' ? 1.15 : .85));
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    const { spec } = shade(p, m, { x: a.nx + b.nx, y: a.ny + b.ny, z: 2.4 }, (a.x + b.x) / 2, (a.y + b.y) / 2, 0, m.chamferGloss * 1.6);
    const alpha = Math.min(.95, .16 + spec * .9);
    const s = p.projectDevice(a.x, a.y), e = p.projectDevice(b.x, b.y);
    c.strokeStyle = css(m.spec, alpha); c.lineWidth = width * (1 + Math.min(1.2, spec));
    c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(e.x, e.y); c.stroke();
  }
  c.restore();
}
