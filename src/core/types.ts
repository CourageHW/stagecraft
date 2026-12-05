export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | 'readme';

export interface AspectDimension {
  id: AspectRatioPreset;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
}

export const ASPECT_DIMENSIONS: Record<AspectRatioPreset, AspectDimension> = {
  '16:9': {
    id: '16:9',
    label: '16:9 Landscape (YouTube / Web)',
    shortLabel: '16:9',
    width: 1920,
    height: 1080,
  },
  '9:16': {
    id: '9:16',
    label: '9:16 Vertical (Reels / Shorts)',
    shortLabel: '9:16',
    width: 1080,
    height: 1920,
  },
  '1:1': {
    id: '1:1',
    label: '1:1 Square (Social / Feed)',
    shortLabel: '1:1',
    width: 1080,
    height: 1080,
  },
  readme: {
    id: 'readme',
    label: '2:1 GitHub README Hero',
    shortLabel: 'README',
    width: 1280,
    height: 640,
  },
};

export type SpringPresetId = 'silky' | 'snappy' | 'bouncy' | 'cinema' | 'custom';

export interface SpringConfig {
  preset: SpringPresetId;
  stiffness: number;
  damping: number;
  mass: number;
}

export type DeviceFrameStyle =
  | 'macos-dark'
  | 'arc-browser'
  | 'iphone-pro'
  | 'floating-glass'
  | 'none';

export type BackgroundPresetId =
  | 'obsidian-aurora'
  | 'warm-studio'
  | 'editorial-sand'
  | 'sunset-ray'
  | 'blueprint-noir'
  | 'emerald-carbon'
  | 'titanium-mist'
  | 'custom';

export interface BackgroundConfig {
  preset: BackgroundPresetId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  noiseOpacity: number; // 0..1
  vignette: number; // 0..1
  spotlightIntensity: number; // 0..1
  paddingRatio: number; // 0.06..0.28
}

export type ProceduralThemeId =
  | 'saas-analytics'
  | 'fintech-mobile'
  | 'ai-search'
  | 'commerce-checkout'
  | 'benchmark-before'
  | 'benchmark-after';

export type LivingMotionKind = 'none' | 'steam-pour' | 'studio-caustics' | 'ambient-cinematic';

export interface LivingMotionConfig {
  kind: LivingMotionKind;
  intensity: number; // 0..1
}

export interface SlideMedia {
  id: string;
  label: string;
  kind: 'procedural' | 'image' | 'video';
  proceduralTheme?: ProceduralThemeId;
  imageDataUrl?: string;
  videoUrl?: string;
  posterDataUrl?: string;
  videoDurationSec?: number;
  videoLoop?: boolean;
  videoPlaybackRate?: number;
  videoTrimStartSec?: number;
  naturalWidth: number;
  naturalHeight: number;
}

export interface CameraKeyframe {
  id: string;
  timeSec: number;
  zoom: number; // 0.75..3.2
  focusX: number; // 0..1 normalized device screen X
  focusY: number; // 0..1 normalized device screen Y
  rotateXDeg: number; // -35..35
  rotateYDeg: number; // -35..35
  rotateZDeg: number; // -20..20
  spring: SpringConfig;
}

export interface CursorKeyframe {
  id: string;
  timeSec: number;
  x: number; // 0..1 normalized device screen X
  y: number; // 0..1 normalized device screen Y
  clicked?: boolean;
  visible?: boolean;
  style?: 'pointer' | 'hand';
}

export type HookOverlayKind =
  | 'notification-card'
  | 'search-bar'
  | 'metric-badge'
  | 'callout-pill'
  | 'wipe-compare';

export type OverlayIconId =
  | 'stripe'
  | 'star'
  | 'bolt'
  | 'check'
  | 'bell'
  | 'search'
  | 'trend';

export interface HookOverlayItem {
  id: string;
  kind: HookOverlayKind;
  startSec: number;
  endSec: number;
  position: {
    x: number; // 0..1 normalized stage X
    y: number; // 0..1 normalized stage Y
  };
  scale?: number;
  appName?: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  accentColor?: string;
  icon?: OverlayIconId;
  typingQuery?: string;
  metricValue?: number;
  metricPrefix?: string;
  metricSuffix?: string;
  comparisonRatio?: number; // e.g., 0.18 means competitor bar is 18% of primary
  secondarySlideId?: string;
}

export type TemplateId =
  | 'keynote-glide'
  | 'ios-revenue-hook'
  | 'search-opener'
  | 'kinetic-metrics'
  | 'before-after-wipe';

export interface TemplateMeta {
  id: TemplateId;
  name: string;
  tagline: string;
  badge: string;
  recommendedAspect: AspectRatioPreset;
}

export interface SceneDocument {
  version: 1;
  id: string;
  title: string;
  templateId: TemplateId;
  durationSec: number;
  fps: 30 | 60;
  aspectRatio: AspectRatioPreset;
  deviceFrame: DeviceFrameStyle;
  browserUrl?: string;
  shadowIntensity: number; // 0..1
  glassReflection: number; // 0..1
  motionBlur: number; // 0..1
  background: BackgroundConfig;
  slides: SlideMedia[];
  activeSlideId: string;
  cameraTrack: CameraKeyframe[];
  cursorTrack: CursorKeyframe[];
  overlayTrack: HookOverlayItem[];
  livingMotion?: LivingMotionConfig;
  watermark: {
    enabled: boolean;
    text: string;
  };
}

export interface Point2D {
  x: number;
  y: number;
}

export interface EvaluatedCameraState {
  zoom: number;
  focusX: number;
  focusY: number;
  rotateXDeg: number;
  rotateYDeg: number;
  rotateZDeg: number;
  velocityMagnitude: number;
}

export interface EvaluatedCursorState {
  x: number;
  y: number;
  visible: boolean;
  style: 'pointer' | 'hand';
  pressedScale: number;
  clickRippleProgress: number | null; // 0..1 during active click ring
  velocityX: number;
  velocityY: number;
}

export interface EvaluatedOverlayState {
  item: HookOverlayItem;
  opacity: number;
  scale: number;
  translateY: number;
  typedText: string;
  caretVisible: boolean;
  currentMetricValue: number;
  barFillProgress: number;
  wipeSplitRatio: number; // 0..1
}

export interface EvaluatedSceneState {
  timeSec: number;
  progress: number; // 0..1
  camera: EvaluatedCameraState;
  cursor: EvaluatedCursorState;
  overlays: EvaluatedOverlayState[];
}

export interface StageHitMap {
  /** Top-left, top-right, bottom-right, bottom-left projected corners in canvas pixel coordinates */
  screenQuad: [Point2D, Point2D, Point2D, Point2D];
  /** Maps a pixel coordinate on the canvas back to normalized [0..1] device screen coordinates, or null if outside */
  canvasToNormalizedScreen: (canvasX: number, canvasY: number) => Point2D | null;
  /** Maps a normalized [0..1] device screen coordinate to projected canvas pixel coordinates */
  normalizedScreenToCanvas: (normX: number, normY: number) => Point2D;
}

export type ImageCacheMap = Map<string, CanvasImageSource>;

export interface RenderFrameOptions {
  width: number;
  height: number;
  imageCache?: ImageCacheMap;
  quality?: 'preview' | 'export';
  showTargetReticle?: Point2D | null;
}

export type ExportResolutionScale = '720p' | '1080p' | '4k';

export interface VideoExportOptions {
  format: 'mp4' | 'webm';
  resolution: ExportResolutionScale;
  fps?: 30 | 60;
  onProgress?: (progress01: number, renderedFrames: number, totalFrames: number) => void;
  signal?: AbortSignal;
}

export interface VideoExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
  totalFrames: number;
  engineUsed: 'webcodecs-mp4' | 'webcodecs-webm' | 'mediarecorder-fallback';
}

export interface SvgExportOptions {
  width?: number;
  height?: number;
  keyframeSteps?: number;
  responsiveColorScheme?: boolean;
}

export interface SvgExportResult {
  svgText: string;
  blob: Blob;
  filename: string;
  byteLength: number;
  width: number;
  height: number;
}

export interface PngExportOptions {
  scale?: 1 | 2 | 4;
}

export interface PngExportResult {
  blob: Blob;
  dataUrl: string;
  filename: string;
  width: number;
  height: number;
}
