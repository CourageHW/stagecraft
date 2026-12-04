import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_PRESETS, createSpringConfig, createTemplateScene, type SceneDocument, type SlideMedia } from '../../src/core';
import {
  DIRECTOR_QUICK_PROMPTS,
  PROVIDER_DEFAULTS,
  applySceneOperations,
  directScene,
  extractDirectorJson,
  runByokDirector,
  runLocalDirector,
  type DirectorProviderConfig,
  type SceneOperation,
} from '../../src/director';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_URL = `data:image/png;base64,${PNG_BASE64}`;
const HANGUL = /[가-힣]/;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

const scene = (id: Parameters<typeof createTemplateScene>[0] = 'keynote-glide') => createTemplateScene(id);

function withScreenshot(doc: SceneDocument): SceneDocument {
  const shot: SlideMedia = { id: 'upload-1', label: 'My dashboard', kind: 'image', imageDataUrl: PNG_URL, naturalWidth: 1440, naturalHeight: 900 };
  return { ...doc, slides: [shot, ...doc.slides.slice(1)], activeSlideId: shot.id };
}

const isSorted = (xs: number[]) => xs.every((x, i) => i === 0 || xs[i - 1] <= x);
const ids = (doc: SceneDocument) => [...doc.cameraTrack, ...doc.cursorTrack, ...doc.overlayTrack].map((k) => k.id);

/* ------------------------------------------------------------------ */
/* applySceneOperations                                                */
/* ------------------------------------------------------------------ */

describe('applySceneOperations', () => {
  it('is pure: never mutates a deeply frozen input', () => {
    const input = deepFreeze(scene());
    const snapshot = JSON.stringify(input);
    const ops: SceneOperation[] = [
      { type: 'set_title', title: 'Launch' },
      { type: 'set_aspect_ratio', aspectRatio: '9:16' },
      { type: 'set_backdrop', preset: 'sunset-ray' },
      { type: 'set_timing', durationSec: 10, fps: 30 },
      { type: 'add_camera_keyframe', timeSec: 2, zoom: 1.9, focusX: 0.7, focusY: 0.3 },
      { type: 'add_cursor_click', timeSec: 3, x: 0.4, y: 0.4 },
      { type: 'add_overlay', kind: 'callout-pill', startSec: 1, endSec: 3, position: { x: 0.5, y: 0.8 }, title: 'Hi' },
      { type: 'set_all_springs', springPreset: 'bouncy' },
      { type: 'clear_overlays', kind: 'callout-pill' },
    ];
    const { doc } = applySceneOperations(input, ops);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(doc).not.toBe(input);
    expect(doc.title).toBe('Launch');
    expect(doc.cameraTrack[0]).not.toBe(input.cameraTrack[0]);
  });

  it('produces concise human-readable labels', () => {
    const { appliedLabels } = applySceneOperations(scene(), [
      { type: 'set_aspect_ratio', aspectRatio: '9:16' },
      { type: 'add_camera_keyframe', timeSec: 2, zoom: 1.9, focusX: 0.5, focusY: 0.5 },
      { type: 'add_overlay', kind: 'notification-card', startSec: 1, endSec: 3, position: { x: 0.5, y: 0.2 }, title: 'Paid', appName: 'Stripe' },
    ]);
    expect(appliedLabels).toEqual(['Aspect → 9:16', '+ Zoom 1.9× @ 2.0s', '+ Stripe Notification']);
  });

  it('clamps every camera value into the engine range', () => {
    const { doc } = applySceneOperations(scene(), [
      { type: 'add_camera_keyframe', timeSec: 99, zoom: 9, focusX: -3, focusY: 4, rotateXDeg: 90, rotateYDeg: -90, rotateZDeg: -90 },
      { type: 'add_camera_keyframe', timeSec: 4.9, zoom: 0.1, focusX: 0.5, focusY: 0.5 },
    ]);
    const last = doc.cameraTrack[doc.cameraTrack.length - 1];
    expect(last).toMatchObject({ timeSec: 8, zoom: 3.2, focusX: 0.05, focusY: 0.95, rotateXDeg: 35, rotateYDeg: -35, rotateZDeg: -20 });
    expect(doc.cameraTrack.find((k) => k.timeSec === 4.9)?.zoom).toBe(0.75);
  });

  it('replaces a keyframe within 0.15s (keeping its id) or inserts sorted', () => {
    const base = scene();
    const at34 = base.cameraTrack.find((k) => k.timeSec === 3.4)!;
    const replaced = applySceneOperations(base, [{ type: 'add_camera_keyframe', timeSec: 3.5, zoom: 2.5, focusX: 0.6, focusY: 0.4 }]);
    expect(replaced.doc.cameraTrack).toHaveLength(base.cameraTrack.length);
    const hit = replaced.doc.cameraTrack.find((k) => k.id === at34.id)!;
    expect(hit).toMatchObject({ timeSec: 3.5, zoom: 2.5, rotateXDeg: at34.rotateXDeg });
    const inserted = applySceneOperations(base, [{ type: 'add_camera_keyframe', timeSec: 2.5, zoom: 1.5, focusX: 0.5, focusY: 0.5, springPreset: 'bouncy' }]);
    expect(inserted.doc.cameraTrack).toHaveLength(base.cameraTrack.length + 1);
    expect(isSorted(inserted.doc.cameraTrack.map((k) => k.timeSec))).toBe(true);
    expect(inserted.doc.cameraTrack.find((k) => k.timeSec === 2.5)?.spring).toEqual(createSpringConfig('bouncy'));
  });

  it('clamps timing to 3..20s, snaps fps to 30|60 and retimes tracks proportionally', () => {
    const short = applySceneOperations(scene(), [{ type: 'set_timing', durationSec: 1, fps: 24 as 30 }]);
    expect(short.doc.durationSec).toBe(3);
    expect(short.doc.fps).toBe(30);
    expect(short.warnings.join(' ')).toMatch(/clamped/);
    const long = applySceneOperations(scene(), [{ type: 'set_timing', durationSec: 50, fps: 59 as 60 }]);
    expect(long.doc.durationSec).toBe(20);
    expect(long.doc.fps).toBe(60);
    expect(long.doc.cameraTrack.at(-1)!.timeSec).toBe(20);
    expect(long.doc.overlayTrack[0].endSec).toBeLessThanOrEqual(20);
    expect(long.doc.overlayTrack[0].startSec).toBeCloseTo(2.75 * 2.5, 3);
  });

  it('keeps the uploaded screenshot when switching templates', () => {
    const doc = withScreenshot(scene());
    const kept = applySceneOperations(doc, [{ type: 'switch_template', templateId: 'ios-revenue-hook' }]).doc;
    expect(kept.templateId).toBe('ios-revenue-hook');
    expect(kept.deviceFrame).toBe('iphone-pro');
    expect(kept.activeSlideId).toBe('upload-1');
    expect(kept.slides[0]).toMatchObject({ kind: 'image', imageDataUrl: PNG_URL });
    const wiped = applySceneOperations(doc, [{ type: 'switch_template', templateId: 'before-after-wipe' }]);
    expect(wiped.appliedLabels[0]).toMatch(/kept your screenshot/);
    const wipe = wiped.doc.overlayTrack.find((o) => o.kind === 'wipe-compare')!;
    expect(wiped.doc.slides.some((s) => s.id === wipe.secondarySlideId)).toBe(true);
    expect(wipe.secondarySlideId).not.toBe(wiped.doc.activeSlideId);
    const fresh = applySceneOperations(doc, [{ type: 'switch_template', templateId: 'search-opener', preserveMedia: false }]).doc;
    expect(fresh.slides.every((s) => s.kind === 'procedural')).toBe(true);
  });

  it('applies backdrop presets with custom overrides and clamped padding', () => {
    const { doc, appliedLabels } = applySceneOperations(scene(), [
      { type: 'set_backdrop', preset: 'emerald-carbon', accentColor: '#FF0080', primaryColor: 'not-a-color', paddingRatio: 0.9 },
    ]);
    expect(doc.background).toMatchObject({
      preset: 'emerald-carbon',
      primaryColor: BACKGROUND_PRESETS['emerald-carbon'].primaryColor,
      accentColor: '#ff0080',
      paddingRatio: 0.28,
    });
    expect(appliedLabels[0]).toBe('Backdrop → Emerald Carbon + 1 custom color');
    const custom = applySceneOperations(scene(), [{ type: 'set_backdrop', preset: 'custom', primaryColor: '#101010' }]).doc;
    expect(custom.background).toMatchObject({ preset: 'custom', primaryColor: '#101010' });
  });

  it('sets device frame, browser URL, polish and watermark with clamping', () => {
    const { doc } = applySceneOperations(scene(), [
      { type: 'set_device_frame', deviceFrame: 'arc-browser', browserUrl: 'https://acme.dev/launch' },
      { type: 'set_polish', shadowIntensity: 4, glassReflection: -1, motionBlur: 0.42, watermarkEnabled: true, watermarkText: 'Acme' },
    ]);
    expect(doc).toMatchObject({ deviceFrame: 'arc-browser', browserUrl: 'acme.dev/launch', shadowIntensity: 1, glassReflection: 0, motionBlur: 0.42 });
    expect(doc.watermark).toEqual({ enabled: true, text: 'Acme' });
  });

  it('inserts sorted cursor clicks and auto-adds a visible approach when needed', () => {
    const empty = { ...scene(), cursorTrack: [] };
    const { doc, appliedLabels } = applySceneOperations(empty, [{ type: 'add_cursor_click', timeSec: 2, x: 0.6, y: 0.4 }]);
    expect(doc.cursorTrack).toHaveLength(2);
    expect(doc.cursorTrack[0]).toMatchObject({ timeSec: 1.4, visible: true, clicked: false });
    expect(doc.cursorTrack[1]).toMatchObject({ timeSec: 2, x: 0.6, y: 0.4, clicked: true, visible: true, style: 'hand' });
    expect(appliedLabels[0]).toMatch(/\+ approach/);
    const busy = applySceneOperations(scene(), [{ type: 'add_cursor_click', timeSec: 3, x: 2, y: -1 }]).doc;
    expect(busy.cursorTrack).toHaveLength(scene().cursorTrack.length + 1);
    expect(isSorted(busy.cursorTrack.map((k) => k.timeSec))).toBe(true);
    expect(busy.cursorTrack.find((k) => k.timeSec === 3)).toMatchObject({ x: 1, y: 0 });
  });

  it('fills sensible defaults for every overlay kind', () => {
    const kinds = ['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare'] as const;
    const single = { ...scene(), overlayTrack: [] };
    const { doc, warnings } = applySceneOperations(
      single,
      kinds.map((kind) => ({ type: 'add_overlay', kind, startSec: 7.9, endSec: 1, position: { x: 0.5, y: 0.5 }, title: '' }) as SceneOperation),
    );
    expect(doc.overlayTrack).toHaveLength(5);
    for (const o of doc.overlayTrack) {
      expect(o.title.length).toBeGreaterThan(0);
      expect(o.endSec - o.startSec).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(o.endSec).toBeLessThanOrEqual(8);
    }
    const byKind = Object.fromEntries(doc.overlayTrack.map((o) => [o.kind, o]));
    expect(byKind['notification-card']).toMatchObject({ appName: 'Stripe', icon: 'stripe' });
    expect(byKind['search-bar'].typingQuery).toBeTruthy();
    expect(byKind['metric-badge'].metricValue).toBeTypeOf('number');
    expect(doc.slides.length).toBe(2);
    expect(byKind['wipe-compare'].secondarySlideId).toBe(doc.slides[1].id);
    expect(warnings.join(' ')).toMatch(/second slide/);
    expect(new Set(ids(doc)).size).toBe(ids(doc).length);
  });

  it('clears overlays by kind or entirely, and restyles all springs', () => {
    const base = applySceneOperations(scene(), [
      { type: 'add_overlay', kind: 'search-bar', startSec: 0.4, endSec: 3, position: { x: 0.5, y: 0.4 }, title: 'Search', typingQuery: 'hi' },
    ]).doc;
    const byKind = applySceneOperations(base, [{ type: 'clear_overlays', kind: 'search-bar' }]);
    expect(byKind.doc.overlayTrack.map((o) => o.kind)).toEqual(['callout-pill']);
    const all = applySceneOperations(base, [{ type: 'clear_overlays' }, { type: 'set_all_springs', springPreset: 'cinema' }]);
    expect(all.doc.overlayTrack).toEqual([]);
    expect(all.doc.cameraTrack.every((k) => k.spring.preset === 'cinema')).toBe(true);
    expect(all.appliedLabels).toEqual(['− Cleared 2 overlays', 'Springs → Cinema (6 keyframes)']);
  });

  it('applies storyboards with fresh unique ids, clamped values and valid loop endpoints', () => {
    const { doc } = applySceneOperations(scene(), [
      {
        type: 'apply_storyboard',
        cameraTrack: [
          { timeSec: 5, zoom: 9, focusX: 0.4, focusY: 0.4, rotateXDeg: 0, rotateYDeg: 0, rotateZDeg: 0, spring: createSpringConfig('snappy') },
          { timeSec: 1.5, zoom: 1.2, focusX: 0.5, focusY: 0.5, rotateXDeg: 5, rotateYDeg: -10, rotateZDeg: 0, spring: 'silky' as never },
        ],
        cursorTrack: [{ timeSec: 2, x: 0.5, y: 0.5, clicked: true }],
        overlayTrack: [{ kind: 'callout-pill', startSec: 2, endSec: 4, position: { x: 0.5, y: 0.8 }, title: 'Fresh' }],
      },
    ]);
    const times = doc.cameraTrack.map((k) => k.timeSec);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBe(doc.durationSec);
    expect(isSorted(times)).toBe(true);
    expect(doc.cameraTrack.find((k) => k.timeSec === 5)?.zoom).toBe(3.2);
    expect(doc.cameraTrack[0]).toMatchObject({ zoom: 1.2, rotateYDeg: -10 });
    expect(doc.cursorTrack[0].timeSec).toBe(0);
    expect(doc.cursorTrack.at(-1)).toMatchObject({ timeSec: 8, clicked: false });
    expect(doc.overlayTrack.map((o) => o.title)).toEqual(['Fresh']);
    const all = ids(doc);
    expect(new Set(all).size).toBe(all.length);
    expect(all.some((id) => scene().cameraTrack.some((k) => k.id === id))).toBe(false);
  });

  it('skips malformed operations with warnings instead of throwing', () => {
    const garbage = [null, 42, { type: 'explode' }, { type: 'set_aspect_ratio', aspectRatio: '4:3' }, { type: 'add_camera_keyframe', zoom: 2 },
      { type: 'set_title', title: '   ' }, { type: 'add_overlay', kind: 'confetti' }, { type: 'set_all_springs', springPreset: 'wobbly' }];
    const result = applySceneOperations(scene(), garbage as unknown as SceneOperation[]);
    expect(result.appliedLabels).toEqual([]);
    expect(result.warnings.length).toBe(garbage.length);
    expect(applySceneOperations(scene(), 'nope' as never).warnings[0]).toMatch(/array/);
  });
});

/* ------------------------------------------------------------------ */
/* Local bilingual director                                            */
/* ------------------------------------------------------------------ */

describe('runLocalDirector', () => {
  it('compiles a multi-clause Korean prompt and replies in Korean', () => {
    const res = runLocalDirector(scene(), '9:16 릴스로 바꾸고 아이폰 프레임, 노을 배경에 2초에 우측 상단 2배 줌인하고 3초에 Stripe 50만원 결제 알림 추가해줘');
    expect(res.doc).toMatchObject({ aspectRatio: '9:16', deviceFrame: 'iphone-pro' });
    expect(res.doc.background.preset).toBe('sunset-ray');
    expect(res.doc.cameraTrack.find((k) => k.timeSec === 2)).toMatchObject({ zoom: 2, focusX: 0.75, focusY: 0.25 });
    const card = res.doc.overlayTrack.find((o) => o.kind === 'notification-card')!;
    expect(card).toMatchObject({ appName: 'Stripe', startSec: 3, icon: 'stripe' });
    expect(card.subtitle).toContain('₩500,000');
    expect(res.reply).toMatch(HANGUL);
    expect(res.providerUsed).toBe('local');
    expect(res.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(res.suggestions.length).toBeLessThanOrEqual(3);
    expect(res.suggestions.every((s) => HANGUL.test(s))).toBe(true);
  });

  it('compiles a multi-clause English prompt and replies in English', () => {
    const res = runLocalDirector(scene(), 'Switch to 9:16 Reels with iPhone frame, warm sunset backdrop, and add a Stripe $2,480 payout notification at 1.2s');
    expect(res.doc).toMatchObject({ aspectRatio: '9:16', deviceFrame: 'iphone-pro' });
    expect(res.doc.background.preset).toBe('sunset-ray');
    const card = res.doc.overlayTrack.find((o) => o.kind === 'notification-card')!;
    expect(card).toMatchObject({ title: 'Payout received', startSec: 1.2 });
    expect(card.subtitle).toContain('$2,480.00');
    expect(res.appliedLabels).toContain('+ Stripe Notification');
    expect(res.reply).not.toMatch(HANGUL);
  });

  it('parses zoom value, region and time in both languages', () => {
    const en = runLocalDirector(scene(), 'zoom 1.8x into bottom-left at 3s').doc;
    expect(en.cameraTrack.find((k) => k.timeSec === 3)).toMatchObject({ zoom: 1.8, focusX: 0.25, focusY: 0.75 });
    const pct = runLocalDirector(scene(), 'zoom to 250% on the top right at 5s').doc;
    expect(pct.cameraTrack.find((k) => k.timeSec === 5)).toMatchObject({ zoom: 2.5, focusX: 0.75, focusY: 0.25 });
    const out = runLocalDirector(scene(), '6초에 줌아웃').doc;
    expect(out.cameraTrack.find((k) => k.timeSec === 6)).toMatchObject({ zoom: 1, focusX: 0.5, focusY: 0.5 });
  });

  it('handles semantic Korean camera directions: 차트 확대, 버튼 클릭, 3D 기울기 강조', () => {
    const chart = runLocalDirector(scene(), '차트 확대');
    expect(chart.operations[0]).toMatchObject({ type: 'add_camera_keyframe', zoom: 1.6, focusX: 0.45, focusY: 0.5 });
    const empty = { ...scene(), cursorTrack: [] };
    const click = runLocalDirector(empty, '4초에 버튼 클릭');
    const clicked = click.doc.cursorTrack.find((k) => k.clicked)!;
    expect(clicked.timeSec).toBe(4);
    expect(click.doc.cursorTrack.some((k) => !k.clicked && k.timeSec < 4 && k.visible)).toBe(true);
    expect(click.doc.cameraTrack.some((k) => Math.abs(k.timeSec - 3.6) < 1e-6 && k.zoom > 1.3)).toBe(true);
    const tilt = runLocalDirector(scene(), '5초에 3D 기울기 강조').doc.cameraTrack.find((k) => k.timeSec === 5)!;
    expect(Math.abs(tilt.rotateYDeg)).toBeGreaterThanOrEqual(20);
    expect(tilt.rotateXDeg).toBeGreaterThan(10);
  });

  it('extracts quoted search queries and time ranges (EN + KO)', () => {
    const en = runLocalDirector(scene(), 'Add a Spotlight search bar typing "How to turn screenshots into 3D video" from 0.4s to 3.4s and zoom 1.8x into center');
    const bar = en.doc.overlayTrack.find((o) => o.kind === 'search-bar')!;
    expect(bar).toMatchObject({ typingQuery: 'How to turn screenshots into 3D video', startSec: 0.4, endSec: 3.4 });
    expect(en.doc.cameraTrack.some((k) => k.zoom === 1.8 && k.focusX === 0.5)).toBe(true);
    // the quoted "3D" must not trigger a tilt
    expect(en.operations.filter((o) => o.type === 'add_camera_keyframe').every((o) => !('rotateYDeg' in o) || o.rotateYDeg === 0)).toBe(true);
    const ko = runLocalDirector(scene(), '검색창에 "AI 런칭 영상" 타이핑 0.5초부터 3초까지').doc.overlayTrack.find((o) => o.kind === 'search-bar')!;
    expect(ko).toMatchObject({ typingQuery: 'AI 런칭 영상', startSec: 0.5, endSec: 3 });
  });

  it('extracts metric numbers, prefixes and suffixes', () => {
    const pct = runLocalDirector(scene(), 'add a +340% faster metric badge at 2s').doc.overlayTrack.find((o) => o.kind === 'metric-badge')!;
    expect(pct).toMatchObject({ metricPrefix: '+', metricValue: 340, metricSuffix: '%', startSec: 2, icon: 'bolt' });
    const times = runLocalDirector(scene(), '8x faster counter').doc.overlayTrack.find((o) => o.kind === 'metric-badge')!;
    expect(times).toMatchObject({ metricValue: 8, metricSuffix: '×' });
    expect(times.comparisonRatio).toBeCloseTo(0.125, 3);
    const ko = runLocalDirector(scene(), '3배 빠른 지표 배지 추가').doc.overlayTrack.find((o) => o.kind === 'metric-badge')!;
    expect(ko).toMatchObject({ metricValue: 3, metricSuffix: '×', title: '더 빠른 속도' });
    const money = runLocalDirector(scene(), 'metric badge $1.2M ARR revenue').doc.overlayTrack;
    expect(money.find((o) => o.kind === 'metric-badge')).toMatchObject({ metricPrefix: '$', metricValue: 1.2, metricSuffix: 'M', title: 'Revenue growth' });
    expect(money.some((o) => o.kind === 'notification-card')).toBe(false);
  });

  it('adds callout pills, 5-star reviews and before/after laser wipes', () => {
    const callout = runLocalDirector(scene(), 'callout "Ship in minutes" at 4s for 2s').doc.overlayTrack.at(-1)!;
    expect(callout).toMatchObject({ kind: 'callout-pill', title: 'Ship in minutes', startSec: 4, endSec: 6 });
    const review = runLocalDirector(scene(), 'Add a 5-star review notification saying "Best tool ever" at 2s').doc.overlayTrack.at(-1)!;
    expect(review).toMatchObject({ kind: 'notification-card', icon: 'star', subtitle: '“Best tool ever”', startSec: 2 });
    expect(review.title).toContain('★★★★★');
    const ko = runLocalDirector(scene(), '별점 5점 리뷰 알림 넣어줘').doc.overlayTrack.at(-1)!;
    expect(ko).toMatchObject({ kind: 'notification-card', icon: 'star' });
    expect(ko.title).toMatch(HANGUL);
    const wipe = runLocalDirector(scene('before-after-wipe'), 'before and after laser wipe').doc;
    const w = wipe.overlayTrack.filter((o) => o.kind === 'wipe-compare').at(-1)!;
    expect(w.secondarySlideId).toBe('benchmark-after');
  });

  it('clears overlays in Korean and English, including kind-specific clears', () => {
    const loaded = runLocalDirector(scene(), 'add a stripe notification and a search bar').doc;
    expect(loaded.overlayTrack.length).toBe(3);
    expect(runLocalDirector(loaded, '오버레이 지워').doc.overlayTrack).toEqual([]);
    expect(runLocalDirector(loaded, 'clear overlays').doc.overlayTrack).toEqual([]);
    const onlyNotif = runLocalDirector(loaded, '알림 지워줘').doc.overlayTrack.map((o) => o.kind);
    expect(onlyNotif.sort()).toEqual(['callout-pill', 'search-bar']);
  });

  it.each([
    ['유튜브용으로', '16:9'], ['쇼츠 세로 영상', '9:16'], ['make it vertical', '9:16'], ['정사각으로', '1:1'], ['1:1 square', '1:1'],
    ['깃허브 배너', 'readme'], ['readme banner', 'readme'], ['16:9 landscape', '16:9'],
  ])('maps aspect phrase %s → %s', (prompt, aspect) => {
    expect(runLocalDirector({ ...scene(), aspectRatio: 'readme' === aspect ? '16:9' : 'readme' }, prompt).doc.aspectRatio).toBe(aspect);
  });

  it.each([
    ['맥북 프레임', 'macos-dark'], ['macOS window frame', 'macos-dark'], ['아크 브라우저', 'arc-browser'], ['Arc frame', 'arc-browser'],
    ['아이폰으로', 'iphone-pro'], ['iPhone frame', 'iphone-pro'], ['유리 프레임', 'floating-glass'], ['floating glass', 'floating-glass'],
    ['프레임 없이', 'none'], ['frameless', 'none'],
  ])('maps device phrase %s → %s', (prompt, frame) => {
    const start = { ...scene(), deviceFrame: frame === 'none' ? 'macos-dark' : 'none' } as SceneDocument;
    expect(runLocalDirector(start, prompt).doc.deviceFrame).toBe(frame);
  });

  it.each([
    ['옵시디언 배경', 'obsidian-aurora'], ['obsidian backdrop', 'obsidian-aurora'], ['따뜻한 배경', 'warm-studio'], ['warm studio', 'warm-studio'],
    ['종이 느낌 배경', 'editorial-sand'], ['editorial sand', 'editorial-sand'], ['노을 배경', 'sunset-ray'], ['sunset', 'sunset-ray'],
    ['블루프린트', 'blueprint-noir'], ['blueprint backdrop', 'blueprint-noir'], ['초록 배경', 'emerald-carbon'], ['emerald', 'emerald-carbon'],
    ['티타늄 배경', 'titanium-mist'], ['titanium mist', 'titanium-mist'],
  ])('maps backdrop phrase %s → %s', (prompt, preset) => {
    const start = applySceneOperations(scene(), [{ type: 'set_backdrop', preset: 'custom' }]).doc;
    expect(runLocalDirector(start, prompt).doc.background.preset).toBe(preset);
  });

  it('parses duration, fps and spring feels', () => {
    const ko = runLocalDirector(scene(), '6초, 30fps로 만들어줘 그리고 쫀득하게');
    expect(ko.doc).toMatchObject({ durationSec: 6, fps: 30 });
    expect(ko.doc.cameraTrack.every((k) => k.spring.preset === 'snappy')).toBe(true);
    const en = runLocalDirector({ ...scene(), fps: 30 }, 'make it 10s long at 60fps with bouncy springs');
    expect(en.doc).toMatchObject({ durationSec: 10, fps: 60 });
    expect(en.doc.cameraTrack.every((k) => k.spring.preset === 'bouncy')).toBe(true);
    expect(runLocalDirector(scene(), '부드럽게').doc.cameraTrack.every((k) => k.spring.preset === 'silky')).toBe(true);
    expect(runLocalDirector(scene(), 'cinematic feel').doc.cameraTrack.every((k) => k.spring.preset === 'cinema')).toBe(true);
    expect(runLocalDirector(scene(), '통통 튀게').doc.cameraTrack.every((k) => k.spring.preset === 'bouncy')).toBe(true);
    // a spring word inside a zoom clause only styles that keyframe
    const local = runLocalDirector(scene(), '2초에 통통 튀게 2배 줌').doc;
    expect(local.cameraTrack.find((k) => k.timeSec === 2)?.spring.preset).toBe('bouncy');
    expect(local.cameraTrack.filter((k) => k.spring.preset !== 'bouncy').length).toBeGreaterThan(0);
  });

  it('runs the Apple Keynote auto-direct recipe in Korean and English', () => {
    for (const prompt of ['애플 키노트 자동 연출', 'auto-direct keynote']) {
      const res = runLocalDirector(scene('kinetic-metrics'), prompt);
      expect(res.doc).toMatchObject({ aspectRatio: '16:9', deviceFrame: 'macos-dark', durationSec: 8, fps: 60 });
      expect(res.doc.background.preset).toBe('obsidian-aurora');
      expect(res.doc.cameraTrack[0].timeSec).toBe(0);
      expect(res.doc.cameraTrack.at(-1)!.timeSec).toBe(8);
      expect(res.doc.cameraTrack.some((k) => Math.abs(k.rotateYDeg) > 5)).toBe(true);
      expect(res.doc.overlayTrack.map((o) => o.kind)).toEqual(['callout-pill']);
      expect(HANGUL.test(res.reply)).toBe(HANGUL.test(prompt));
    }
  });

  it('does not duplicate the recipe callout for the keynote quick prompt', () => {
    const res = runLocalDirector(scene(), DIRECTOR_QUICK_PROMPTS[0].prompt);
    expect(res.doc.overlayTrack.filter((o) => o.kind === 'callout-pill')).toHaveLength(1);
    expect(res.doc.cameraTrack.every((k) => k.spring.preset === 'silky')).toBe(true);
  });

  it('runs viral reels and README hero recipes', () => {
    for (const prompt of ['릴스 바이럴 자동 연출', 'viral reels']) {
      const reels = runLocalDirector(scene(), prompt).doc;
      expect(reels).toMatchObject({ aspectRatio: '9:16', durationSec: 7 });
      expect(reels.overlayTrack.map((o) => o.kind).sort()).toEqual(['metric-badge', 'notification-card']);
      expect(reels.cameraTrack.some((k) => k.zoom >= 1.9)).toBe(true);
    }
    for (const prompt of ['README 히어로 최적화', 'readme hero']) {
      const hero = runLocalDirector(scene('ios-revenue-hook'), prompt).doc;
      expect(hero).toMatchObject({ aspectRatio: 'readme', durationSec: 6, fps: 30, deviceFrame: 'arc-browser' });
      expect(hero.watermark.enabled).toBe(false);
      expect(hero.cameraTrack.at(-1)).toMatchObject({ timeSec: 6, zoom: hero.cameraTrack[0].zoom });
    }
  });

  it('switches templates from natural language while keeping an uploaded screenshot', () => {
    const res = runLocalDirector(withScreenshot(scene()), '서치 오프너 템플릿으로 바꿔줘');
    expect(res.doc.templateId).toBe('search-opener');
    expect(res.doc.slides[0].kind).toBe('image');
    expect(res.doc.activeSlideId).toBe('upload-1');
  });

  it('applies polish and browser URL directives', () => {
    const res = runLocalDirector(scene(), '그림자 진하게, 반사 없애고 워터마크 켜줘');
    expect(res.doc.shadowIntensity).toBe(0.9);
    expect(res.doc.glassReflection).toBe(0);
    expect(res.doc.watermark.enabled).toBe(true);
    const url = runLocalDirector(scene(), 'arc browser with url app.acme.io/dashboard').doc;
    expect(url).toMatchObject({ deviceFrame: 'arc-browser', browserUrl: 'app.acme.io/dashboard' });
  });

  it('answers unknown prompts helpfully without changing the scene', () => {
    const doc = scene();
    const res = runLocalDirector(doc, 'hello there');
    expect(res.operations).toEqual([]);
    expect(res.appliedLabels).toEqual([]);
    expect(res.doc).toEqual(doc);
    expect(res.reply).toMatch(/couldn't/);
    expect(res.suggestions).toHaveLength(3);
    expect(runLocalDirector(doc, '안녕').reply).toMatch(HANGUL);
  });

  it('applies every quick prompt preset', () => {
    for (const q of DIRECTOR_QUICK_PROMPTS) {
      const res = runLocalDirector(scene(), q.prompt);
      expect(res.appliedLabels.length, q.id).toBeGreaterThan(0);
      const times = res.doc.cameraTrack.map((k) => k.timeSec);
      expect(isSorted(times)).toBe(true);
      expect(Math.max(...times)).toBeLessThanOrEqual(res.doc.durationSec);
    }
  });
});

/* ------------------------------------------------------------------ */
/* BYOK multimodal director                                            */
/* ------------------------------------------------------------------ */

const MODEL_PAYLOAD = {
  reply: 'Zoomed into the revenue chart.',
  operations: [
    { type: 'add_camera_keyframe', timeSec: 2, zoom: 2.1, focusX: 0.62, focusY: 0.4 },
    { type: 'set_aspect_ratio', aspectRatio: '1:1' },
    { type: 'add_camera_keyframe', timeSec: 3, zoom: 40, focusX: 0.5, focusY: 0.5 },
  ],
  suggestions: ['Add a Stripe notification', 'Make it bouncy'],
};

interface Captured {
  url: string;
  init: RequestInit & { headers: Record<string, string> };
  body: Record<string, any>;
}

function mockFetch(responseJson: unknown, status = 200) {
  const calls: Captured[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init: init as Captured['init'], body: JSON.parse(String(init.body)) });
    const text = typeof responseJson === 'string' ? responseJson : JSON.stringify(responseJson);
    return { ok: status >= 200 && status < 300, status, text: async () => text, json: async () => JSON.parse(text) } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const cfg = (provider: DirectorProviderConfig['provider'], extra: Partial<DirectorProviderConfig> = {}): DirectorProviderConfig => ({
  provider,
  apiKey: provider === 'ollama' ? '' : 'sk-test',
  model: PROVIDER_DEFAULTS[provider].defaultModel,
  baseUrl: PROVIDER_DEFAULTS[provider].defaultBaseUrl,
  includeVision: true,
  ...extra,
});

function expectAppliedPayload(res: Awaited<ReturnType<typeof runByokDirector>>) {
  expect(res.doc.aspectRatio).toBe('1:1');
  expect(res.doc.cameraTrack.find((k) => k.timeSec === 2)).toMatchObject({ zoom: 2.1, focusX: 0.62 });
  expect(res.doc.cameraTrack.find((k) => k.timeSec === 3)?.zoom).toBe(3.2);
  expect(res.reply).toContain('Zoomed into the revenue chart.');
  expect(res.suggestions).toEqual(MODEL_PAYLOAD.suggestions);
  expect(res.appliedLabels).toContain('Aspect → 1:1');
}

describe('runByokDirector', () => {
  it('OpenAI: chat/completions with bearer auth, JSON mode and image_url vision block', async () => {
    const calls = mockFetch({ choices: [{ message: { content: JSON.stringify(MODEL_PAYLOAD) } }] });
    const res = await runByokDirector(withScreenshot(scene()), 'zoom into the chart', cfg('openai'));
    expect(calls[0].url).toBe('https://api.openai.com/v1/chat/completions');
    expect(calls[0].init.headers.Authorization).toBe('Bearer sk-test');
    expect(calls[0].body.model).toBe('gpt-4.1');
    expect(calls[0].body.response_format).toEqual({ type: 'json_object' });
    const userContent = calls[0].body.messages[1].content;
    expect(userContent[1]).toEqual({ type: 'image_url', image_url: { url: PNG_URL, detail: 'high' } });
    expect(userContent[0].text).toContain('Current scene');
    expect(calls[0].body.messages[0].content).toMatch(/screenshot of the active slide is attached/);
    expect(res).toMatchObject({ providerUsed: 'openai', usedVision: true });
    expectAppliedPayload(res);
  });

  it('Anthropic: /messages with browser-access header, base64 image block and fenced JSON', async () => {
    const calls = mockFetch({ content: [{ type: 'text', text: 'Here you go:\n```json\n' + JSON.stringify(MODEL_PAYLOAD) + '\n```' }] });
    const res = await runByokDirector(withScreenshot(scene()), 'zoom into the chart', cfg('anthropic'));
    expect(calls[0].url).toBe('https://api.anthropic.com/v1/messages');
    expect(calls[0].init.headers).toMatchObject({
      'x-api-key': 'sk-test',
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    });
    expect(typeof calls[0].body.system).toBe('string');
    expect(calls[0].body.max_tokens).toBeGreaterThan(0);
    const content = calls[0].body.messages[0].content;
    expect(content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_BASE64 } });
    expect(content[1].type).toBe('text');
    expect(res).toMatchObject({ providerUsed: 'anthropic', usedVision: true });
    expectAppliedPayload(res);
  });

  it('Gemini: :generateContent with x-goog-api-key and inlineData image part', async () => {
    const calls = mockFetch({ candidates: [{ content: { parts: [{ text: JSON.stringify(MODEL_PAYLOAD) }] } }] });
    const res = await runByokDirector(withScreenshot(scene()), 'zoom into the chart', cfg('gemini'));
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(calls[0].init.headers['x-goog-api-key']).toBe('sk-test');
    expect(calls[0].body.systemInstruction.parts[0].text).toMatch(/Stagecraft Director/);
    expect(calls[0].body.generationConfig.responseMimeType).toBe('application/json');
    expect(calls[0].body.contents[0].parts[1]).toEqual({ inlineData: { mimeType: 'image/png', data: PNG_BASE64 } });
    expect(res).toMatchObject({ providerUsed: 'gemini', usedVision: true });
    expectAppliedPayload(res);
  });

  it('Ollama: local OpenAI-compatible endpoint, no key required, vision via image_url', async () => {
    const calls = mockFetch({ choices: [{ message: { content: JSON.stringify(MODEL_PAYLOAD) } }] });
    const res = await runByokDirector(withScreenshot(scene()), 'zoom into the chart', cfg('ollama'));
    expect(calls[0].url).toBe('http://localhost:11434/v1/chat/completions');
    expect(calls[0].init.headers.Authorization).toBeUndefined();
    expect(calls[0].body.model).toBe('llama3.2-vision');
    expect(calls[0].body.messages[1].content[1].image_url.url).toBe(PNG_URL);
    expect(res).toMatchObject({ providerUsed: 'ollama', usedVision: true });
    expectAppliedPayload(res);
  });

  it('omits the screenshot when vision is disabled', async () => {
    const calls = mockFetch({ choices: [{ message: { content: JSON.stringify(MODEL_PAYLOAD) } }] });
    const res = await runByokDirector(withScreenshot(scene()), 'zoom', cfg('openai', { includeVision: false }));
    expect(typeof calls[0].body.messages[1].content).toBe('string');
    expect(calls[0].body.messages[0].content).toMatch(/No screenshot is attached/);
    expect(res.usedVision).toBe(false);
  });

  it('fails fast with a clear message when the API key is missing', async () => {
    const fetchSpy = mockFetch({});
    for (const provider of ['openai', 'anthropic', 'gemini'] as const) {
      await expect(runByokDirector(scene(), 'zoom', cfg(provider, { apiKey: '  ' }))).rejects.toThrow(/API key is missing/);
    }
    expect(fetchSpy).toHaveLength(0);
  });

  it('surfaces HTTP errors with status and provider message', async () => {
    mockFetch({ error: { message: 'Incorrect API key provided' } }, 401);
    await expect(runByokDirector(scene(), 'zoom', cfg('openai'))).rejects.toThrow(/OpenAI request failed \(HTTP 401\): Incorrect API key provided/);
  });

  it('rejects responses without valid director JSON', async () => {
    mockFetch({ choices: [{ message: { content: 'Sure! I would zoom in.' } }] });
    await expect(runByokDirector(scene(), 'zoom', cfg('openai'))).rejects.toThrow(/valid director JSON/);
  });

  it('validates hostile model operations through applySceneOperations', async () => {
    mockFetch({ choices: [{ message: { content: JSON.stringify({ reply: 'ok', operations: [{ type: 'rm_rf' }, { type: 'set_timing', durationSec: 999 }], suggestions: [] }) } }] });
    const res = await runByokDirector(scene(), 'go', cfg('openai'));
    expect(res.doc.durationSec).toBe(20);
    expect(res.reply).toMatch(/Skipped/);
    // procedural demo slides without a raster PNG (jsdom has no canvas) are never sent as vision input
    expect(res.usedVision).toBe(false);
  });

  it('extractDirectorJson handles raw, fenced, prose-wrapped and array payloads', () => {
    const raw = JSON.stringify(MODEL_PAYLOAD);
    expect(extractDirectorJson(raw).operations).toHaveLength(3);
    expect(extractDirectorJson('```json\n' + raw + '\n```').reply).toBe(MODEL_PAYLOAD.reply);
    expect(extractDirectorJson(`Plan: ${raw} — enjoy {not json}`).suggestions).toHaveLength(2);
    expect(extractDirectorJson(JSON.stringify(MODEL_PAYLOAD.operations)).operations).toHaveLength(3);
    expect(() => extractDirectorJson('nope')).toThrow();
  });

  it('directScene routes to the local engine by default and to BYOK providers when configured', async () => {
    const local = await directScene(scene(), '9:16');
    expect(local).toMatchObject({ providerUsed: 'local', usedVision: false });
    expect(local.doc.aspectRatio).toBe('9:16');
    const calls = mockFetch({ content: [{ type: 'text', text: JSON.stringify(MODEL_PAYLOAD) }] });
    const remote = await directScene(scene(), 'zoom', { provider: 'anthropic', apiKey: 'k' });
    expect(calls[0].body.model).toBe(PROVIDER_DEFAULTS.anthropic.defaultModel);
    expect(remote.providerUsed).toBe('anthropic');
  });
});
