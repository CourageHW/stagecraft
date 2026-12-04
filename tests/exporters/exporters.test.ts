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

function cssFrames(svg: Document, name: string) {
  const css = svg.querySelector('style')?.textContent ?? '';
  const frames = css.split(`@keyframes ${name}{`)[1]?.split('}}')[0] ?? '';
  return [...(frames + '}').matchAll(/([\d.]+)%\{([^}]+)\}/g)].map(([, percent, declaration]) => [Number(percent), declaration] as const);
}

describe('animated SVG', () => {
  it('emits standalone XML, local references, embedded raster data and sampled animation', async () => {
    const doc = scene();
    const result = await exportSceneAnimatedSvg(doc, { width: 720 });
    const svg = parseXml(result.svgText);
    expect(svg.documentElement.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.querySelector('title')?.textContent).toBe(doc.title);
    expect(svg.querySelector('script, foreignObject, iframe, object, embed, link')).toBeNull();
    expect(result.svgText.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/https?:\/\//i);
    expect(result.svgText).not.toMatch(/javascript:|@import|matrix3d\(|perspective\(/i);
    expect([...svg.querySelectorAll('*')].flatMap(node => node.getAttributeNames()).filter(name => /^on/i.test(name))).toEqual([]);
    for (const node of svg.querySelectorAll('[href]')) {
      const href = node.getAttribute('href')!;
      if (href.startsWith('#')) expect(svg.getElementById(href.slice(1))).toBeTruthy();
      else expect(href).toMatch(/^data:image\/(?:png|jpe?g|webp|gif|avif|bmp|x-icon);base64,/i);
    }
    for (const [, id] of result.svgText.matchAll(/url\(#([\w-]+)\)/g)) expect(svg.getElementById(id)).toBeTruthy();
    for (const name of ['camera', 'cursor', 'ripple', 'hook1type', 'hook2bar', 'wipe3area']) {
      expect(svg.querySelector('style')?.textContent).toContain('@keyframes ' + name);
    }
    expect(result.svgText).toContain('transform:matrix(');
    expect(svg.querySelector('image')?.getAttribute('href')).toBe(doc.slides[1].imageDataUrl);
    expect(svg.querySelector('circle.ripple')).toBeTruthy();
    expect(result).toMatchObject({ width: 720, height: 360, byteLength: new TextEncoder().encode(result.svgText).length });
    expect(result.blob.type).toBe('image/svg+xml');
  });

  it('lights the studio, mirrors the display and animates the machined iPhone hardware with the orbit', async () => {
    const doc = scene();
    doc.deviceFrame = 'iphone-pro';
    doc.cameraTrack.push({
      ...doc.cameraTrack[0], id: 'orbit', timeSec: doc.durationSec, rotateXDeg: -11, rotateYDeg: -24,
    });
    const svg = parseXml((await exportSceneAnimatedSvg(doc)).svgText);
    expect(svg.querySelector('.studio-key-beam')?.getAttribute('filter')).toBe('url(#sc-beam-blur)');
    expect(svg.getElementById('sc-cobalt')).toBeTruthy();
    expect(svg.querySelector('.studio-floor')?.getAttribute('fill')).toBe('url(#sc-floor)');
    expect(svg.querySelectorAll('.studio-bokeh > animateTransform')).toHaveLength(5);
    expect(svg.querySelectorAll('.studio-bokeh > animate')).toHaveLength(5);
    for (const id of ['sc-beam-blur', 'sc-screen-spill', 'sc-mirror-blur', 'sc-rim-bloom', 'sc-wipe-bloom']) {
      expect(svg.getElementById(id)?.firstElementChild?.localName).toBe('feGaussianBlur');
    }
    expect(svg.querySelector('.screen-spill-halo')?.getAttribute('filter')).toBe('url(#sc-screen-spill)');
    expect(svg.querySelector('.floor-mirror')?.getAttribute('filter')).toBe('url(#sc-mirror-blur)');
    expect(svg.querySelector('.floor-mirror [mask] use')?.getAttribute('href')).toBe('#sc-display');
    expect(svg.getElementById('sc-floor-fade-mask')?.firstElementChild?.getAttribute('fill')).toBe('url(#sc-floor-fade)');
    const mirrorMatrix = cssFrames(svg, 'sc-floor-reflection')[0][1].match(/matrix\(([^)]+)\)/)![1].split(',').map(Number);
    expect(mirrorMatrix[3]).toBeLessThan(0);
    expect(svg.querySelectorAll('.device-sidewall')).toHaveLength(4);
    expect(svg.querySelectorAll('.sc-button-volume rect')).toHaveLength(3);
    expect(svg.querySelectorAll('.sc-button-power rect')).toHaveLength(1);
    expect(svg.querySelector('.dynamic-island .camera-lens-ring')).toBeTruthy();
    expect(svg.querySelector('#sc-display .sc-glass-sweep')?.getAttribute('fill')).toBe('url(#sc-fresnel)');
    expect(svg.getElementById('sc-fresnel')?.children.length).toBeGreaterThan(5);
    for (const name of ['sc-depth-back', 'sc-depth-wall', 'sc-depth-cut', 'sc-depth-chamfer', 'sc-rim-glint', 'sc-glass-sweep']) {
      const frames = cssFrames(svg, name);
      expect(frames.at(-1)?.[1]).not.toBe(frames[0]?.[1]);
      expect(frames.map(([percent]) => percent)).toContain(2.0833);
    }
    expect(svg.querySelectorAll('.frosted-card[filter="url(#sc-card-shadow)"]')).toHaveLength(4);
    expect(svg.querySelectorAll('.card-specular[stroke-width="1"]')).toHaveLength(4);
    expect(svg.getElementById('sc-card-shadow')?.firstElementChild?.localName).toBe('feDropShadow');
    expect(svg.getElementById('sc-cursor-shadow')?.firstElementChild?.localName).toBe('feDropShadow');
    expect(svg.querySelectorAll('.wipe-laser rect')).toHaveLength(3);
    expect(svg.querySelectorAll('.sc-click-origin circle')).toHaveLength(2);
  });

  it('samples 48 camera intervals by default and prunes the interior of constant runs', async () => {
    const doc = scene();
    doc.durationSec = 1;
    doc.cursorTrack = [];
    doc.overlayTrack = [];
    const staticSvg = parseXml((await exportSceneAnimatedSvg(doc)).svgText);
    expect(cssFrames(staticSvg, 'camera').map(([percent]) => percent)).toEqual([0, 100]);
    doc.cameraTrack.push({ ...doc.cameraTrack[0], id: 'end', timeSec: 1, rotateYDeg: -27, zoom: 1.4 });
    const movingSvg = parseXml((await exportSceneAnimatedSvg(doc)).svgText);
    expect(cssFrames(movingSvg, 'camera').map(([percent]) => percent)).toEqual(
      Array.from({ length: 49 }, (_, i) => Number((i * 100 / 48).toFixed(4))),
    );
    const coarseSvg = parseXml((await exportSceneAnimatedSvg(doc, { keyframeSteps: 4 })).svgText);
    expect(cssFrames(coarseSvg, 'camera').map(([percent]) => percent)).toEqual([0, 25, 50, 75, 100]);
  });

  it.each([
    ['saas-analytics', ['Meridian OS', 'Jun 24 · $14,820 · +24.8%', 'View report ↗'], ['.chart-tooltip', '.revenue-curve', '.kpi-sparkline']],
    ['fintech-mobile', ['Folio Reserve', '$24,864.80', 'Stripe', '+$2,480', 'Polar', '+$1,140', 'GitHub', '+$620'], ['.titanium-card', '.card-guilloche', '.emv-chip', '.nfc-icon', '.cash-flow-curve', '.home-indicator']],
    ['ai-search', ['Aperture AI', 'AI synthesis', '1  Revenue review', 'SOURCE DOCUMENTS'], ['.ai-synthesis']],
    ['commerce-checkout', ['MAISON ORME', 'The Arco Lamp', 'Pay with Apple Pay'], ['.architectural-lamp', '.lamp-spotlight']],
    ['benchmark-before', ['Relay', '2,480 ms', '⚠  High latency'], ['.latency-curve', '.waterfall-bars']],
    ['benchmark-after', ['Relay', '38 ms', '●  65× faster'], ['.latency-curve', '.waterfall-bars']],
  ] as const)('exports the %s screen inline with full-bleed color and fitted artwork', async (theme, labels, selectors) => {
    const doc = scene();
    doc.slides[0].proceduralTheme = theme;
    doc.overlayTrack = [];
    if (theme === 'fintech-mobile') doc.deviceFrame = 'iphone-pro';
    const svg = parseXml((await exportSceneAnimatedSvg(doc)).svgText);
    const screen = svg.getElementById('slide0')!;
    expect(screen.querySelector('svg')?.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    expect(screen.querySelector('.screen-full-bleed')?.getAttribute('width')).toBe(screen.querySelector('svg')?.getAttribute('width'));
    expect(screen.querySelector('.screen-full-bleed')?.getAttribute('height')).toBe(screen.querySelector('svg')?.getAttribute('height'));
    expect(screen.querySelector('image')).toBeNull();
    for (const selector of selectors) expect(screen.querySelector(selector)).toBeTruthy();
    const text = [...screen.querySelectorAll('text')];
    for (const expected of labels) expect(text.map(node => node.textContent)).toContain(expected);
    if (theme === 'fintech-mobile') {
      const balance = text.find(node => node.textContent === '$24,864.80');
      expect(Number(balance?.getAttribute('font-size'))).toBeLessThanOrEqual(40);
    }
  });

  it('keeps paint servers scoped when both Relay slides share a wipe', async () => {
    const doc = scene();
    doc.slides[0].proceduralTheme = 'benchmark-before';
    doc.slides[1] = { ...doc.slides[0], id: 'next', proceduralTheme: 'benchmark-after' };
    const svg = parseXml((await exportSceneAnimatedSvg(doc)).svgText);
    const ids = [...svg.querySelectorAll('[id]')].map(node => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['slide0', 'slide1']) {
      const slide = svg.getElementById(id)!;
      expect(slide.querySelector('.latency-curve path')?.getAttribute('fill')).toBe(`url(#${id}-chart-fill)`);
    }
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
