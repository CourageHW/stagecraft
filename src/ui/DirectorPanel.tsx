import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  LoaderCircle,
  Lock,
  Redo2,
  RotateCcw,
  ScanEye,
  Settings2,
  Sparkles,
  Square,
  WandSparkles,
  X,
} from 'lucide-react';
import type { SceneDocument } from '../core';
import {
  DIRECTOR_QUICK_PROMPTS,
  PROVIDER_DEFAULTS,
  VIDEO_GEN_PROVIDERS,
  directScene,
  generateVideoFromActiveSlide,
  type DirectorMessage,
  type DirectorProviderConfig,
  type DirectorProviderId,
  type VideoGenConfig,
  type VideoGenProgress,
  type VideoGenProviderId,
} from '../director';
import { actions, studioStore, toast, useStudio, type Selection } from '../state/useStudioStore';
import { MOD } from './controls';

/* ------------------------------------------------------------------ */
/* Panel UI store (open state + composer focus requests)               */
/* ------------------------------------------------------------------ */

interface DirectorUiState {
  open: boolean;
  focusNonce: number;
}

let ui: DirectorUiState = { open: false, focusNonce: 0 };
const uiListeners = new Set<() => void>();

function setUi(patch: Partial<DirectorUiState>) {
  ui = { ...ui, ...patch };
  uiListeners.forEach((l) => l());
}

export const directorUi = {
  getState: () => ui,
  subscribe(l: () => void) {
    uiListeners.add(l);
    return () => {
      uiListeners.delete(l);
    };
  },
  setOpen(open: boolean) {
    if (ui.open !== open) setUi({ open });
  },
  /** Open the panel (if needed) and move focus into the composer. */
  focusComposer() {
    setUi({ open: true, focusNonce: ui.focusNonce + 1 });
  },
  toggle(focus = true) {
    if (ui.open) setUi({ open: false });
    else if (focus) directorUi.focusComposer();
    else setUi({ open: true });
  },
};

export function useDirectorOpen() {
  return useSyncExternalStore(
    directorUi.subscribe,
    () => ui.open,
    () => ui.open,
  );
}

function useFocusNonce() {
  return useSyncExternalStore(
    directorUi.subscribe,
    () => ui.focusNonce,
    () => ui.focusNonce,
  );
}

/** Marker attribute used by the global keyboard handler to stand down inside the panel. */
export const DIRECTOR_PANEL_ATTR = 'data-director-panel';

export function isInsideDirectorPanel(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`[${DIRECTOR_PANEL_ATTR}]`);
}

/* ------------------------------------------------------------------ */
/* Provider config — persisted ONLY to localStorage                     */
/* ------------------------------------------------------------------ */

const CONFIG_KEY = 'stagecraft.director.config';
const PROVIDER_IDS: DirectorProviderId[] = ['local', 'openai', 'anthropic', 'gemini', 'ollama'];
const PROVIDER_SHORT: Record<DirectorProviderId, string> = {
  local: 'Local',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  ollama: 'Ollama',
};

interface ProviderProfile {
  apiKey: string;
  model: string;
  baseUrl: string;
}

/**
 * Stored shape: the active `DirectorProviderConfig` at the top level (so any
 * reader of this key gets a ready-to-use config), plus per-provider profiles so
 * switching providers never loses a pasted key.
 */
interface StoredConfig extends DirectorProviderConfig {
  profiles: Partial<Record<DirectorProviderId, ProviderProfile>>;
}

const EMPTY_PROFILE: ProviderProfile = { apiKey: '', model: '', baseUrl: '' };

function loadConfig(): StoredConfig {
  const fallback: StoredConfig = {
    provider: 'local',
    apiKey: '',
    model: '',
    includeVision: true,
    profiles: {},
  };
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<StoredConfig>;
    const provider = PROVIDER_IDS.includes(p.provider as DirectorProviderId)
      ? (p.provider as DirectorProviderId)
      : 'local';
    const profiles: StoredConfig['profiles'] = {};
    if (p.profiles && typeof p.profiles === 'object') {
      for (const id of PROVIDER_IDS) {
        const prof = (p.profiles as Record<string, Partial<ProviderProfile> | undefined>)[id];
        if (prof && typeof prof === 'object') {
          profiles[id] = {
            apiKey: typeof prof.apiKey === 'string' ? prof.apiKey : '',
            model: typeof prof.model === 'string' ? prof.model : '',
            baseUrl: typeof prof.baseUrl === 'string' ? prof.baseUrl : '',
          };
        }
      }
    }
    // Older / foreign writers may only have stored the flat config.
    if (!profiles[provider] && (p.apiKey || p.model || p.baseUrl)) {
      profiles[provider] = {
        apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
        model: typeof p.model === 'string' ? p.model : '',
        baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl : '',
      };
    }
    const active = profiles[provider] ?? EMPTY_PROFILE;
    return {
      provider,
      apiKey: active.apiKey,
      model: active.model,
      baseUrl: active.baseUrl || undefined,
      includeVision: p.includeVision !== false,
      profiles,
    };
  } catch {
    return fallback;
  }
}

function saveConfig(cfg: StoredConfig) {
  try {
    window.localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    /* private mode / quota — settings simply stay in memory */
  }
}

function useDirectorConfig() {
  const [cfg, setCfg] = useState<StoredConfig>(loadConfig);

  const update = useCallback((fn: (c: StoredConfig) => StoredConfig) => {
    setCfg((prev) => {
      const next = fn(prev);
      const prof = next.profiles[next.provider] ?? EMPTY_PROFILE;
      const synced: StoredConfig = {
        ...next,
        apiKey: prof.apiKey,
        model: prof.model,
        baseUrl: prof.baseUrl || undefined,
      };
      saveConfig(synced);
      return synced;
    });
  }, []);

  const setProvider = useCallback(
    (provider: DirectorProviderId) => update((c) => ({ ...c, provider })),
    [update],
  );
  const patchProfile = useCallback(
    (patch: Partial<ProviderProfile>) =>
      update((c) => ({
        ...c,
        profiles: {
          ...c.profiles,
          [c.provider]: { ...EMPTY_PROFILE, ...c.profiles[c.provider], ...patch },
        },
      })),
    [update],
  );
  const setVision = useCallback((includeVision: boolean) => update((c) => ({ ...c, includeVision })), [update]);

  return { cfg, setProvider, patchProfile, setVision };
}

/** What we hand to `directScene` — blank fields fall back to provider defaults. */
function toRequestConfig(cfg: StoredConfig): Partial<DirectorProviderConfig> {
  if (cfg.provider === 'local') return { provider: 'local' };
  return {
    provider: cfg.provider,
    apiKey: cfg.apiKey.trim(),
    model: cfg.model.trim() || undefined,
    baseUrl: cfg.baseUrl?.trim() || undefined,
    includeVision: cfg.includeVision,
  };
}

function statusFor(cfg: StoredConfig): { label: string; tone: 'local' | 'live' | 'warn' } {
  if (cfg.provider === 'local') return { label: 'Local · Free', tone: 'local' };
  const meta = PROVIDER_DEFAULTS[cfg.provider];
  const name = PROVIDER_SHORT[cfg.provider];
  if (meta.requiresKey && !cfg.apiKey.trim()) return { label: `${name} · No key`, tone: 'warn' };
  return {
    label: `${name} · ${meta.supportsVision && cfg.includeVision ? 'Vision' : 'Text'}`,
    tone: 'live',
  };
}

/* ------------------------------------------------------------------ */
/* Message model                                                        */
/* ------------------------------------------------------------------ */

interface ChatMessage extends DirectorMessage {
  /** Doc committed by this response — Revert is only safe while it is still current. */
  docAfter?: SceneDocument;
  reverted?: boolean;
  cancelled?: boolean;
  retryPrompt?: string;
  videoMotionPrompt?: string;
}

const VIDEO_STORAGE_KEY = 'stagecraft.videoGen.config';
const VIDEO_PROVIDER_IDS: VideoGenProviderId[] = ['gemini-veo', 'fal-ai', 'custom'];

function loadVideoConfig(): VideoGenConfig {
  const fallback: VideoGenConfig = {
    provider: 'gemini-veo',
    apiKey: '',
    model: VIDEO_GEN_PROVIDERS['gemini-veo'].defaultModel,
    customEndpoint: 'http://localhost:8188/stagecraft/i2v',
    durationSec: 5,
  };
  try {
    const raw = window.localStorage.getItem(VIDEO_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<VideoGenConfig>;
    const provider = p.provider && VIDEO_PROVIDER_IDS.includes(p.provider) ? p.provider : 'gemini-veo';
    return {
      provider,
      apiKey: typeof p.apiKey === 'string' ? p.apiKey : '',
      model: typeof p.model === 'string' && p.model ? p.model : VIDEO_GEN_PROVIDERS[provider].defaultModel,
      customEndpoint: typeof p.customEndpoint === 'string' ? p.customEndpoint : fallback.customEndpoint,
      durationSec: typeof p.durationSec === 'number' ? p.durationSec : 5,
    };
  } catch {
    return fallback;
  }
}

function saveVideoConfig(cfg: VideoGenConfig) {
  try {
    window.localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore quota errors */
  }
}

let msgSeq = 0;
const mid = () => `dm-${Date.now().toString(36)}-${(msgSeq++).toString(36)}`;

const AUTO_DIRECT_PROMPT =
  'Auto-direct this scene: cinematic 3D camera tour with silky springs, cursor clicks on the key UI, and one matching hook overlay';

const MOTION_LABEL = /zoom|camera|orbit|focus|rotate|tilt|spring|cursor|click|keyframe|storyboard|줌|카메라|커서|클릭/i;

/** Find the earliest item the response added, so we can park the playhead on it. */
function findNewFocus(before: SceneDocument, after: SceneDocument): { time: number; sel: Selection } | null {
  const camIds = new Set(before.cameraTrack.map((k) => k.id));
  const curIds = new Set(before.cursorTrack.map((k) => k.id));
  const ovIds = new Set(before.overlayTrack.map((o) => o.id));
  const candidates: { time: number; sel: Selection }[] = [];
  for (const o of after.overlayTrack) {
    if (!ovIds.has(o.id)) {
      const span = Math.max(0, o.endSec - o.startSec);
      candidates.push({ time: o.startSec + Math.min(0.6, span / 2), sel: { kind: 'overlay', id: o.id } });
    }
  }
  for (const k of after.cameraTrack) {
    if (!camIds.has(k.id)) candidates.push({ time: k.timeSec, sel: { kind: 'camera', id: k.id } });
  }
  if (candidates.length === 0) {
    for (const k of after.cursorTrack) {
      if (!curIds.has(k.id)) candidates.push({ time: k.timeSec, sel: { kind: 'cursor', id: k.id } });
    }
  }
  // A storyboard rewrite replaces whole tracks — previewing from 0 is clearer.
  const rewrote = after.cameraTrack.length > 0 && after.cameraTrack.every((k) => !camIds.has(k.id));
  if (candidates.length === 0 || (rewrote && candidates.length > 2)) return null;
  candidates.sort((a, b) => a.time - b.time);
  return candidates[0];
}

/* ------------------------------------------------------------------ */
/* Component                                                            */
/* ------------------------------------------------------------------ */

export function DirectorPanel() {
  const open = useDirectorOpen();
  const focusNonce = useFocusNonce();
  const currentDoc = useStudio((s) => s.doc);
  const futureHead = useStudio((s) => s.future[0]);
  const { cfg, setProvider, patchProfile, setVision } = useDirectorConfig();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [videoCfg, setVideoCfg] = useState<VideoGenConfig>(() => loadVideoConfig());
  const [videoProgress, setVideoProgress] = useState<VideoGenProgress | null>(null);
  const updateVideoCfg = (patch: Partial<VideoGenConfig>) => {
    setVideoCfg((prev) => {
      const next = { ...prev, ...patch };
      if (patch.provider && patch.provider !== prev.provider && !patch.model) {
        next.model = VIDEO_GEN_PROVIDERS[patch.provider].defaultModel;
      }
      saveVideoConfig(next);
      return next;
    });
  };

  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);

  const status = statusFor(cfg);
  const meta = PROVIDER_DEFAULTS[cfg.provider];

  /* Focus requests (⌘K, toggle button) */
  useEffect(() => {
    if (focusNonce === 0) return;
    // Wait a frame so the panel is no longer inert / off-canvas.
    const id = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [focusNonce]);

  /* Closing mid-request: keep running, but drop focus out of the hidden panel */
  useEffect(() => {
    if (!open && isInsideDirectorPanel(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [open]);

  /* Abort any in-flight call on unmount */
  useEffect(() => () => abortRef.current?.abort(), []);

  /* Auto-scroll the stream */
  useEffect(() => {
    const el = streamRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  /* Auto-grow composer */
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  const send = useCallback(
    async (raw: string) => {
      const prompt = raw.trim();
      if (!prompt || busy) return;

      if (meta.requiresKey && !cfg.apiKey.trim()) {
        setSettingsOpen(true);
        toast(`${PROVIDER_SHORT[cfg.provider]} needs an API key`, 'error', 'Add one in settings or switch to Local · Free');
        return;
      }

      const userMsg: ChatMessage = { id: mid(), role: 'user', text: prompt, timestamp: Date.now() };
      setMessages((m) => [...m, userMsg]);
      setDraft('');
      setBusy(true);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const before = studioStore.getState().doc;

      try {
        const res = await directScene(before, prompt, toRequestConfig(cfg), ctrl.signal);
        if (ctrl.signal.aborted) throw new DOMException('Aborted', 'AbortError');

        let docAfter: SceneDocument | undefined;
        const changed = res.doc !== before;
        if (changed) {
          // The user may have edited the scene while the model was thinking —
          // results are computed against `before`, so committing still wins, but say so.
          const drifted = studioStore.getState().doc !== before;
          const n = res.appliedLabels.length;
          const ok = actions.replaceDoc(
            res.doc,
            n > 0 ? `AI Director · ${n} change${n === 1 ? '' : 's'} applied` : 'AI Director updated the scene',
          );
          if (ok) {
            docAfter = studioStore.getState().doc;
            const focus = findNewFocus(before, docAfter);
            if (focus) {
              actions.setTime(Math.max(0, focus.time - 0.35));
              actions.select(focus.sel);
            }
            actions.play();
            if (drifted) toast('Edits made while directing were replaced', 'info', `${MOD}+Z restores them`);
          }
        }

        setMessages((m) => [
          ...m,
          {
            id: mid(),
            role: 'assistant',
            text: res.reply,
            appliedLabels: res.appliedLabels,
            suggestions: res.suggestions,
            providerUsed: res.providerUsed,
            usedVision: res.usedVision,
            timestamp: Date.now(),
            docAfter,
            videoMotionPrompt: res.videoMotionSuggestion?.prompt,
          },
        ]);
      } catch (err) {
        const aborted =
          ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError');
        setMessages((m) => [
          ...m,
          aborted
            ? {
                id: mid(),
                role: 'assistant',
                text: 'Cancelled — the scene was left untouched.',
                cancelled: true,
                retryPrompt: prompt,
                timestamp: Date.now(),
              }
            : {
                id: mid(),
                role: 'assistant',
                text: err instanceof Error && err.message ? err.message : 'The director could not reach the model.',
                error: true,
                retryPrompt: prompt,
                providerUsed: cfg.provider,
                timestamp: Date.now(),
              },
        ]);
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        setBusy(false);
      }
    },
    [busy, cfg, meta.requiresKey],
  );

  const cancel = () => abortRef.current?.abort();

  const animatePhotoToVideo = useCallback(
    async (motionPrompt: string) => {
      if (busy) return;
      const vMeta = VIDEO_GEN_PROVIDERS[videoCfg.provider];
      const effectiveKey =
        videoCfg.apiKey.trim() ||
        (videoCfg.provider === 'gemini-veo' && cfg.provider === 'gemini' ? cfg.apiKey.trim() : '');
      if (vMeta.requiresKey && !effectiveKey) {
        setSettingsOpen(true);
        toast(
          `${vMeta.label} API key needed`,
          'info',
          'Add your Veo / fal.ai key in settings, or drop any .mp4 directly onto the stage',
        );
        return;
      }
      setBusy(true);
      setVideoProgress({ stage: 'preparing', percent: 5, message: 'Preparing source photo…' });
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await generateVideoFromActiveSlide(
          studioStore.getState().doc,
          motionPrompt,
          { ...videoCfg, apiKey: effectiveKey },
          (p) => setVideoProgress(p),
          ctrl.signal,
        );
        actions.attachGeneratedVideo(res, `${vMeta.label.split(' ')[0]} Video`);
        setMessages((m) => [
          ...m,
          {
            id: mid(),
            role: 'assistant',
            text: `Generated a ${res.durationSec.toFixed(1)}s living video via ${vMeta.label} and placed it on the 3D stage.`,
            appliedLabels: [`+ Living Video (${res.naturalWidth}×${res.naturalHeight})`, `Provider → ${vMeta.label}`],
            suggestions: ['Zoom 1.9x into center at 2s', 'Switch to 9:16 Reels'],
            timestamp: Date.now(),
            docAfter: studioStore.getState().doc,
          },
        ]);
      } catch (err) {
        const aborted = ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError');
        if (!aborted) {
          const text = err instanceof Error ? err.message : 'Image-to-Video generation failed.';
          toast('Video generation failed', 'error', text);
          setMessages((m) => [
            ...m,
            {
              id: mid(),
              role: 'assistant',
              text,
              error: true,
              timestamp: Date.now(),
            },
          ]);
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        setVideoProgress(null);
        setBusy(false);
      }
    },
    [busy, cfg.apiKey, cfg.provider, videoCfg],
  );

  const revert = (msg: ChatMessage) => {
    if (!msg.docAfter || studioStore.getState().doc !== msg.docAfter) return;
    actions.undo();
    setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, reverted: true } : x)));
    toast('Director change reverted', 'info', `${MOD}+Shift+Z to redo`);
  };

  const reapply = (msg: ChatMessage) => {
    if (!msg.docAfter || studioStore.getState().future[0] !== msg.docAfter) return;
    actions.redo();
    setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, reverted: false } : x)));
    toast('Director change re-applied', 'success');
  };

  const onComposerKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Never send mid-IME composition (Korean / Japanese / Chinese input).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(draft);
    }
  };

  const onPanelKey = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
    e.stopPropagation();
    if (busy) cancel();
    else if (settingsOpen) setSettingsOpen(false);
    else directorUi.setOpen(false);
  };

  const profile = cfg.profiles[cfg.provider] ?? EMPTY_PROFILE;
  const empty = messages.length === 0;

  return (
    <aside
      className={`director ${open ? 'is-open' : ''}`}
      aria-label="AI Director"
      aria-hidden={!open}
      inert={!open}
      onKeyDown={onPanelKey}
      data-director-panel=""
    >
      <div className="director__inner">
        {/* ---------------- Header ---------------- */}
        <header className="director__head">
          <span className="director__mark" aria-hidden="true">
            <Sparkles size={14} />
          </span>
          <h2 className="director__title">AI Director</h2>
          <button
            type="button"
            className={`director__status director__status--${status.tone}`}
            onClick={() => setSettingsOpen((o) => !o)}
            title={`${meta.label} · ${cfg.model.trim() || meta.defaultModel}`}
          >
            <span className="director__status-led" />
            {status.label}
          </button>
          <span className="director__head-spacer" />
          <button
            type="button"
            className={`sc-icon-btn director__icon ${settingsOpen ? 'is-on' : ''}`}
            aria-label="Provider settings"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((o) => !o)}
          >
            <Settings2 size={15} />
          </button>
          <button
            type="button"
            className="sc-icon-btn director__icon"
            aria-label="Close AI Director"
            title="Close (Esc)"
            onClick={() => directorUi.setOpen(false)}
          >
            <X size={15} />
          </button>
        </header>

        {/* ---------------- Provider settings ---------------- */}
        {settingsOpen && (
          <section className="director__settings" aria-label="Provider settings">
            <div className="director__providers" role="radiogroup" aria-label="Provider">
              {PROVIDER_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={cfg.provider === id}
                  className={`director__prov ${cfg.provider === id ? 'is-active' : ''}`}
                  title={PROVIDER_DEFAULTS[id].label}
                  onClick={() => setProvider(id)}
                >
                  {PROVIDER_SHORT[id]}
                </button>
              ))}
            </div>

            {cfg.provider === 'local' ? (
              <p className="director__note">
                Deterministic on-device engine. Understands Korean &amp; English, no key, no network.
              </p>
            ) : (
              <div className="director__fields">
                {meta.requiresKey && (
                  <label className="director__field">
                    <span>
                      <KeyRound size={11} /> API key
                    </span>
                    <div className="director__key">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={profile.apiKey}
                        placeholder={cfg.provider === 'anthropic' ? 'sk-ant-…' : cfg.provider === 'gemini' ? 'AIza…' : 'sk-…'}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(e) => patchProfile({ apiKey: e.target.value })}
                      />
                      <button
                        type="button"
                        className="director__key-eye"
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                        onClick={() => setShowKey((s) => !s)}
                      >
                        {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>
                  </label>
                )}
                <label className="director__field">
                  <span>Model</span>
                  <input
                    type="text"
                    value={profile.model}
                    placeholder={meta.defaultModel}
                    spellCheck={false}
                    onChange={(e) => patchProfile({ model: e.target.value })}
                  />
                </label>
                {cfg.provider === 'ollama' && (
                  <label className="director__field">
                    <span>Base URL</span>
                    <input
                      type="text"
                      value={profile.baseUrl}
                      placeholder={meta.defaultBaseUrl}
                      spellCheck={false}
                      onChange={(e) => patchProfile({ baseUrl: e.target.value })}
                    />
                  </label>
                )}
                <label className={`director__check ${meta.supportsVision ? '' : 'is-disabled'}`}>
                  <input
                    type="checkbox"
                    checked={meta.supportsVision && cfg.includeVision}
                    disabled={!meta.supportsVision}
                    onChange={(e) => setVision(e.target.checked)}
                  />
                  <span className="director__check-box" aria-hidden="true" />
                  <ScanEye size={13} />
                  Vision Auto-Scan
                  <small>sends a stage frame</small>
                </label>
              </div>
            )}
            <div className="director__fields" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: '#a1a1aa', marginBottom: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: '#e4e4e7' }}>
                  <Film size={11} /> Image-to-Video (BYOK)
                </span>
                <span className="mono" style={{ fontSize: 10 }}>Veo · fal.ai · ComfyUI</span>
              </div>
              <div className="director__providers" role="radiogroup" aria-label="Video provider">
                {VIDEO_PROVIDER_IDS.map((vid) => (
                  <button
                    key={vid}
                    type="button"
                    role="radio"
                    aria-checked={videoCfg.provider === vid}
                    className={`director__prov ${videoCfg.provider === vid ? 'is-active' : ''}`}
                    onClick={() => updateVideoCfg({ provider: vid })}
                  >
                    {vid === 'gemini-veo' ? 'Veo' : vid === 'fal-ai' ? 'fal.ai' : 'Custom'}
                  </button>
                ))}
              </div>
              <label className="director__field">
                <span>
                  <KeyRound size={11} /> Video API key
                </span>
                <input
                  type={showKey ? 'text' : 'password'}
                  value={videoCfg.apiKey}
                  placeholder={VIDEO_GEN_PROVIDERS[videoCfg.provider].keyPlaceholder}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => updateVideoCfg({ apiKey: e.target.value })}
                />
              </label>
              <label className="director__field">
                <span>Video model</span>
                <input
                  type="text"
                  value={videoCfg.model}
                  placeholder={VIDEO_GEN_PROVIDERS[videoCfg.provider].defaultModel}
                  spellCheck={false}
                  onChange={(e) => updateVideoCfg({ model: e.target.value })}
                />
              </label>
              {videoCfg.provider === 'custom' && (
                <label className="director__field">
                  <span>Endpoint URL</span>
                  <input
                    type="text"
                    value={videoCfg.customEndpoint ?? ''}
                    placeholder="http://localhost:8188/stagecraft/i2v"
                    spellCheck={false}
                    onChange={(e) => updateVideoCfg({ customEndpoint: e.target.value })}
                  />
                </label>
              )}
            </div>
            <p className="director__privacy">
              <Lock size={10} /> Stored locally in your browser · $0 server
            </p>
          </section>
        )}

        {/* ---------------- Stream ---------------- */}
        <div className="director__stream" ref={streamRef} aria-live="polite">
          {empty ? (
            <div className="director__welcome">
              <p className="director__intro">
                Describe the shot in Korean or English — the director edits camera, cursor &amp; hooks.
              </p>
              <button
                type="button"
                className="director__auto"
                disabled={busy}
                onClick={() => void send(AUTO_DIRECT_PROMPT)}
              >
                <WandSparkles size={15} />
                Auto-Direct This Scene
              </button>
              <div className="director__quick">
                {DIRECTOR_QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="director__qp"
                    disabled={busy}
                    title={q.prompt}
                    onClick={() => void send(q.prompt)}
                  >
                    <span className="director__qp-badge">{q.badge}</span>
                    <span className="director__qp-label">{q.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="dmsg dmsg--user">
                  <p>{m.text}</p>
                </div>
              ) : (
                <AssistantMessage
                  key={m.id}
                  msg={m}
                  busy={busy}
                  canRevert={!!m.docAfter && !m.reverted && currentDoc === m.docAfter}
                  canReapply={!!m.docAfter && !!m.reverted && futureHead === m.docAfter}
                  onRevert={() => revert(m)}
                  onReapply={() => reapply(m)}
                  onPrompt={(p) => void send(p)}
                  onAnimateVideo={(p) => void animatePhotoToVideo(p)}
                />
              ),
            )
          )}
          {videoProgress && (
            <div className="dmsg dmsg--assistant dmsg--thinking" role="status">
              <LoaderCircle size={13} className="spin" />
              <span>
                {videoProgress.message} ({videoProgress.percent}%)
              </span>
            </div>
          )}
          {busy && !videoProgress && (
            <div className="dmsg dmsg--assistant dmsg--thinking">
              <LoaderCircle size={13} className="director__spin" />
              <span>
                Directing
                {cfg.provider !== 'local' ? ` with ${PROVIDER_SHORT[cfg.provider]}` : ''}
                <i className="director__dots" />
              </span>
            </div>
          )}
        </div>

        {/* ---------------- Composer ---------------- */}
        <form
          className={`director__composer ${busy ? 'is-busy' : ''}`}
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            placeholder="Describe a shot (EN/KR), e.g. 'Zoom 1.9x top-right at 2s + Stripe $2,480 notification'..."
            aria-label="Direct the scene"
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onComposerKey}
          />
          <div className="director__composer-bar">
            <span className="director__hint">
              <kbd className="sc-kbd">↵</kbd> send <kbd className="sc-kbd">⇧↵</kbd> newline
            </span>
            {busy ? (
              <button type="button" className="director__cancel" onClick={cancel}>
                <Square size={9} fill="currentColor" />
                Cancel
              </button>
            ) : (
              <button
                type="submit"
                className="director__send"
                disabled={!draft.trim()}
                aria-label="Send prompt"
              >
                <ArrowUp size={15} />
              </button>
            )}
          </div>
        </form>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */

const clock = (ts: number) => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function AssistantMessage({
  msg,
  busy,
  canRevert,
  canReapply,
  onRevert,
  onReapply,
  onPrompt,
  onAnimateVideo,
}: {
  msg: ChatMessage;
  busy: boolean;
  canRevert: boolean;
  canReapply: boolean;
  onRevert: () => void;
  onReapply: () => void;
  onPrompt: (p: string) => void;
  onAnimateVideo: (p: string) => void;
}) {
  const labels = msg.appliedLabels ?? [];
  const tone = msg.error ? 'error' : msg.cancelled ? 'muted' : '';
  return (
    <div className={`dmsg dmsg--assistant ${tone ? `dmsg--${tone}` : ''} ${msg.reverted ? 'is-reverted' : ''}`}>
      <div className="dmsg__meta">
        {msg.error ? <AlertTriangle size={11} /> : <Sparkles size={11} />}
        <span>
          {msg.providerUsed ? PROVIDER_SHORT[msg.providerUsed] : 'Director'}
          {msg.usedVision ? ' · vision' : ''}
        </span>
        {labels.length > 0 && <span className="dmsg__count">{labels.length} ops</span>}
        <time>{clock(msg.timestamp)}</time>
      </div>
      {msg.text && <p className="dmsg__text">{msg.text}</p>}

      {labels.length > 0 && (
        <ul className="dmsg__ops" aria-label="Applied operations">
          {labels.map((l, i) => (
            <li key={`${i}-${l}`} className={`dop ${MOTION_LABEL.test(l) ? 'dop--cyan' : 'dop--amber'}`}>
              {l}
            </li>
          ))}
        </ul>
      )}

      {(msg.docAfter || msg.retryPrompt) && (
        <div className="dmsg__actions">
          {msg.docAfter && !msg.reverted && (
            <button
              type="button"
              className="dmsg__btn"
              disabled={!canRevert}
              title={canRevert ? 'Undo this director change' : `Scene edited since — use ${MOD}+Z`}
              onClick={onRevert}
            >
              <RotateCcw size={11} /> Revert
            </button>
          )}
          {msg.reverted && (
            <>
              <span className="dmsg__state">Reverted</span>
              {canReapply && (
                <button type="button" className="dmsg__btn" onClick={onReapply}>
                  <Redo2 size={11} /> Re-apply
                </button>
              )}
            </>
          )}
          {msg.retryPrompt && (
            <button type="button" className="dmsg__btn" disabled={busy} onClick={() => onPrompt(msg.retryPrompt!)}>
              <RotateCcw size={11} /> Retry
            </button>
          )}
          {msg.videoMotionPrompt && (
            <button
              type="button"
              className="dmsg__btn"
              disabled={busy}
              style={{ color: '#fb923c', borderColor: 'rgba(249,115,22,0.45)' }}
              onClick={() => onAnimateVideo(msg.videoMotionPrompt!)}
            >
              <Film size={11} /> Generate AI Video (Veo/fal)
            </button>
          )}
        </div>
      )}

      {msg.suggestions && msg.suggestions.length > 0 && (
        <div className="dmsg__suggest">
          {msg.suggestions.map((s) => (
            <button key={s} type="button" className="dsug" disabled={busy} onClick={() => onPrompt(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
