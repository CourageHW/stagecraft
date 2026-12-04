import { applyBackgroundPreset } from './backgrounds';
import { createSpringConfig } from './spring';
import type {
  CameraKeyframe, CursorKeyframe, HookOverlayItem, ProceduralThemeId, SceneDocument, SlideMedia,
  SpringPresetId, TemplateId, TemplateMeta,
} from './types';

export const TEMPLATE_META_LIST: TemplateMeta[] = [
  { id: 'keynote-glide', name: 'Keynote 3D Glide', tagline: 'Orbit a live revenue dashboard and glide into the details.', badge: 'Flagship', recommendedAspect: '16:9' },
  { id: 'ios-revenue-hook', name: 'iOS Revenue Hook', tagline: 'A banking close-up punctuated by a creator payout.', badge: 'Mobile', recommendedAspect: '9:16' },
  { id: 'search-opener', name: 'Search Opener', tagline: 'One question becomes a workspace synthesis.', badge: 'Spotlight', recommendedAspect: 'readme' },
  { id: 'kinetic-metrics', name: 'Kinetic Metrics', tagline: 'From a production trace to a 38 ms finish.', badge: 'Performance', recommendedAspect: '1:1' },
  { id: 'before-after-wipe', name: 'Before / After Wipe', tagline: 'Sweep the same request across two generations of runtime.', badge: 'Comparison', recommendedAspect: '16:9' },
];

function camera(timeSec: number, zoom: number, focusX: number, focusY: number, rotateXDeg: number,
  rotateYDeg: number, rotateZDeg: number, spring: Exclude<SpringPresetId, 'custom'> = 'cinema'): CameraKeyframe {
  return { id: 'cam-' + timeSec, timeSec, zoom, focusX, focusY, rotateXDeg, rotateYDeg, rotateZDeg, spring: createSpringConfig(spring) };
}
function cursor(timeSec: number, x: number, y: number, clicked = false): CursorKeyframe {
  return { id: 'cursor-' + timeSec, timeSec, x, y, clicked, style: clicked ? 'hand' : 'pointer', visible: true };
}
function hook(id: string, kind: HookOverlayItem['kind'], startSec: number, endSec: number, x: number, y: number,
  title: string, fields: Partial<HookOverlayItem>): HookOverlayItem {
  return { id, kind, startSec, endSec, title, position: { x, y }, ...fields };
}
function slide(theme: ProceduralThemeId, label: string): SlideMedia {
  const phone = theme === 'fintech-mobile';
  return { id: theme, label, kind: 'procedural', proceduralTheme: theme, naturalWidth: phone ? 900 : 1600, naturalHeight: phone ? 1950 : 1000 };
}

export function createTemplateScene(templateId: TemplateId): SceneDocument {
  const meta = TEMPLATE_META_LIST.find(m => m.id === templateId)!;
  const doc: SceneDocument = {
    version: 1, id: 'stage-' + templateId, title: meta.name, templateId, fps: 60, durationSec: 8,
    aspectRatio: meta.recommendedAspect, deviceFrame: 'macos-dark', browserUrl: 'app.meridian.so/overview',
    shadowIntensity: .68, glassReflection: .28, motionBlur: .25, background: applyBackgroundPreset('obsidian-aurora', .09),
    slides: [], activeSlideId: '', cameraTrack: [], cursorTrack: [], overlayTrack: [],
    watermark: { enabled: false, text: 'Made with Stagecraft' },
  };
  switch (templateId) {
    case 'keynote-glide':
      doc.slides = [slide('saas-analytics', 'Meridian revenue overview')];
      doc.cameraTrack = [
        // Low-angle hero reveal → cinema dive onto the revenue metric → macro orbit → CTA → pullback.
        camera(0, .94, .5, .5, 14, -18, -3), camera(1.7, 1.14, .49, .52, 7, -9, -1.5),
        camera(3.4, 1.95, .5, .53, -2, 7, .8), camera(4.4, 2.05, .56, .5, -4, 11, 1.2, 'silky'),
        camera(6.3, 1.8, .8, .74, 4, 14, 1.5, 'silky'), camera(8, .94, .5, .5, 14, -18, -3),
      ];
      doc.cursorTrack = [cursor(0, .21, .72), cursor(1.6, .34, .59), cursor(2.55, .51, .55, true),
        cursor(4.2, .58, .5), cursor(5.9, .91, .797, true), cursor(6.45, .91, .797), cursor(8, .21, .72)];
      doc.overlayTrack = [hook('insight', 'callout-pill', 2.75, 5.08, .69, .78, 'Revenue up 18.6%', { icon: 'trend', accentColor: '#a7e4c5' })];
      break;
    case 'ios-revenue-hook':
      doc.durationSec = 7;
      doc.deviceFrame = 'iphone-pro'; doc.background = applyBackgroundPreset('warm-studio', .105);
      doc.slides = [slide('fintech-mobile', 'Folio reserve account')];
      doc.cameraTrack = [camera(0, .9, .5, .5, 15, -19, -3.5), camera(1.2, 1.18, .5, .45, 6, -6, -1),
        camera(2.8, 1.85, .52, .34, -2, 8, 1.5), camera(4.9, 2, .72, .68, -4, 12, 2, 'silky'),
        camera(7, .9, .5, .5, 15, -19, -3.5)];
      doc.cursorTrack = [cursor(0, .69, .75), cursor(1.3, .68, .58, true), cursor(3.9, .76, .71), cursor(4.7, .79, .72, true), cursor(7, .69, .75)];
      doc.overlayTrack = [hook('payout', 'notification-card', 1.35, 4.45, .5, .19, 'Payout received', {
        appName: 'Stripe', subtitle: '$2,480.00 arrived in your account.', badgeText: 'now', icon: 'stripe', accentColor: '#9384ff',
      })];
      break;
    case 'search-opener':
      doc.durationSec = 6; doc.browserUrl = 'aperture.so/workspace'; doc.deviceFrame = 'arc-browser';
      doc.background = applyBackgroundPreset('titanium-mist', .11); doc.slides = [slide('ai-search', 'Aperture research workspace')];
      doc.cameraTrack = [camera(0, .92, .51, .48, 13, -17, -2.5), camera(1.2, 1.1, .52, .46, 4, -6, -.6),
        camera(3.2, 1.75, .68, .46, -2, 8, 1), camera(4.5, 2.1, .58, .66, -4, 10, .8, 'silky'), camera(6, .92, .51, .48, 13, -17, -2.5)];
      doc.cursorTrack = [cursor(0, .25, .64), cursor(.85, .48, .42, true), cursor(2.8, .87, .42, true), cursor(4.4, .59, .69), cursor(6, .25, .64)];
      doc.overlayTrack = [hook('query', 'search-bar', .85, 3.92, .5, .45, 'Search workspace', {
        typingQuery: 'What drives expansion revenue?', icon: 'search', accentColor: '#e7c79e',
      })];
      break;
    case 'kinetic-metrics':
      doc.deviceFrame = 'floating-glass'; doc.background = applyBackgroundPreset('emerald-carbon', .085);
      doc.slides = [slide('benchmark-after', 'Relay turbo telemetry')];
      doc.cameraTrack = [camera(0, .95, .5, .5, 15, -19, -4), camera(1.2, 1.15, .4, .47, 7, -10, -2),
        camera(3, 2.1, .3, .44, -3, 9, 2, 'snappy'), camera(5.4, 1.85, .66, .66, -3, 13, 1.5), camera(8, .95, .5, .5, 15, -19, -4)];
      doc.cursorTrack = [cursor(0, .28, .72), cursor(1.6, .25, .45, true), cursor(3.6, .68, .55), cursor(5.4, .73, .79, true), cursor(8, .28, .72)];
      doc.overlayTrack = [hook('latency', 'metric-badge', 1.63, 6.55, .58, .78, 'Faster responses', {
        metricValue: 65, metricSuffix: '×', comparisonRatio: .16, subtitle: 'Legacy runtime', icon: 'bolt', accentColor: '#b1ee99',
      })];
      break;
    case 'before-after-wipe':
      doc.deviceFrame = 'arc-browser'; doc.browserUrl = 'relay.dev/production';
      doc.background = applyBackgroundPreset('blueprint-noir', .095);
      doc.slides = [slide('benchmark-before', 'Relay legacy runtime'), slide('benchmark-after', 'Relay turbo runtime')];
      doc.cameraTrack = [camera(0, .93, .5, .5, 13, -17, -2.5), camera(1.6, 1.12, .48, .49, 5, -6, -.5),
        camera(3.8, 1.8, .5, .5, -2, 6, .5), camera(6.2, 1.75, .74, .5, -3, 12, 1.2, 'silky'), camera(8, .93, .5, .5, 13, -17, -2.5)];
      doc.cursorTrack = [cursor(0, .2, .57), cursor(1.2, .26, .48, true), cursor(3.8, .51, .5), cursor(6.1, .83, .49), cursor(8, .2, .57)];
      doc.overlayTrack = [hook('comparison', 'wipe-compare', 1.2, 7.92, .5, .5, 'Turbo runtime', {
        secondarySlideId: 'benchmark-after', subtitle: 'Legacy', accentColor: '#a8ed91',
      })];
      break;
  }
  doc.activeSlideId = doc.slides[0].id;
  return doc;
}
