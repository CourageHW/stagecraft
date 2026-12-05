import { useSyncExternalStore } from 'react';
import {
  applyBackgroundPreset,
  createSpringConfig,
  evaluateSceneAtTime,
  type AspectRatioPreset,
  type BackgroundConfig,
  type BackgroundPresetId,
  type CameraKeyframe,
  type CursorKeyframe,
  type HookOverlayItem,
  type HookOverlayKind,
  type LivingMotionKind,
  type Point2D,
  type ProceduralThemeId,
  type SceneDocument,
  type SlideMedia,
  type SpringPresetId,
  type TemplateId,
} from '../core';
import { extractVideoPosterAndMeta, type VideoGenResult } from '../director';
import { decodeSceneFromUrlParam } from '../exporters';
import { formatTimecode, readImageFile } from './format';
import {
  clamp,
  createOverlay,
  getTemplateMeta,
  proceduralSlide,
  round,
  safeTemplateScene,
  sanitizeScene,
  sortTracks,
  uid,
} from './sceneFactory';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type SelectionKind = 'camera' | 'cursor' | 'overlay';
export type Selection = { kind: SelectionKind; id: string } | null;
export type InspectorTab = 'stage' | 'backdrop' | 'hooks';
export type ToastTone = 'info' | 'success' | 'error' | 'target';

export interface Toast {
  id: string;
  message: string;
  detail?: string;
  tone: ToastTone;
}

export interface StudioState {
  doc: SceneDocument;
  past: SceneDocument[];
  future: SceneDocument[];
  timeSec: number;
  isPlaying: boolean;
  loop: boolean;
  selection: Selection;
  targetMode: boolean;
  inspectorTab: InspectorTab;
  inspectorOpen: boolean;
  exportOpen: boolean;
  isDraggingFile: boolean;
  toasts: Toast[];
}

export const HISTORY_LIMIT = 50;

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function bootDoc(): { doc: SceneDocument; fromUrl: boolean } {
  try {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('scene');
      if (param) {
        const decoded = sanitizeScene(decodeSceneFromUrlParam(param));
        if (decoded) return { doc: decoded, fromUrl: true };
        console.warn('[stagecraft] ?scene= param could not be decoded, loading default template');
      }
    }
  } catch (err) {
    console.warn('[stagecraft] scene hydration failed', err);
  }
  return { doc: safeTemplateScene('keynote-glide'), fromUrl: false };
}

const boot = bootDoc();

let state: StudioState = {
  doc: boot.doc,
  past: [],
  future: [],
  timeSec: 0,
  isPlaying: true,
  loop: true,
  selection: null,
  targetMode: false,
  inspectorTab: 'stage',
  inspectorOpen: false,
  exportOpen: false,
  isDraggingFile: false,
  toasts: boot.fromUrl
    ? [{ id: uid('toast'), message: 'Shared scene loaded', detail: boot.doc.title, tone: 'success' }]
    : [],
};

const listeners = new Set<() => void>();

function setState(patch: Partial<StudioState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const studioStore = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Subscribe to a slice. Selectors must return existing references or primitives. */
export function useStudio<T>(selector: (s: StudioState) => T): T {
  return useSyncExternalStore(
    studioStore.subscribe,
    () => selector(state),
    () => selector(state),
  );
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

let gestureBase: SceneDocument | null = null;
let lastCommit: { key: string | null; at: number } = { key: null, at: 0 };

function validSelection(doc: SceneDocument, sel: Selection): Selection {
  if (!sel) return null;
  const list =
    sel.kind === 'camera' ? doc.cameraTrack : sel.kind === 'cursor' ? doc.cursorTrack : doc.overlayTrack;
  return list.some((k) => k.id === sel.id) ? sel : null;
}

function pushHistory(prev: SceneDocument): SceneDocument[] {
  const past = [...state.past, prev];
  return past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past;
}

/**
 * Apply an immutable recipe to the scene. Commits that share a `coalesceKey`
 * within 700 ms merge into one undo step; commits inside a gesture merge
 * into the gesture's single step.
 */
export function commit(recipe: (d: SceneDocument) => SceneDocument, coalesceKey?: string) {
  const prev = state.doc;
  const next = recipe(prev);
  if (next === prev) return;
  const now = performance.now();
  let past = state.past;
  if (!gestureBase) {
    const merge = !!coalesceKey && lastCommit.key === coalesceKey && now - lastCommit.at < 700;
    if (!merge) past = pushHistory(prev);
    lastCommit = { key: coalesceKey ?? null, at: now };
  }
  setState({
    doc: next,
    past,
    future: gestureBase ? state.future : [],
    timeSec: clamp(state.timeSec, 0, next.durationSec),
    selection: validSelection(next, state.selection),
  });
}

/** Group every commit until the next window pointerup into one undo step. */
export function beginGesture() {
  if (gestureBase) return;
  gestureBase = state.doc;
  const end = () => {
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    endGesture();
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

export function endGesture() {
  const base = gestureBase;
  gestureBase = null;
  if (base && base !== state.doc) {
    const past = [...state.past, base];
    setState({
      past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past,
      future: [],
    });
  }
  lastCommit = { key: null, at: 0 };
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

export function toast(message: string, tone: ToastTone = 'info', detail?: string) {
  const t: Toast = { id: uid('toast'), message, tone, detail };
  setState({ toasts: [...state.toasts.slice(-3), t] });
  window.setTimeout(() => dismissToast(t.id), tone === 'error' ? 5200 : 2800);
}

export function dismissToast(id: string) {
  if (!state.toasts.some((t) => t.id === id)) return;
  setState({ toasts: state.toasts.filter((t) => t.id !== id) });
}

/* ------------------------------------------------------------------ */
/* Track helpers                                                       */
/* ------------------------------------------------------------------ */

const snap = (t: number, dur: number) => round(clamp(t, 0, dur), 0.01);

function patchCamera(id: string, patch: Partial<CameraKeyframe>) {
  return (d: SceneDocument) =>
    sortTracks({ ...d, cameraTrack: d.cameraTrack.map((k) => (k.id === id ? { ...k, ...patch } : k)) });
}

function patchCursor(id: string, patch: Partial<CursorKeyframe>) {
  return (d: SceneDocument) =>
    sortTracks({ ...d, cursorTrack: d.cursorTrack.map((k) => (k.id === id ? { ...k, ...patch } : k)) });
}

function patchOverlay(id: string, patch: Partial<HookOverlayItem>) {
  return (d: SceneDocument) =>
    sortTracks({ ...d, overlayTrack: d.overlayTrack.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
}

function safeEvaluateCamera(doc: SceneDocument, t: number) {
  try {
    return evaluateSceneAtTime(doc, t).camera;
  } catch {
    return null;
  }
}

function springFor(preset: Exclude<SpringPresetId, 'custom'>) {
  try {
    return createSpringConfig(preset);
  } catch {
    return { preset, stiffness: 200, damping: 22, mass: 1 };
  }
}

function addImageSlide(d: SceneDocument, slide: SlideMedia): SceneDocument {
  return { ...d, slides: [...d.slides, slide], activeSlideId: slide.id };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export const actions = {
  /* --- history --- */
  undo() {
    if (state.past.length === 0) return;
    const prev = state.past[state.past.length - 1];
    setState({
      doc: prev,
      past: state.past.slice(0, -1),
      future: [state.doc, ...state.future].slice(0, HISTORY_LIMIT),
      selection: validSelection(prev, state.selection),
      timeSec: clamp(state.timeSec, 0, prev.durationSec),
    });
    lastCommit = { key: null, at: 0 };
  },
  redo() {
    if (state.future.length === 0) return;
    const [next, ...rest] = state.future;
    setState({
      doc: next,
      past: pushHistory(state.doc),
      future: rest,
      selection: validSelection(next, state.selection),
      timeSec: clamp(state.timeSec, 0, next.durationSec),
    });
    lastCommit = { key: null, at: 0 };
  },

  /* --- document level --- */
  setTitle(title: string) {
    commit((d) => ({ ...d, title }), 'title');
  },
  patchDoc(patch: Partial<SceneDocument>, coalesceKey?: string) {
    commit((d) => ({ ...d, ...patch }), coalesceKey);
  },
  replaceDoc(raw: unknown, message = 'Scene imported') {
    const doc = sanitizeScene(raw);
    if (!doc) {
      toast('That scene file could not be read', 'error');
      return false;
    }
    commit(() => doc);
    setState({ timeSec: 0, selection: null });
    toast(message, 'success', doc.title);
    return true;
  },
  loadTemplate(templateId: TemplateId) {
    const fresh = safeTemplateScene(templateId);
    const current = state.doc;
    const active = current.slides.find((s) => s.id === current.activeSlideId);
    // Keep a user screenshot or video on stage when hopping between templates.
    const keepImage = (active?.kind === 'image' || active?.kind === 'video') && templateId !== 'before-after-wipe';
    const next =
      keepImage && active
        ? { ...fresh, slides: [...fresh.slides, active], activeSlideId: active.id }
        : fresh;
    commit(() => next);
    setState({ timeSec: 0, selection: null, isPlaying: true });
    toast(`${getTemplateMeta(templateId).name}`, 'info', keepImage ? 'Your media stays on stage' : undefined);
  },
  setAspect(aspectRatio: AspectRatioPreset) {
    commit((d) => (d.aspectRatio === aspectRatio ? d : { ...d, aspectRatio }));
  },
  setDuration(durationSec: number) {
    commit((d) => ({ ...d, durationSec: clamp(round(durationSec, 0.5), 3, 15) }), 'duration');
  },

  /* --- media --- */
  async uploadImage(file: File) {
    if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) {
      return actions.uploadVideo(file);
    }
    try {
      const { dataUrl, naturalWidth, naturalHeight } = await readImageFile(file);
      const slide: SlideMedia = {
        id: uid('slide'),
        label: file.name ? file.name.replace(/\.[a-z0-9]+$/i, '') : 'Pasted screenshot',
        kind: 'image',
        imageDataUrl: dataUrl,
        naturalWidth,
        naturalHeight,
      };
      commit((d) => addImageSlide(d, slide));
      toast('Screenshot on stage', 'success', `${naturalWidth} × ${naturalHeight}px`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    }
  },
  async uploadVideo(file: File) {
    try {
      const videoUrl = URL.createObjectURL(file);
      const meta = await extractVideoPosterAndMeta(videoUrl, '', 1280, 720);
      const slide: SlideMedia = {
        id: uid('video'),
        label: file.name ? file.name.replace(/\.[a-z0-9]+$/i, '') : 'Uploaded video',
        kind: 'video',
        videoUrl,
        posterDataUrl: meta.posterDataUrl,
        videoDurationSec: meta.durationSec,
        videoLoop: true,
        videoPlaybackRate: 1,
        naturalWidth: meta.naturalWidth,
        naturalHeight: meta.naturalHeight,
      };
      commit((d) => addImageSlide(d, slide));
      setState({ timeSec: 0, isPlaying: true });
      toast('Living video on 3D stage', 'success', `${meta.naturalWidth} × ${meta.naturalHeight} · ${meta.durationSec.toFixed(1)}s`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Video upload failed', 'error');
    }
  },
  attachGeneratedVideo(result: VideoGenResult, label = 'AI Living Video') {
    const slide: SlideMedia = {
      id: uid('ai-video'),
      label,
      kind: 'video',
      videoUrl: result.videoUrl,
      posterDataUrl: result.posterDataUrl,
      videoDurationSec: result.durationSec,
      videoLoop: true,
      videoPlaybackRate: 1,
      naturalWidth: result.naturalWidth,
      naturalHeight: result.naturalHeight,
    };
    commit((d) => addImageSlide(d, slide));
    setState({ timeSec: 0, isPlaying: true });
    toast('AI video live on 3D stage', 'success', `${result.naturalWidth} × ${result.naturalHeight} · ${result.durationSec.toFixed(1)}s`);
  },
  setLivingMotion(kind: LivingMotionKind, intensity?: number) {
    commit(
      (d) => ({
        ...d,
        livingMotion: {
          kind,
          intensity: intensity ?? (kind === 'none' ? 0 : d.livingMotion?.intensity || 0.8),
        },
      }),
      'living-motion',
    );
  },
  setActiveSlide(slideId: string) {
    commit((d) => (d.activeSlideId === slideId ? d : { ...d, activeSlideId: slideId }));
  },
  setProceduralTheme(theme: ProceduralThemeId) {
    commit((d) => {
      const existing = d.slides.find((s) => s.kind === 'procedural' && s.proceduralTheme === theme);
      if (existing) return d.activeSlideId === existing.id ? d : { ...d, activeSlideId: existing.id };
      const slide = { ...proceduralSlide(theme), id: uid(`slide-${theme}`) };
      return { ...d, slides: [...d.slides, slide], activeSlideId: slide.id };
    });
  },
  removeSlide(slideId: string) {
    commit((d) => {
      if (d.slides.length <= 1) return d;
      const slides = d.slides.filter((s) => s.id !== slideId);
      return {
        ...d,
        slides,
        activeSlideId: d.activeSlideId === slideId ? slides[0].id : d.activeSlideId,
        overlayTrack: d.overlayTrack.map((o) =>
          o.secondarySlideId === slideId ? { ...o, secondarySlideId: undefined } : o,
        ),
      };
    });
  },

  /* --- backdrop --- */
  applyBackgroundPreset(preset: Exclude<BackgroundPresetId, 'custom'>) {
    commit((d) => {
      let bg: BackgroundConfig;
      try {
        bg = applyBackgroundPreset(preset, d.background.paddingRatio);
      } catch {
        bg = { ...d.background, preset };
      }
      return { ...d, background: bg };
    });
  },
  patchBackground(patch: Partial<BackgroundConfig>, coalesceKey?: string, markCustom = false) {
    commit(
      (d) => ({
        ...d,
        background: { ...d.background, ...patch, ...(markCustom ? { preset: 'custom' as const } : {}) },
      }),
      coalesceKey,
    );
  },

  /* --- camera track --- */
  addCameraKeyframe(at?: number, patch?: Partial<CameraKeyframe>) {
    const d = state.doc;
    const t = snap(at ?? state.timeSec, d.durationSec);
    const cam = safeEvaluateCamera(d, t);
    const kf: CameraKeyframe = {
      id: uid('cam'),
      timeSec: t,
      zoom: round(cam?.zoom ?? 1.4, 0.01),
      focusX: round(cam?.focusX ?? 0.5, 0.001),
      focusY: round(cam?.focusY ?? 0.5, 0.001),
      rotateXDeg: round(cam?.rotateXDeg ?? 0, 0.1),
      rotateYDeg: round(cam?.rotateYDeg ?? 0, 0.1),
      rotateZDeg: round(cam?.rotateZDeg ?? 0, 0.1),
      spring: springFor('silky'),
      ...patch,
    };
    commit((doc) => sortTracks({ ...doc, cameraTrack: [...doc.cameraTrack, kf] }));
    setState({ selection: { kind: 'camera', id: kf.id } });
    return kf.id;
  },
  updateCameraKeyframe(id: string, patch: Partial<CameraKeyframe>, coalesceKey?: string) {
    commit(patchCamera(id, patch), coalesceKey);
  },
  deleteCameraKeyframe(id: string) {
    commit((d) => ({ ...d, cameraTrack: d.cameraTrack.filter((k) => k.id !== id) }));
  },
  setCameraSpring(id: string, preset: Exclude<SpringPresetId, 'custom'>) {
    commit(patchCamera(id, { spring: springFor(preset) }));
  },

  /* --- cursor track --- */
  addCursorKeyframe(at?: number, patch?: Partial<CursorKeyframe>) {
    const d = state.doc;
    const t = snap(at ?? state.timeSec, d.durationSec);
    const prev = [...d.cursorTrack].reverse().find((k) => k.timeSec <= t);
    const kf: CursorKeyframe = {
      id: uid('cur'),
      timeSec: t,
      x: prev?.x ?? 0.5,
      y: prev?.y ?? 0.5,
      clicked: true,
      visible: true,
      style: 'pointer',
      ...patch,
    };
    commit((doc) => sortTracks({ ...doc, cursorTrack: [...doc.cursorTrack, kf] }));
    setState({ selection: { kind: 'cursor', id: kf.id } });
    return kf.id;
  },
  updateCursorKeyframe(id: string, patch: Partial<CursorKeyframe>, coalesceKey?: string) {
    commit(patchCursor(id, patch), coalesceKey);
  },
  deleteCursorKeyframe(id: string) {
    commit((d) => ({ ...d, cursorTrack: d.cursorTrack.filter((k) => k.id !== id) }));
  },

  /* --- overlay track --- */
  addOverlay(kind: HookOverlayKind) {
    const d = state.doc;
    let secondarySlideId: string | undefined;
    let base = d;
    if (kind === 'wipe-compare') {
      const before =
        d.slides.find((s) => s.kind === 'procedural' && s.proceduralTheme === 'benchmark-before') ??
        d.slides.find((s) => s.id !== d.activeSlideId);
      if (before) {
        secondarySlideId = before.id;
      } else {
        const slide = { ...proceduralSlide('benchmark-before'), id: uid('slide-before') };
        base = { ...d, slides: [...d.slides, slide] };
        secondarySlideId = slide.id;
      }
    }
    const item = createOverlay(kind, {
      startSec: state.timeSec,
      durationSec: d.durationSec,
      secondarySlideId,
    });
    commit(() => sortTracks({ ...base, overlayTrack: [...base.overlayTrack, item] }));
    setState({ selection: { kind: 'overlay', id: item.id } });
    return item.id;
  },
  updateOverlay(id: string, patch: Partial<HookOverlayItem>, coalesceKey?: string) {
    commit(patchOverlay(id, patch), coalesceKey);
  },
  deleteOverlay(id: string) {
    commit((d) => ({ ...d, overlayTrack: d.overlayTrack.filter((o) => o.id !== id) }));
  },

  deleteSelection() {
    const sel = state.selection;
    if (!sel) return false;
    if (sel.kind === 'camera') actions.deleteCameraKeyframe(sel.id);
    else if (sel.kind === 'cursor') actions.deleteCursorKeyframe(sel.id);
    else actions.deleteOverlay(sel.id);
    setState({ selection: null });
    return true;
  },

  /** Target Click: zoomed camera keyframe + clicked cursor keyframe at the playhead. */
  addTargetClick(point: Point2D) {
    const d = state.doc;
    const t = snap(state.timeSec, d.durationSec);
    const x = round(clamp(point.x, 0, 1), 0.001);
    const y = round(clamp(point.y, 0, 1), 0.001);
    const cam = safeEvaluateCamera(d, t);
    const zoom = round(clamp(Math.max(1.85, (cam?.zoom ?? 1) * 1.15), 0.75, 3.2), 0.01);
    const near = 0.06;
    const existingCam = d.cameraTrack.find((k) => Math.abs(k.timeSec - t) < near);
    const existingCur = d.cursorTrack.find((k) => Math.abs(k.timeSec - t) < near);
    const camId = existingCam?.id ?? uid('cam');
    const camKf: CameraKeyframe = {
      id: camId,
      timeSec: t,
      zoom,
      focusX: x,
      focusY: y,
      rotateXDeg: round((cam?.rotateXDeg ?? 0) * 0.5, 0.1),
      rotateYDeg: round((cam?.rotateYDeg ?? 0) * 0.5, 0.1),
      rotateZDeg: 0,
      spring: existingCam?.spring ?? springFor('snappy'),
    };
    const curKf: CursorKeyframe = {
      id: existingCur?.id ?? uid('cur'),
      timeSec: t,
      x,
      y,
      clicked: true,
      visible: true,
      style: existingCur?.style ?? 'pointer',
    };
    commit((doc) =>
      sortTracks({
        ...doc,
        cameraTrack: [...doc.cameraTrack.filter((k) => k.id !== camKf.id), camKf],
        cursorTrack: [...doc.cursorTrack.filter((k) => k.id !== curKf.id), curKf],
      }),
    );
    setState({ selection: { kind: 'camera', id: camId } });
    toast(
      `Zoom ×${zoom.toFixed(2)} + click @ ${formatTimecode(t)}`,
      'target',
      `focus ${x.toFixed(3)} · ${y.toFixed(3)}`,
    );
  },

  /* --- transport / UI --- */
  setTime(t: number) {
    const next = clamp(t, 0, state.doc.durationSec);
    if (next !== state.timeSec) setState({ timeSec: next });
  },
  play() {
    if (state.timeSec >= state.doc.durationSec - 0.001) setState({ timeSec: 0 });
    setState({ isPlaying: true });
  },
  pause() {
    if (state.isPlaying) setState({ isPlaying: false });
  },
  togglePlay() {
    if (state.isPlaying) actions.pause();
    else actions.play();
  },
  restart() {
    setState({ timeSec: 0 });
  },
  toggleLoop() {
    setState({ loop: !state.loop });
  },
  select(selection: Selection) {
    setState({ selection });
  },
  setTargetMode(on: boolean) {
    setState({ targetMode: on });
    if (on) toast('Target Click Mode', 'target', 'Click the device screen to drop zoom + click');
  },
  setInspectorTab(tab: InspectorTab) {
    setState({ inspectorTab: tab, inspectorOpen: true });
  },
  setInspectorOpen(open: boolean) {
    setState({ inspectorOpen: open });
  },
  setExportOpen(open: boolean) {
    setState({ exportOpen: open, isPlaying: open ? false : state.isPlaying });
  },
  setDraggingFile(isDraggingFile: boolean) {
    if (state.isDraggingFile !== isDraggingFile) setState({ isDraggingFile });
  },
};

export type StudioActions = typeof actions;
