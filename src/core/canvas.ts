export type Surface = HTMLCanvasElement | OffscreenCanvas;
export type PaintContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function createSurface(width: number, height: number): Surface {
  if (typeof document === 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Size-bounded cache for reusable raster layers, with least recently used eviction. */
export class RasterCache<T> {
  private entries = new Map<string, { value: T; pixels: number }>();
  private pixels = 0;
  constructor(private budget: number) {}

  get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, pixels: number) {
    const existing = this.entries.get(key);
    if (existing) {
      this.pixels -= existing.pixels;
      this.entries.delete(key);
    }
    while (this.pixels + pixels > this.budget && this.entries.size) {
      const [oldest, entry] = this.entries.entries().next().value!;
      this.entries.delete(oldest);
      this.pixels -= entry.pixels;
    }
    this.entries.set(key, { value, pixels });
    this.pixels += pixels;
    return value;
  }
}
