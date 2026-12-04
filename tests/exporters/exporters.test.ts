import { afterEach, describe, expect, it, vi } from 'vitest';
import * as core from '../../src/core';
import type { SceneDocument } from '../../src/core';
import {
  decodeSceneFromUrlParam, encodeSceneToUrlParam, exportSceneAnimatedSvg, exportScenePng, exportSceneVideo, parseSceneJson, serializeSceneJson,
} from '../../src/exporters';

function scene(): SceneDocument {
  const position = { x: .5, y: .7 };
  return {
    version: 1, id: 'scene-1', title: '한글 & Café ☕ <launch>', templateId: 'search-opener',
    aspectRatio: 'readme', fps: 30, durationSec: 3.4, deviceFrame: 'macos-dark', browserUrl: 'https://studio.example/',
    shadowIntensity: .6, glassReflection: .3, motionBlur: 0,
    background: {
      preset: 'custom', primaryColor: '#101015', secondaryColor: '#223044', accentColor: '#ece7de',
      paddingRatio: .12, vignette: .4, spotlightIntensity: .55, noiseOpacity: 0
    },
    slides: [{ id: 'screen', kind: 'procedural', label: 'Search', proceduralTheme: 'ai-search', naturalWidth: 960, naturalHeight: 560 },
    { id: 'next', kind: 'image', label: 'After', imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=', naturalWidth: 960, naturalHeight: 560 }],
    activeSlideId: 'screen', watermark: { enabled: true, text: 'Launch & learn' },
    cameraTrack: [{
      id: 'cam', timeSec: 0, zoom: 1, focusX: .5, focusY: .5, rotateXDeg: 12, rotateYDeg: 15, rotateZDeg: 4,
      spring: { preset: 'silky', stiffness: 120, damping: 15, mass: 1 }
    }],
    cursorTrack: [{ id: 'click', timeSec: .65, x: .55, y: .35, clicked: true, visible: true }],
    overlayTrack: [
      { id: 'toast', kind: 'notification-card', startSec: 0, endSec: 1, position, title: 'A < B', subtitle: 'Payment received', icon: 'stripe' },
      { id: 'query', kind: 'search-bar', startSec: .3, endSec: 2, position, title: 'Search', typingQuery: '找 🔍 files' },
      { id: 'count', kind: 'metric-badge', startSec: .1, endSec: 2, position, title: 'Requests', metricValue: 6400, metricSuffix: '/s' },
      { id: 'wipe', kind: 'wipe-compare', startSec: 1, endSec: 3, position, title: 'Compare', secondarySlideId: 'next' },
      { id: 'pill', kind: 'callout-pill', startSec: .5, endSec: 2, position, title: 'New release' },
    ],
  };
}

function parseXml(text: string) {
  const xml = new DOMParser().parseFromString(text, 'image/svg+xml');
  expect(xml.querySelector('parsererror')?.textContent).toBeUndefined();
  return xml;
}

describe('animated SVG', () => {
  it('emits standalone XML, local references, embedded raster data and sampled animation', async () => {
    const doc = scene();
    const result = await exportSceneAnimatedSvg(doc, { width: 720 });
    const svg = parseXml(result.svgText);
    expect(svg.documentElement.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.querySelector('title')?.textContent).toBe(doc.title);
    expect(svg.querySelector('script, foreignObject')).toBeNull();
    expect(result.svgText.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/https?:\/\//i);
    for (const node of svg.querySelectorAll('[href]')) {
      const href = node.getAttribute('href')!;
      if (href.startsWith('#')) expect(svg.getElementById(href.slice(1))).toBeTruthy();
      else expect(href).toMatch(/^data:image\//);
    }
    for (const name of ['camera', 'cursor', 'ripple', 'hook1type', 'hook2bar', 'wipe3area']) {
      expect(svg.querySelector('style')?.textContent).toContain('@keyframes ' + name);
    }
    expect(result.svgText).toContain('transform:matrix(');
    expect(svg.querySelector('image')?.getAttribute('href')).toBe(doc.slides[1].imageDataUrl);
    expect(svg.querySelector('circle.ripple')).toBeTruthy();
    expect(result).toMatchObject({ width: 720, height: 360, byteLength: new TextEncoder().encode(result.svgText).length });
    expect(result.blob.type).toBe('image/svg+xml');
  });

  it('treats labels, colors and external image inputs as data', async () => {
    const doc = scene();
    doc.title = 'https://example.org/ <script> & </title>\u0000';
    doc.background.accentColor = 'url(https://example.org/tracker)';
    doc.overlayTrack[0].id = 'x"><foreignObject>';
    doc.slides[1].imageDataUrl = 'https://example.org/slide.png';
    const { svgText } = await exportSceneAnimatedSvg(doc, { keyframeSteps: 4, responsiveColorScheme: false });
    const svg = parseXml(svgText);
    expect(svg.querySelector('script,foreignObject,image')).toBeNull();
    expect(svgText.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//i);
    expect(svgText).not.toContain('@media');
    expect(svg.querySelector('title')?.textContent).toContain('https://example.org/ <script>');
  });

  it.each(['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none'] as const)('compiles the %s frame deterministically', async frame => {
    const doc = scene();
    doc.deviceFrame = frame;
    const first = await exportSceneAnimatedSvg(doc);
    expect((await exportSceneAnimatedSvg(doc)).svgText).toBe(first.svgText);
    expect(parseXml(first.svgText).querySelector('.camera')).toBeTruthy();
  });
});

describe('scene codec', () => {
  it('round-trips Unicode and large media through JSON and unpadded base64url', () => {
    const doc = scene();
    doc.slides[1].imageDataUrl = 'data:image/png;base64,' + 'A'.repeat(90_000);
    expect(parseSceneJson(serializeSceneJson(doc))).toEqual(doc);
    const encoded = encodeSceneToUrlParam(doc);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSceneFromUrlParam(encoded)).toEqual(doc);
  });
  it('reads the original percent-encoded sharing format', () => {
    const doc = scene();
    expect(decodeSceneFromUrlParam(btoa(encodeURIComponent(JSON.stringify(doc))))).toEqual(doc);
  });
  it.each([{ version: 2 }, { activeSlideId: 'missing' }, { aspectRatio: 'foo' }, { durationSec: 0 }, { slides: [{}] }, { cameraTrack: [{}] }])('rejects invalid scene fields %o', override => {
    expect(() => parseSceneJson(JSON.stringify({ ...scene(), ...override }))).toThrow();
  });
  it('returns null for malformed links', () => {
    for (const link of ['', '💥', '!!', 'e30', 'wyg']) expect(decodeSceneFromUrlParam(link)).toBeNull();
  });
});

describe('canvas exports', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function mockRenderer() {
    vi.spyOn(core, 'preloadSceneImages').mockResolvedValue(new Map());
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D);
    return vi.spyOn(core, 'renderSceneFrame').mockImplementation(() => ({} as core.StageHitMap));
  }

  it.each([1, 2, 4] as const)('renders a %sx PNG at the selected time', async scale => {
    const render = mockRenderer();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(new Blob(['png'], { type: 'image/png' })));
    const result = await exportScenePng(scene(), 1.25, { scale });
    expect(result.width).toBe(1280 * scale);
    expect(result.height).toBe(640 * scale);
    expect(result.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(render.mock.calls[0].slice(2)).toEqual([1.25, {
      width: 1280 * scale, height: 640 * scale, quality: 'export', imageCache: new Map(),
    }]);
  });

  it.each(['mp4', 'webm'] as const)('muxes %s chunks and closes each deterministic frame', async format => {
    const doc = scene();
    doc.durationSec = .1;
    const render = mockRenderer();
    const times: number[] = [];
    const closeFrame = vi.fn(), closeEncoder = vi.fn();
    class Frame {
      close = closeFrame;
      constructor(_canvas: HTMLCanvasElement, readonly init: VideoFrameInit) { times.push(init.timestamp!); }
    }
    class Chunk {
      byteLength = 4;
      type = 'key';
      constructor(readonly timestamp: number, readonly duration: number) { }
      copyTo(bytes: Uint8Array) { bytes.fill(0); }
    }
    class Encoder {
      static isConfigSupported = vi.fn(async (c: VideoEncoderConfig) => ({ supported: ['avc1.42001f', 'vp8'].includes(c.codec) }));
      close = closeEncoder;
      configure = vi.fn();
      encodeQueueSize = 0;
      flush = vi.fn(async () => { });
      constructor(readonly init: VideoEncoderInit) { }
      encode(frame: Frame) {
        const chunk = new Chunk(frame.init.timestamp!, frame.init.duration!);
        this.init.output(chunk as unknown as EncodedVideoChunk, { decoderConfig: { codec: 'avc1.42001f', description: new Uint8Array([1, 66, 0, 31]) } });
      }
    }
    vi.stubGlobal('VideoFrame', Frame);
    vi.stubGlobal('EncodedVideoChunk', Chunk);
    vi.stubGlobal('VideoEncoder', Encoder);
    const onProgress = vi.fn();
    const result = await exportSceneVideo(doc, { format, resolution: '720p', fps: 30, onProgress });
    expect(times).toEqual([0, 33333, 66667]);
    expect(render.mock.calls.map(call => call[2])).toEqual([0, 1 / 30, 2 / 30]);
    expect(closeFrame).toHaveBeenCalledTimes(3);
    expect(closeEncoder).toHaveBeenCalledOnce();
    expect(onProgress).toHaveBeenLastCalledWith(1, 3, 3);
    expect(result.engineUsed).toBe('webcodecs-' + format);
    expect(result.blob.size).toBeGreaterThan(100);
    expect(result.width % 2 + result.height % 2).toBe(0);
  });

  it('aborts capture and stops the recorder and its tracks', async () => {
    mockRenderer();
    const controller = new AbortController();
    const stopTrack = vi.fn();
    const stopRecorder = vi.fn();
    class Recorder {
      state = 'inactive';
      static isTypeSupported = () => true;
      start() { this.state = 'recording'; }
      stop() { stopRecorder(); this.state = 'inactive'; }
    }
    vi.stubGlobal('VideoEncoder', undefined);
    vi.stubGlobal('MediaRecorder', Recorder);
    const canvas = document.createElement('canvas');
    canvas.captureStream = vi.fn(() => ({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream));
    vi.spyOn(document, 'createElement').mockReturnValue(canvas);
    const exportPromise = exportSceneVideo(scene(), {
      format: 'webm', resolution: '720p', signal: controller.signal,
      onProgress: (_, count) => { if (count === 1) controller.abort(); },
    });
    await expect(exportPromise).rejects.toMatchObject({ name: 'AbortError' });
    expect(stopTrack).toHaveBeenCalledOnce();
    expect(stopRecorder).toHaveBeenCalledOnce();
  });
});
