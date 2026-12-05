import {
  ASPECT_DIMENSIONS,
  BACKGROUND_PRESETS,
  TEMPLATE_META_LIST,
  createSpringConfig,
  createTemplateScene,
  type AspectRatioPreset,
  type BackgroundConfig,
  type BackgroundPresetId,
  type CameraKeyframe,
  type CursorKeyframe,
  type DeviceFrameStyle,
  type HookOverlayItem,
  type HookOverlayKind,
  type ProceduralThemeId,
  type SceneDocument,
  type SlideMedia,
  type SpringConfig,
  type TemplateId,
  type TemplateMeta,
} from '../core';

/* ------------------------------------------------------------------ */
/* Catalogues                                                          */
/* ------------------------------------------------------------------ */

export const TEMPLATE_IDS: TemplateId[] = [
  'keynote-glide',
  'ios-revenue-hook',
  'search-opener',
  'kinetic-metrics',
  'before-after-wipe',
];

const TEMPLATE_FALLBACK_META: Record<TemplateId, TemplateMeta> = {
  'keynote-glide': {
    id: 'keynote-glide',
    name: 'Keynote 3D Glide',
    tagline: 'Apple-style 3D perspective zoom & silky cursor choreography',
    badge: 'Flagship',
    recommendedAspect: '16:9',
  },
  'ios-revenue-hook': {
    id: 'ios-revenue-hook',
    name: 'iOS Revenue Hook',
    tagline: 'Vertical fintech reveal with a frosted Stripe notification',
    badge: 'Reels',
    recommendedAspect: '9:16',
  },
  'search-opener': {
    id: 'search-opener',
    name: 'Search Opener',
    tagline: 'Spotlight search typing hook into an AI answer',
    badge: 'Hook',
    recommendedAspect: '16:9',
  },
  'kinetic-metrics': {
    id: 'kinetic-metrics',
    name: 'Kinetic Metrics',
    tagline: 'Racing odometer numbers & comparison bars',
    badge: 'Data',
    recommendedAspect: '1:1',
  },
  'before-after-wipe': {
    id: 'before-after-wipe',
    name: 'Before / After Wipe',
    tagline: 'Glowing laser split between legacy and new',
    badge: 'Compare',
    recommendedAspect: 'readme',
  },
};

export const TEMPLATE_SHORT_LABEL: Record<TemplateId, string> = {
  'keynote-glide': 'Keynote Glide',
  'ios-revenue-hook': 'iOS Revenue',
  'search-opener': 'Search Opener',
  'kinetic-metrics': 'Kinetic Metrics',
  'before-after-wipe': 'Before/After',
};

export function getTemplateMeta(id: TemplateId): TemplateMeta {
  const fromCore = Array.isArray(TEMPLATE_META_LIST)
    ? TEMPLATE_META_LIST.find((m) => m.id === id)
    : undefined;
  return fromCore ?? TEMPLATE_FALLBACK_META[id];
}

export const ASPECT_IDS: AspectRatioPreset[] = ['16:9', '9:16', '1:1', 'readme'];

export const PROCEDURAL_THEMES: { id: ProceduralThemeId; label: string; hint: string }[] = [
  { id: 'saas-analytics', label: 'SaaS Analytics', hint: 'Linear-grade dashboard' },
  { id: 'fintech-mobile', label: 'Fintech Mobile', hint: 'iOS card & revenue' },
  { id: 'ai-search', label: 'AI Search', hint: 'Spotlight answer UI' },
  { id: 'commerce-checkout', label: 'Checkout', hint: 'Conversion flow' },
  { id: 'benchmark-before', label: 'Before UI', hint: 'Legacy perf' },
  { id: 'benchmark-after', label: 'After UI', hint: 'Optimized perf' },
];

export const DEVICE_FRAMES: { id: DeviceFrameStyle; label: string; hint: string }[] = [
  { id: 'macos-dark', label: 'macOS Dark', hint: 'Traffic-light window' },
  { id: 'arc-browser', label: 'Arc', hint: 'Browser + URL bar' },
  { id: 'iphone-pro', label: 'iPhone 16 Pro', hint: 'Titanium bezel' },
  { id: 'floating-glass', label: 'Floating Glass', hint: 'Frosted slab' },
  { id: 'none', label: 'None', hint: 'Bare screen' },
];

export const BACKGROUND_LABELS: Record<Exclude<BackgroundPresetId, 'custom'>, string> = {
  'obsidian-aurora': 'Obsidian Aurora',
  'warm-studio': 'Warm Studio',
  'editorial-sand': 'Editorial Sand',
  'sunset-ray': 'Sunset Ray',
  'blueprint-noir': 'Blueprint Noir',
  'emerald-carbon': 'Emerald Carbon',
  'titanium-mist': 'Titanium Mist',
};

export const SPRING_IDS: Exclude<SpringConfig['preset'], 'custom'>[] = [
  'silky',
  'snappy',
  'bouncy',
  'cinema',
];

export const OVERLAY_KIND_LABEL: Record<HookOverlayKind, string> = {
  'notification-card': 'Notification',
  'search-bar': 'Search Typing',
  'metric-badge': 'Metric Card',
  'callout-pill': 'Callout Pill',
  'wipe-compare': 'Before/After Wipe',
};

/* ------------------------------------------------------------------ */
/* Ids & numeric helpers                                               */
/* ------------------------------------------------------------------ */

export function uid(prefix = 'id'): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rnd}`;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const round = (v: number, step = 0.01) => Math.round(v / step) * step;

function safeSpring(preset: Exclude<SpringConfig['preset'], 'custom'>): SpringConfig {
  try {
    return createSpringConfig(preset);
  } catch {
    return { preset, stiffness: 170, damping: 22, mass: 1 };
  }
}

function safeBackground(preset: Exclude<BackgroundPresetId, 'custom'>): BackgroundConfig {
  const base = BACKGROUND_PRESETS?.[preset];
  return {
    preset,
    primaryColor: base?.primaryColor ?? '#09090b',
    secondaryColor: base?.secondaryColor ?? '#172554',
    accentColor: base?.accentColor ?? '#f97316',
    noiseOpacity: base?.noiseOpacity ?? 0.04,
    vignette: base?.vignette ?? 0.45,
    spotlightIntensity: base?.spotlightIntensity ?? 0.6,
    paddingRatio: base?.paddingRatio ?? 0.12,
  };
}

/* ------------------------------------------------------------------ */
/* Fallback scene (used if the engine cannot build a template)        */
/* ------------------------------------------------------------------ */

export function proceduralSlide(theme: ProceduralThemeId): SlideMedia {
  const meta = PROCEDURAL_THEMES.find((t) => t.id === theme);
  const mobile = theme === 'fintech-mobile';
  return {
    id: `slide-${theme}`,
    label: meta?.label ?? theme,
    kind: 'procedural',
    proceduralTheme: theme,
    naturalWidth: mobile ? 1179 : 1600,
    naturalHeight: mobile ? 2556 : 1000,
  };
}

export function buildFallbackScene(templateId: TemplateId = 'keynote-glide'): SceneDocument {
  const meta = getTemplateMeta(templateId);
  const slide = proceduralSlide(templateId === 'ios-revenue-hook' ? 'fintech-mobile' : 'saas-analytics');
  const silky = safeSpring('silky');
  const snappy = safeSpring('snappy');
  const cinema = safeSpring('cinema');
  const cameraTrack: CameraKeyframe[] = [
    { id: uid('cam'), timeSec: 0, zoom: 0.95, focusX: 0.5, focusY: 0.5, rotateXDeg: 14, rotateYDeg: -20, rotateZDeg: 2, spring: cinema },
    { id: uid('cam'), timeSec: 2.2, zoom: 1.85, focusX: 0.32, focusY: 0.36, rotateXDeg: 6, rotateYDeg: -8, rotateZDeg: 0, spring: snappy },
    { id: uid('cam'), timeSec: 4.8, zoom: 1.55, focusX: 0.7, focusY: 0.62, rotateXDeg: 4, rotateYDeg: 10, rotateZDeg: -1, spring: silky },
    { id: uid('cam'), timeSec: 7, zoom: 1, focusX: 0.5, focusY: 0.5, rotateXDeg: 0, rotateYDeg: 0, rotateZDeg: 0, spring: cinema },
  ];
  const cursorTrack: CursorKeyframe[] = [
    { id: uid('cur'), timeSec: 0.6, x: 0.62, y: 0.78, visible: true, style: 'pointer' },
    { id: uid('cur'), timeSec: 2.3, x: 0.32, y: 0.36, clicked: true, visible: true, style: 'pointer' },
    { id: uid('cur'), timeSec: 4.9, x: 0.7, y: 0.62, clicked: true, visible: true, style: 'hand' },
  ];
  const overlayTrack: HookOverlayItem[] = [
    createOverlay('notification-card', { startSec: 2.6, durationSec: 8 }),
  ];
  return {
    version: 1,
    id: uid('scene'),
    title: meta?.name ?? 'Untitled Launch',
    templateId,
    durationSec: 8,
    fps: 60,
    aspectRatio: meta?.recommendedAspect ?? '16:9',
    deviceFrame: 'macos-dark',
    browserUrl: 'stagecraft.dev/dashboard',
    shadowIntensity: 0.6,
    glassReflection: 0.35,
    motionBlur: 0.3,
    background: safeBackground('obsidian-aurora'),
    slides: [slide],
    activeSlideId: slide.id,
    cameraTrack,
    cursorTrack,
    overlayTrack,
    watermark: { enabled: true, text: 'Made with Stagecraft' },
  };
}

export function safeTemplateScene(templateId: TemplateId): SceneDocument {
  try {
    const doc = createTemplateScene(templateId);
    return sanitizeScene(doc) ?? buildFallbackScene(templateId);
  } catch (err) {
    console.warn('[stagecraft] createTemplateScene failed, using fallback scene', err);
    return buildFallbackScene(templateId);
  }
}

/* ------------------------------------------------------------------ */
/* Overlay defaults                                                    */
/* ------------------------------------------------------------------ */

export function createOverlay(
  kind: HookOverlayKind,
  opts: { startSec: number; durationSec: number; secondarySlideId?: string },
): HookOverlayItem {
  const startSec = round(clamp(opts.startSec, 0, Math.max(0, opts.durationSec - 0.5)), 0.05);
  const endSec = round(clamp(startSec + 2.6, startSec + 0.3, opts.durationSec), 0.05);
  const base = { id: uid('ovl'), kind, startSec, endSec, scale: 1 };
  switch (kind) {
    case 'notification-card':
      return {
        ...base,
        position: { x: 0.5, y: 0.13 },
        appName: 'Stripe',
        title: 'Payment received',
        subtitle: '$2,400.00 from Acme Inc.',
        badgeText: 'now',
        icon: 'stripe',
        accentColor: '#635bff',
      };
    case 'search-bar':
      return {
        ...base,
        position: { x: 0.5, y: 0.2 },
        title: 'Ask anything',
        typingQuery: 'ship a cinematic launch video',
        icon: 'search',
        accentColor: '#38bdf8',
      };
    case 'metric-badge':
      return {
        ...base,
        position: { x: 0.8, y: 0.76 },
        title: 'Monthly revenue',
        subtitle: 'vs. last quarter',
        metricValue: 128400,
        metricPrefix: '$',
        metricSuffix: '',
        badgeText: '+212%',
        comparisonRatio: 0.18,
        icon: 'trend',
        accentColor: '#f97316',
      };
    case 'callout-pill':
      return {
        ...base,
        position: { x: 0.5, y: 0.88 },
        title: 'Built in 3 minutes',
        icon: 'bolt',
        accentColor: '#f97316',
      };
    case 'wipe-compare':
      return {
        ...base,
        position: { x: 0.5, y: 0.5 },
        title: 'Before / After',
        subtitle: 'Legacy → Stagecraft',
        badgeText: '4.2× faster',
        icon: 'check',
        accentColor: '#38bdf8',
        secondarySlideId: opts.secondarySlideId,
      };
  }
}

/* ------------------------------------------------------------------ */
/* Sanitisation (URL hydration, JSON import, engine output)           */
/* ------------------------------------------------------------------ */

const FRAME_SET = new Set<DeviceFrameStyle>(DEVICE_FRAMES.map((f) => f.id));
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function sortTracks(doc: SceneDocument): SceneDocument {
  return {
    ...doc,
    cameraTrack: [...doc.cameraTrack].sort((a, b) => a.timeSec - b.timeSec),
    cursorTrack: [...doc.cursorTrack].sort((a, b) => a.timeSec - b.timeSec),
    overlayTrack: [...doc.overlayTrack].sort((a, b) => a.startSec - b.startSec),
  };
}

export function sanitizeScene(raw: unknown): SceneDocument | null {
  if (!isObj(raw)) return null;
  const slides = Array.isArray(raw.slides)
    ? (raw.slides as unknown[]).filter(
        (s): s is SlideMedia =>
          isObj(s) && typeof s.id === 'string' && (s.kind === 'image' || s.kind === 'procedural' || s.kind === 'video'),
      )
    : [];
  if (slides.length === 0) return null;
  const templateId = TEMPLATE_IDS.includes(raw.templateId as TemplateId)
    ? (raw.templateId as TemplateId)
    : 'keynote-glide';
  const durationSec = clamp(num(raw.durationSec, 8), 3, 15);
  const bgRaw = isObj(raw.background) ? raw.background : {};
  const bgFallback = safeBackground('obsidian-aurora');
  const background: BackgroundConfig = {
    ...bgFallback,
    ...(bgRaw as Partial<BackgroundConfig>),
  };
  const wm = isObj(raw.watermark) ? raw.watermark : {};
  const lmRaw = isObj(raw.livingMotion) ? raw.livingMotion : null;
  const lmKinds = new Set(['none', 'steam-pour', 'studio-caustics', 'ambient-cinematic']);
  const livingMotion =
    lmRaw && typeof lmRaw.kind === 'string' && lmKinds.has(lmRaw.kind)
      ? {
          kind: lmRaw.kind as NonNullable<SceneDocument['livingMotion']>['kind'],
          intensity: clamp(num(lmRaw.intensity, 0.8), 0, 1),
        }
      : undefined;
  const doc: SceneDocument = {
    version: 1,
    id: typeof raw.id === 'string' ? raw.id : uid('scene'),
    title: typeof raw.title === 'string' ? raw.title : 'Untitled Launch',
    templateId,
    durationSec,
    fps: raw.fps === 30 ? 30 : 60,
    aspectRatio: raw.aspectRatio && (raw.aspectRatio as string) in ASPECT_DIMENSIONS
      ? (raw.aspectRatio as AspectRatioPreset)
      : '16:9',
    deviceFrame: FRAME_SET.has(raw.deviceFrame as DeviceFrameStyle)
      ? (raw.deviceFrame as DeviceFrameStyle)
      : 'macos-dark',
    browserUrl: typeof raw.browserUrl === 'string' ? raw.browserUrl : undefined,
    shadowIntensity: clamp(num(raw.shadowIntensity, 0.6), 0, 1),
    glassReflection: clamp(num(raw.glassReflection, 0.35), 0, 1),
    motionBlur: clamp(num(raw.motionBlur, 0.3), 0, 1),
    background,
    slides,
    activeSlideId: slides.some((s) => s.id === raw.activeSlideId)
      ? (raw.activeSlideId as string)
      : slides[0].id,
    cameraTrack: Array.isArray(raw.cameraTrack)
      ? (raw.cameraTrack as unknown[]).filter(
          (k): k is CameraKeyframe => isObj(k) && typeof k.id === 'string' && typeof k.timeSec === 'number',
        ).map((k) => ({ ...k, spring: isObj(k.spring) ? k.spring : safeSpring('silky') }))
      : [],
    cursorTrack: Array.isArray(raw.cursorTrack)
      ? (raw.cursorTrack as unknown[]).filter(
          (k): k is CursorKeyframe => isObj(k) && typeof k.id === 'string' && typeof k.timeSec === 'number',
        )
      : [],
    overlayTrack: Array.isArray(raw.overlayTrack)
      ? (raw.overlayTrack as unknown[]).filter(
          (o): o is HookOverlayItem =>
            isObj(o) && typeof o.id === 'string' && typeof o.startSec === 'number' && isObj(o.position),
        )
      : [],
    ...(livingMotion ? { livingMotion } : {}),
    watermark: {
      enabled: typeof wm.enabled === 'boolean' ? wm.enabled : true,
      text: typeof wm.text === 'string' ? wm.text : 'Made with Stagecraft',
    },
  };
  return sortTracks(doc);
}
