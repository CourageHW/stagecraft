import type { PaintContext } from './canvas';

type Ink = string;
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
export const sans = 'Inter, Arial, sans-serif';
export const mono = '"IBM Plex Mono", Menlo, monospace';
export const serif = 'Georgia, serif';

/** A small shared display list vocabulary keeps canvas and embedded SVG artwork identical. */
export class ScreenArt {
  private shapes: string[] = [];
  private gradients = new Map<string, CanvasGradient>();
  private serial = 0;
  constructor(private ctx: PaintContext | null) {}

  gradient(x: number, y: number, x2: number, y2: number, colors: string[]): Ink {
    const id = 'paint' + this.serial++;
    const gradient = this.ctx?.createLinearGradient(x, y, x2, y2);
    const stops = colors.map((color, i) => {
      const offset = i / (colors.length - 1);
      gradient?.addColorStop(offset, color);
      return '<stop offset="' + offset + '" stop-color="' + color + '"/>';
    });
    if (gradient) this.gradients.set(id, gradient);
    else this.shapes.push(`<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${x2}" y2="${y2}">${stops.join('')}</linearGradient></defs>`);
    return 'url(#' + id + ')';
  }

  private ink(value: Ink) {
    return this.gradients.get(value.slice(5, -1)) ?? value;
  }

  rect(x: number, y: number, w: number, h: number, fill: Ink, r = 0, stroke?: Ink) {
    if (this.ctx) {
      const c = this.ctx;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fillStyle = this.ink(fill);
      c.fill();
      if (stroke) { c.strokeStyle = this.ink(stroke); c.lineWidth = 1; c.stroke(); }
    } else this.shapes.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke ?? 'none'}"/>`);
  }

  path(d: string, fill: Ink = 'none', stroke?: Ink, width = 1) {
    if (this.ctx) {
      const c = this.ctx, p = new Path2D(d);
      if (fill !== 'none') { c.fillStyle = this.ink(fill); c.fill(p); }
      if (stroke) { c.strokeStyle = this.ink(stroke); c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(p); }
    } else this.shapes.push(`<path d="${d}" fill="${fill}" stroke="${stroke ?? 'none'}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }

  dot(x: number, y: number, r: number, fill: Ink) {
    if (this.ctx) {
      this.ctx.beginPath(); this.ctx.arc(x, y, r, 0, Math.PI * 2); this.ctx.fillStyle = this.ink(fill); this.ctx.fill();
    } else this.shapes.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`);
  }

  text(value: string, x: number, y: number, size: number, fill: Ink, weight = 500, family = sans) {
    if (this.ctx) {
      this.ctx.font = weight + ' ' + size + 'px ' + family;
      this.ctx.fillStyle = this.ink(fill);
      this.ctx.fillText(value, x, y);
    } else this.shapes.push(`<text x="${x}" y="${y}" font-family="${escape(family)}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escape(value)}</text>`);
  }

  svg(w: number, h: number, viewW: number, viewH: number) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${viewW} ${viewH}" preserveAspectRatio="none">${this.shapes.join('')}</svg>`;
  }
}
