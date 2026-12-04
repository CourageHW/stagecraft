import { createSurface, type PaintContext, type Surface } from './canvas';
import type { EvaluatedOverlayState, OverlayIconId } from './types';

let frost: Surface | undefined;

function text(c: PaintContext, s: string, x: number, y: number, font: string, color: string, maxWidth?: number) {
  c.font = font; c.fillStyle = color; c.fillText(s, x, y, maxWidth);
}

function icon(c: PaintContext, id: OverlayIconId, x: number, y: number, size: number, color: string) {
  const paths: Record<OverlayIconId, string> = {
    stripe: 'M16 3 Q6 2 6 9 Q6 13 12 14 Q16 15 13 17 Q10 18 6 15 L6 20 Q16 24 19 16 Q21 11 13 9 Q9 8 12 7 Q15 6 17 8Z',
    star: 'M12 2 L15 9 L22 10 L17 15 L18 22 L12 18 L5 22 L7 15 L2 10 L9 9Z',
    bolt: 'M14 1 L3 14 H10 L8 23 L22 9 H14Z',
    check: 'M3 12 L9 18 L21 5',
    bell: 'M4 17 Q7 14 7 10 Q7 4 12 4 Q17 4 17 10 Q17 14 20 17Z M10 20 Q12 23 14 20',
    search: 'M16 10 A6 6 0 1 1 4 10 A6 6 0 0 1 16 10Z M15 15 L21 21',
    trend: 'M2 18 L8 12 L12 15 L21 5 M15 5 H21 V11',
  };
  c.save(); c.translate(x, y); c.scale(size / 24, size / 24);
  const path = new Path2D(paths[id]);
  if (id === 'stripe' || id === 'bolt' || id === 'star') { c.fillStyle = color; c.fill(path); }
  else { c.lineWidth = 2.1; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = color; c.stroke(path); }
  c.restore();
}

function rounded(c: PaintContext, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
}

function glass(c: PaintContext, w: number, h: number, r: number, x: number, y: number, scale: number) {
  // Sample the finished stage into a reduced surface for a real backdrop blur.
  const pw = Math.max(1, Math.ceil(w / 5)), ph = Math.max(1, Math.ceil(h / 5));
  if (!frost) frost = createSurface(pw, ph);
  if (frost.width !== pw) frost.width = pw;
  if (frost.height !== ph) frost.height = ph;
  const f = frost.getContext('2d');
  if (f) {
    f.clearRect(0, 0, pw, ph);
    f.drawImage(c.canvas, x, y, w * scale, h * scale, 0, 0, pw, ph);
  }
  rounded(c, 0, 0, w, h, r);
  c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 16 * scale; c.shadowOffsetY = 6 * scale;
  c.fillStyle = '#24282d'; c.fill(); c.shadowBlur = 0; c.shadowOffsetY = 0;
  c.save(); c.clip();
  if (f) { c.filter = 'blur(' + 6 * scale + 'px)'; c.drawImage(frost, -3, -3, w + 6, h + 6); c.filter = 'none'; }
  const glaze = c.createLinearGradient(0, 0, w, h);
  glaze.addColorStop(0, 'rgba(46,49,56,.87)'); glaze.addColorStop(1, 'rgba(19,22,27,.91)');
  c.fillStyle = glaze; c.fillRect(0, 0, w, h); c.restore();
  rounded(c, .6, .6, w - 1.2, h - 1.2, r); c.strokeStyle = 'rgba(248,250,255,.34)'; c.lineWidth = 1.2; c.stroke();
}

export function renderOverlay(c: PaintContext, overlay: EvaluatedOverlayState, width: number, height: number) {
  const { item } = overlay;
  if (item.kind === 'wipe-compare' || overlay.opacity <= 0) return;
  const accent = item.accentColor ?? '#a6def4';
  const unit = Math.min(width / (width < height ? 420 : 950), height / 500);
  const scale = unit * overlay.scale;
  if (scale <= 0) return;
  const search = item.kind === 'search-bar', metric = item.kind === 'metric-badge', pill = item.kind === 'callout-pill';
  c.save();
  c.font = '600 16px Inter, Arial, sans-serif';
  const w = search ? 384 : metric ? 270 : pill ? Math.min(364, Math.max(96, c.measureText(item.title).width + 64)) : 356;
  const h = search ? 61 : metric ? 133 : pill ? 46 : 89;
  const x = width * item.position.x - w * scale / 2;
  const y = height * item.position.y + overlay.translateY * unit - h * scale / 2;
  c.translate(x, y); c.scale(scale, scale); c.globalAlpha *= overlay.opacity;
  glass(c, w, h, pill ? h / 2 : 16, x, y, scale);
  if (search) {
    icon(c, 'search', 17, 19, 23, accent);
    c.font = '500 17px Inter, Arial, sans-serif';
    c.save(); c.beginPath(); c.rect(52, 0, w - 97, h); c.clip();
    const label = overlay.typedText || (!item.typingQuery ? item.title : '');
    const measured = c.measureText(label).width;
    const left = Math.min(54, w - 49 - measured);
    c.fillStyle = '#faf9f5'; c.fillText(label, left, 37);
    if (overlay.caretVisible) { c.fillStyle = accent; c.fillRect(left + measured + 2, 20, 1.6, 23); }
    c.restore(); text(c, '↵', w - 28, 38, '500 21px monospace', '#aeb6bf');
  } else if (pill) {
    icon(c, item.icon ?? 'check', 15, 12, 22, accent);
    text(c, item.title, 47, 29, '600 16px Inter, Arial, sans-serif', '#fafaf8', w - 60);
  } else if (metric) {
    icon(c, item.icon ?? 'trend', 15, 12, 19, accent);
    text(c, item.title, 43, 27, '600 15px Inter, Arial, sans-serif', '#e9ecec', w - 58);
    const value = (item.metricPrefix ?? '') + overlay.currentMetricValue.toLocaleString('en-US') + (item.metricSuffix ?? '');
    text(c, value, 17, 70, '600 36px "IBM Plex Mono", monospace', '#ffffff', w - 34);
    const barWidth = (w - 36) * overlay.barFillProgress;
    for (const [yy, fraction, color] of [[83, 1, accent], [96, Math.max(0, Math.min(1, item.comparisonRatio ?? .25)), '#919aa1']] as const) {
      rounded(c, 18, yy, w - 36, 6, 3); c.fillStyle = '#43484e'; c.fill();
      if (barWidth * fraction > 0) { rounded(c, 18, yy, barWidth * fraction, 6, 3); c.fillStyle = color; c.fill(); }
    }
    text(c, item.subtitle ?? 'Comparison', 18, 120, '500 11px Inter, Arial, sans-serif', '#b8bfc6', w - 36);
  } else {
    rounded(c, 14, 15, 39, 39, 10); c.fillStyle = accent; c.fill();
    icon(c, item.icon ?? 'bell', 22, 23, 23, '#fff');
    text(c, (item.appName ?? 'Notification').toUpperCase(), 66, 27, '600 11px Inter, Arial, sans-serif', '#c8ced7', w - 132);
    text(c, item.badgeText ?? '', w - 51, 26, '500 11px Inter, Arial, sans-serif', '#bbc1c6', 39);
    text(c, item.title, 66, 51, '650 20px Inter, Arial, sans-serif', '#fafafa', w - 81);
    text(c, item.subtitle ?? '', 66, 73, '500 14px Inter, Arial, sans-serif', '#d3d6d8', w - 81);
  }
  c.restore();
}
