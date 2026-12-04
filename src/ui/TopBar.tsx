import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Link2,
  PanelLeft,
  Redo2,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { ASPECT_DIMENSIONS, type TemplateId } from '../core';
import { encodeSceneToUrlParam, parseSceneJson, serializeSceneJson } from '../exporters';
import { copyText, formatBytes } from '../state/format';
import { ASPECT_IDS, TEMPLATE_IDS, TEMPLATE_SHORT_LABEL, getTemplateMeta } from '../state/sceneFactory';
import { actions, studioStore, toast, useStudio } from '../state/useStudioStore';
import { MOD } from './controls';
import { directorUi, useDirectorOpen } from './DirectorPanel';

export function StagecraftEmblem({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="sc-emblem">
      <defs>
        <linearGradient id="sc-em-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fdba74" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="#111115" stroke="rgba(255,255,255,0.12)" />
      {/* stage floor */}
      <path d="M6 23.5 L16 27.5 L26 23.5" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
      {/* tilted screen plane */}
      <path d="M8.5 8.5 L23.5 6 L23.5 19.5 L8.5 21.5 Z" fill="url(#sc-em-a)" />
      <path d="M8.5 8.5 L23.5 6 L23.5 8.6 L8.5 11 Z" fill="#09090b" opacity="0.35" />
      {/* signal focus reticle */}
      <circle cx="18" cy="14.5" r="2.6" fill="none" stroke="#09090b" strokeWidth="1.3" />
      <circle cx="18" cy="14.5" r="0.9" fill="#38bdf8" />
    </svg>
  );
}

function ShareMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const copyLink = async () => {
    setOpen(false);
    const doc = studioStore.getState().doc;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('scene', encodeSceneToUrlParam(doc));
      const href = url.toString();
      window.history.replaceState(null, '', href);
      const ok = await copyText(href);
      const heavy = href.length > 64_000;
      toast(
        ok ? 'Share link copied' : 'Link placed in address bar',
        heavy ? 'info' : 'success',
        heavy
          ? `${formatBytes(href.length)} URL — embedded screenshots make links long; prefer Scene JSON`
          : `${formatBytes(href.length)} URL`,
      );
    } catch (err) {
      toast('Could not encode share link', 'error', err instanceof Error ? err.message : undefined);
    }
  };

  const copyJson = async () => {
    setOpen(false);
    const json = serializeSceneJson(studioStore.getState().doc);
    const ok = await copyText(json);
    toast(ok ? 'Scene JSON copied' : 'Clipboard unavailable', ok ? 'success' : 'error', formatBytes(json.length));
  };

  const importJson = async (file: File) => {
    try {
      const text = await file.text();
      actions.replaceDoc(parseSceneJson(text), 'Scene JSON imported');
    } catch {
      toast('Invalid scene JSON', 'error');
    }
  };

  return (
    <div className="sc-menu" ref={ref}>
      <button type="button" className="sc-btn sc-btn--ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Link2 size={15} />
        <span className="hide-md">Share</span>
        <ChevronDown size={13} className="sc-menu__chev" />
      </button>
      {open && (
        <div className="sc-menu__pop" role="menu">
          <button type="button" role="menuitem" onClick={copyLink}>
            <Link2 size={14} /> Copy share link <small>?scene=</small>
          </button>
          <button type="button" role="menuitem" onClick={copyJson}>
            <Copy size={14} /> Copy scene JSON
          </button>
          <div className="sc-menu__sep" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              fileRef.current?.click();
            }}
          >
            <Upload size={14} /> Import scene JSON…
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importJson(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

export function TopBar() {
  const title = useStudio((s) => s.doc.title);
  const templateId = useStudio((s) => s.doc.templateId);
  const aspect = useStudio((s) => s.doc.aspectRatio);
  const canUndo = useStudio((s) => s.past.length > 0);
  const canRedo = useStudio((s) => s.future.length > 0);
  const undoDepth = useStudio((s) => s.past.length);
  const targetMode = useStudio((s) => s.targetMode);
  const inspectorOpen = useStudio((s) => s.inspectorOpen);
  const directorOpen = useDirectorOpen();

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <button
          type="button"
          className="sc-icon-btn show-narrow"
          aria-label="Toggle inspector"
          aria-pressed={inspectorOpen}
          onClick={() => actions.setInspectorOpen(!inspectorOpen)}
        >
          <PanelLeft size={16} />
        </button>
        <StagecraftEmblem />
        <div className="topbar__titles">
          <span className="topbar__wordmark">STAGECRAFT</span>
          <input
            className="topbar__title"
            value={title}
            aria-label="Scene title"
            spellCheck={false}
            onChange={(e) => actions.setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </div>
      </div>

      <div className="topbar__divider" />

      <nav className="topbar__templates" aria-label="Templates">
        {TEMPLATE_IDS.map((id: TemplateId, i) => {
          const meta = getTemplateMeta(id);
          return (
            <button
              key={id}
              type="button"
              className={`tpl-pill ${templateId === id ? 'is-active' : ''}`}
              title={`${meta.name} — ${meta.tagline}`}
              onClick={() => actions.loadTemplate(id)}
            >
              <span className="tpl-pill__idx">{String(i + 1).padStart(2, '0')}</span>
              {TEMPLATE_SHORT_LABEL[id]}
            </button>
          );
        })}
      </nav>

      <div className="topbar__spacer" />

      <div className="sc-pills sc-pills--sm topbar__aspect" role="radiogroup" aria-label="Aspect ratio">
        {ASPECT_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={aspect === id}
            className={`sc-pill ${aspect === id ? 'is-active' : ''}`}
            title={ASPECT_DIMENSIONS[id].label}
            onClick={() => actions.setAspect(id)}
          >
            <span
              className="aspect-glyph"
              style={{
                aspectRatio: `${ASPECT_DIMENSIONS[id].width} / ${ASPECT_DIMENSIONS[id].height}`,
              }}
            />
            {ASPECT_DIMENSIONS[id].shortLabel}
          </button>
        ))}
      </div>

      <div className="topbar__group">
        <button
          type="button"
          className="sc-icon-btn"
          disabled={!canUndo}
          onClick={actions.undo}
          title={`Undo (${MOD}+Z) · ${undoDepth}/50`}
          aria-label="Undo"
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          className="sc-icon-btn"
          disabled={!canRedo}
          onClick={actions.redo}
          title={`Redo (${MOD}+Shift+Z)`}
          aria-label="Redo"
        >
          <Redo2 size={16} />
        </button>
      </div>

      <button
        type="button"
        className={`target-toggle ${targetMode ? 'is-on' : ''}`}
        aria-pressed={targetMode}
        onClick={() => actions.setTargetMode(!targetMode)}
        title="Target Click Mode (T) — click the device screen to drop a zoom + click keyframe at the playhead"
      >
        <Crosshair size={15} />
        <span className="hide-md">Target Click</span>
        <span className="target-toggle__led" />
      </button>

      <button
        type="button"
        className={`director-toggle ${directorOpen ? 'is-on' : ''}`}
        aria-pressed={directorOpen}
        onClick={() => directorUi.toggle()}
        title={`AI Director (${MOD}+K) — direct the scene by chatting in Korean or English`}
      >
        <Sparkles size={15} />
        <span className="hide-md">AI Director</span>
        <kbd className="sc-kbd director-toggle__kbd">{MOD === '⌘' ? '⌘K' : 'Ctrl K'}</kbd>
      </button>

      <ShareMenu />

      <button type="button" className="sc-btn sc-btn--primary" onClick={() => actions.setExportOpen(true)}>
        <Download size={15} />
        Export
      </button>
    </header>
  );
}
