import { createSpringConfig, evaluateSpring } from './spring';
import type {
  CameraKeyframe, CursorKeyframe, EvaluatedCameraState, EvaluatedCursorState, EvaluatedSceneState,
  HookOverlayItem, SceneDocument,
} from './types';

const unit = (x: number) => Math.max(0, Math.min(1, x));
const pop = createSpringConfig('bouncy');
const cameraFields = ['zoom', 'focusX', 'focusY', 'rotateXDeg', 'rotateYDeg', 'rotateZDeg'] as const;
const restingCamera: EvaluatedCameraState = {
  zoom: 1, focusX: .5, focusY: .5, rotateXDeg: 0, rotateYDeg: 0, rotateZDeg: 0, velocityMagnitude: 0,
};

/** Stable ordering also makes a later edit at the same time supersede the earlier key. */
function ordered<T extends { timeSec: number }>(keys: T[]) {
  return [...keys].sort((a, b) => a.timeSec - b.timeSec)
    .filter((key, i, all) => key.timeSec !== all[i + 1]?.timeSec);
}

function cameraAt(track: CameraKeyframe[], t: number) {
  const state = { ...restingCamera };
  if (!track.length) return state;
  const next = track.findIndex(key => key.timeSec > t);
  const b = track[next] ?? track[track.length - 1];
  const a = next > 0 ? track[next - 1] : b;
  let progress = 0;
  let speed = 0;
  if (a !== b) {
    const span = b.timeSec - a.timeSec;
    const elapsed = t - a.timeSec;
    const u = elapsed / span;
    const spring = evaluateSpring(0, 1, elapsed, b.spring);
    const end = evaluateSpring(0, 1, span, b.spring);
    // Hermite correction pins both position and velocity to the authored arrival,
    // including when another key interrupts a spring before it settles.
    progress = spring.value + (1 - end.value) * u * u * (3 - 2 * u)
      - span * end.velocity * u * u * (u - 1);
    speed = spring.velocity + (1 - end.value) * 6 * u * (1 - u) / span
      - end.velocity * u * (3 * u - 2);
  }
  for (const field of cameraFields) {
    const delta = b[field] - a[field];
    state[field] = a[field] + delta * progress;
    const velocity = delta * speed * (field.startsWith('rotate') ? Math.PI / 180 : 1);
    state.velocityMagnitude += velocity * velocity;
  }
  state.velocityMagnitude = Math.sqrt(state.velocityMagnitude);
  return state;
}

// Time-aware monotone Hermite tangents preserve corners, holds and screen boundaries.
function tangent(track: CursorKeyframe[], i: number, axis: 'x' | 'y') {
  const left = track[i - 1], center = track[i], right = track[i + 1];
  if (!left || !right) return 0;
  const before = (center[axis] - left[axis]) / (center.timeSec - left.timeSec);
  const after = (right[axis] - center[axis]) / (right.timeSec - center.timeSec);
  return before * after <= 0 ? 0 : 2 * before * after / (before + after);
}

function cursorAt(track: CursorKeyframe[], t: number): EvaluatedCursorState {
  const next = track.findIndex(key => key.timeSec > t);
  const i = next < 0 ? track.length - 1 : Math.max(0, next - 1);
  const a = track[i];
  const b = next > 0 ? track[next] : undefined;
  const result: EvaluatedCursorState = {
    x: a?.x ?? .5, y: a?.y ?? .5, pressedScale: 1, clickRippleProgress: null,
    visible: Boolean(a) && (a?.visible ?? true), style: a?.style ?? 'pointer', velocityX: 0, velocityY: 0,
  };
  if (b) {
    const span = b.timeSec - a.timeSec;
    const u = (t - a.timeSec) / span;
    for (const axis of ['x', 'y'] as const) {
      const delta = b[axis] - a[axis];
      const m0 = tangent(track, i, axis), m1 = tangent(track, next, axis);
      result[axis] = a[axis] + u * u * (3 - 2 * u) * delta
        + span * u * (1 - u) * ((1 - u) * m0 - u * m1);
      result[axis === 'x' ? 'velocityX' : 'velocityY'] = 6 * u * (1 - u) * delta / span
        + (1 - u) * (1 - 3 * u) * m0 + u * (3 * u - 2) * m1;
    }
  }
  const click = track.findLast(key => key.clicked && key.timeSec <= t);
  if (click) {
    const age = t - click.timeSec;
    if (age <= .48 + 1e-9) result.clickRippleProgress = unit(age / .48);
    result.pressedScale = 1 - .22 * Math.sin(Math.PI * unit(age / .22));
  }
  return result;
}

function overlayAt(item: HookOverlayItem, time: number) {
  const age = time - item.startSec;
  const span = item.endSec - item.startSec;
  const entry = evaluateSpring(0, 1, age, pop).value;
  const exit = unit((item.endSec - time) / Math.min(.22, span / 4));
  const reveal = unit(age / Math.min(1.4, span * .7));
  const fill = 1 - (1 - reveal) ** 3;
  const chars = Array.from(item.typingQuery ?? '');
  const typed = Math.floor(chars.length * unit(age / Math.min(span * .72, Math.max(.22, chars.length * .055))));
  const wipe = unit((age / span - .09) / .76);
  return {
    item, opacity: unit(age / .14) * exit,
    scale: (item.scale ?? 1) * (.82 + .18 * entry), translateY: 26 * (1 - entry) + 6 * (1 - exit),
    typedText: chars.slice(0, typed).join(''), caretVisible: Math.floor(age / .5) % 2 === 0,
    currentMetricValue: Math.round((item.metricValue ?? 0) * fill), barFillProgress: fill,
    wipeSplitRatio: wipe * wipe * (3 - 2 * wipe),
  };
}

export function evaluateSceneAtTime(doc: SceneDocument, timeSec: number): EvaluatedSceneState {
  const t = Math.max(0, Math.min(Number.isNaN(timeSec) ? 0 : timeSec, doc.durationSec));
  return {
    timeSec: t, progress: doc.durationSec > 0 ? t / doc.durationSec : 0,
    camera: cameraAt(ordered(doc.cameraTrack), t),
    cursor: cursorAt(ordered(doc.cursorTrack), t),
    overlays: doc.overlayTrack.filter(item => item.startSec <= t && t < item.endSec).map(item => overlayAt(item, t)),
  };
}
