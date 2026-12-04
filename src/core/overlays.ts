import { createSurface, type PaintContext, type Surface } from './canvas';
import type { EvaluatedOverlayState, OverlayIconId } from './types';

let frost: Surface | undefined;

const SANS = 'Inter, "SF Pro Display", system-ui, -apple-system, Arial, sans-serif';
const MONO = '"SF Mono", "IBM Plex Mono", ui-monospace, monospace';

type RGB = [number, number, number];

function parse(color: string): RGB | undefined {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (hex) {
    const v = hex[1].length === 3 ? hex[1].split('').map(ch => ch + ch).join('') : hex[1];
    return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16)) as RGB;
  }
  const rgb = /^rgba?\(([^)]+)\)$/i.exec(color.trim());
  if (rgb) {
    const parts = rgb[1].split(/[\s,/]+/).map(Number);
    if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) return [parts[0], parts[1], parts[2]];
  }
}

/** Colour with alpha, optionally mixed toward white (k > 0) or black (k < 0). */
function tone(color: string, alpha = 1, k = 0) {
  const rgb = parse(color);
  if (!rgb) return color;
  const target = k >= 0 ? 255 : 0, f = Math.abs(k);
  const mixed = rgb.map(v => Math.round(v + (target - v) * f));
  return 'rgba(' + mixed.join(',') + ',' + Math.max(0, Math.min(1, alpha)) + ')';
}

function setSpacing(c: PaintContext, value: string) {
  const ctx = c as PaintContext & { letterSpacing?: string };
  if ('letterSpacing' in ctx) ctx.letterSpacing = value;
}

function text(c: PaintContext, s: string, x: number, y: number, font: string, color: string | CanvasGradient, maxWidth?: number) {
  c.font = font; c.fillStyle = color; c.fillText(s, x, y, maxWidth);
}

function icon(c: PaintContext, id: OverlayIconId, x: number, y: number, size: number, color: string, glow = 0) {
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
  if (glow > 0) { c.shadowColor = tone(color, .85); c.shadowBlur = glow; }
  const path = new Path2D(paths[id]);
  if (id === 'stripe' || id === 'bolt' || id === 'star') { c.fillStyle = color; c.fill(path); }
  else { c.lineWidth = 2.2; c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = color; c.stroke(path); }
  c.restore();
}

function rounded(c: PaintContext, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
}

/**
 * Multi-layer frosted glass: two-tier elevation shadow, real backdrop blur with vibrancy, tinted
 * translucent glaze, top specular sheen and a 1px luminous edge that is brightest along the top.
 * Draws in the current (translated, scaled) space; (x, y) and scale locate it on the backing canvas.
 */
function glass(c: PaintContext, w: number, h: number, r: number, x: number, y: number, scale: number, accent: string) {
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
  // Elevation: wide ambient lift + tight contact shadow.
  rounded(c, 0, 0, w, h, r);
  c.fillStyle = '#1d2026';
  c.shadowColor = 'rgba(0,0,0,.42)'; c.shadowBlur = 34 * scale; c.shadowOffsetY = 18 * scale; c.fill();
  c.shadowColor = 'rgba(0,0,0,.38)'; c.shadowBlur = 5 * scale; c.shadowOffsetY = 1.5 * scale; c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  c.save(); c.clip();
  if (f) {
    c.filter = 'blur(' + 7 * scale + 'px) saturate(1.7)';
    c.drawImage(frost, -4, -4, w + 8, h + 8); c.filter = 'none';
  }
  const glaze = c.createLinearGradient(0, 0, w * .35, h);
  glaze.addColorStop(0, 'rgba(54,58,67,.74)'); glaze.addColorStop(1, 'rgba(18,21,27,.84)');
  c.fillStyle = glaze; c.fillRect(0, 0, w, h);
  // Accent light bleeding in from the emblem side.
  const bleed = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(w, h) * .7);
  bleed.addColorStop(0, tone(accent, .16)); bleed.addColorStop(1, tone(accent, 0));
  c.fillStyle = bleed; c.fillRect(0, 0, w, h);
  // Top specular sheen.
  const sheen = c.createLinearGradient(0, 0, 0, h);
  sheen.addColorStop(0, 'rgba(255,255,255,.14)'); sheen.addColorStop(.42, 'rgba(255,255,255,.025)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sheen; c.fillRect(0, 0, w, h);
  c.restore();
  // Luminous 1px edge: bright top lip, fading down the sides, faint bottom return.
  const edge = c.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(255,255,255,.62)'); edge.addColorStop(.18, 'rgba(255,255,255,.2)');
  edge.addColorStop(.7, 'rgba(255,255,255,.08)'); edge.addColorStop(1, 'rgba(255,255,255,.2)');
  rounded(c, .5, .5, w - 1, h - 1, r - .5); c.strokeStyle = edge; c.lineWidth = 1; c.stroke();
  rounded(c, 1.5, 1.5, w - 3, h - 3, Math.max(0, r - 1.5)); c.strokeStyle = 'rgba(0,0,0,.22)'; c.lineWidth = 1; c.stroke();
}

/** Glossy app-icon emblem: gradient squircle with inner highlight and a soft coloured glow. */
function emblem(c: PaintContext, x: number, y: number, size: number, r: number, accent: string) {
  c.save();
  rounded(c, x, y, size, size, r);
  c.shadowColor = tone(accent, .55); c.shadowBlur = 14; c.shadowOffsetY = 3;
  const g = c.createLinearGradient(0, y, 0, y + size);
  g.addColorStop(0, tone(accent, 1, .28)); g.addColorStop(1, tone(accent, 1, -.22));
  c.fillStyle = g; c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  const hi = c.createLinearGradient(0, y, 0, y + size * .55);
  hi.addColorStop(0, 'rgba(255,255,255,.38)'); hi.addColorStop(1, 'rgba(255,255,255,0)');
  rounded(c, x + 1, y + 1, size - 2, size * .55, Math.max(0, r - 1)); c.fillStyle = hi; c.fill();
  rounded(c, x + .5, y + .5, size - 1, size - 1, r - .5); c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1; c.stroke();
  c.restore();
}

/** Small glowing round icon well used by pills and metric badges. */
function orb(c: PaintContext, cx: number, cy: number, radius: number, accent: string) {
  const g = c.createRadialGradient(cx, cy - radius * .4, 0, cx, cy, radius);
  g.addColorStop(0, tone(accent, .42, .2)); g.addColorStop(1, tone(accent, .12));
  c.save();
  c.shadowColor = tone(accent, .5); c.shadowBlur = 12;
  c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.fillStyle = g; c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0;
  c.strokeStyle = tone(accent, .55, .3); c.lineWidth = 1; c.stroke();
  c.restore();
}

/**
 * Frosted "Before / After" style label pill, drawn in canvas pixels.
 * align: 'left' anchors x at the pill's left edge, 'right' at its right edge.
 */
export function frostedBadge(c: PaintContext, x: number, y: number, label: string, unit: number, accent: string, align: 'left' | 'right', alpha = 1) {
  if (alpha <= 0 || !label) return;
  c.save();
  c.globalAlpha *= alpha;
  const font = '600 ' + (11 * unit).toFixed(2) + 'px ' + SANS;
  c.font = font; setSpacing(c, (.06 * 11 * unit).toFixed(2) + 'px');
  const tw = c.measureText(label.toUpperCase()).width;
  const h = 24 * unit, w = tw + 30 * unit, left = align === 'left' ? x : x - w;
  rounded(c, left, y, w, h, h / 2);
  c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 14 * unit; c.shadowOffsetY = 5 * unit;
  c.fillStyle = 'rgba(16,19,24,.62)'; c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  const sheen = c.createLinearGradient(0, y, 0, y + h);
  sheen.addColorStop(0, 'rgba(255,255,255,.16)'); sheen.addColorStop(.5, 'rgba(255,255,255,.03)'); sheen.addColorStop(1, 'rgba(255,255,255,.06)');
  c.fillStyle = sheen; c.fill();
  const edge = c.createLinearGradient(0, y, 0, y + h);
  edge.addColorStop(0, 'rgba(255,255,255,.55)'); edge.addColorStop(1, 'rgba(255,255,255,.12)');
  rounded(c, left + .5, y + .5, w - 1, h - 1, h / 2 - .5); c.strokeStyle = edge; c.lineWidth = 1; c.stroke();
  c.fillStyle = accent; c.shadowColor = tone(accent, .9); c.shadowBlur = 6 * unit;
  c.beginPath(); c.arc(left + 12 * unit, y + h / 2, 3 * unit, 0, Math.PI * 2); c.fill();
  c.shadowColor = 'transparent'; c.shadowBlur = 0;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  text(c, label.toUpperCase(), left + 21 * unit, y + h / 2 + .5 * unit, font, '#f4f6f8');
  c.restore();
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
  c.font = '600 16px ' + SANS;
  const w = search ? 384 : metric ? 270 : pill ? Math.min(364, Math.max(96, c.measureText(item.title).width + 68)) : 356;
  const h = search ? 61 : metric ? 133 : pill ? 46 : 89;
  const x = width * item.position.x - w * scale / 2;
  const y = height * item.position.y + overlay.translateY * unit - h * scale / 2;
  c.translate(x, y); c.scale(scale, scale); c.globalAlpha *= overlay.opacity;
  glass(c, w, h, pill ? h / 2 : search ? 18 : 20, x, y, scale, accent);
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  if (search) {
    icon(c, 'search', 18, 19, 23, accent, 8);
    c.font = '500 17px ' + SANS; setSpacing(c, '-0.01em');
    c.save(); c.beginPath(); c.rect(52, 0, w - 97, h); c.clip();
    const label = overlay.typedText || (!item.typingQuery ? item.title : '');
    const measured = c.measureText(label).width;
    const left = Math.min(54, w - 49 - measured);
    c.fillStyle = overlay.typedText || !item.typingQuery ? '#fbfaf7' : 'rgba(235,238,242,.55)'; c.fillText(label, left, 37);
    if (overlay.caretVisible) {
      c.shadowColor = tone(accent, .9); c.shadowBlur = 8;
      c.fillStyle = accent; c.fillRect(left + measured + 2, 19, 2, 25);
    }
    c.restore();
    // Return keycap.
    rounded(c, w - 40, 17, 26, 26, 7);
    c.fillStyle = 'rgba(255,255,255,.08)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1; c.stroke();
    text(c, '↵', w - 34, 36, '500 16px ' + SANS, '#d7dce2');
  } else if (pill) {
    orb(c, 24, 23, 14, accent);
    icon(c, item.icon ?? 'check', 15, 14, 18, tone(accent, 1, .35), 6);
    setSpacing(c, '-0.01em');
    text(c, item.title, 48, 29, '600 16px ' + SANS, '#fbfbf9', w - 62);
  } else if (metric) {
    orb(c, 26, 22, 12, accent);
    icon(c, item.icon ?? 'trend', 18, 14, 16, tone(accent, 1, .35), 6);
    setSpacing(c, '0.01em');
    text(c, item.title, 46, 27, '600 14px ' + SANS, '#e9ecef', w - 60);
    const value = (item.metricPrefix ?? '') + overlay.currentMetricValue.toLocaleString('en-US') + (item.metricSuffix ?? '');
    setSpacing(c, '-0.03em');
    c.save(); c.shadowColor = tone(accent, .35); c.shadowBlur = 14;
    const vg = c.createLinearGradient(0, 40, 0, 72);
    vg.addColorStop(0, '#ffffff'); vg.addColorStop(1, tone(accent, 1, .55));
    text(c, value, 17, 71, '650 38px ' + MONO, vg, w - 34);
    c.restore();
    setSpacing(c, '0px');
    const barWidth = (w - 36) * overlay.barFillProgress;
    for (const [yy, fraction, color, lit] of [[83, 1, accent, true], [97, Math.max(0, Math.min(1, item.comparisonRatio ?? .25)), '#8f979f', false]] as const) {
      rounded(c, 18, yy, w - 36, 6, 3); c.fillStyle = 'rgba(0,0,0,.35)'; c.fill();
      c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1; c.stroke();
      const fw = barWidth * fraction;
      if (fw > 0) {
        c.save();
        if (lit) { c.shadowColor = tone(color, .75); c.shadowBlur = 10; }
        const bg = c.createLinearGradient(18, 0, 18 + fw, 0);
        bg.addColorStop(0, tone(color, lit ? .75 : .8, lit ? -.1 : 0)); bg.addColorStop(1, tone(color, 1, lit ? .25 : 0));
        rounded(c, 18, yy, fw, 6, 3); c.fillStyle = bg; c.fill();
        c.restore();
        if (lit && fw > 6) { c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(18 + fw - 3, yy + 3, 2, 0, Math.PI * 2); c.fill(); }
      }
    }
    text(c, item.subtitle ?? 'Comparison', 18, 121, '500 11px ' + SANS, '#aeb6be', w - 36);
  } else {
    emblem(c, 15, 15, 40, 11, accent);
    icon(c, item.icon ?? 'bell', 23, 23, 24, '#fff', 4);
    setSpacing(c, '0.08em');
    text(c, (item.appName ?? 'Notification').toUpperCase(), 68, 28, '600 10.5px ' + SANS, 'rgba(225,230,238,.72)', w - 136);
    setSpacing(c, '0px');
    c.textAlign = 'right';
    text(c, item.badgeText ?? '', w - 16, 28, '500 11px ' + SANS, 'rgba(215,220,226,.65)', 46);
    c.textAlign = 'left';
    setSpacing(c, '-0.015em');
    text(c, item.title, 68, 52, '650 19px ' + SANS, '#fbfbfb', w - 84);
    setSpacing(c, '0px');
    text(c, item.subtitle ?? '', 68, 74, '500 14px ' + SANS, 'rgba(222,226,231,.82)', w - 84);
  }
  c.restore();
}
