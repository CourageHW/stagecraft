import {
  applyBackgroundPreset,
  createSpringConfig,
  type AspectRatioPreset,
  type SceneDocument,
} from '../core';

export type SamplePhotoId = 'studio-headphones' | 'espresso-craft';

export interface SamplePhotoMeta {
  id: SamplePhotoId;
  label: string;
  hint: string;
  url: string;
  naturalWidth: number;
  naturalHeight: number;
}

export const SAMPLE_PHOTOS: SamplePhotoMeta[] = [
  {
    id: 'studio-headphones',
    label: 'Headphones Ad',
    hint: 'Real product photo → 3D floating glass commercial',
    url: './samples/studio-headphones.jpg',
    naturalWidth: 1280,
    naturalHeight: 720,
  },
  {
    id: 'espresso-craft',
    label: 'Espresso Ad',
    hint: 'Editorial lifestyle photo → warm macro cinema pan',
    url: './samples/espresso-craft.jpg',
    naturalWidth: 1280,
    naturalHeight: 720,
  },
];

export function buildPhotoCommercialScene(
  sampleId: SamplePhotoId,
  imageDataUrl: string,
  aspectRatio: AspectRatioPreset = '16:9',
): SceneDocument {
  const meta = SAMPLE_PHOTOS.find((p) => p.id === sampleId) ?? SAMPLE_PHOTOS[0];
  const slideId = `photo-${meta.id}`;

  if (meta.id === 'espresso-craft') {
    return {
      version: 1,
      id: 'photo-espresso-commercial',
      title: 'Artisan Espresso Commercial',
      templateId: 'keynote-glide',
      durationSec: 8,
      fps: 60,
      aspectRatio,
      deviceFrame: 'floating-glass',
      shadowIntensity: 0.88,
      glassReflection: 0.42,
      motionBlur: 0.25,
      background: applyBackgroundPreset('warm-studio', 0.1),
      slides: [
        {
          id: slideId,
          label: meta.label,
          kind: 'image',
          imageDataUrl,
          naturalWidth: meta.naturalWidth,
          naturalHeight: meta.naturalHeight,
        },
      ],
      activeSlideId: slideId,
      cameraTrack: [
        {
          id: 'ec-0',
          timeSec: 0,
          zoom: 0.94,
          focusX: 0.5,
          focusY: 0.52,
          rotateXDeg: 14,
          rotateYDeg: -17,
          rotateZDeg: -1.2,
          spring: createSpringConfig('cinema'),
        },
        {
          id: 'ec-1',
          timeSec: 1.5,
          zoom: 1.85,
          focusX: 0.52,
          focusY: 0.72,
          rotateXDeg: 5,
          rotateYDeg: 9,
          rotateZDeg: 0.5,
          spring: createSpringConfig('cinema'),
        },
        {
          id: 'ec-2',
          timeSec: 4.1,
          zoom: 1.65,
          focusX: 0.53,
          focusY: 0.43,
          rotateXDeg: -4,
          rotateYDeg: -11,
          rotateZDeg: -0.6,
          spring: createSpringConfig('silky'),
        },
        {
          id: 'ec-3',
          timeSec: 6.4,
          zoom: 0.98,
          focusX: 0.5,
          focusY: 0.5,
          rotateXDeg: 11,
          rotateYDeg: 13,
          rotateZDeg: 0.8,
          spring: createSpringConfig('cinema'),
        },
      ],
      cursorTrack: [
        { id: 'ec-cur-0', timeSec: 0, x: 0.5, y: 0.5, visible: false },
        { id: 'ec-cur-1', timeSec: 8, x: 0.5, y: 0.5, visible: false },
      ],
      overlayTrack: [
        {
          id: 'ec-ov-1',
          kind: 'callout-pill',
          startSec: 1.1,
          endSec: 4.5,
          position: { x: 0.24, y: 0.22 },
          title: '9-Bar PID Extraction · 93°C',
          icon: 'bolt',
          accentColor: '#fb923c',
        },
        {
          id: 'ec-ov-2',
          kind: 'notification-card',
          startSec: 3.6,
          endSec: 7.2,
          position: { x: 0.74, y: 0.78 },
          appName: 'Atelier Roasters',
          title: 'Single-Origin Reserve',
          subtitle: 'Hand-calibrated crema · Ships worldwide',
          badgeText: '€890',
          icon: 'star',
          accentColor: '#f59e0b',
        },
      ],
      livingMotion: { kind: 'steam-pour', intensity: 0.85 },
      watermark: { enabled: false, text: 'Stagecraft' },
    };
  }

  return {
    version: 1,
    id: 'photo-headphones-commercial',
    title: 'Titanium Studio Headphones',
    templateId: 'keynote-glide',
    durationSec: 8,
    fps: 60,
    aspectRatio,
    deviceFrame: 'floating-glass',
    shadowIntensity: 0.9,
    glassReflection: 0.46,
    motionBlur: 0.25,
    background: applyBackgroundPreset('obsidian-aurora', 0.1),
    slides: [
      {
        id: slideId,
        label: meta.label,
        kind: 'image',
        imageDataUrl,
        naturalWidth: meta.naturalWidth,
        naturalHeight: meta.naturalHeight,
      },
    ],
    activeSlideId: slideId,
    cameraTrack: [
      {
        id: 'hp-0',
        timeSec: 0,
        zoom: 0.94,
        focusX: 0.5,
        focusY: 0.52,
        rotateXDeg: 15,
        rotateYDeg: -18,
        rotateZDeg: -1.4,
        spring: createSpringConfig('cinema'),
      },
      {
        id: 'hp-1',
        timeSec: 1.4,
        zoom: 1.9,
        focusX: 0.44,
        focusY: 0.56,
        rotateXDeg: 6,
        rotateYDeg: 10,
        rotateZDeg: 0.7,
        spring: createSpringConfig('cinema'),
      },
      {
        id: 'hp-2',
        timeSec: 4.0,
        zoom: 1.72,
        focusX: 0.63,
        focusY: 0.58,
        rotateXDeg: -5,
        rotateYDeg: -12,
        rotateZDeg: -0.6,
        spring: createSpringConfig('silky'),
      },
      {
        id: 'hp-3',
        timeSec: 6.4,
        zoom: 0.98,
        focusX: 0.5,
        focusY: 0.5,
        rotateXDeg: 11,
        rotateYDeg: 14,
        rotateZDeg: 0.9,
        spring: createSpringConfig('cinema'),
      },
    ],
    cursorTrack: [
      { id: 'hp-cur-0', timeSec: 0, x: 0.5, y: 0.5, visible: false },
      { id: 'hp-cur-1', timeSec: 8, x: 0.5, y: 0.5, visible: false },
    ],
    overlayTrack: [
      {
        id: 'hp-ov-1',
        kind: 'callout-pill',
        startSec: 1.0,
        endSec: 4.4,
        position: { x: 0.27, y: 0.22 },
        title: 'Grade-5 Titanium · 40h Spatial Audio',
        icon: 'bolt',
        accentColor: '#38bdf8',
      },
      {
        id: 'hp-ov-2',
        kind: 'notification-card',
        startSec: 3.5,
        endSec: 7.2,
        position: { x: 0.73, y: 0.78 },
        appName: 'Verified Launch',
        title: '4.9 ★ · 2,840 Reviews',
        subtitle: 'Machined acoustic shell · Pre-orders live',
        badgeText: '$349',
        icon: 'star',
        accentColor: '#34d399',
      },
    ],
    livingMotion: { kind: 'studio-caustics', intensity: 0.72 },
    watermark: { enabled: false, text: 'Stagecraft' },
  };
}

const dataUrlCache = new Map<SamplePhotoId, string>();

export async function fetchSamplePhotoDataUrl(sampleId: SamplePhotoId): Promise<string> {
  const cached = dataUrlCache.get(sampleId);
  if (cached) return cached;
  const meta = SAMPLE_PHOTOS.find((p) => p.id === sampleId);
  if (!meta) throw new Error(`Unknown sample photo: ${sampleId}`);
  const res = await fetch(meta.url);
  if (!res.ok) throw new Error(`Failed to load sample photo (${res.status})`);
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read sample photo'));
    reader.readAsDataURL(blob);
  });
  dataUrlCache.set(sampleId, dataUrl);
  return dataUrl;
}
