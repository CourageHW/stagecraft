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

type RGB = [number, number, number];

function parseColor(color: string): RGB | undefined {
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

/** rgba() string for any parseable colour; falls back to the raw colour at the given alpha. */
function tint(color: string, alpha: number) {
  const rgb = parseColor(color);
  return rgb ? 'rgba(' + rgb.join(',') + ',' + Math.max(0, Math.min(1, alpha)) + ')' : color;
}

function luminance(color: string) {
  const rgb = parseColor(color);
  return rgb ? (rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722) / 255 : 0;
}

const KEY_LIGHT = '#ffdcb0';
const RIM_COBALT = '#2856ff';
const RIM_CYAN = '#4fe3ff';

function paintBackground(ctx: PaintContext, w: number, h: number, bg: BackgroundConfig) {
  const light = luminance(bg.primaryColor) > .55;
  const spot = Math.max(0, Math.min(1, bg.spotlightIntensity));
  const base = ctx.createLinearGradient(0, h, w * .83, 0);
  base.addColorStop(0, bg.secondaryColor);
  base.addColorStop(.51, bg.primaryColor);
  base.addColorStop(1, bg.secondaryColor);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  function glow(x: number, y: number, rx: number, ry: number, angle: number, color: string, alpha: number, core = .36) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate(x * w, y * h);
    ctx.rotate(angle);
    ctx.scale(rx * w, ry * h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(core, color);
    g.addColorStop(1, tint(color, 0));
    ctx.fillStyle = g;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  // Brand colour wash.
  glow(.27, -.04, .86, .52, -.23, bg.accentColor, spot * .5);
  glow(.94, .84, .72, .47, -.48, bg.secondaryColor, .89);
  glow(.76, .98, .49, .32, -.36, bg.accentColor, spot * .26);

  // Curved studio cyclorama: the wall sweeps into the floor along a soft, gently curved horizon.
  const horizon = h * .7, R = h * 2.6;
  ctx.save();
  const wall = ctx.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, light ? 'rgba(0,0,0,.05)' : 'rgba(0,0,0,.28)');
  wall.addColorStop(.72, 'rgba(0,0,0,0)');
  wall.addColorStop(1, light ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.035)');
  ctx.fillStyle = wall; ctx.fillRect(0, 0, w, horizon);
  ctx.translate(w / 2, horizon + R); ctx.scale(Math.max(w, h) * 1.5 / R, 1);
  const floor = ctx.createRadialGradient(0, 0, R * .86, 0, 0, R);
  floor.addColorStop(0, light ? 'rgba(40,30,20,.16)' : 'rgba(0,0,0,.42)');
  floor.addColorStop(.9, light ? 'rgba(40,30,20,.05)' : 'rgba(0,0,0,.16)');
  floor.addColorStop(.975, light ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.028)');
  floor.addColorStop(.992, light ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.05)');
  floor.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = floor; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Multi-pass softbox lighting, added in screen space so it never muddies the base colours.
  ctx.save();
  ctx.globalCompositeOperation = light ? 'soft-light' : 'screen';
  const keyAngle = Math.atan2(.78 * h, .62 * w);
  // Warm volumetric key beam from the upper left: a core, a wide falloff and faint shafts.
  glow(-.02, -.06, .2, .2, 0, KEY_LIGHT, spot * .55, .1);
  glow(.24, .2, .62, .13, keyAngle, KEY_LIGHT, spot * .22, .05);
  glow(.3, .28, .78, .26, keyAngle, KEY_LIGHT, spot * .12, .02);
  for (const [offset, width, alpha] of [[-.07, .028, .07], [.035, .018, .06], [.11, .024, .045]] as const) {
    glow(.27 + offset * .6, .25 - offset, .7, width, keyAngle + offset * .5, '#fff1dc', spot * alpha, .05);
  }
  glow(.47, .66, .34, .09, 0, KEY_LIGHT, spot * .1, .1);
  // Cool cobalt / cyan rim light from the lower right.
  glow(1.04, 1.02, .62, .42, -.6, RIM_COBALT, spot * .42, .08);
  glow(.95, .9, .3, .18, -.6, RIM_CYAN, spot * .16, .06);
  glow(.88, .71, .5, .05, -.08, RIM_CYAN, spot * .05, .1);
  ctx.restore();

  if (bg.preset === 'blueprint-noir') {
    const pitch = Math.max(12, Math.min(w, h) / 19);
    ctx.lineWidth = Math.max(.6, pitch / 48);
    ctx.strokeStyle = 'rgba(117,193,236,.11)';
    ctx.beginPath();
    for (let x = w % pitch / 2; x < w; x += pitch) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = h % pitch / 2; y < h; y += pitch) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  }
  // Photographic edge vignette: slightly stronger at the bottom like a lens falloff onto the floor.
  const v = ctx.createRadialGradient(w * .5, h * .45, Math.min(w, h) * .22, w * .5, h * .5, Math.hypot(w, h) * .57);
  v.addColorStop(0, 'rgba(2,2,8,0)');
  v.addColorStop(.7, 'rgba(2,2,8,.35)');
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

export interface StageAtmosphere {
  timeSec: number;
  camera: { zoom: number; focusX: number; focusY: number; rotateXDeg: number; rotateYDeg: number };
}

// Out-of-focus practicals: [x, y, radius, depth, light]. Depth scales the parallax travel.
const BOKEH: [number, number, number, number, 'key' | 'accent' | 'rim' | 'white'][] = [
  [.1, .2, .07, .9, 'key'],
  [.86, .16, .048, .6, 'accent'],
  [.8, .82, .088, 1.15, 'rim'],
  [.2, .86, .044, .5, 'accent'],
  [.56, .08, .034, .4, 'white'],
  [.95, .5, .058, .8, 'rim'],
  [.04, .6, .052, .7, 'key'],
];

/** Shallow depth-of-field bokeh that drifts opposite to the camera, like an f/1.4 cinema lens. */
function paintBokeh(ctx: PaintContext, w: number, h: number, bg: BackgroundConfig, at: StageAtmosphere) {
  const light = luminance(bg.primaryColor) > .55;
  const strength = Math.max(0, Math.min(1, bg.spotlightIntensity)) * (light ? .45 : 1);
  if (strength <= 0) return;
  const { camera: cam, timeSec: t } = at;
  const m = Math.min(w, h), zoom = Math.max(.2, cam.zoom || 1);
  ctx.save();
  ctx.globalCompositeOperation = light ? 'soft-light' : 'screen';
  BOKEH.forEach(([x, y, r, depth, kind], i) => {
    const color = kind === 'key' ? KEY_LIGHT : kind === 'rim' ? RIM_CYAN : kind === 'white' ? '#eef4ff' : bg.accentColor;
    const px = x * w - (cam.rotateYDeg / 35) * depth * .07 * w - (cam.focusX - .5) * (zoom - 1) * depth * .06 * w
      + Math.sin(t * .23 + i * 1.9) * .008 * w;
    const py = y * h + (cam.rotateXDeg / 35) * depth * .06 * h - (cam.focusY - .5) * (zoom - 1) * depth * .06 * h
      + Math.cos(t * .19 + i * 2.7) * .008 * h;
    const radius = r * m * (1 + (zoom - 1) * .18 * depth);
    const a = strength * (.07 + .05 * ((i * 37) % 5) / 4) * (.85 + .15 * Math.sin(t * .7 + i));
    const g = ctx.createRadialGradient(px, py, 0, px, py, radius);
    g.addColorStop(0, tint(color, a * .55));
    g.addColorStop(.62, tint(color, a * .68));
    g.addColorStop(.86, tint(color, a));
    g.addColorStop(.95, tint(color, a * .45));
    g.addColorStop(1, tint(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, radius, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
}

export function renderBackground(ctx: PaintContext, w: number, h: number, bg: BackgroundConfig, atmosphere?: StageAtmosphere) {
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
  if (atmosphere) paintBokeh(ctx, w, h, bg, atmosphere);
}

/** Exposed for the renderer: CSS colour with alpha, tolerant of hex and rgb() inputs. */
export const withAlpha = tint;

/** True for pale, paper-like backdrops where additive light reads poorly and shadows should be softer. */
export function isLightBackdrop(bg: BackgroundConfig) {
  return luminance(bg.primaryColor) > .55;
}
