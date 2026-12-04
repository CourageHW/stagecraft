import type { BackgroundConfig, BackgroundPresetId } from './types';
import { createSurface, RasterCache, type Surface, type PaintContext } from './canvas';

export const BACKGROUND_PRESETS: Record<
  Exclude<BackgroundPresetId, 'custom'>,
  Omit<BackgroundConfig, 'preset'>
> = {
  'obsidian-aurora': {
    primaryColor: '#09090b',
    secondaryColor: '#172554',
    accentColor: '#f97316',
    noiseOpacity: 0.04,
    vignette: 0.45,
    spotlightIntensity: 0.6,
    paddingRatio: 0.12,
  },
  'warm-studio': {
    primaryColor: '#1c1917',
    secondaryColor: '#431407',
    accentColor: '#fb923c',
    noiseOpacity: 0.035,
    vignette: 0.4,
    spotlightIntensity: 0.55,
    paddingRatio: 0.12,
  },
  'editorial-sand': {
    primaryColor: '#f5f5f0',
    secondaryColor: '#e7e5dc',
    accentColor: '#ea580c',
    noiseOpacity: 0.025,
    vignette: 0.15,
    spotlightIntensity: 0.35,
    paddingRatio: 0.13,
  },
  'sunset-ray': {
    primaryColor: '#0f172a',
    secondaryColor: '#7c2d12',
    accentColor: '#38bdf8',
    noiseOpacity: 0.04,
    vignette: 0.45,
    spotlightIntensity: 0.65,
    paddingRatio: 0.12,
  },
  'blueprint-noir': {
    primaryColor: '#020617',
    secondaryColor: '#0f172a',
    accentColor: '#38bdf8',
    noiseOpacity: 0.03,
    vignette: 0.5,
    spotlightIntensity: 0.5,
    paddingRatio: 0.12,
  },
  'emerald-carbon': {
    primaryColor: '#050b09',
    secondaryColor: '#064e3b',
    accentColor: '#34d399',
    noiseOpacity: 0.04,
    vignette: 0.45,
    spotlightIntensity: 0.55,
    paddingRatio: 0.12,
  },
  'titanium-mist': {
    primaryColor: '#18181b',
    secondaryColor: '#27272a',
    accentColor: '#e4e4e7',
    noiseOpacity: 0.03,
    vignette: 0.35,
    spotlightIntensity: 0.5,
    paddingRatio: 0.12,
  },
};

export function applyBackgroundPreset(
  preset: Exclude<BackgroundPresetId, 'custom'>,
  currentPadding?: number,
): BackgroundConfig {
  const base = BACKGROUND_PRESETS[preset];
  return {
    preset,
    ...base,
    paddingRatio: currentPadding ?? base.paddingRatio,
  };
}

const backgrounds = new RasterCache<Surface>(10_000_000);
let grainTile: Surface | undefined;

function noise() {
  if (grainTile) return grainTile;
  const tile = createSurface(151, 151);
  const ctx = tile.getContext('2d')!;
  const data = ctx.createImageData(tile.width, tile.height);
  let seed = 0x57a9e;
  for (let i = 0; i < data.data.length; i += 4) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const gray = seed & 255;
    data.data.set([gray, gray, gray, 255], i);
  }
  ctx.putImageData(data, 0, 0);
  grainTile = tile;
  return tile;
}

function paintBackground(ctx: PaintContext, w: number, h: number, bg: BackgroundConfig) {
  const base = ctx.createLinearGradient(0, h, w * .83, 0);
  base.addColorStop(0, bg.secondaryColor);
  base.addColorStop(.51, bg.primaryColor);
  base.addColorStop(1, bg.secondaryColor);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  function glow(x: number, y: number, rx: number, ry: number, angle: number, color: string, alpha: number) {
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.rotate(angle);
    ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(.36, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.globalAlpha = alpha;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  glow(.27, -.04, .86, .52, -.23, bg.accentColor, bg.spotlightIntensity * .73);
  glow(.94, .84, .72, .47, -.48, bg.secondaryColor, .89);
  glow(.76, .98, .49, .32, -.36, bg.accentColor, bg.spotlightIntensity * .39);
  glow(.02, -.15, .72, .16, .49, '#fff2da', bg.spotlightIntensity * .18);
  if (bg.preset === 'blueprint-noir') {
    const pitch = Math.max(12, Math.min(w, h) / 19);
    ctx.lineWidth = Math.max(.6, pitch / 48);
    ctx.strokeStyle = 'rgba(117,193,236,.13)';
    ctx.beginPath();
    for (let x = w % pitch / 2; x < w; x += pitch) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = h % pitch / 2; y < h; y += pitch) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  }
  const v = ctx.createRadialGradient(w * .5, h * .47, Math.min(w, h) * .22, w * .5, h * .5, Math.hypot(w, h) * .57);
  v.addColorStop(0, 'transparent');
  v.addColorStop(1, '#020208');
  ctx.globalAlpha = bg.vignette;
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  if (bg.noiseOpacity > 0) {
    ctx.globalAlpha = Math.min(1, bg.noiseOpacity);
    ctx.fillStyle = ctx.createPattern(noise(), 'repeat')!;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = 1;
}

export function renderBackground(ctx: PaintContext, w: number, h: number, bg: BackgroundConfig) {
  const key = JSON.stringify([w, h, bg]);
  let layer = backgrounds.get(key);
  if (!layer) {
    layer = createSurface(w, h);
    const paint = layer.getContext('2d');
    if (!paint) return;
    paintBackground(paint, w, h, bg);
    backgrounds.set(key, layer, w * h);
  }
  ctx.drawImage(layer, 0, 0, w, h);
}
