import type { PaintContext } from './canvas';

type Ink = string;
type Stop = string | readonly [number, string];
export type Align = 'start' | 'middle' | 'end';
export interface TextStyle { align?: Align; tracking?: number; opacity?: number }

const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const r2 = (n: number) => Math.round(n * 100) / 100;
export const sans = 'Inter, -apple-system, "SF Pro Display", "Segoe UI", Arial, sans-serif';
export const mono = '"JetBrains Mono", "IBM Plex Mono", Menlo, monospace';
export const serif = '"Iowan Old Style", "Times New Roman", Georgia, serif';

/**
 * A small shared display list vocabulary keeps canvas and embedded SVG artwork identical.
 * Every primitive paints straight to a 2D context when one is given, or records an SVG
 * element otherwise, so the fallback vector carries the exact same composition.
 */
export class ScreenArt {
  private shapes: string[] = [];
  private gradients = new Map<string, CanvasGradient>();
  private serial = 0;
  private clips = 0;
  constructor(private ctx: PaintContext | null) {}

  private stops(colors: readonly Stop[]) {
    return colors.map((stop, i) => typeof stop === 'string' ? [i / Math.max(1, colors.length - 1), stop] as const : stop);
  }

  private register(gradient: CanvasGradient | undefined, svg: (id: string, stops: string) => string, colors: readonly Stop[]): Ink {
    const id = 'paint' + this.serial++;
    const stops = this.stops(colors).map(([offset, color]) => {
      gradient?.addColorStop(offset, color);
      return `<stop offset="${r2(offset)}" stop-color="${color}"/>`;
    }).join('');
    if (gradient) this.gradients.set(id, gradient);
    else this.shapes.push(`<defs>${svg(id, stops)}</defs>`);
    return 'url(#' + id + ')';
  }

  /** Linear gradient in user space. Stops are evenly spaced colors or explicit [offset, color] pairs. */
  gradient(x: number, y: number, x2: number, y2: number, colors: readonly Stop[]): Ink {
    return this.register(this.ctx?.createLinearGradient(x, y, x2, y2),
      (id, s) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${r2(x)}" y1="${r2(y)}" x2="${r2(x2)}" y2="${r2(y2)}">${s}</linearGradient>`, colors);
  }

  /** Circular radial gradient centred at (x, y). */
  radial(x: number, y: number, r: number, colors: readonly Stop[]): Ink {
    return this.register(this.ctx?.createRadialGradient(x, y, 0, x, y, r),
      (id, s) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}">${s}</radialGradient>`, colors);
  }

  /** A soft light pool: an eased radial falloff of the `rgb` triple ("52,211,153") to transparent. */
  glow(x: number, y: number, r: number, rgb: string, alpha: number, sx = 1, sy = 1) {
    const ink = this.radial(0, 0, 1, [[0, `rgba(${rgb},${alpha})`], [.35, `rgba(${rgb},${r2(alpha * .5)})`], [.7, `rgba(${rgb},${r2(alpha * .14)})`], [1, `rgba(${rgb},0)`]]);
    this.transformed(x, y, r * sx, r * sy, () => this.dot(0, 0, 1, ink));
  }

  private transformed(x: number, y: number, sx: number, sy: number, paint: () => void) {
    if (this.ctx) {
      this.ctx.save(); this.ctx.translate(x, y); this.ctx.scale(sx, sy); paint(); this.ctx.restore();
    } else {
      const start = this.shapes.length;
      paint();
      const inner = this.shapes.splice(start).join('');
      this.shapes.push(`<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(sx)} ${r2(sy)})">${inner}</g>`);
    }
  }

  /** Paint `body` inside a rounded rectangle clip. */
  clip(x: number, y: number, w: number, h: number, r: number, body: () => void) {
    if (this.ctx) {
      const c = this.ctx;
      c.save(); c.beginPath(); c.roundRect(x, y, w, h, r); c.clip(); body(); c.restore();
    } else {
      const id = 'clip' + this.clips++, start = this.shapes.length;
      body();
      const inner = this.shapes.splice(start).join('');
      this.shapes.push(`<defs><clipPath id="${id}"><rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="${r2(r)}"/></clipPath></defs><g clip-path="url(#${id})">${inner}</g>`);
    }
  }

  private ink(value: Ink) {
    return this.gradients.get(value.slice(5, -1)) ?? value;
  }

  rect(x: number, y: number, w: number, h: number, fill: Ink, r = 0, stroke?: Ink, strokeWidth = 1) {
    if (this.ctx) {
      const c = this.ctx;
      c.beginPath();
      c.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
      if (fill !== 'none') { c.fillStyle = this.ink(fill); c.fill(); }
      if (stroke) { c.strokeStyle = this.ink(stroke); c.lineWidth = strokeWidth; c.stroke(); }
    } else this.shapes.push(`<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" rx="${r2(Math.min(r, w / 2, h / 2))}" fill="${fill}" stroke="${stroke ?? 'none'}" stroke-width="${strokeWidth}"/>`);
  }

  path(d: string, fill: Ink = 'none', stroke?: Ink, width = 1) {
    if (this.ctx) {
      const c = this.ctx, p = new Path2D(d);
      if (fill !== 'none') { c.fillStyle = this.ink(fill); c.fill(p); }
      if (stroke) { c.strokeStyle = this.ink(stroke); c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(p); }
    } else this.shapes.push(`<path d="${d}" fill="${fill}" stroke="${stroke ?? 'none'}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  dot(x: number, y: number, r: number, fill: Ink, stroke?: Ink, strokeWidth = 1) {
    if (this.ctx) {
      const c = this.ctx;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
      if (fill !== 'none') { c.fillStyle = this.ink(fill); c.fill(); }
      if (stroke) { c.strokeStyle = this.ink(stroke); c.lineWidth = strokeWidth; c.stroke(); }
    } else this.shapes.push(`<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="${fill}" stroke="${stroke ?? 'none'}" stroke-width="${strokeWidth}"/>`);
  }

  text(value: string, x: number, y: number, size: number, fill: Ink, weight = 500, family = sans, style: TextStyle = {}) {
    const { align = 'start', tracking = 0, opacity = 1 } = style;
    if (this.ctx) {
      const c = this.ctx;
      c.save();
      c.font = weight + ' ' + size + 'px ' + family;
      c.fillStyle = this.ink(fill);
      c.globalAlpha *= opacity;
      c.textAlign = align === 'middle' ? 'center' : align === 'end' ? 'right' : 'left';
      if (tracking && 'letterSpacing' in c) c.letterSpacing = tracking + 'px';
      c.fillText(value, x, y);
      c.restore();
    } else {
      const extra = (align !== 'start' ? ` text-anchor="${align}"` : '') + (tracking ? ` letter-spacing="${tracking}"` : '') + (opacity !== 1 ? ` opacity="${opacity}"` : '');
      this.shapes.push(`<text x="${r2(x)}" y="${r2(y)}" font-family="${escape(family)}" font-size="${size}" font-weight="${weight}" fill="${fill}"${extra}>${escape(value)}</text>`);
    }
  }

  svg(w: number, h: number, viewW: number, viewH: number) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${viewW} ${viewH}" preserveAspectRatio="none">${this.shapes.join('')}</svg>`;
  }
}

/** Catmull-Rom spline through the points, expressed as cubic Bézier segments. */
export function spline(points: readonly (readonly [number, number])[], tension = 1): string {
  if (!points.length) return '';
  let d = `M${r2(points[0][0])} ${r2(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const k = tension / 6;
    d += ` C${r2(p1[0] + (p2[0] - p0[0]) * k)} ${r2(p1[1] + (p2[1] - p0[1]) * k)} ${r2(p2[0] - (p3[0] - p1[0]) * k)} ${r2(p2[1] - (p3[1] - p1[1]) * k)} ${r2(p2[0])} ${r2(p2[1])}`;
  }
  return d;
}
