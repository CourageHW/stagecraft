import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASPECT_DIMENSIONS, BACKGROUND_PRESETS, SPRING_PRESETS, TEMPLATE_META_LIST, applyBackgroundPreset,
  computeExportDimensions, createDeviceProjection, createSpringConfig, createTemplateScene,
  evaluateSceneAtTime, evaluateSpring, getProceduralSlideCanvas, getSlideDataUrl, preloadSceneImages,
  renderSceneFrame, sampleSpringCurve,
  type DeviceFrameStyle, type ProceduralThemeId, type SceneDocument, type SlideMedia, type SpringConfig,
} from '../../src/core';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('analytical oscillator', () => {
  const config = (damping: number): SpringConfig => ({ preset: 'custom', stiffness: 100, mass: 1, damping });
  it('starts at rest, holds equal targets, and handles time before the impulse', () => {
    expect(evaluateSpring(4, 12, -2, config(8))).toEqual({ value: 4, velocity: 0 });
    expect(evaluateSpring(4, 12, 0, config(8))).toEqual({ value: 4, velocity: 0 });
    expect(evaluateSpring(4, 4, 2, config(8))).toEqual({ value: 4, velocity: 0 });
  });
  it('reproduces the undamped cosine and its signed velocity', () => {
    expect(evaluateSpring(3, -1, Math.PI / 20, config(0)).value).toBeCloseTo(-1, 12);
    expect(evaluateSpring(3, -1, Math.PI / 20, config(0)).velocity).toBeCloseTo(-40, 12);
    expect(evaluateSpring(3, -1, Math.PI / 10, config(0)).value).toBeCloseTo(-5, 12);
  });
  it('matches the critical closed form', () => {
    const t = .37;
    const s = evaluateSpring(0, 1, t, config(20));
    expect(s.value).toBeCloseTo(1 - (1 + 10 * t) * Math.exp(-10 * t), 12);
    expect(s.velocity).toBeCloseTo(100 * t * Math.exp(-10 * t), 12);
  });
  it.each([5, 19.99999999, 20, 20.00000001, 31, 10000])('satisfies the ODE and derivative at damping %d', damping => {
    const dt = .00001, t = .27;
    const c = config(damping), mid = evaluateSpring(-3, 7, t, c);
    const pre = evaluateSpring(-3, 7, t-dt, c), post = evaluateSpring(-3, 7, t+dt, c);
    const speed = (post.value-pre.value)/(2*dt), acceleration = (post.velocity-pre.velocity)/(2*dt);
    expect(mid.velocity).toBeCloseTo(speed, 6);
    expect(acceleration).toBeCloseTo(-c.damping * mid.velocity - c.stiffness * (mid.value-7), 4);
  });
  it('overshoots under damping and approaches monotonically over damping', () => {
    expect(Math.max(...sampleSpringCurve(config(6), 2, 100))).toBeGreaterThan(1.3);
    const over = sampleSpringCurve(config(38), 10, 91);
    expect(over).toEqual([...over].sort((a,b) => a-b));
    expect(over.at(-1)).toBeCloseTo(1, 8);
    expect(sampleSpringCurve(config(20), 3, 1)).toEqual([0]);
    expect(sampleSpringCurve(config(20), 3, 0)).toEqual([]);
  });
  it('provides independent configurations and includes both sample endpoints', () => {
    for (const key of Object.keys(SPRING_PRESETS) as (keyof typeof SPRING_PRESETS)[]) {
      const c = createSpringConfig(key);
      const sample = sampleSpringCurve(c, 1.45, 11);
      expect(sample).toHaveLength(11);
      expect(sample[0]).toBe(0);
      expect(sample.at(-1)).toBe(evaluateSpring(0,1,1.45,c).value);
      expect(evaluateSpring(1,2,15,c).value).toBeCloseTo(2, 10);
      c.damping = 0; expect(createSpringConfig(key).damping).toBeGreaterThan(0);
    }
  });
});

describe('timeline evaluation', () => {
  it('replays identically after out-of-order seeks and preserves the authored document', () => {
    const doc = createTemplateScene('keynote-glide');
    doc.cameraTrack.reverse(); doc.cursorTrack.reverse();
    const copy = structuredClone(doc);
    const times = [4.321, .82, 6.2, 2.25, 8, 0];
    const frames = times.map(t => evaluateSceneAtTime(doc, t));
    for (let i = times.length-1; i >= 0; i--) expect(evaluateSceneAtTime(doc, times[i])).toEqual(frames[i]);
    expect(doc).toEqual(copy);
    expect(evaluateSceneAtTime(doc,-4).timeSec).toBe(0);
    expect(evaluateSceneAtTime(doc,500).progress).toBe(1);
  });
  it('hits camera and cursor key positions exactly, including interrupted and coincident keys', () => {
    const doc = createTemplateScene('ios-revenue-hook');
    doc.cameraTrack[1].timeSec = .07;
    doc.cameraTrack.push({ ...doc.cameraTrack[1], zoom: 1.78 });
    expect(evaluateSceneAtTime(doc,.07).camera.zoom).toBe(1.78);
    expect(evaluateSceneAtTime(doc,.069999).camera.zoom).toBeCloseTo(1.78, 7);
    for (const key of doc.cameraTrack.slice(2)) {
      const c = evaluateSceneAtTime(doc,key.timeSec).camera;
      expect(c).toMatchObject({ zoom:key.zoom, focusX:key.focusX, focusY:key.focusY, rotateXDeg:key.rotateXDeg, rotateYDeg:key.rotateYDeg, rotateZDeg:key.rotateZDeg });
    }
    for (const key of doc.cursorTrack) expect(evaluateSceneAtTime(doc,key.timeSec).cursor).toMatchObject({x:key.x,y:key.y});
  });
  it('returns the velocity of its rendered Hermite curve and continuous tangents', () => {
    const doc = createTemplateScene('keynote-glide'), t = 1.6, dt = .00001;
    const pre = evaluateSceneAtTime(doc,t-dt).cursor;
    const mid = evaluateSceneAtTime(doc,t).cursor;
    const post = evaluateSceneAtTime(doc,t+dt).cursor;
    expect(mid.velocityX).toBeCloseTo((post.x-pre.x)/(2*dt), 4);
    expect(mid.velocityY).toBeCloseTo((post.y-pre.y)/(2*dt), 4);
    expect(pre.velocityX).toBeCloseTo(post.velocityX, 4);
    expect(evaluateSceneAtTime(doc,.2).camera.velocityMagnitude).toBeGreaterThan(0);
  });
  it('keeps the ripple alive across intermediate cursor keys and releases at 480 ms', () => {
    const doc = createTemplateScene('keynote-glide');
    doc.cursorTrack = [{id:'hit', timeSec:1, x:.3, y:.6, clicked:true}, {id:'next', timeSec:1.1, x:.8, y:.8}];
    const at = (t: number) => evaluateSceneAtTime(doc,t).cursor;
    expect(at(.99).clickRippleProgress).toBeNull(); expect(at(1).clickRippleProgress).toBe(0);
    expect(at(1.11).pressedScale).toBeCloseTo(.78);
    expect(at(1.24).clickRippleProgress).toBeCloseTo(.5);
    expect(at(1.48).clickRippleProgress).toBeCloseTo(1);
    expect(at(1.481)).toMatchObject({ clickRippleProgress:null, pressedScale:1 });
  });
  it('allows empty tracks and zero-length documents', () => {
    const doc = createTemplateScene('search-opener');
    doc.durationSec = 0; doc.cameraTrack = []; doc.cursorTrack = []; doc.overlayTrack = [];
    const state = evaluateSceneAtTime(doc,1);
    expect(state).toMatchObject({timeSec:0, progress:0, camera:{zoom:1}, cursor:{visible:false}, overlays:[]});
  });
  it('evaluates overlay entry, Unicode typing, caret, metric count, bars, wipe, and exit', () => {
    const doc = createTemplateScene('search-opener');
    const hook = doc.overlayTrack[0];
    Object.assign(hook,{startSec:0,endSec:4,typingQuery:'find 🔍 signals',metricValue:4825});
    const at = (t: number) => evaluateSceneAtTime(doc,t).overlays[0];
    expect(at(0)).toMatchObject({opacity:0, typedText:'', barFillProgress:0, currentMetricValue:0, wipeSplitRatio:0});
    expect(at(.2).scale).toBeGreaterThan(at(0).scale);
    expect(Math.abs(at(.2).translateY)).toBeLessThan(at(0).translateY);
    expect(Array.from(at(.3).typedText).length).toBeGreaterThan(0);
    expect(at(1).typedText).toBe('find 🔍 signals'); expect(at(.3).caretVisible).not.toBe(at(.6).caretVisible);
    expect(at(.4).currentMetricValue).toBeGreaterThan(0); expect(at(3.9).currentMetricValue).toBe(4825);
    expect(at(.4).barFillProgress).toBeLessThan(at(2).barFillProgress);
    expect(at(2).wipeSplitRatio).toBeGreaterThan(.3); expect(at(3.95).wipeSplitRatio).toBe(1);
    expect(at(3.95).opacity).toBeLessThan(.5); expect(at(4)).toBeUndefined();
  });
});

describe('perspective geometry', () => {
  const frames: DeviceFrameStyle[] = ['none','macos-dark','arc-browser','iphone-pro','floating-glass'];
  it.each(frames)('round trips the entire tilted %s screen at extreme zoom, focus and rotation', frame => {
    const doc = createTemplateScene('keynote-glide');
    doc.deviceFrame = frame;
    for (const [rx,ry,rz,zoom] of [[35,-35,20,3.2],[-35,30,-20,.75],[0,0,0,1]]) {
      const cam = {...evaluateSceneAtTime(doc,0).camera,rotateXDeg:rx,rotateYDeg:ry,rotateZDeg:rz,zoom,focusX:.22,focusY:.76};
      const map = createDeviceProjection(doc,cam,1280,720);
      const focus = map.normalizedScreenToCanvas(cam.focusX,cam.focusY);
      expect(focus.x).toBeCloseTo(640,9); expect(focus.y).toBeCloseTo(360,9);
      for (let i=0;i<=10;i++) for (let j=0;j<=10;j++) {
        const p = map.normalizedScreenToCanvas(i/10,j/10);
        const back = map.canvasToNormalizedScreen(p.x,p.y)!;
        expect(Math.hypot(back.x-i/10,back.y-j/10)).toBeLessThan(.0000001);
      }
      const outside = map.normalizedScreenToCanvas(-.01,.72);
      expect(map.canvasToNormalizedScreen(outside.x,outside.y)).toBeNull();
    }
  });
  it('foreshortens the far edge and gives perspective-correct interior points', () => {
    const doc = createTemplateScene('keynote-glide');
    const cam = {...evaluateSceneAtTime(doc,0).camera,rotateXDeg:0,rotateYDeg:30,rotateZDeg:0};
    const map = createDeviceProjection(doc,cam,1440,800);
    const [tl,tr,br,bl] = map.screenQuad;
    expect(bl.y-tl.y).toBeGreaterThan(1.1*(br.y-tr.y));
    expect(Math.abs(map.normalizedScreenToCanvas(.5,0).x-(tl.x+tr.x)/2)).toBeGreaterThan(5);
  });
});

describe('authored templates and backdrops', () => {
  it('defines all five documents and creates independent editable copies', () => {
    expect(TEMPLATE_META_LIST.map(m=>m.id)).toEqual(['keynote-glide','ios-revenue-hook','search-opener','kinetic-metrics','before-after-wipe']);
    const a = createTemplateScene('keynote-glide'), b = createTemplateScene('keynote-glide');
    expect(a).toEqual(b); a.cameraTrack[0].spring.mass = 44; a.slides[0].label = 'Changed';
    expect(a).not.toEqual(b);
    expect(createTemplateScene('keynote-glide')).toEqual(b);
  });
  it.each(TEMPLATE_META_LIST)('validates slides, choreography and export sizes for $id', meta => {
    const doc = createTemplateScene(meta.id);
    expect(doc.aspectRatio).toBe(meta.recommendedAspect);
    expect(doc.slides.some(s=>s.id===doc.activeSlideId)).toBe(true);
    expect(doc.cameraTrack.length).toBeGreaterThanOrEqual(4);
    expect(doc.cursorTrack.some(k=>k.clicked)).toBe(true);
    for (const track of [doc.cameraTrack,doc.cursorTrack]) {
      expect(new Set(track.map(k=>k.id)).size).toBe(track.length);
      expect(track.map(k=>k.timeSec)).toEqual(track.map(k=>k.timeSec).sort((a,b)=>a-b));
      expect(track.at(-1)!.timeSec).toBeLessThanOrEqual(doc.durationSec);
    }
    for (const hook of doc.overlayTrack) {
      expect(hook.endSec).toBeGreaterThan(hook.startSec); expect(hook.endSec).toBeLessThanOrEqual(doc.durationSec);
      if (hook.kind === 'wipe-compare') expect(doc.slides.some(s=>s.id===hook.secondarySlideId)).toBe(true);
    }
    for (let i=0;i<=64;i++) {
      const state = evaluateSceneAtTime(doc,doc.durationSec*i/64);
      expect(Object.values(state.camera).every(Number.isFinite)).toBe(true);
      expect(state.cursor.x).toBeGreaterThanOrEqual(0); expect(state.cursor.y).toBeLessThanOrEqual(1);
    }
    for (const resolution of ['720p','1080p','4k'] as const) {
      const {width,height} = computeExportDimensions(doc.aspectRatio,resolution), base = ASPECT_DIMENSIONS[doc.aspectRatio];
      expect(width%2+height%2).toBe(0); expect(width/height).toBeCloseTo(base.width/base.height,2);
    }
  });
  it('keeps the scene padding when the background preset changes', () => {
    for (const key of Object.keys(BACKGROUND_PRESETS) as (keyof typeof BACKGROUND_PRESETS)[]) {
      expect(applyBackgroundPreset(key,.19)).toEqual({...BACKGROUND_PRESETS[key],preset:key,paddingRatio:.19});
    }
  });
});

describe('procedural artwork and loading', () => {
  const themes: ProceduralThemeId[] = ['saas-analytics','fintech-mobile','ai-search','commerce-checkout','benchmark-before','benchmark-after'];
  it.each(themes)('caches high resolution artwork and preserves its content in the %s SVG fallback', theme => {
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue('data:,');
    const mobile = theme === 'fintech-mobile', width = mobile ? 900 : 1600, height = mobile ? 1950 : 1000;
    const canvas = getProceduralSlideCanvas(theme);
    expect(canvas.width).toBe(width); expect(canvas.height).toBe(height);
    expect(getProceduralSlideCanvas(theme,width,height)).toBe(canvas);
    const slide: SlideMedia = {id:theme,label:theme,kind:'procedural',proceduralTheme:theme,naturalWidth:width,naturalHeight:height};
    const url = getSlideDataUrl(slide); expect(url).toMatch(/^data:image\/svg\+xml/);
    const svg = new DOMParser().parseFromString(decodeURIComponent(url.slice(url.indexOf(',')+1)),'image/svg+xml');
    expect(svg.querySelector('parsererror,script,foreignObject')).toBeNull();
    expect(svg.querySelectorAll('path, rect, text, circle').length).toBeGreaterThan(45);
    expect(svg.documentElement.getAttribute('width')).toBe(String(width));
    expect(getSlideDataUrl(slide)).toBe(url);
  });
  it('passes image data through and prefers PNG when synchronous encoding is available', () => {
    const doc = createTemplateScene('search-opener'), slide = {...doc.slides[0], naturalWidth:64, naturalHeight:40};
    const png = 'data:image/png;base64,Example';
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype,'toDataURL').mockReturnValue(png);
    expect(getSlideDataUrl(slide)).toBe(png);
    expect(getSlideDataUrl({...slide,kind:'image',imageDataUrl:png})).toBe(png);
  });
  it('preloads procedure and image sources by slide ID, skipping failed imports', async () => {
    class MockImage {
      onload?: () => void; onerror?: () => void;
      set src(s: string) { queueMicrotask(() => s === 'ok' ? this.onload?.() : this.onerror?.()); }
    }
    vi.stubGlobal('Image',MockImage);
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
    const doc = createTemplateScene('ios-revenue-hook');
    doc.slides.push(...['ok','broken'].map(id => ({...doc.slides[0],id,kind:'image' as const,imageDataUrl:id})));
    const cache = await preloadSceneImages(doc);
    expect([...cache.keys()]).toEqual([doc.activeSlideId,'ok']); expect(cache.get('ok')).toBeInstanceOf(MockImage);
  });
});

// jsdom has no raster backend. Record transforms and clips from the public renderer to check
// that the *drawn triangles*, not just an independently tested hit map, agree with projection.
describe('Canvas mesh integration', () => {
  it('maps sampled texture triangles onto the projected frameless screen', () => {
    const doc: SceneDocument = createTemplateScene('keynote-glide');
    doc.deviceFrame = 'none'; doc.motionBlur = 0; doc.cursorTrack = []; doc.overlayTrack = [];
    doc.glassReflection = 0; doc.shadowIntensity = 0; doc.background.noiseOpacity = 0;
    const transforms: number[][] = [], images: number[][] = [];
    const canvas = document.createElement('canvas'); canvas.width=960; canvas.height=540;
    const gradient = {addColorStop:vi.fn()};
    const context = new Proxy({
      canvas, transform: (...m: number[]) => transforms.push(m),
      drawImage: (_img: unknown,...args: number[]) => { if(args.length===8) images.push(args); },
      createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    }, {get: (target,key) => Reflect.get(target,key) ?? (() => undefined)}) as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(context);
    vi.stubGlobal('Path2D',class {});
    const source = document.createElement('canvas');
    const map = renderSceneFrame(context,doc,0,{width:960,height:540,quality:'export',imageCache:new Map([[doc.activeSlideId,source]])});
    expect(transforms.length).toBeGreaterThan(100); expect(images.length).toBe(transforms.length);
    const cols=12, rows=Math.round(cols*1000/1600);
    const verify = (matrix: number[], u: number, v: number) => {
      const [a,b,c,d,e,f]=matrix;
      const p = map.normalizedScreenToCanvas(u,v);
      expect(a*u*1600+c*v*1000+e).toBeCloseTo(p.x,7);
      expect(b*u*1600+d*v*1000+f).toBeCloseTo(p.y,7);
    };
    for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) {
      const t=(j*cols+i)*2;
      for(const m of [transforms[t],transforms[t+1]]) { verify(m,(i+1)/cols,j/rows); verify(m,i/cols,(j+1)/rows); }
      verify(transforms[t],i/cols,j/rows); verify(transforms[t+1],(i+1)/cols,(j+1)/rows);
    }
  });
});
