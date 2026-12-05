import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ClipboardPaste,
  Columns2,
  ImagePlus,
  Layers,
  MessageSquare,
  Palette,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  BACKGROUND_PRESETS,
  LIVING_MOTION_PRESETS,
  getProceduralSlideCanvas,
  type BackgroundPresetId,
  type DeviceFrameStyle,
  type HookOverlayItem,
  type HookOverlayKind,
  type LivingMotionKind,
  type OverlayIconId,
  type ProceduralThemeId,
  type SceneDocument,
} from '../core';
import { fmt, formatTimecode } from '../state/format';
import {
  BACKGROUND_LABELS,
  DEVICE_FRAMES,
  OVERLAY_KIND_LABEL,
  PROCEDURAL_THEMES,
} from '../state/sceneFactory';
import { actions, toast, useStudio, type InspectorTab } from '../state/useStudioStore';
import {
  SAMPLE_PHOTOS,
  buildPhotoCommercialScene,
  fetchSamplePhotoDataUrl,
  type SamplePhotoId,
} from '../state/samplePhotos';
import { ColorInput, Field, MOD, Pills, Section, Slider, Toggle } from './controls';

/* ------------------------------------------------------------------ */
/* Procedural theme thumbnails (rendered once, cached)                 */
/* ------------------------------------------------------------------ */

const thumbCache = new Map<ProceduralThemeId, string>();

function ThemeThumb({ theme }: { theme: ProceduralThemeId }) {
  const [src, setSrc] = useState(() => thumbCache.get(theme) ?? null);
  useEffect(() => {
    if (src) return;
    const handle = window.setTimeout(() => {
      try {
        const source = getProceduralSlideCanvas(theme, 640, 400);
        const c = document.createElement('canvas');
        c.width = 192;
        c.height = 120;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(source as CanvasImageSource, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/png');
        thumbCache.set(theme, url);
        setSrc(url);
      } catch {
        /* engine not ready: keep the CSS placeholder */
      }
    }, 60 + Math.random() * 240);
    return () => window.clearTimeout(handle);
  }, [theme, src]);
  return (
    <span className={`theme-thumb theme-thumb--${theme}`}>
      {src && <img src={src} alt="" draggable={false} />}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Device frame glyphs                                                 */
/* ------------------------------------------------------------------ */

function FrameGlyph({ id }: { id: DeviceFrameStyle }) {
  const stroke = 'currentColor';
  switch (id) {
    case 'macos-dark':
      return (
        <svg viewBox="0 0 56 38" className="frame-glyph">
          <rect x="3" y="4" width="50" height="30" rx="4" fill="#18181f" stroke={stroke} strokeOpacity=".5" />
          <path d="M3 11h50" stroke={stroke} strokeOpacity=".25" />
          <circle cx="8" cy="7.5" r="1.3" fill="#f87171" />
          <circle cx="12" cy="7.5" r="1.3" fill="#fbbf24" />
          <circle cx="16" cy="7.5" r="1.3" fill="#4ade80" />
        </svg>
      );
    case 'arc-browser':
      return (
        <svg viewBox="0 0 56 38" className="frame-glyph">
          <rect x="3" y="4" width="50" height="30" rx="5" fill="#18181f" stroke={stroke} strokeOpacity=".5" />
          <rect x="6" y="7" width="8" height="24" rx="2" fill={stroke} fillOpacity=".12" />
          <rect x="17" y="7" width="33" height="4" rx="2" fill={stroke} fillOpacity=".18" />
        </svg>
      );
    case 'iphone-pro':
      return (
        <svg viewBox="0 0 56 38" className="frame-glyph">
          <rect x="19" y="2" width="18" height="34" rx="5" fill="#18181f" stroke={stroke} strokeOpacity=".6" />
          <rect x="25" y="4.5" width="6" height="2" rx="1" fill={stroke} fillOpacity=".5" />
        </svg>
      );
    case 'floating-glass':
      return (
        <svg viewBox="0 0 56 38" className="frame-glyph">
          <rect x="5" y="5" width="46" height="28" rx="6" fill={stroke} fillOpacity=".06" stroke={stroke} strokeOpacity=".35" />
          <path d="M9 30 L30 7" stroke="#fff" strokeOpacity=".2" strokeWidth="3" />
        </svg>
      );
    case 'none':
      return (
        <svg viewBox="0 0 56 38" className="frame-glyph">
          <rect x="6" y="6" width="44" height="26" rx="1" fill="none" stroke={stroke} strokeOpacity=".5" strokeDasharray="2 2" />
        </svg>
      );
  }
}

/* ------------------------------------------------------------------ */
/* Stage & Media tab                                                   */
/* ------------------------------------------------------------------ */

function StageTab({ doc }: { doc: SceneDocument }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const active = doc.slides.find((s) => s.id === doc.activeSlideId);
  const imageSlides = doc.slides.filter((s) => s.kind === 'image' || s.kind === 'video');
  const showUrl = doc.deviceFrame === 'arc-browser' || doc.deviceFrame === 'macos-dark';
  const [loadingPhoto, setLoadingPhoto] = useState<SamplePhotoId | null>(null);
  const loadSamplePhoto = async (id: SamplePhotoId) => {
    setLoadingPhoto(id);
    try {
      const dataUrl = await fetchSamplePhotoDataUrl(id);
      const next = buildPhotoCommercialScene(id, dataUrl, doc.aspectRatio);
      actions.replaceDoc(next, `${next.title} loaded`);
      actions.setTime(0);
    } catch (err) {
      toast('Could not load sample photo', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingPhoto(null);
    }
  };

  return (
    <>
      <Section title="Screen Media">
        <button
          type="button"
          className={`dropzone ${over ? 'is-over' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOver(false);
            actions.setDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void actions.uploadImage(f);
          }}
        >
          <ImagePlus size={20} />
          <span className="dropzone__title">Drop photo, screenshot, or MP4</span>
          <span className="dropzone__hint">
            <ClipboardPaste size={12} /> or paste anywhere with <kbd className="sc-kbd">{MOD}</kbd>
            <kbd className="sc-kbd">V</kbd>
          </span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/mp4,video/webm,video/quicktime"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void actions.uploadImage(f);
            e.target.value = '';
          }}
        />

        {imageSlides.length > 0 && (
          <div className="slide-strip">
            {imageSlides.map((s) => (
              <div key={s.id} className={`slide-chip ${s.id === doc.activeSlideId ? 'is-active' : ''}`}>
                <button type="button" className="slide-chip__body" onClick={() => actions.setActiveSlide(s.id)} title={s.label}>
                  {(s.imageDataUrl || s.posterDataUrl) ? (
                    <img src={s.imageDataUrl ?? s.posterDataUrl} alt="" draggable={false} />
                  ) : null}
                  <span className="slide-chip__meta">
                    {s.kind === 'video' ? `VIDEO · ${(s.videoDurationSec ?? 5).toFixed(1)}s` : `${s.naturalWidth}×${s.naturalHeight}`}
                  </span>
                </button>
                <button
                  type="button"
                  className="slide-chip__x"
                  aria-label={`Remove ${s.label}`}
                  onClick={() => actions.removeSlide(s.id)}
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section
        title="Real Photo Commercials"
        aside={<span className="sc-tag">Photo → 3D</span>}
      >
        <div className="theme-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          {SAMPLE_PHOTOS.map((p) => {
            const on = active?.kind === 'image' && active.id === `photo-${p.id}`;
            return (
              <button
                key={p.id}
                type="button"
                className={`theme-card ${on ? 'is-active' : ''}`}
                disabled={loadingPhoto !== null}
                onClick={() => void loadSamplePhoto(p.id)}
                title={p.hint}
              >
                <span className="theme-thumb">
                  <img src={p.url} alt={p.label} draggable={false} style={{ objectFit: 'cover' }} />
                </span>
                <span className="theme-card__label">
                  {loadingPhoto === p.id ? 'Loading…' : p.label}
                </span>
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="sc-row__label">Living Photo FX</span>
          <Pills<LivingMotionKind>
            size="sm"
            value={doc.livingMotion?.kind ?? 'none'}
            onChange={(kind) => actions.setLivingMotion(kind)}
            ariaLabel="Living photo motion effect"
            options={LIVING_MOTION_PRESETS.map((p) => ({
              value: p.id,
              label: p.id === 'steam-pour' ? 'Steam' : p.id === 'ambient-cinematic' ? 'Dust' : p.label,
            }))}
          />
        </div>
        {doc.livingMotion && doc.livingMotion.kind !== 'none' && (
          <Slider
            label="FX Intensity"
            value={doc.livingMotion.intensity}
            min={0.1}
            max={1}
            step={0.05}
            defaultValue={0.8}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => actions.setLivingMotion(doc.livingMotion!.kind, v)}
          />
        )}
      </Section>

      <Section
        title="Procedural Demo Screens"
        aside={<span className="sc-tag">{active?.kind === 'image' ? 'Custom' : 'Built-in'}</span>}
      >
        <div className="theme-grid">
          {PROCEDURAL_THEMES.map((t) => {
            const on = active?.kind === 'procedural' && active.proceduralTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`theme-card ${on ? 'is-active' : ''}`}
                onClick={() => actions.setProceduralTheme(t.id)}
                title={t.hint}
              >
                <ThemeThumb theme={t.id} />
                <span className="theme-card__label">{t.label}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Device Frame">
        <div className="frame-grid">
          {DEVICE_FRAMES.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`frame-card ${doc.deviceFrame === f.id ? 'is-active' : ''}`}
              onClick={() => actions.patchDoc({ deviceFrame: f.id })}
              title={f.hint}
            >
              <FrameGlyph id={f.id} />
              <span>{f.label}</span>
            </button>
          ))}
        </div>
        {showUrl && (
          <Field
            label="Browser URL"
            mono
            prefix={<span className="url-lock">⌁</span>}
            value={doc.browserUrl}
            placeholder="stagecraft.dev"
            onChange={(v) => actions.patchDoc({ browserUrl: v }, 'browserUrl')}
          />
        )}
      </Section>

      <Section title="Timing">
        <Slider
          label="Duration"
          value={doc.durationSec}
          min={3}
          max={15}
          step={0.5}
          defaultValue={8}
          format={(v) => formatTimecode(v)}
          onChange={actions.setDuration}
          accent="cyan"
        />
        <div className="sc-row">
          <span className="sc-row__label">Frame rate</span>
          <Pills
            size="sm"
            ariaLabel="Frame rate"
            value={doc.fps}
            onChange={(fps) => actions.patchDoc({ fps })}
            options={[
              { value: 30, label: '30 fps' },
              { value: 60, label: '60 fps' },
            ]}
          />
        </div>
      </Section>

      <Section title="Optics">
        <Slider
          label="Shadow"
          value={doc.shadowIntensity}
          min={0}
          max={1}
          defaultValue={0.6}
          format={fmt.pct}
          onChange={(v) => actions.patchDoc({ shadowIntensity: v }, 'shadow')}
        />
        <Slider
          label="Glass Reflection"
          value={doc.glassReflection}
          min={0}
          max={1}
          defaultValue={0.35}
          format={fmt.pct}
          onChange={(v) => actions.patchDoc({ glassReflection: v }, 'glass')}
        />
        <Slider
          label="Motion Blur"
          value={doc.motionBlur}
          min={0}
          max={1}
          defaultValue={0.3}
          format={fmt.pct}
          onChange={(v) => actions.patchDoc({ motionBlur: v }, 'blur')}
        />
        <Slider
          label="Padding"
          value={doc.background.paddingRatio}
          min={0.06}
          max={0.28}
          step={0.005}
          defaultValue={0.12}
          format={fmt.pct}
          onChange={(v) => actions.patchBackground({ paddingRatio: v }, 'padding')}
          accent="cyan"
        />
      </Section>

      <Section title="Watermark">
        <Toggle
          label="Show watermark"
          hint="Bottom-right signature"
          checked={doc.watermark.enabled}
          onChange={(enabled) => actions.patchDoc({ watermark: { ...doc.watermark, enabled } })}
        />
        {doc.watermark.enabled && (
          <Field
            label="Text"
            value={doc.watermark.text}
            onChange={(text) => actions.patchDoc({ watermark: { ...doc.watermark, text } }, 'wm-text')}
          />
        )}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Backdrop tab                                                        */
/* ------------------------------------------------------------------ */

function BackdropTab({ doc }: { doc: SceneDocument }) {
  const bg = doc.background;
  const presets = Object.keys(BACKGROUND_PRESETS) as Exclude<BackgroundPresetId, 'custom'>[];
  return (
    <>
      <Section title="Curated Backdrops" aside={bg.preset === 'custom' ? <span className="sc-tag sc-tag--amber">Custom</span> : null}>
        <div className="swatch-grid">
          {presets.map((id) => {
            const p = BACKGROUND_PRESETS[id];
            return (
              <button
                key={id}
                type="button"
                className={`swatch ${bg.preset === id ? 'is-active' : ''}`}
                onClick={() => actions.applyBackgroundPreset(id)}
                title={BACKGROUND_LABELS[id]}
              >
                <span
                  className="swatch__fill"
                  style={{
                    background: `radial-gradient(120% 90% at 30% 20%, ${p.secondaryColor} 0%, transparent 60%), radial-gradient(60% 50% at 80% 90%, ${p.accentColor}55 0%, transparent 70%), ${p.primaryColor}`,
                  }}
                >
                  <span className="swatch__dot" style={{ background: p.accentColor }} />
                </span>
                <span className="swatch__label">{BACKGROUND_LABELS[id] ?? id}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Custom Palette">
        <div className="color-stack">
          <ColorInput label="Primary" value={bg.primaryColor} onChange={(v) => actions.patchBackground({ primaryColor: v }, 'bg-primary', true)} />
          <ColorInput label="Secondary" value={bg.secondaryColor} onChange={(v) => actions.patchBackground({ secondaryColor: v }, 'bg-secondary', true)} />
          <ColorInput label="Accent" value={bg.accentColor} onChange={(v) => actions.patchBackground({ accentColor: v }, 'bg-accent', true)} />
        </div>
      </Section>

      <Section title="Atmosphere">
        <Slider label="Noise Grain" value={bg.noiseOpacity} min={0} max={0.2} step={0.005} format={fmt.pct} defaultValue={0.04} onChange={(v) => actions.patchBackground({ noiseOpacity: v }, 'noise')} />
        <Slider label="Vignette" value={bg.vignette} min={0} max={1} format={fmt.pct} defaultValue={0.45} onChange={(v) => actions.patchBackground({ vignette: v }, 'vignette')} />
        <Slider label="Spotlight" value={bg.spotlightIntensity} min={0} max={1} format={fmt.pct} defaultValue={0.6} onChange={(v) => actions.patchBackground({ spotlightIntensity: v }, 'spotlight')} accent="cyan" />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Hooks & Overlays tab                                                */
/* ------------------------------------------------------------------ */

const KIND_ICON: Record<HookOverlayKind, ReactNode> = {
  'notification-card': <Bell size={14} />,
  'search-bar': <Search size={14} />,
  'metric-badge': <TrendingUp size={14} />,
  'callout-pill': <MessageSquare size={14} />,
  'wipe-compare': <Columns2 size={14} />,
};

const ICON_OPTIONS: OverlayIconId[] = ['stripe', 'star', 'bolt', 'check', 'bell', 'search', 'trend'];

function OverlayCard({
  item,
  doc,
  selected,
}: {
  item: HookOverlayItem;
  doc: SceneDocument;
  selected: boolean;
}) {
  const up = (patch: Partial<HookOverlayItem>, key?: string) => actions.updateOverlay(item.id, patch, key ? `${item.id}:${key}` : undefined);
  const dur = doc.durationSec;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);

  return (
    <div ref={ref} className={`ovl-card ovl-card--${item.kind} ${selected ? 'is-selected' : ''}`}>
      <div
        className="ovl-card__head"
        role="button"
        tabIndex={0}
        onClick={() => {
          actions.select(selected ? null : { kind: 'overlay', id: item.id });
          if (!selected) actions.setTime(item.startSec + 0.4);
        }}
        onKeyDown={(e) => e.key === 'Enter' && actions.select({ kind: 'overlay', id: item.id })}
      >
        <span className="ovl-card__icon">{KIND_ICON[item.kind]}</span>
        <span className="ovl-card__title">
          <strong>{item.title || OVERLAY_KIND_LABEL[item.kind]}</strong>
          <small>
            {OVERLAY_KIND_LABEL[item.kind]} · <span className="mono">{item.startSec.toFixed(2)}–{item.endSec.toFixed(2)}s</span>
          </small>
        </span>
        <button
          type="button"
          className="sc-icon-btn sc-icon-btn--danger"
          aria-label="Delete overlay"
          onClick={(e) => {
            e.stopPropagation();
            actions.deleteOverlay(item.id);
          }}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {selected && (
        <div className="ovl-card__body">
          {item.kind === 'notification-card' && (
            <Field label="App name" value={item.appName} onChange={(v) => up({ appName: v }, 'app')} />
          )}
          <Field label={item.kind === 'search-bar' ? 'Placeholder' : 'Title'} value={item.title} onChange={(v) => up({ title: v }, 'title')} />
          {item.kind !== 'callout-pill' && item.kind !== 'search-bar' && (
            <Field label="Subtitle" value={item.subtitle} onChange={(v) => up({ subtitle: v }, 'sub')} />
          )}
          {item.kind === 'search-bar' && (
            <Field label="Typing query" value={item.typingQuery} onChange={(v) => up({ typingQuery: v }, 'query')} />
          )}
          {(item.kind === 'notification-card' || item.kind === 'metric-badge' || item.kind === 'wipe-compare') && (
            <Field label="Badge" value={item.badgeText} onChange={(v) => up({ badgeText: v }, 'badge')} />
          )}
          {item.kind === 'metric-badge' && (
            <>
              <div className="field-row field-row--3">
                <Field label="Prefix" mono value={item.metricPrefix} onChange={(v) => up({ metricPrefix: v }, 'pre')} />
                <Field
                  label="Value"
                  mono
                  type="number"
                  value={item.metricValue}
                  onChange={(v) => up({ metricValue: v === '' ? 0 : Number(v) }, 'val')}
                />
                <Field label="Suffix" mono value={item.metricSuffix} onChange={(v) => up({ metricSuffix: v }, 'suf')} />
              </div>
              <Slider
                label="Competitor bar"
                value={item.comparisonRatio ?? 0.2}
                min={0.02}
                max={1}
                format={fmt.pct}
                onChange={(v) => up({ comparisonRatio: v }, 'ratio')}
                accent="cyan"
              />
            </>
          )}
          {item.kind === 'wipe-compare' && (
            <div className="sc-field">
              <span className="sc-field__label">“Before” slide</span>
              <select
                className="sc-select"
                value={item.secondarySlideId ?? ''}
                onChange={(e) => up({ secondarySlideId: e.target.value || undefined })}
              >
                <option value="">— none —</option>
                {doc.slides.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-row">
            <div className="sc-field">
              <span className="sc-field__label">Icon</span>
              <select className="sc-select" value={item.icon ?? ''} onChange={(e) => up({ icon: (e.target.value || undefined) as OverlayIconId | undefined })}>
                <option value="">auto</option>
                {ICON_OPTIONS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </div>
            <ColorInput label="Accent" value={item.accentColor ?? '#f97316'} onChange={(v) => up({ accentColor: v }, 'accent')} />
          </div>

          <Slider
            label="Start"
            value={item.startSec}
            min={0}
            max={dur}
            step={0.05}
            format={fmt.sec}
            accent="cyan"
            onChange={(v) => up({ startSec: Math.min(v, item.endSec - 0.2) }, 'start')}
          />
          <Slider
            label="End"
            value={item.endSec}
            min={0}
            max={dur}
            step={0.05}
            format={fmt.sec}
            accent="cyan"
            onChange={(v) => up({ endSec: Math.max(v, item.startSec + 0.2) }, 'end')}
          />
          <Slider label="Position X" value={item.position.x} min={0} max={1} step={0.005} format={fmt.fixed(3)} onChange={(x) => up({ position: { ...item.position, x } }, 'px')} />
          <Slider label="Position Y" value={item.position.y} min={0} max={1} step={0.005} format={fmt.fixed(3)} onChange={(y) => up({ position: { ...item.position, y } }, 'py')} />
          <Slider label="Scale" value={item.scale ?? 1} min={0.5} max={2} step={0.01} defaultValue={1} format={fmt.zoom} onChange={(scale) => up({ scale }, 'scale')} />
        </div>
      )}
    </div>
  );
}

function HooksTab({ doc }: { doc: SceneDocument }) {
  const selection = useStudio((s) => s.selection);
  const kinds: HookOverlayKind[] = ['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare'];
  return (
    <>
      <Section title="Add Hook at Playhead">
        <div className="hook-adders">
          {kinds.map((k) => (
            <button key={k} type="button" className={`hook-add hook-add--${k}`} onClick={() => actions.addOverlay(k)}>
              {KIND_ICON[k]}
              <span>+ {OVERLAY_KIND_LABEL[k]}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Overlay Stack" aside={<span className="sc-tag">{doc.overlayTrack.length}</span>}>
        {doc.overlayTrack.length === 0 ? (
          <div className="empty-hint">
            <Sparkles size={16} />
            <p>No hooks yet. A notification in the first 2 seconds lifts retention on Reels &amp; Shorts.</p>
          </div>
        ) : (
          <div className="ovl-list">
            {doc.overlayTrack.map((o) => (
              <OverlayCard
                key={o.id}
                item={o}
                doc={doc}
                selected={selection?.kind === 'overlay' && selection.id === o.id}
              />
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

const TABS: { id: InspectorTab; label: string; icon: ReactNode }[] = [
  { id: 'stage', label: 'Stage & Media', icon: <Layers size={14} /> },
  { id: 'backdrop', label: 'Backdrop', icon: <Palette size={14} /> },
  { id: 'hooks', label: 'Hooks', icon: <Sparkles size={14} /> },
];

export function LeftInspector() {
  const doc = useStudio((s) => s.doc);
  const tab = useStudio((s) => s.inspectorTab);
  const open = useStudio((s) => s.inspectorOpen);
  const overlayCount = doc.overlayTrack.length;

  return (
    <aside className={`inspector ${open ? 'is-open' : ''}`} aria-label="Inspector">
      <div className="inspector__tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`inspector__tab ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => actions.setInspectorTab(t.id)}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'hooks' && overlayCount > 0 && <span className="inspector__count">{overlayCount}</span>}
          </button>
        ))}
      </div>
      <div className="inspector__scroll" role="tabpanel">
        {tab === 'stage' && <StageTab doc={doc} />}
        {tab === 'backdrop' && <BackdropTab doc={doc} />}
        {tab === 'hooks' && <HooksTab doc={doc} />}
      </div>
    </aside>
  );
}
