import {
  useMemo,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Copy, Crosshair, Diamond, MousePointer2, MousePointerClick, Orbit, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  SPRING_PRESETS,
  sampleSpringCurve,
  type CameraKeyframe,
  type CursorKeyframe,
  type HookOverlayItem,
  type SceneDocument,
  type SpringConfig,
} from '../core';
import { fmt, formatTimecode } from '../state/format';
import { OVERLAY_KIND_LABEL, SPRING_IDS, clamp, round } from '../state/sceneFactory';
import { actions, beginGesture, studioStore, useStudio, type Selection } from '../state/useStudioStore';
import { Pills, Slider, Toggle } from './controls';

/* ------------------------------------------------------------------ */
/* Pointer drag helper (time-domain)                                   */
/* ------------------------------------------------------------------ */

function startTimeDrag(
  e: ReactPointerEvent,
  track: HTMLElement | null,
  onMove: (deltaSec: number, absSec: number) => void,
) {
  if (!track || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const rect = track.getBoundingClientRect();
  const dur = studioStore.getState().doc.durationSec;
  const startX = e.clientX;
  const target = e.currentTarget as HTMLElement;
  target.setPointerCapture(e.pointerId);
  beginGesture();
  const move = (ev: PointerEvent) => {
    const delta = ((ev.clientX - startX) / rect.width) * dur;
    const abs = clamp(((ev.clientX - rect.left) / rect.width) * dur, 0, dur);
    onMove(delta, abs);
  };
  const up = () => {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', up);
  };
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', up);
}

const pct = (t: number, dur: number) => `${(clamp(t, 0, dur) / dur) * 100}%`;
const isSel = (sel: Selection, kind: string, id: string) => sel?.kind === kind && sel.id === id;

/* ------------------------------------------------------------------ */
/* Ruler + playhead                                                    */
/* ------------------------------------------------------------------ */

function Ruler({ dur, trackRef }: { dur: number; trackRef: RefObject<HTMLDivElement | null> }) {
  const ticks = useMemo(() => {
    const out: { t: number; major: boolean }[] = [];
    const step = dur > 10 ? 0.5 : 0.25;
    for (let t = 0; t <= dur + 1e-6; t += step) {
      out.push({ t: round(t, 0.001), major: Math.abs(t - Math.round(t)) < 1e-6 });
    }
    return out;
  }, [dur]);

  const scrub = (e: ReactPointerEvent) => {
    const track = trackRef.current;
    if (!track || e.button !== 0) return;
    const rect = track.getBoundingClientRect();
    const seek = (clientX: number) =>
      actions.setTime(round(clamp(((clientX - rect.left) / rect.width) * dur, 0, dur), 0.01));
    actions.pause();
    seek(e.clientX);
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => seek(ev.clientX);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };

  return (
    <div className="tl-ruler" onPointerDown={scrub}>
      {ticks.map(({ t, major }) => (
        <span key={t} className={`tl-tick ${major ? 'is-major' : ''}`} style={{ left: pct(t, dur) }}>
          {major && <span className="tl-tick__label">{t}s</span>}
        </span>
      ))}
    </div>
  );
}

function Playhead({ dur }: { dur: number }) {
  const t = useStudio((s) => s.timeSec);
  return (
    <div className="tl-playhead" style={{ left: pct(t, dur) }}>
      <span className="tl-playhead__cap">{formatTimecode(t).slice(3)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lanes                                                               */
/* ------------------------------------------------------------------ */

function CameraLane({ doc, sel, trackRef }: { doc: SceneDocument; sel: Selection; trackRef: RefObject<HTMLDivElement | null> }) {
  const dur = doc.durationSec;
  return (
    <div
      className="tl-lane tl-lane--camera"
      onDoubleClick={(e) => {
        const r = trackRef.current?.getBoundingClientRect();
        if (r) actions.addCameraKeyframe(((e.clientX - r.left) / r.width) * dur);
      }}
    >
      {doc.cameraTrack.length > 1 && (
        <span
          className="tl-span tl-span--camera"
          style={{
            left: pct(doc.cameraTrack[0].timeSec, dur),
            width: `${((doc.cameraTrack[doc.cameraTrack.length - 1].timeSec - doc.cameraTrack[0].timeSec) / dur) * 100}%`,
          }}
        />
      )}
      {doc.cameraTrack.map((k) => (
        <button
          key={k.id}
          type="button"
          className={`tl-kf tl-kf--camera ${isSel(sel, 'camera', k.id) ? 'is-selected' : ''}`}
          style={{ left: pct(k.timeSec, dur) }}
          title={`Camera ${formatTimecode(k.timeSec)} · ×${k.zoom.toFixed(2)} · ${k.spring.preset}`}
          onPointerDown={(e) => {
            actions.select({ kind: 'camera', id: k.id });
            actions.setTime(k.timeSec);
            const t0 = k.timeSec;
            startTimeDrag(e, trackRef.current, (d) => {
              const t = round(clamp(t0 + d, 0, dur), 0.01);
              actions.updateCameraKeyframe(k.id, { timeSec: t });
              actions.setTime(t);
            });
          }}
        >
          <span className="tl-kf__diamond" />
          <span className="tl-kf__zoom">×{k.zoom.toFixed(1)}</span>
        </button>
      ))}
    </div>
  );
}

function CursorLane({ doc, sel, trackRef }: { doc: SceneDocument; sel: Selection; trackRef: RefObject<HTMLDivElement | null> }) {
  const dur = doc.durationSec;
  return (
    <div
      className="tl-lane tl-lane--cursor"
      onDoubleClick={(e) => {
        const r = trackRef.current?.getBoundingClientRect();
        if (r) actions.addCursorKeyframe(((e.clientX - r.left) / r.width) * dur);
      }}
    >
      {doc.cursorTrack.slice(1).map((k, i) => {
        const prev = doc.cursorTrack[i];
        return (
          <span
            key={`seg-${k.id}`}
            className={`tl-seg ${prev.visible === false ? 'is-hidden' : ''}`}
            style={{ left: pct(prev.timeSec, dur), width: `${((k.timeSec - prev.timeSec) / dur) * 100}%` }}
          />
        );
      })}
      {doc.cursorTrack.map((k) => (
        <button
          key={k.id}
          type="button"
          className={`tl-kf tl-kf--cursor ${k.clicked ? 'is-click' : ''} ${k.visible === false ? 'is-ghost' : ''} ${isSel(sel, 'cursor', k.id) ? 'is-selected' : ''}`}
          style={{ left: pct(k.timeSec, dur) }}
          title={`Cursor ${formatTimecode(k.timeSec)} · (${k.x.toFixed(2)}, ${k.y.toFixed(2)})${k.clicked ? ' · click' : ''}`}
          onPointerDown={(e) => {
            actions.select({ kind: 'cursor', id: k.id });
            actions.setTime(k.timeSec);
            const t0 = k.timeSec;
            startTimeDrag(e, trackRef.current, (d) => {
              const t = round(clamp(t0 + d, 0, dur), 0.01);
              actions.updateCursorKeyframe(k.id, { timeSec: t });
              actions.setTime(t);
            });
          }}
        >
          <span className="tl-kf__dot" />
        </button>
      ))}
    </div>
  );
}

function assignRows(items: HookOverlayItem[]): Map<string, number> {
  const rows: number[] = [];
  const map = new Map<string, number>();
  [...items]
    .sort((a, b) => a.startSec - b.startSec)
    .forEach((o) => {
      let r = rows.findIndex((end) => end <= o.startSec + 1e-3);
      if (r === -1) {
        r = rows.length;
        rows.push(o.endSec);
      } else rows[r] = o.endSec;
      map.set(o.id, r);
    });
  return map;
}

function OverlayLane({
  doc,
  sel,
  rows,
  trackRef,
}: {
  doc: SceneDocument;
  sel: Selection;
  rows: Map<string, number>;
  trackRef: RefObject<HTMLDivElement | null>;
}) {
  const dur = doc.durationSec;

  const drag = (e: ReactPointerEvent, o: HookOverlayItem, mode: 'move' | 'start' | 'end') => {
    actions.select({ kind: 'overlay', id: o.id });
    const { startSec: s0, endSec: e0 } = o;
    const len = e0 - s0;
    startTimeDrag(e, trackRef.current, (d) => {
      if (mode === 'move') {
        const s = round(clamp(s0 + d, 0, dur - len), 0.01);
        actions.updateOverlay(o.id, { startSec: s, endSec: round(s + len, 0.01) });
      } else if (mode === 'start') {
        actions.updateOverlay(o.id, { startSec: round(clamp(s0 + d, 0, e0 - 0.2), 0.01) });
      } else {
        actions.updateOverlay(o.id, { endSec: round(clamp(e0 + d, s0 + 0.2, dur), 0.01) });
      }
    });
  };

  return (
    <div className="tl-lane tl-lane--overlay">
      {doc.overlayTrack.length === 0 && (
        <button type="button" className="tl-lane__empty" onClick={() => actions.setInspectorTab('hooks')}>
          <Sparkles size={12} /> Add a hook overlay
        </button>
      )}
      {doc.overlayTrack.map((o) => (
        <div
          key={o.id}
          className={`tl-bar tl-bar--${o.kind} ${isSel(sel, 'overlay', o.id) ? 'is-selected' : ''}`}
          style={{
            left: pct(o.startSec, dur),
            width: `${((Math.min(o.endSec, dur) - o.startSec) / dur) * 100}%`,
            top: `calc(${rows.get(o.id) ?? 0} * var(--row-h) + 5px)`,
          }}
          onPointerDown={(e) => drag(e, o, 'move')}
          onDoubleClick={() => actions.setInspectorTab('hooks')}
          title={`${OVERLAY_KIND_LABEL[o.kind]} · ${o.startSec.toFixed(2)}–${o.endSec.toFixed(2)}s`}
        >
          <span className="tl-bar__grip tl-bar__grip--l" onPointerDown={(e) => drag(e, o, 'start')} />
          <span className="tl-bar__label">{o.title || OVERLAY_KIND_LABEL[o.kind]}</span>
          <span className="tl-bar__grip tl-bar__grip--r" onPointerDown={(e) => drag(e, o, 'end')} />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Spring curve                                                        */
/* ------------------------------------------------------------------ */

export function SpringCurve({ spring }: { spring: SpringConfig }) {
  const W = 236;
  const H = 76;
  const DUR = 1.4;
  const { path, area, settle, overshoot, targetY } = useMemo(() => {
    let samples: number[] = [];
    try {
      samples = sampleSpringCurve(spring, DUR, 72);
    } catch {
      samples = [];
    }
    if (!samples.length) samples = [0, 1];
    const lo = Math.min(0, ...samples);
    const hi = Math.max(1.15, ...samples);
    const y = (v: number) => H - 8 - ((v - lo) / (hi - lo)) * (H - 16);
    const x = (i: number) => (i / (samples.length - 1)) * W;
    const pts = samples.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    let settleIdx = samples.length - 1;
    for (let i = samples.length - 1; i >= 0; i--) {
      if (Math.abs(samples[i] - 1) > 0.02) {
        settleIdx = Math.min(samples.length - 1, i + 1);
        break;
      }
      if (i === 0) settleIdx = 0;
    }
    return {
      path: `M${pts.join(' L')}`,
      area: `M0,${y(lo)} L${pts.join(' L')} L${W},${y(lo)} Z`,
      settle: (settleIdx / (samples.length - 1)) * DUR,
      overshoot: Math.max(0, Math.max(...samples) - 1),
      targetY: y(1),
    };
  }, [spring]);
  return (
    <div className="spring-curve">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label={`${spring.preset} spring response`}>
        <defs>
          <linearGradient id="spring-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f97316" stopOpacity="0.28" />
            <stop offset="1" stopColor="#f97316" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={W * f} x2={W * f} y1={0} y2={H} className="spring-curve__grid" />
        ))}
        <line x1={0} x2={W} y1={targetY} y2={targetY} className="spring-curve__target" />
        <path d={area} fill="url(#spring-fill)" />
        <path key={`${spring.stiffness}-${spring.damping}-${spring.mass}`} d={path} className="spring-curve__line" pathLength={1} />
        <line x1={(settle / DUR) * W} x2={(settle / DUR) * W} y1={0} y2={H} className="spring-curve__settle" />
      </svg>
      <div className="spring-curve__stats">
        <span>
          k <b>{spring.stiffness}</b>
        </span>
        <span>
          c <b>{spring.damping}</b>
        </span>
        <span>
          m <b>{spring.mass}</b>
        </span>
        <span>
          settle <b>{settle.toFixed(2)}s</b>
        </span>
        <span>
          over <b>{Math.round(overshoot * 100)}%</b>
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Keyframe inspector                                                  */
/* ------------------------------------------------------------------ */

function InspectorHead({ icon, title, time, onDelete, onDuplicate }: { icon: ReactNode; title: string; time: string; onDelete: () => void; onDuplicate?: () => void }) {
  return (
    <header className="kfi__head">
      <span className="kfi__icon">{icon}</span>
      <div className="kfi__title">
        <strong>{title}</strong>
        <span className="mono">{time}</span>
      </div>
      {onDuplicate && (
        <button type="button" className="sc-icon-btn" onClick={onDuplicate} title="Duplicate at playhead" aria-label="Duplicate">
          <Copy size={14} />
        </button>
      )}
      <button type="button" className="sc-icon-btn sc-icon-btn--danger" onClick={onDelete} title="Delete (Del)" aria-label="Delete keyframe">
        <Trash2 size={14} />
      </button>
    </header>
  );
}

function CameraInspector({ k, dur }: { k: CameraKeyframe; dur: number }) {
  const up = (patch: Partial<CameraKeyframe>, key: string) => actions.updateCameraKeyframe(k.id, patch, `${k.id}:${key}`);
  return (
    <>
      <InspectorHead
        icon={<Orbit size={15} />}
        title="Camera & 3D Orbit"
        time={formatTimecode(k.timeSec)}
        onDelete={() => actions.deleteCameraKeyframe(k.id)}
        onDuplicate={() => {
          const { zoom, focusX, focusY, rotateXDeg, rotateYDeg, rotateZDeg, spring } = k;
          actions.addCameraKeyframe(studioStore.getState().timeSec, { zoom, focusX, focusY, rotateXDeg, rotateYDeg, rotateZDeg, spring });
        }}
      />
      <div className="kfi__grid">
        <Slider label="Zoom" value={k.zoom} min={0.75} max={3.2} step={0.01} defaultValue={1} format={fmt.zoom} onChange={(v) => up({ zoom: v }, 'zoom')} />
        <Slider label="Time" value={k.timeSec} min={0} max={dur} step={0.01} format={fmt.sec} accent="cyan" onChange={(v) => up({ timeSec: v }, 'time')} />
        <Slider label="Rotate X" value={k.rotateXDeg} min={-35} max={35} step={0.1} defaultValue={0} format={fmt.deg} onChange={(v) => up({ rotateXDeg: v }, 'rx')} />
        <Slider label="Rotate Y" value={k.rotateYDeg} min={-35} max={35} step={0.1} defaultValue={0} format={fmt.deg} onChange={(v) => up({ rotateYDeg: v }, 'ry')} />
        <Slider label="Rotate Z" value={k.rotateZDeg} min={-20} max={20} step={0.1} defaultValue={0} format={fmt.deg} onChange={(v) => up({ rotateZDeg: v }, 'rz')} />
        <Slider label="Focus X" value={k.focusX} min={0} max={1} step={0.001} defaultValue={0.5} format={fmt.fixed(3)} accent="cyan" onChange={(v) => up({ focusX: v }, 'fx')} />
        <Slider label="Focus Y" value={k.focusY} min={0} max={1} step={0.001} defaultValue={0.5} format={fmt.fixed(3)} accent="cyan" onChange={(v) => up({ focusY: v }, 'fy')} />
      </div>
      <div className="kfi__spring">
        <div className="kfi__spring-head">
          <span>Spring</span>
          <Pills
            size="sm"
            ariaLabel="Spring preset"
            value={k.spring.preset}
            onChange={(p) => p !== 'custom' && actions.setCameraSpring(k.id, p)}
            options={SPRING_IDS.map((id) => ({
              value: id,
              label: id[0].toUpperCase() + id.slice(1),
              title: SPRING_PRESETS?.[id] ? `k ${SPRING_PRESETS[id].stiffness} · c ${SPRING_PRESETS[id].damping} · m ${SPRING_PRESETS[id].mass}` : id,
            }))}
          />
        </div>
        <SpringCurve spring={k.spring} />
      </div>
    </>
  );
}

function CursorInspector({ k, dur }: { k: CursorKeyframe; dur: number }) {
  const up = (patch: Partial<CursorKeyframe>, key?: string) => actions.updateCursorKeyframe(k.id, patch, key ? `${k.id}:${key}` : undefined);
  return (
    <>
      <InspectorHead
        icon={k.clicked ? <MousePointerClick size={15} /> : <MousePointer2 size={15} />}
        title={k.clicked ? 'Cursor Click' : 'Cursor Move'}
        time={formatTimecode(k.timeSec)}
        onDelete={() => actions.deleteCursorKeyframe(k.id)}
      />
      <div className="kfi__grid">
        <Slider label="Screen X" value={k.x} min={0} max={1} step={0.001} format={fmt.fixed(3)} accent="cyan" onChange={(v) => up({ x: v }, 'x')} />
        <Slider label="Screen Y" value={k.y} min={0} max={1} step={0.001} format={fmt.fixed(3)} accent="cyan" onChange={(v) => up({ y: v }, 'y')} />
        <Slider label="Time" value={k.timeSec} min={0} max={dur} step={0.01} format={fmt.sec} onChange={(v) => up({ timeSec: v }, 'time')} />
      </div>
      <div className="kfi__toggles">
        <Toggle label="Click" hint="Ripple ring + press" checked={!!k.clicked} onChange={(clicked) => up({ clicked })} />
        <Toggle label="Visible" checked={k.visible !== false} onChange={(visible) => up({ visible })} />
      </div>
      <div className="sc-row">
        <span className="sc-row__label">Cursor style</span>
        <Pills
          size="sm"
          ariaLabel="Cursor style"
          value={k.style ?? 'pointer'}
          onChange={(style) => up({ style })}
          options={[
            { value: 'pointer', label: 'Pointer' },
            { value: 'hand', label: 'Hand' },
          ]}
        />
      </div>
    </>
  );
}

function OverlayInspector({ o, dur }: { o: HookOverlayItem; dur: number }) {
  const up = (patch: Partial<HookOverlayItem>, key: string) => actions.updateOverlay(o.id, patch, `${o.id}:${key}`);
  return (
    <>
      <InspectorHead icon={<Sparkles size={15} />} title={OVERLAY_KIND_LABEL[o.kind]} time={`${formatTimecode(o.startSec)} → ${formatTimecode(o.endSec)}`} onDelete={() => actions.deleteOverlay(o.id)} />
      <div className="kfi__grid">
        <Slider label="Start" value={o.startSec} min={0} max={dur} step={0.05} format={fmt.sec} accent="cyan" onChange={(v) => up({ startSec: Math.min(v, o.endSec - 0.2) }, 'start')} />
        <Slider label="End" value={o.endSec} min={0} max={dur} step={0.05} format={fmt.sec} accent="cyan" onChange={(v) => up({ endSec: Math.max(v, o.startSec + 0.2) }, 'end')} />
        <Slider label="Position X" value={o.position.x} min={0} max={1} step={0.005} format={fmt.fixed(3)} onChange={(x) => up({ position: { ...o.position, x } }, 'px')} />
        <Slider label="Position Y" value={o.position.y} min={0} max={1} step={0.005} format={fmt.fixed(3)} onChange={(y) => up({ position: { ...o.position, y } }, 'py')} />
      </div>
      <button type="button" className="sc-btn sc-btn--ghost sc-btn--block" onClick={() => actions.setInspectorTab('hooks')}>
        Edit copy & styling in Hooks tab →
      </button>
    </>
  );
}

function KeyframeInspector({ doc, sel }: { doc: SceneDocument; sel: Selection }) {
  const dur = doc.durationSec;
  let body: ReactNode = null;
  if (sel?.kind === 'camera') {
    const k = doc.cameraTrack.find((x) => x.id === sel.id);
    if (k) body = <CameraInspector k={k} dur={dur} />;
  } else if (sel?.kind === 'cursor') {
    const k = doc.cursorTrack.find((x) => x.id === sel.id);
    if (k) body = <CursorInspector k={k} dur={dur} />;
  } else if (sel?.kind === 'overlay') {
    const o = doc.overlayTrack.find((x) => x.id === sel.id);
    if (o) body = <OverlayInspector o={o} dur={dur} />;
  }
  return (
    <aside className="kfi" aria-label="Keyframe inspector">
      {body ?? (
        <div className="kfi__empty">
          <Diamond size={18} />
          <strong>No keyframe selected</strong>
          <p>Click a diamond, dot or bar to tune zoom, 3D orbit, focus and spring physics. Double-click a lane to add.</p>
          <p className="kfi__keys">
            <kbd className="sc-kbd">Space</kbd> play <kbd className="sc-kbd">T</kbd> target <kbd className="sc-kbd">Del</kbd> delete{' '}
            <kbd className="sc-kbd">←</kbd>
            <kbd className="sc-kbd">→</kbd> nudge
          </p>
        </div>
      )}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

export function TimelinePanel() {
  const doc = useStudio((s) => s.doc);
  const sel = useStudio((s) => s.selection);
  const targetMode = useStudio((s) => s.targetMode);
  const trackRef = useRef<HTMLDivElement>(null);
  const dur = doc.durationSec;
  const rows = useMemo(() => assignRows(doc.overlayTrack), [doc.overlayTrack]);
  const rowCount = Math.max(1, ...Array.from(rows.values()).map((r) => r + 1));

  return (
    <section className="timeline" aria-label="Timeline">
      <div className="timeline__main">
        <header className="timeline__bar">
          <span className="timeline__title">Timeline</span>
          <button type="button" className="sc-btn sc-btn--chip" onClick={() => actions.addCameraKeyframe()}>
            <Plus size={13} /> Camera Keyframe
          </button>
          <button type="button" className="sc-btn sc-btn--chip sc-btn--chip-cyan" onClick={() => actions.addCursorKeyframe()}>
            <Plus size={13} /> Cursor Click
          </button>
          <button
            type="button"
            className={`sc-btn sc-btn--chip sc-btn--chip-muted ${targetMode ? 'is-on' : ''}`}
            onClick={() => actions.setTargetMode(!targetMode)}
            title="Target Click Mode (T)"
          >
            <Crosshair size={13} /> {targetMode ? 'Targeting…' : 'Target'}
          </button>
          <span className="timeline__spacer" />
          <span className="timeline__stats mono">
            {doc.cameraTrack.length} cam · {doc.cursorTrack.length} cur · {doc.overlayTrack.length} hook · {doc.fps}fps
          </span>
        </header>

        <div className="timeline__grid" style={{ '--rows': rowCount } as CSSProperties}>
          <div className="tl-heads">
            <div className="tl-head tl-head--ruler mono">{formatTimecode(dur)}</div>
            <div className="tl-head tl-head--camera">
              <Orbit size={13} />
              <span>Camera &amp; 3D Orbit</span>
            </div>
            <div className="tl-head tl-head--cursor">
              <MousePointerClick size={13} />
              <span>Cursor &amp; Clicks</span>
            </div>
            <div className="tl-head tl-head--overlay">
              <Sparkles size={13} />
              <span>Hook Overlays</span>
            </div>
          </div>
          <div className="tl-track" ref={trackRef}>
            <Ruler dur={dur} trackRef={trackRef} />
            <div className="tl-lanes" onPointerDown={(e) => e.target === e.currentTarget && actions.select(null)}>
              <CameraLane doc={doc} sel={sel} trackRef={trackRef} />
              <CursorLane doc={doc} sel={sel} trackRef={trackRef} />
              <OverlayLane doc={doc} sel={sel} rows={rows} trackRef={trackRef} />
            </div>
            <Playhead dur={dur} />
          </div>
        </div>
      </div>
      <KeyframeInspector doc={doc} sel={sel} />
    </section>
  );
}
