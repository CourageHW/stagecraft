import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { Camera, Crosshair, Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import {
  ASPECT_DIMENSIONS,
  isVideoSource,
  preloadSceneImages,
  renderSceneFrame,
  type ImageCacheMap,
  type Point2D,
  type SceneDocument,
  type StageHitMap,
} from '../core';
import { downloadBlob, exportScenePng } from '../exporters';
import { formatTimecode, slugify } from '../state/format';
import { actions, studioStore, toast, useStudio } from '../state/useStudioStore';

interface Ripple {
  id: number;
  x: number;
  y: number;
}

const MAX_DPR = 2;
const MAX_BACKING_PIXELS = 3840 * 2160;

/* ------------------------------------------------------------------ */
/* Transport                                                           */
/* ------------------------------------------------------------------ */

function Timecode() {
  const t = useStudio((s) => s.timeSec);
  const dur = useStudio((s) => s.doc.durationSec);
  return (
    <span className="transport__tc">
      <span className="transport__now">{formatTimecode(t)}</span>
      <span className="transport__sep">/</span>
      <span className="transport__dur">{formatTimecode(dur)}</span>
    </span>
  );
}

function TransportBar({ fpsRef, onSnapshot }: { fpsRef: RefObject<HTMLSpanElement | null>; onSnapshot: () => void }) {
  const isPlaying = useStudio((s) => s.isPlaying);
  const loop = useStudio((s) => s.loop);
  const fps = useStudio((s) => s.doc.fps);
  return (
    <div className="transport" role="toolbar" aria-label="Transport">
      <button type="button" className="transport__btn" onClick={actions.restart} title="Restart (Home)" aria-label="Restart">
        <RotateCcw size={15} />
      </button>
      <button
        type="button"
        className="transport__play"
        onClick={actions.togglePlay}
        title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        aria-label={isPlaying ? 'Pause' : 'Play'}
      >
        {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
      </button>
      <button
        type="button"
        className={`transport__btn ${loop ? 'is-on' : ''}`}
        onClick={actions.toggleLoop}
        aria-pressed={loop}
        title="Loop (L)"
        aria-label="Loop"
      >
        <Repeat size={15} />
      </button>
      <span className="transport__rule" />
      <Timecode />
      <span className="transport__rule" />
      <span className="transport__fps" title="Live preview frame rate / scene frame rate">
        <span ref={fpsRef}>--</span>
        <small>/{fps}</small>
      </span>
      <button type="button" className="transport__btn" onClick={onSnapshot} title="Quick PNG snapshot (2×)" aria-label="PNG snapshot">
        <Camera size={15} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Viewport                                                            */
/* ------------------------------------------------------------------ */

export function StageViewport() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fpsRef = useRef<HTMLSpanElement>(null);
  const hitMapRef = useRef<StageHitMap | null>(null);
  const cacheRef = useRef<ImageCacheMap>(new Map());
  const hoverRef = useRef<Point2D | null>(null);
  const dirtyRef = useRef(true);
  const sizeRef = useRef({ cssW: 0, cssH: 0, pxW: 0, pxH: 0 });

  const doc = useStudio((s) => s.doc);
  const aspect = useStudio((s) => s.doc.aspectRatio);
  const targetMode = useStudio((s) => s.targetMode);

  const [cssSize, setCssSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<{ x: number; y: number; norm: Point2D | null } | null>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);

  /* --- fit canvas to the available stage area, honouring aspect ratio --- */
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const dims = ASPECT_DIMENSIONS[aspect] ?? ASPECT_DIMENSIONS['16:9'];
    const ratio = dims.width / dims.height;
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      const availW = Math.max(40, r.width - 48);
      const availH = Math.max(40, r.height - 96);
      let w = availW;
      let h = w / ratio;
      if (h > availH) {
        h = availH;
        w = h * ratio;
      }
      setCssSize({ w: Math.floor(w), h: Math.floor(h) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [aspect]);

  /* --- backing store size (device pixels) --- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cssSize.w === 0) return;
    let dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    if (cssSize.w * cssSize.h * dpr * dpr > MAX_BACKING_PIXELS) {
      dpr = Math.sqrt(MAX_BACKING_PIXELS / (cssSize.w * cssSize.h));
    }
    const pxW = Math.round(cssSize.w * dpr);
    const pxH = Math.round(cssSize.h * dpr);
    canvas.width = pxW;
    canvas.height = pxH;
    sizeRef.current = { cssW: cssSize.w, cssH: cssSize.h, pxW, pxH };
    dirtyRef.current = true;
  }, [cssSize]);

  /* --- preload slide images whenever slides change --- */
  const slides = doc.slides;
  useEffect(() => {
    let cancelled = false;
    preloadSceneImages(studioStore.getState().doc)
      .then((cache) => {
        if (cancelled) return;
        cacheRef.current = cache;
        dirtyRef.current = true;
      })
      .catch((err) => console.warn('[stagecraft] preloadSceneImages failed', err));
    return () => {
      cancelled = true;
    };
  }, [slides]);

  /* --- mark dirty on any document change --- */
  useEffect(() => {
    dirtyRef.current = true;
  }, [doc]);

  /* --- 60fps playback + render loop --- */
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { alpha: false });
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let lastDoc: SceneDocument | null = null;
    let lastTime = -1;
    let frames = 0;
    let fpsWindow = last;
    let errorShown = false;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = studioStore.getState();
      let t = s.timeSec;
      if (s.isPlaying) {
        t += dt;
        const dur = s.doc.durationSec;
        if (t >= dur) {
          if (s.loop) t = t % dur;
          else {
            t = dur;
            actions.pause();
          }
        }
        actions.setTime(t);
      }

      const activeSrc = cacheRef.current.get(s.doc.activeSlideId);
      const hasLiveVideo = isVideoSource(activeSrc);
      if (hasLiveVideo) {
        if (s.isPlaying && activeSrc.paused && activeSrc.readyState >= 2) {
          activeSrc.play().catch(() => {});
        } else if (!s.isPlaying && !activeSrc.paused) {
          activeSrc.pause();
        }
      }

      const { pxW, pxH } = sizeRef.current;
      if (pxW > 0 && (dirtyRef.current || hasLiveVideo || s.doc !== lastDoc || t !== lastTime)) {
        dirtyRef.current = false;
        lastDoc = s.doc;
        lastTime = t;
        try {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          hitMapRef.current = renderSceneFrame(ctx, s.doc, t, {
            width: pxW,
            height: pxH,
            imageCache: cacheRef.current,
            quality: 'preview',
            showTargetReticle: s.targetMode ? hoverRef.current : null,
          });
          if (errorShown) {
            errorShown = false;
            setRenderError(null);
          }
        } catch (err) {
          if (!errorShown) {
            errorShown = true;
            console.error('[stagecraft] renderSceneFrame failed', err);
            setRenderError(err instanceof Error ? err.message : String(err));
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#0c0c10';
          ctx.fillRect(0, 0, pxW, pxH);
        }
        frames++;
      }

      if (now - fpsWindow >= 500) {
        const fps = Math.round((frames * 1000) / (now - fpsWindow));
        if (fpsRef.current) fpsRef.current.textContent = String(fps).padStart(2, '0');
        frames = 0;
        fpsWindow = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* --- pointer → canvas pixel → normalized screen --- */
  const toCanvasPoint = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const cssX = clientX - r.left;
    const cssY = clientY - r.top;
    const { pxW, pxH } = sizeRef.current;
    return { cssX, cssY, px: (cssX / r.width) * pxW, py: (cssY / r.height) * pxH };
  }, []);

  const normAt = useCallback(
    (clientX: number, clientY: number) => {
      const p = toCanvasPoint(clientX, clientY);
      const hit = hitMapRef.current;
      if (!p || !hit) return { p, norm: null as Point2D | null };
      let norm: Point2D | null = null;
      try {
        norm = hit.canvasToNormalizedScreen(p.px, p.py);
      } catch {
        norm = null;
      }
      if (norm && (norm.x < 0 || norm.x > 1 || norm.y < 0 || norm.y > 1)) norm = null;
      return { p, norm };
    },
    [toCanvasPoint],
  );

  const onPointerMove = (e: ReactPointerEvent) => {
    const { p, norm } = normAt(e.clientX, e.clientY);
    if (!p) return;
    const armed = targetMode || e.altKey;
    hoverRef.current = armed ? norm : null;
    if (armed) dirtyRef.current = true;
    setHover({ x: p.cssX, y: p.cssY, norm });
  };

  const onPointerLeave = () => {
    hoverRef.current = null;
    dirtyRef.current = true;
    setHover(null);
  };

  const onClick = (e: ReactMouseEvent) => {
    const armed = targetMode || e.altKey;
    if (!armed) return;
    const { p, norm } = normAt(e.clientX, e.clientY);
    if (!p) return;
    if (!norm) {
      toast('Missed the screen', 'info', 'Click inside the device display');
      return;
    }
    actions.addTargetClick(norm);
    const id = performance.now();
    setRipples((r) => [...r, { id, x: p.cssX, y: p.cssY }]);
    window.setTimeout(() => setRipples((r) => r.filter((x) => x.id !== id)), 700);
  };

  const onSnapshot = async () => {
    const s = studioStore.getState();
    const name = `${slugify(s.doc.title)}-${formatTimecode(s.timeSec).replace(/[:.]/g, '')}.png`;
    try {
      const res = await exportScenePng(s.doc, s.timeSec, { scale: 2 });
      downloadBlob(res.blob, res.filename || name);
      toast('Snapshot saved', 'success', `${res.width} × ${res.height}px`);
    } catch {
      // Engine exporter unavailable: grab the live viewport instead.
      canvasRef.current?.toBlob((blob) => {
        if (!blob) return toast('Snapshot failed', 'error');
        downloadBlob(blob, name);
        toast('Viewport snapshot saved', 'success', `${sizeRef.current.pxW} × ${sizeRef.current.pxH}px`);
      }, 'image/png');
    }
  };

  const dims = ASPECT_DIMENSIONS[aspect];

  return (
    <section className={`stage ${targetMode ? 'is-target' : ''}`} aria-label="Stage viewport">
      <div className="stage__hud stage__hud--tl">
        <span className="hud-chip">
          <span className="hud-chip__dot" />
          LIVE
        </span>
        <span className="hud-chip hud-chip--mono">
          {dims.shortLabel} · {dims.width}×{dims.height}
        </span>
      </div>
      {targetMode && (
        <div className="stage__hud stage__hud--tr">
          <span className="hud-chip hud-chip--target">
            <Crosshair size={12} /> TARGET CLICK · click screen to zoom
          </span>
        </div>
      )}

      <div className="stage__wrap" ref={wrapRef}>
        <div className="stage__frame" style={{ width: cssSize.w, height: cssSize.h }}>
          <canvas
            ref={canvasRef}
            className="stage__canvas"
            style={{ width: cssSize.w, height: cssSize.h }}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onClick={onClick}
          />
          <span className="stage__corner stage__corner--tl" />
          <span className="stage__corner stage__corner--tr" />
          <span className="stage__corner stage__corner--bl" />
          <span className="stage__corner stage__corner--br" />

          {targetMode && hover && (
            <div
              className={`reticle ${hover.norm ? 'is-hit' : 'is-miss'}`}
              style={{ transform: `translate(${hover.x}px, ${hover.y}px)` }}
            >
              <span className="reticle__ring" />
              <span className="reticle__h" />
              <span className="reticle__v" />
              <span className="reticle__label">
                {hover.norm ? `${hover.norm.x.toFixed(3)}  ${hover.norm.y.toFixed(3)}` : 'off-screen'}
              </span>
            </div>
          )}
          {ripples.map((r) => (
            <span key={r.id} className="click-ripple" style={{ left: r.x, top: r.y }} />
          ))}
          {renderError && (
            <div className="stage__error">
              <strong>Renderer warming up</strong>
              <span>{renderError}</span>
            </div>
          )}
        </div>
      </div>

      <TransportBar fpsRef={fpsRef} onSnapshot={onSnapshot} />
    </section>
  );
}
