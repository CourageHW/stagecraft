import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeTargetVideoTime, createTemplateScene } from '../../src/core';
import {
  applySceneOperations,
  craftImageToVideoPrompt,
  generateVideoFromActiveSlide,
  runLocalDirector,
} from '../../src/director';
import { exportSceneAnimatedSvg, parseSceneJson, serializeSceneJson } from '../../src/exporters';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Living Motion FX & Native Video Pipeline', () => {
  it('computes deterministic looped and clamped video playback times', () => {
    const slide = {
      id: 'v1',
      label: 'Pour',
      kind: 'video' as const,
      videoUrl: 'blob:test',
      videoDurationSec: 5,
      videoLoop: true,
      videoPlaybackRate: 1,
      videoTrimStartSec: 1,
      naturalWidth: 1280,
      naturalHeight: 720,
    };
    expect(computeTargetVideoTime(slide, 0, 5)).toBeCloseTo(1, 4);
    expect(computeTargetVideoTime(slide, 2.5, 5)).toBeCloseTo(3.5, 4);
    expect(computeTargetVideoTime(slide, 4.5, 5)).toBeCloseTo(1.5, 4);

    const nonLoop = { ...slide, videoLoop: false };
    expect(computeTargetVideoTime(nonLoop, 10, 5)).toBeCloseTo(4.99, 2);
  });

  it('applies set_living_motion operation and round-trips video slide through sceneCodec', () => {
    const base = createTemplateScene('keynote-glide');
    const applied = applySceneOperations(base, [{ type: 'set_living_motion', kind: 'steam-pour', intensity: 0.9 }]);
    expect(applied.doc.livingMotion).toEqual({ kind: 'steam-pour', intensity: 0.9 });
    expect(applied.appliedLabels[0]).toContain('Steam & Pour');

    const withVideo = {
      ...applied.doc,
      slides: [
        ...applied.doc.slides,
        {
          id: 'vid-1',
          label: 'Espresso Clip',
          kind: 'video' as const,
          videoUrl: 'blob:espresso',
          posterDataUrl: TINY_PNG,
          videoDurationSec: 5.2,
          videoLoop: true,
          videoPlaybackRate: 1,
          naturalWidth: 1280,
          naturalHeight: 720,
        },
      ],
      activeSlideId: 'vid-1',
    };
    const parsed = parseSceneJson(serializeSceneJson(withVideo));
    expect(parsed.livingMotion?.kind).toBe('steam-pour');
    expect(parsed.slides.find((s) => s.id === 'vid-1')?.kind).toBe('video');
  });

  it('parses Korean and English espresso pour / animate-photo director prompts', () => {
    const base = createTemplateScene('keynote-glide');
    const ko = runLocalDirector(base, '커피가 천천히 추출되며 김이 올라오는 영상으로 만들고 2초에 컵으로 1.9배 줌인해줘');
    expect(ko.doc.livingMotion?.kind).toBe('steam-pour');
    expect(ko.videoMotionSuggestion?.livingKind).toBe('steam-pour');
    expect(ko.appliedLabels.some((l) => /Living FX/.test(l))).toBe(true);
    expect(ko.appliedLabels.some((l) => /Zoom 1\.9/.test(l))).toBe(true);

    const en = runLocalDirector(base, 'Animate this photo with studio caustics light shimmer');
    expect(en.doc.livingMotion?.kind).toBe('studio-caustics');
    expect(en.videoMotionSuggestion?.livingKind).toBe('studio-caustics');

    const off = runLocalDirector(ko.doc, '스팀 모션 꺼줘');
    expect(off.doc.livingMotion?.kind).toBe('none');
  });

  it('crafts tailored Image-to-Video cinema prompts for coffee and hardware', () => {
    const base = createTemplateScene('keynote-glide');
    expect(craftImageToVideoPrompt('커피가 따라지고 스팀이 올라오게', base)).toMatch(/espresso.*pouring.*steam/i);
    expect(craftImageToVideoPrompt('titanium headphones light sweep', base)).toMatch(/rim light.*metal/i);
  });

  it('calls Google Gemini Veo, fal.ai, and Custom I2V endpoints cleanly', async () => {
    const base = createTemplateScene('keynote-glide');
    const photoDoc = {
      ...base,
      slides: [{ id: 'p1', label: 'Espresso', kind: 'image' as const, imageDataUrl: TINY_PNG, naturalWidth: 1280, naturalHeight: 720 }],
      activeSlideId: 'p1',
    };

    // 1. fal.ai immediate video response
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ video: { url: 'https://cdn.fal.example/espresso.mp4' } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const falRes = await generateVideoFromActiveSlide(photoDoc, 'pour espresso', {
      provider: 'fal-ai',
      apiKey: 'fal-test-key',
      model: 'fal-ai/kling-video/v2/master/image-to-video',
    });
    expect(falRes.videoUrl).toBe('https://cdn.fal.example/espresso.mp4');
    expect(falRes.provider).toBe('fal-ai');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('queue.fal.run/fal-ai/kling-video'),
      expect.objectContaining({ method: 'POST' }),
    );

    // 2. Custom ComfyUI / Proxy endpoint
    const customFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ videoUrl: 'http://localhost:8188/output/pour.mp4' }),
    });
    vi.stubGlobal('fetch', customFetch);
    const customRes = await generateVideoFromActiveSlide(photoDoc, 'pour coffee', {
      provider: 'custom',
      apiKey: '',
      model: 'wan2.1-i2v',
      customEndpoint: 'http://localhost:8188/stagecraft/i2v',
    });
    expect(customRes.videoUrl).toBe('http://localhost:8188/output/pour.mp4');

    // 3. Gemini Veo missing key gives clear error
    await expect(
      generateVideoFromActiveSlide(photoDoc, 'pour coffee', {
        provider: 'gemini-veo',
        apiKey: '',
        model: 'veo-2.0-generate-001',
      }),
    ).rejects.toThrow(/API key/i);
  });

  it('embeds living steam/caustic SVG animations safely with zero script for video & photo slides', async () => {
    const base = createTemplateScene('keynote-glide');
    const doc = {
      ...base,
      livingMotion: { kind: 'steam-pour' as const, intensity: 0.85 },
      slides: [
        {
          id: 'vid-1',
          label: 'Espresso',
          kind: 'video' as const,
          videoUrl: 'blob:test',
          posterDataUrl: TINY_PNG,
          naturalWidth: 1280,
          naturalHeight: 720,
        },
      ],
      activeSlideId: 'vid-1',
    };
    const svg = await exportSceneAnimatedSvg(doc, { keyframeSteps: 12 });
    expect(svg.svgText).not.toMatch(/<script/i);
    expect(svg.svgText).toContain('sc-living-steam');
    expect(svg.svgText).toContain('data:image/png;base64,');
  });
});
