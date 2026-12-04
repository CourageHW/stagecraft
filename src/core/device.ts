import { createSurface, RasterCache, type PaintContext, type Surface } from './canvas';
import type { DeviceLayout, DeviceProjection } from './projection3d';
import type { SceneDocument, SlideMedia, Point2D } from './types';

const textures = new RasterCache<Surface>(18_000_000);
const sources = new WeakMap<object, number>();
let serial = 0;

function roundBox(c: PaintContext, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fill();
}

function chrome(c: PaintContext, doc: SceneDocument, l: DeviceLayout) {
  const { width: w, screenY: top, unit: u } = l;
  if (doc.deviceFrame === 'iphone-pro') {
    roundBox(c, w / 2 - 47 * u, l.screenY + 9 * u, 94 * u, 24 * u, 12 * u, '#07080b');
    c.fillStyle = '#161d30'; c.beginPath(); c.arc(w / 2 + 31 * u, l.screenY + 21 * u, 4 * u, 0, Math.PI * 2); c.fill();
    return;
  }
  if (doc.deviceFrame !== 'macos-dark' && doc.deviceFrame !== 'arc-browser') return;
  c.save(); c.scale(u, u);
  const row = top / u, ww = w / u;
  const middle = row / 2 + 1;
  ['#ee796f', '#eec267', '#75c894'].forEach((color, i) => {
    c.fillStyle = color; c.beginPath(); c.arc(19 + i * 14, middle, 4.5, 0, Math.PI * 2); c.fill();
  });
  const arc = doc.deviceFrame === 'arc-browser';
  const barW = Math.min(ww * .46, 420);
  roundBox(c, ww / 2 - barW / 2, middle - 10, barW, 20, arc ? 10 : 5, arc ? '#2c3036' : '#373940');
  c.fillStyle = '#c8cbd3'; c.font = '500 11px Inter, Arial, sans-serif'; c.textAlign = 'center';
  c.fillText(doc.browserUrl ?? '', ww / 2, middle + 3.7, barW - 16);
  c.strokeStyle = '#a7aab0'; c.lineWidth = 1.4; c.beginPath();
  c.moveTo(83, middle - 4); c.lineTo(79, middle); c.lineTo(83, middle + 4);
  c.moveTo(96, middle - 4); c.lineTo(100, middle); c.lineTo(96, middle + 4);
  c.moveTo(ww - 24, middle); c.lineTo(ww - 14, middle); c.moveTo(ww - 19, middle - 5); c.lineTo(ww - 19, middle + 5); c.stroke();
  c.restore();
}

export function getDeviceTexture(doc: SceneDocument, slide: SlideMedia | undefined, source: CanvasImageSource | undefined, l: DeviceLayout) {
  if (source && !sources.has(source)) sources.set(source, ++serial);
  const factor = Math.min(
    Math.max(1, (slide?.naturalWidth || l.screenW) / l.screenW),
    4096 / Math.max(l.width, l.height), Math.sqrt(8_000_000 / (l.width * l.height)),
  );
  const width = Math.max(1, Math.round(l.width * factor)), height = Math.max(1, Math.round(l.height * factor));
  const key = JSON.stringify([doc.deviceFrame, doc.browserUrl, source && sources.get(source), width, height, l.screenW, l.screenH]);
  const cached = textures.get(key);
  if (cached) return cached;
  const texture = createSurface(width, height);
  const c = texture.getContext('2d');
  if (!c) return texture;
  c.scale(width / l.width, height / l.height);
  const g = c.createLinearGradient(0, 0, l.width, l.height);
  const colors = doc.deviceFrame === 'iphone-pro' ? ['#c7c0b8', '#514e4d', '#a6a09a', '#454344', '#c6c0b7']
    : doc.deviceFrame === 'floating-glass' ? ['#bac6ca', '#596369', '#252c34', '#a9b7bf']
    : doc.deviceFrame === 'arc-browser' ? ['#53616b', '#444958', '#383843', '#637475'] : ['#2c2d34', '#22232a', '#1d1f23'];
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  c.fillStyle = g; c.fillRect(0, 0, l.width, l.height);
  c.save();
  c.beginPath(); c.roundRect(l.screenX, l.screenY, l.screenW, l.screenH, l.screenRadius); c.clip();
  c.fillStyle = '#13171c'; c.fillRect(l.screenX, l.screenY, l.screenW, l.screenH);
  if (source) {
    const sw = slide?.naturalWidth || l.screenW, sh = slide?.naturalHeight || l.screenH;
    const scale = Math.max(l.screenW / sw, l.screenH / sh);
    c.drawImage(source, l.screenX + (l.screenW - sw * scale) / 2, l.screenY + (l.screenH - sh * scale) / 2, sw * scale, sh * scale);
  }
  c.restore();
  chrome(c, doc, l);
  return textures.set(key, texture, width * height);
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
