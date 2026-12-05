import { ASPECT_DIMENSIONS, type SceneDocument } from '../core';

type Fields = Record<string, unknown>;

function invalid(path: string): never {
  throw new TypeError(`Invalid Stagecraft scene field: ${path}`);
}
function fields(value: unknown, path: string): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(path);
  return value as Fields;
}
function strings(obj: Fields, keys: string[], path: string) {
  for (const key of keys) if (typeof obj[key] !== 'string') invalid(`${path}.${key}`);
}
function numbers(obj: Fields, keys: string[], path: string) {
  for (const key of keys) if (!Number.isFinite(obj[key])) invalid(`${path}.${key}`);
}
function choice(value: unknown, allowed: readonly unknown[], path: string) {
  if (!allowed.includes(value)) invalid(path);
}
function items(doc: Fields, key: string, verify: (item: Fields, path: string) => void) {
  const array = doc[key];
  if (!Array.isArray(array)) invalid(key);
  const ids = new Set();
  array.forEach((value, index) => {
    const path = `${key}[${index}]`;
    const item = fields(value, path);
    strings(item, ['id'], path);
    if (ids.has(item.id)) invalid(`${path}.id`);
    ids.add(item.id);
    verify(item, path);
  });
  return ids;
}

export function serializeSceneJson(doc: SceneDocument): string {
  return JSON.stringify(doc, null, 2);
}

export function parseSceneJson(json: string): SceneDocument {
  const value: unknown = JSON.parse(json);
  const doc = fields(value, 'document');
  choice(doc.version, [1], 'version');
  strings(doc, ['id', 'title', 'activeSlideId'], 'document');
  numbers(doc, ['durationSec', 'shadowIntensity', 'glassReflection', 'motionBlur'], 'document');
  if (Number(doc.durationSec) <= 0) invalid('durationSec');
  choice(doc.fps, [30, 60], 'fps');
  choice(doc.aspectRatio, Object.keys(ASPECT_DIMENSIONS), 'aspectRatio');
  choice(doc.templateId, ['keynote-glide', 'ios-revenue-hook', 'search-opener', 'kinetic-metrics', 'before-after-wipe'], 'templateId');
  choice(doc.deviceFrame, ['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none'], 'deviceFrame');
  if (doc.browserUrl !== undefined) strings(doc, ['browserUrl'], 'document');
  const bg = fields(doc.background, 'background');
  strings(bg, ['preset', 'primaryColor', 'secondaryColor', 'accentColor'], 'background');
  numbers(bg, ['noiseOpacity', 'vignette', 'spotlightIntensity', 'paddingRatio'], 'background');
  const watermark = fields(doc.watermark, 'watermark');
  strings(watermark, ['text'], 'watermark');
  choice(watermark.enabled, [true, false], 'watermark.enabled');
  const slides = items(doc, 'slides', (s, path) => {
    choice(s.kind, ['image', 'procedural', 'video'], path + '.kind');
    strings(s, ['label'], path);
    numbers(s, ['naturalWidth', 'naturalHeight'], path);
    if (Number(s.naturalWidth) <= 0 || Number(s.naturalHeight) <= 0) invalid(path + '.naturalSize');
    if (s.imageDataUrl !== undefined) strings(s, ['imageDataUrl'], path);
    if (s.videoUrl !== undefined) strings(s, ['videoUrl'], path);
    if (s.posterDataUrl !== undefined) strings(s, ['posterDataUrl'], path);
    if (s.videoDurationSec !== undefined) numbers(s, ['videoDurationSec'], path);
    if (s.videoLoop !== undefined) choice(s.videoLoop, [true, false], path + '.videoLoop');
    if (s.videoPlaybackRate !== undefined) numbers(s, ['videoPlaybackRate'], path);
    if (s.videoTrimStartSec !== undefined) numbers(s, ['videoTrimStartSec'], path);
    if (s.proceduralTheme !== undefined) choice(s.proceduralTheme, ['saas-analytics', 'fintech-mobile', 'ai-search', 'commerce-checkout', 'benchmark-before', 'benchmark-after'], path + '.proceduralTheme');
  });
  if (doc.livingMotion !== undefined) {
    const lm = fields(doc.livingMotion, 'livingMotion');
    choice(lm.kind, ['none', 'steam-pour', 'studio-caustics', 'ambient-cinematic'], 'livingMotion.kind');
    numbers(lm, ['intensity'], 'livingMotion');
  }
  if (!slides.has(doc.activeSlideId)) invalid('activeSlideId');
  items(doc, 'cameraTrack', (k, path) => {
    numbers(k, ['timeSec', 'zoom', 'focusX', 'focusY', 'rotateXDeg', 'rotateYDeg', 'rotateZDeg'], path);
    const spring = fields(k.spring, path + '.spring');
    choice(spring.preset, ['silky', 'snappy', 'bouncy', 'cinema', 'custom'], path + '.spring.preset');
    numbers(spring, ['stiffness', 'damping', 'mass'], path + '.spring');
  });
  items(doc, 'cursorTrack', (k, path) => {
    numbers(k, ['timeSec', 'x', 'y'], path);
    for (const key of ['clicked', 'visible']) if (k[key] !== undefined) choice(k[key], [true, false], path + '.' + key);
    if (k.style !== undefined) choice(k.style, ['pointer', 'hand'], path + '.style');
  });
  items(doc, 'overlayTrack', (k, path) => {
    choice(k.kind, ['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare'], path + '.kind');
    strings(k, ['title'], path);
    numbers(k, ['startSec', 'endSec'], path);
    numbers(fields(k.position, path + '.position'), ['x', 'y'], path + '.position');
    for (const key of ['appName', 'subtitle', 'badgeText', 'accentColor', 'typingQuery', 'metricPrefix', 'metricSuffix', 'secondarySlideId', 'icon']) {
      if (k[key] !== undefined) strings(k, [key], path);
    }
    for (const key of ['scale', 'metricValue', 'comparisonRatio']) if (k[key] !== undefined) numbers(k, [key], path);
  });
  return value as SceneDocument;
}

export function encodeSceneToUrlParam(doc: SceneDocument): string {
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 0x4000) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 0x4000)));
  }
  return btoa(parts.join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSceneFromUrlParam(encoded: string): SceneDocument | null {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const raw = atob(padded);
    // Early studio links stored percent-encoded JSON in standard base64.
    if (raw.startsWith('%7B')) return parseSceneJson(decodeURIComponent(raw));
    return parseSceneJson(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
