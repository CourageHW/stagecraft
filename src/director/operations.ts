import {
  ASPECT_DIMENSIONS,
  BACKGROUND_PRESETS,
  TEMPLATE_META_LIST,
  applyBackgroundPreset,
  createSpringConfig,
  createTemplateScene,
} from '../core';
import type {
  AspectRatioPreset,
  BackgroundPresetId,
  CameraKeyframe,
  CursorKeyframe,
  DeviceFrameStyle,
  HookOverlayItem,
  HookOverlayKind,
  OverlayIconId,
  SceneDocument,
  SlideMedia,
  SpringConfig,
  SpringPresetId,
  TemplateId,
} from '../core/types';
import type { ApplyOperationsResult, SceneOperation } from './types';

/* ------------------------------------------------------------------ */
/* Limits & catalogues                                                 */
/* ------------------------------------------------------------------ */

export const DIRECTOR_LIMITS = {
  durationSec: [3, 20],
  zoom: [0.75, 3.2],
  focus: [0.05, 0.95],
  rotateXY: [-35, 35],
  rotateZ: [-20, 20],
  paddingRatio: [0.06, 0.28],
  keyframeMergeWindowSec: 0.15,
  cursorMergeWindowSec: 0.05,
  minOverlaySec: 0.3,
} as const;

type SpringPreset = Exclude<SpringPresetId, 'custom'>;

const TEMPLATE_IDS = new Set<TemplateId>(TEMPLATE_META_LIST.map((t) => t.id));
const ASPECTS = new Set<AspectRatioPreset>(Object.keys(ASPECT_DIMENSIONS) as AspectRatioPreset[]);
const FRAMES = new Set<DeviceFrameStyle>(['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none']);
const NAMED_BACKDROPS = new Set(Object.keys(BACKGROUND_PRESETS) as Exclude<BackgroundPresetId, 'custom'>[]);
const SPRINGS = new Set<SpringPreset>(['silky', 'snappy', 'bouncy', 'cinema']);
const OVERLAY_KINDS = new Set<HookOverlayKind>(['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare']);
const ICONS = new Set<OverlayIconId>(['stripe', 'star', 'bolt', 'check', 'bell', 'search', 'trend']);

export const FRAME_LABELS: Record<DeviceFrameStyle, string> = {
  'macos-dark': 'macOS Dark',
  'arc-browser': 'Arc Browser',
  'iphone-pro': 'iPhone 16 Pro',
  'floating-glass': 'Floating Glass',
  none: 'Frameless',
};

export const BACKDROP_LABELS: Record<BackgroundPresetId, string> = {
  'obsidian-aurora': 'Obsidian Aurora',
  'warm-studio': 'Warm Studio',
  'editorial-sand': 'Editorial Sand',
  'sunset-ray': 'Sunset Ray',
  'blueprint-noir': 'Blueprint Noir',
  'emerald-carbon': 'Emerald Carbon',
  'titanium-mist': 'Titanium Mist',
  custom: 'Custom',
};

const KIND_LABELS: Record<HookOverlayKind, string> = {
  'notification-card': 'Notification',
  'search-bar': 'Search Bar',
  'metric-badge': 'Metric Badge',
  'callout-pill': 'Callout',
  'wipe-compare': 'Before/After Wipe',
};

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const clip = (s: string, n = 34) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

/* ------------------------------------------------------------------ */
/* Primitive sanitisers                                                */
/* ------------------------------------------------------------------ */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Coerces numbers and numeric strings ("1.8", "2s", "1.8x") to finite numbers. */
export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    const n = parseFloat(value.replace(/,/g, ''));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const round = (v: number, digits = 3) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

const fmt = (v: number, digits = 1) => v.toFixed(digits);

function cleanText(value: unknown, max = 120): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const s = String(value).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : undefined;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function cleanColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (HEX.test(v)) return v.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(v)) return '#' + v.toLowerCase();
  return undefined;
}

function springPreset(value: unknown): SpringPreset | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.toLowerCase().trim() as SpringPreset;
  return SPRINGS.has(v) ? v : undefined;
}

function sanitizeSpring(value: unknown, fallback: SpringPreset = 'silky'): SpringConfig {
  const preset = springPreset(value);
  if (preset) return createSpringConfig(preset);
  if (value && typeof value === 'object') {
    const v = value as Partial<SpringConfig>;
    const named = springPreset(v.preset);
    if (named) return createSpringConfig(named);
    const stiffness = toNumber(v.stiffness), damping = toNumber(v.damping), mass = toNumber(v.mass);
    if (stiffness !== undefined && damping !== undefined) {
      return {
        preset: 'custom',
        stiffness: clamp(stiffness, 10, 1000),
        damping: clamp(damping, 0, 120),
        mass: clamp(mass ?? 1, 0.1, 10),
      };
    }
  }
  return createSpringConfig(fallback);
}

let idCounter = 0;
/** Unique, collision-resistant ids for freshly generated track items. */
export function directorId(prefix: string): string {
  idCounter = (idCounter + 1) % 1_000_000;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}${rand}`;
}

/** Shallow-structural clone: every nested object we might mutate is copied, big strings are shared. */
export function cloneScene(doc: SceneDocument): SceneDocument {
  return {
    ...doc,
    background: { ...doc.background },
    slides: doc.slides.map((s) => ({ ...s })),
    cameraTrack: doc.cameraTrack.map((k) => ({ ...k, spring: { ...k.spring } })),
    cursorTrack: doc.cursorTrack.map((k) => ({ ...k })),
    overlayTrack: doc.overlayTrack.map((o) => ({ ...o, position: { ...o.position } })),
    watermark: { ...doc.watermark },
  };
}

const byTime = <T extends { timeSec: number }>(a: T, b: T) => a.timeSec - b.timeSec;

/* ------------------------------------------------------------------ */
/* Track helpers                                                       */
/* ------------------------------------------------------------------ */

function retimeTracks(doc: SceneDocument, nextDuration: number): void {
  const prev = doc.durationSec;
  if (!(prev > 0) || prev === nextDuration) return;
  const k = nextDuration / prev;
  const t = (v: number) => round(clamp(v * k, 0, nextDuration), 3);
  doc.cameraTrack = doc.cameraTrack.map((c) => ({ ...c, timeSec: t(c.timeSec) })).sort(byTime);
  doc.cursorTrack = doc.cursorTrack.map((c) => ({ ...c, timeSec: t(c.timeSec) })).sort(byTime);
  doc.overlayTrack = doc.overlayTrack.map((o) => ({ ...o, startSec: t(o.startSec), endSec: t(o.endSec) }));
}

function buildCamera(raw: Record<string, unknown>, duration: number, fallbackSpring?: SpringConfig): Omit<CameraKeyframe, 'id'> | null {
  const time = toNumber(raw.timeSec);
  if (time === undefined) return null;
  const [zMin, zMax] = DIRECTOR_LIMITS.zoom;
  const [fMin, fMax] = DIRECTOR_LIMITS.focus;
  const [rMin, rMax] = DIRECTOR_LIMITS.rotateXY;
  const [zrMin, zrMax] = DIRECTOR_LIMITS.rotateZ;
  return {
    timeSec: round(clamp(time, 0, duration)),
    zoom: round(clamp(toNumber(raw.zoom) ?? 1, zMin, zMax)),
    focusX: round(clamp(toNumber(raw.focusX) ?? 0.5, fMin, fMax)),
    focusY: round(clamp(toNumber(raw.focusY) ?? 0.5, fMin, fMax)),
    rotateXDeg: round(clamp(toNumber(raw.rotateXDeg) ?? 0, rMin, rMax), 2),
    rotateYDeg: round(clamp(toNumber(raw.rotateYDeg) ?? 0, rMin, rMax), 2),
    rotateZDeg: round(clamp(toNumber(raw.rotateZDeg) ?? 0, zrMin, zrMax), 2),
    spring: raw.spring !== undefined || raw.springPreset !== undefined
      ? sanitizeSpring(raw.spring ?? raw.springPreset)
      : fallbackSpring ?? createSpringConfig('silky'),
  };
}

function buildCursor(raw: Record<string, unknown>, duration: number): Omit<CursorKeyframe, 'id'> | null {
  const time = toNumber(raw.timeSec);
  if (time === undefined) return null;
  const clicked = raw.clicked === true;
  const style = raw.style === 'hand' || raw.style === 'pointer' ? raw.style : clicked ? 'hand' : 'pointer';
  return {
    timeSec: round(clamp(time, 0, duration)),
    x: round(clamp(toNumber(raw.x) ?? 0.5, 0, 1)),
    y: round(clamp(toNumber(raw.y) ?? 0.5, 0, 1)),
    clicked,
    visible: raw.visible === false ? false : true,
    style,
  };
}

function pickSecondarySlide(doc: SceneDocument, warnings: string[]): string {
  const other = doc.slides.find((s) => s.id !== doc.activeSlideId);
  if (other) return other.id;
  const active = doc.slides.find((s) => s.id === doc.activeSlideId);
  const theme = active?.proceduralTheme === 'benchmark-after' ? 'benchmark-before' : 'benchmark-after';
  const slide: SlideMedia = {
    id: directorId('slide-' + theme),
    label: theme === 'benchmark-after' ? 'After (demo)' : 'Before (demo)',
    kind: 'procedural',
    proceduralTheme: theme,
    naturalWidth: 1600,
    naturalHeight: 1000,
  };
  doc.slides = [...doc.slides, slide];
  warnings.push('Before/After wipe needs a second slide — added a demo "after" slide you can replace.');
  return slide.id;
}

interface OverlayDefaults {
  position: { x: number; y: number };
  title: string;
  fields: Partial<HookOverlayItem>;
}

function overlayDefaults(kind: HookOverlayKind, doc: SceneDocument): OverlayDefaults {
  const vertical = doc.aspectRatio === '9:16';
  switch (kind) {
    case 'notification-card':
      return {
        position: { x: 0.5, y: vertical ? 0.13 : 0.17 },
        title: 'Payment received',
        fields: { appName: 'Stripe', subtitle: '$2,480.00 arrived in your account.', badgeText: 'now', icon: 'stripe', accentColor: '#9384ff' },
      };
    case 'search-bar':
      return {
        position: { x: 0.5, y: 0.45 },
        title: 'Search',
        fields: { typingQuery: 'How do I turn screenshots into launch videos?', icon: 'search', accentColor: '#e7c79e' },
      };
    case 'metric-badge':
      return {
        position: { x: 0.58, y: vertical ? 0.8 : 0.78 },
        title: 'Faster responses',
        fields: { metricValue: 8, metricSuffix: '×', comparisonRatio: 0.16, subtitle: 'vs. legacy', icon: 'bolt', accentColor: '#b1ee99' },
      };
    case 'callout-pill':
      return {
        position: { x: 0.69, y: vertical ? 0.84 : 0.78 },
        title: 'Key insight',
        fields: { icon: 'trend', accentColor: '#a7e4c5' },
      };
    case 'wipe-compare':
      return {
        position: { x: 0.5, y: 0.5 },
        title: 'After',
        fields: { subtitle: 'Before', accentColor: '#a8ed91' },
      };
  }
}

function buildOverlay(raw: Record<string, unknown>, doc: SceneDocument, warnings: string[]): Omit<HookOverlayItem, 'id'> | null {
  const kind = raw.kind as HookOverlayKind;
  if (!OVERLAY_KINDS.has(kind)) {
    warnings.push(`Unknown overlay kind "${String(raw.kind)}" skipped.`);
    return null;
  }
  const d = doc.durationSec;
  const def = overlayDefaults(kind, doc);
  const start = clamp(toNumber(raw.startSec) ?? 0.6, 0, Math.max(0, d - DIRECTOR_LIMITS.minOverlaySec));
  const defaultEnd = kind === 'wipe-compare' ? d - 0.1 : start + 3;
  const end = clamp(toNumber(raw.endSec) ?? defaultEnd, start + DIRECTOR_LIMITS.minOverlaySec, d);
  const pos = (raw.position && typeof raw.position === 'object' ? raw.position : {}) as Record<string, unknown>;
  const item: Omit<HookOverlayItem, 'id'> = {
    kind,
    startSec: round(start),
    endSec: round(end),
    position: {
      x: round(clamp(toNumber(pos.x) ?? def.position.x, 0, 1)),
      y: round(clamp(toNumber(pos.y) ?? def.position.y, 0, 1)),
    },
    title: cleanText(raw.title, 80) ?? def.title,
    ...def.fields,
  };
  const scale = toNumber(raw.scale);
  if (scale !== undefined) item.scale = round(clamp(scale, 0.4, 2.5));
  const str = (k: 'subtitle' | 'appName' | 'badgeText' | 'typingQuery' | 'metricPrefix' | 'metricSuffix', max: number) => {
    if (raw[k] === undefined) return;
    const v = typeof raw[k] === 'string' ? (raw[k] as string).replace(/\s+/g, ' ').slice(0, max) : cleanText(raw[k], max);
    if (v !== undefined) item[k] = v;
  };
  str('subtitle', 120);
  str('appName', 40);
  str('badgeText', 24);
  str('typingQuery', 160);
  str('metricPrefix', 6);
  str('metricSuffix', 8);
  const color = cleanColor(raw.accentColor);
  if (color) item.accentColor = color;
  if (typeof raw.icon === 'string' && ICONS.has(raw.icon as OverlayIconId)) item.icon = raw.icon as OverlayIconId;
  const metric = toNumber(raw.metricValue);
  if (metric !== undefined) item.metricValue = round(clamp(metric, -1e12, 1e12), 4);
  const ratio = toNumber(raw.comparisonRatio);
  if (ratio !== undefined) item.comparisonRatio = round(clamp(ratio, 0.02, 1));
  if (kind === 'search-bar' && !cleanText(item.typingQuery)) item.typingQuery = def.fields.typingQuery;
  if (kind === 'wipe-compare') {
    const requested = typeof raw.secondarySlideId === 'string' && doc.slides.some((s) => s.id === raw.secondarySlideId)
      ? (raw.secondarySlideId as string)
      : undefined;
    item.secondarySlideId = requested ?? pickSecondarySlide(doc, warnings);
  }
  return item;
}

function overlayLabel(o: Omit<HookOverlayItem, 'id'>): string {
  switch (o.kind) {
    case 'notification-card':
      return `+ ${o.appName ? `${o.appName} ` : ''}Notification`;
    case 'search-bar':
      return `+ Search Bar “${clip(o.typingQuery ?? o.title)}”`;
    case 'metric-badge':
      return `+ Metric ${o.metricPrefix ?? ''}${o.metricValue ?? ''}${o.metricSuffix ?? ''}`.trimEnd();
    case 'callout-pill':
      return `+ Callout “${clip(o.title)}”`;
    case 'wipe-compare':
      return '+ Before/After Wipe';
  }
}

/** Ensures a camera/cursor track covers t=0 and t=duration (seamless loop back to the opening pose). */
function anchorEndpoints<T extends { timeSec: number }>(track: T[], duration: number, makeId: () => string): (T & { id: string })[] {
  const sorted = [...track].sort(byTime);
  if (!sorted.length) return [];
  const withIds = sorted.map((k) => ({ ...k, id: makeId() }));
  if (withIds[0].timeSec > 0.001) withIds.unshift({ ...withIds[0], timeSec: 0, id: makeId() });
  const last = withIds[withIds.length - 1];
  if (last.timeSec < duration - 0.001) withIds.push({ ...withIds[0], timeSec: duration, id: makeId() });
  // De-duplicate keyframes that collapsed onto the same instant after clamping.
  return withIds.filter((k, i) => i === 0 || Math.abs(k.timeSec - withIds[i - 1].timeSec) > 0.0005);
}

/* ------------------------------------------------------------------ */
/* Main reducer                                                        */
/* ------------------------------------------------------------------ */

/**
 * Applies director operations to a scene. Pure: the input document is never mutated.
 * Every value is clamped to the engine's valid ranges; malformed operations are skipped with a warning.
 */
export function applySceneOperations(input: SceneDocument, ops: SceneOperation[] | unknown): ApplyOperationsResult {
  let doc = cloneScene(input);
  const appliedLabels: string[] = [];
  const warnings: string[] = [];
  const list = Array.isArray(ops) ? ops : [];
  if (!Array.isArray(ops)) warnings.push('Operations must be an array.');

  for (const rawOp of list) {
    if (!rawOp || typeof rawOp !== 'object') {
      warnings.push('Skipped a non-object operation.');
      continue;
    }
    const op = rawOp as Record<string, unknown> & { type?: unknown };
    switch (op.type) {
      case 'switch_template': {
        const templateId = op.templateId as TemplateId;
        if (!TEMPLATE_IDS.has(templateId)) {
          warnings.push(`Unknown template "${String(op.templateId)}".`);
          break;
        }
        const active = doc.slides.find((s) => s.id === doc.activeSlideId);
        const next = cloneScene(createTemplateScene(templateId));
        next.id = doc.id;
        next.watermark = { ...doc.watermark };
        let kept = false;
        if (op.preserveMedia !== false && active?.kind === 'image') {
          const replacedId = next.slides[0]?.id;
          next.slides = [{ ...active }, ...next.slides.slice(1)];
          next.activeSlideId = active.id;
          next.overlayTrack = next.overlayTrack.map((o) =>
            o.secondarySlideId === replacedId ? { ...o, secondarySlideId: next.slides[1]?.id } : o,
          );
          kept = true;
        }
        doc = next;
        const meta = TEMPLATE_META_LIST.find((t) => t.id === templateId);
        appliedLabels.push(`Template → ${meta?.name ?? templateId}${kept ? ' (kept your screenshot)' : ''}`);
        break;
      }
      case 'set_title': {
        const title = cleanText(op.title, 120);
        if (!title) {
          warnings.push('Empty title ignored.');
          break;
        }
        doc.title = title;
        appliedLabels.push(`Title → “${title}”`);
        break;
      }
      case 'set_aspect_ratio': {
        const aspect = op.aspectRatio as AspectRatioPreset;
        if (!ASPECTS.has(aspect)) {
          warnings.push(`Unsupported aspect ratio "${String(op.aspectRatio)}".`);
          break;
        }
        doc.aspectRatio = aspect;
        appliedLabels.push(`Aspect → ${ASPECT_DIMENSIONS[aspect].shortLabel}`);
        break;
      }
      case 'set_device_frame': {
        const frame = op.deviceFrame as DeviceFrameStyle;
        if (!FRAMES.has(frame)) {
          warnings.push(`Unknown device frame "${String(op.deviceFrame)}".`);
          break;
        }
        doc.deviceFrame = frame;
        const url = cleanText(op.browserUrl, 200);
        if (url) doc.browserUrl = url.replace(/^https?:\/\//i, '');
        appliedLabels.push(`Frame → ${FRAME_LABELS[frame]}${url ? ` · ${doc.browserUrl}` : ''}`);
        break;
      }
      case 'set_backdrop': {
        const preset = op.preset as BackgroundPresetId;
        const named = NAMED_BACKDROPS.has(preset as Exclude<BackgroundPresetId, 'custom'>);
        if (!named && preset !== 'custom') {
          warnings.push(`Unknown backdrop "${String(op.preset)}".`);
          break;
        }
        const [pMin, pMax] = DIRECTOR_LIMITS.paddingRatio;
        const padding = toNumber(op.paddingRatio);
        const base = named
          ? applyBackgroundPreset(preset as Exclude<BackgroundPresetId, 'custom'>, doc.background.paddingRatio)
          : { ...doc.background, preset: 'custom' as const };
        const primary = cleanColor(op.primaryColor), secondary = cleanColor(op.secondaryColor), accent = cleanColor(op.accentColor);
        doc.background = {
          ...base,
          ...(primary ? { primaryColor: primary } : {}),
          ...(secondary ? { secondaryColor: secondary } : {}),
          ...(accent ? { accentColor: accent } : {}),
          paddingRatio: round(clamp(padding ?? base.paddingRatio, pMin, pMax)),
        };
        const custom = [primary, secondary, accent].filter(Boolean).length;
        appliedLabels.push(`Backdrop → ${BACKDROP_LABELS[preset]}${custom ? ` + ${custom} custom color${custom > 1 ? 's' : ''}` : ''}`);
        break;
      }
      case 'set_timing': {
        const duration = toNumber(op.durationSec);
        const fps = toNumber(op.fps);
        if (duration === undefined && fps === undefined) {
          warnings.push('set_timing needs durationSec or fps.');
          break;
        }
        if (duration !== undefined) {
          const [dMin, dMax] = DIRECTOR_LIMITS.durationSec;
          const next = round(clamp(duration, dMin, dMax), 2);
          if (next !== duration) warnings.push(`Duration clamped to ${next}s (allowed ${dMin}–${dMax}s).`);
          retimeTracks(doc, next);
          doc.durationSec = next;
          appliedLabels.push(`Duration → ${fmt(next)}s`);
        }
        if (fps !== undefined) {
          doc.fps = fps >= 45 ? 60 : 30;
          appliedLabels.push(`FPS → ${doc.fps}`);
        }
        break;
      }
      case 'set_polish': {
        const parts: string[] = [];
        const unit = (k: 'shadowIntensity' | 'glassReflection' | 'motionBlur', label: string) => {
          const v = toNumber(op[k]);
          if (v === undefined) return;
          doc[k] = round(clamp(v, 0, 1), 2);
          parts.push(`${label} ${Math.round(doc[k] * 100)}%`);
        };
        unit('shadowIntensity', 'Shadow');
        unit('glassReflection', 'Reflection');
        unit('motionBlur', 'Motion Blur');
        if (typeof op.watermarkEnabled === 'boolean') {
          doc.watermark = { ...doc.watermark, enabled: op.watermarkEnabled };
          parts.push(`Watermark ${op.watermarkEnabled ? 'on' : 'off'}`);
        }
        const wm = cleanText(op.watermarkText, 60);
        if (wm) {
          doc.watermark = { ...doc.watermark, text: wm };
          parts.push(`Watermark “${wm}”`);
        }
        if (!parts.length) warnings.push('set_polish had nothing to change.');
        else appliedLabels.push(`Polish → ${parts.join(', ')}`);
        break;
      }
      case 'add_camera_keyframe': {
        const nearbyIdx = (() => {
          const t = toNumber(op.timeSec);
          if (t === undefined) return -1;
          const ct = clamp(t, 0, doc.durationSec);
          return doc.cameraTrack.findIndex((k) => Math.abs(k.timeSec - ct) <= DIRECTOR_LIMITS.keyframeMergeWindowSec);
        })();
        const existing = nearbyIdx >= 0 ? doc.cameraTrack[nearbyIdx] : undefined;
        const raw: Record<string, unknown> = {
          ...op,
          rotateXDeg: op.rotateXDeg ?? existing?.rotateXDeg,
          rotateYDeg: op.rotateYDeg ?? existing?.rotateYDeg,
          rotateZDeg: op.rotateZDeg ?? existing?.rotateZDeg,
          springPreset: op.springPreset,
        };
        if (raw.springPreset === undefined) delete raw.springPreset;
        const built = buildCamera(raw, doc.durationSec, existing?.spring ? { ...existing.spring } : undefined);
        if (!built) {
          warnings.push('Camera keyframe needs a numeric timeSec.');
          break;
        }
        const tilt = built.rotateXDeg || built.rotateYDeg || built.rotateZDeg ? ' · 3D tilt' : '';
        if (existing) {
          const track = [...doc.cameraTrack];
          track[nearbyIdx] = { ...built, id: existing.id };
          doc.cameraTrack = track.sort(byTime);
          appliedLabels.push(`↻ Zoom ${fmt(built.zoom)}× @ ${fmt(built.timeSec)}s${tilt}`);
        } else {
          doc.cameraTrack = [...doc.cameraTrack, { ...built, id: directorId('cam') }].sort(byTime);
          appliedLabels.push(`+ Zoom ${fmt(built.zoom)}× @ ${fmt(built.timeSec)}s${tilt}`);
        }
        break;
      }
      case 'add_cursor_click': {
        const built = buildCursor({ ...op, clicked: op.clicked !== false, visible: true }, doc.durationSec);
        if (!built) {
          warnings.push('Cursor click needs a numeric timeSec.');
          break;
        }
        let track = doc.cursorTrack.filter((k) => Math.abs(k.timeSec - built.timeSec) > DIRECTOR_LIMITS.cursorMergeWindowSec);
        const prev = [...track].sort(byTime).filter((k) => k.timeSec < built.timeSec).pop();
        let approached = false;
        if (!prev || prev.visible === false) {
          const approachTime = round(Math.max(prev ? prev.timeSec + 0.05 : 0, built.timeSec - 0.6));
          if (approachTime < built.timeSec - 0.05) {
            track = [
              ...track,
              {
                id: directorId('cur'),
                timeSec: approachTime,
                x: round(clamp(built.x - 0.14, 0.02, 0.98)),
                y: round(clamp(built.y + 0.12, 0.02, 0.98)),
                clicked: false,
                visible: true,
                style: 'pointer',
              },
            ];
            approached = true;
          }
        }
        doc.cursorTrack = [...track, { ...built, id: directorId('cur') }].sort(byTime);
        appliedLabels.push(
          `+ ${built.clicked ? 'Click' : 'Cursor'} (${fmt(built.x, 2)}, ${fmt(built.y, 2)}) @ ${fmt(built.timeSec)}s${approached ? ' + approach' : ''}`,
        );
        break;
      }
      case 'add_overlay': {
        const built = buildOverlay(op, doc, warnings);
        if (!built) break;
        doc.overlayTrack = [...doc.overlayTrack, { ...built, id: directorId('ovl') }];
        appliedLabels.push(overlayLabel(built));
        break;
      }
      case 'clear_overlays': {
        const kind = op.kind as HookOverlayKind | undefined;
        if (kind !== undefined && !OVERLAY_KINDS.has(kind)) {
          warnings.push(`Unknown overlay kind "${String(kind)}".`);
          break;
        }
        const before = doc.overlayTrack.length;
        doc.overlayTrack = kind ? doc.overlayTrack.filter((o) => o.kind !== kind) : [];
        const removed = before - doc.overlayTrack.length;
        appliedLabels.push(
          `− Cleared ${removed} ${kind ? KIND_LABELS[kind].toLowerCase() : 'overlay'}${removed === 1 ? '' : 's'}`,
        );
        break;
      }
      case 'set_all_springs': {
        const preset = springPreset(op.springPreset);
        if (!preset) {
          warnings.push(`Unknown spring preset "${String(op.springPreset)}".`);
          break;
        }
        doc.cameraTrack = doc.cameraTrack.map((k) => ({ ...k, spring: createSpringConfig(preset) }));
        appliedLabels.push(`Springs → ${cap(preset)} (${doc.cameraTrack.length} keyframes)`);
        break;
      }
      case 'set_living_motion': {
        const allowed = new Set(['none', 'steam-pour', 'studio-caustics', 'ambient-cinematic']);
        const kind = typeof op.kind === 'string' && allowed.has(op.kind) ? op.kind : null;
        if (!kind) {
          warnings.push(`Unknown living motion "${String(op.kind)}".`);
          break;
        }
        const intensity = typeof op.intensity === 'number' && Number.isFinite(op.intensity)
          ? Math.max(0, Math.min(1, op.intensity))
          : (doc.livingMotion?.intensity ?? 0.8);
        doc.livingMotion = { kind: kind as NonNullable<SceneDocument['livingMotion']>['kind'], intensity };
        const names: Record<string, string> = {
          none: 'Off',
          'steam-pour': 'Steam & Pour',
          'studio-caustics': 'Studio Caustics',
          'ambient-cinematic': 'Cinema Dust',
        };
        appliedLabels.push(`Living FX → ${names[kind]}`);
        break;
      }
      case 'apply_storyboard': {
        const d = doc.durationSec;
        const camRaw = Array.isArray(op.cameraTrack) ? (op.cameraTrack as Record<string, unknown>[]) : [];
        const cams = camRaw
          .map((k) => (k && typeof k === 'object' ? buildCamera(k, d) : null))
          .filter((k): k is Omit<CameraKeyframe, 'id'> => !!k);
        const parts: string[] = [];
        if (cams.length) {
          doc.cameraTrack = anchorEndpoints(cams, d, () => directorId('cam'));
          parts.push(`${doc.cameraTrack.length} camera`);
        } else {
          warnings.push('Storyboard had no valid camera keyframes — camera track kept.');
        }
        if (Array.isArray(op.cursorTrack)) {
          const curs = (op.cursorTrack as Record<string, unknown>[])
            .map((k) => (k && typeof k === 'object' ? buildCursor(k, d) : null))
            .filter((k): k is Omit<CursorKeyframe, 'id'> => !!k);
          doc.cursorTrack = anchorEndpoints(curs, d, () => directorId('cur')).map((k, i, arr) =>
            // the synthetic loop-back keyframe should glide home, not click again
            i === arr.length - 1 && i > 0 ? { ...k, clicked: false } : k,
          );
          parts.push(`${doc.cursorTrack.length} cursor`);
        }
        if (Array.isArray(op.overlayTrack)) {
          const ovs = (op.overlayTrack as Record<string, unknown>[])
            .map((o) => (o && typeof o === 'object' ? buildOverlay(o, doc, warnings) : null))
            .filter((o): o is Omit<HookOverlayItem, 'id'> => !!o);
          doc.overlayTrack = ovs.map((o) => ({ ...o, id: directorId('ovl') }));
          parts.push(`${doc.overlayTrack.length} overlay`);
        }
        if (parts.length) appliedLabels.push(`Storyboard → ${parts.join(' · ')} keys`);
        break;
      }
      default:
        warnings.push(`Unknown operation "${String(op.type)}" skipped.`);
    }
  }

  return { doc, appliedLabels, warnings };
}
