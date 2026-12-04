import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, Download, Film, FileCode, Github, Image as ImageIcon, Terminal, X } from 'lucide-react';
import {
  ASPECT_DIMENSIONS,
  computeExportDimensions,
  type ExportResolutionScale,
  type SvgExportResult,
  type VideoExportResult,
} from '../core';
import {
  downloadBlob,
  encodeSceneToUrlParam,
  exportSceneAnimatedSvg,
  exportScenePng,
  exportSceneVideo,
  serializeSceneJson,
} from '../exporters';
import { copyText, formatBytes, formatTimecode, slugify } from '../state/format';
import { actions, studioStore, toast, useStudio } from '../state/useStudioStore';
import { Pills, Slider } from './controls';

type Tab = 'video' | 'svg' | 'png' | 'json';

const TABS: { id: Tab; label: string; sub: string; icon: ReactNode }[] = [
  { id: 'video', label: 'Video', sub: 'MP4 · WebM', icon: <Film size={16} /> },
  { id: 'svg', label: 'Animated SVG', sub: 'GitHub zero-JS', icon: <Github size={16} /> },
  { id: 'png', label: 'PNG Still', sub: '4× Retina', icon: <ImageIcon size={16} /> },
  { id: 'json', label: 'CLI / JSON', sub: 'Scene file', icon: <Terminal size={16} /> },
];

function errMsg(err: unknown) {
  return err instanceof Error ? err.message : String(err);
}

/* ------------------------------------------------------------------ */
/* Video                                                               */
/* ------------------------------------------------------------------ */

function VideoPane() {
  const doc = useStudio((s) => s.doc);
  const [format, setFormat] = useState<'mp4' | 'webm'>('mp4');
  const [resolution, setResolution] = useState<ExportResolutionScale>('1080p');
  const [fps, setFps] = useState<30 | 60>(doc.fps);
  const [progress, setProgress] = useState<{ p: number; f: number; total: number } | null>(null);
  const [result, setResult] = useState<VideoExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startedAt = useRef(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  const dims = computeExportDimensions(doc.aspectRatio, resolution);
  const totalFrames = Math.round(doc.durationSec * fps);
  const busy = progress !== null;

  const start = async () => {
    setError(null);
    setResult(null);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    startedAt.current = performance.now();
    setProgress({ p: 0, f: 0, total: totalFrames });
    try {
      const res = await exportSceneVideo(studioStore.getState().doc, {
        format,
        resolution,
        fps,
        signal: ctrl.signal,
        onProgress: (p, f, total) => setProgress({ p, f, total }),
      });
      setResult(res);
      downloadBlob(res.blob, res.filename);
      toast('Video exported', 'success', `${res.filename} · ${formatBytes(res.blob.size)}`);
    } catch (err) {
      if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        toast('Export cancelled', 'info');
      } else {
        setError(errMsg(err));
      }
    } finally {
      abortRef.current = null;
      setProgress(null);
    }
  };

  const elapsed = busy ? (performance.now() - startedAt.current) / 1000 : 0;
  const eta = busy && progress && progress.p > 0.02 ? (elapsed / progress.p) * (1 - progress.p) : null;

  return (
    <div className="xp-pane">
      <div className="xp-opts">
        <div className="xp-opt">
          <span className="xp-opt__label">Container / Codec</span>
          <Pills
            value={format}
            onChange={setFormat}
            ariaLabel="Video format"
            options={[
              { value: 'mp4', label: 'MP4 · H.264' },
              { value: 'webm', label: 'WebM · VP9' },
            ]}
          />
        </div>
        <div className="xp-opt">
          <span className="xp-opt__label">Resolution</span>
          <Pills
            value={resolution}
            onChange={setResolution}
            ariaLabel="Resolution"
            options={[
              { value: '720p', label: '720p' },
              { value: '1080p', label: '1080p' },
              { value: '4k', label: '4K' },
            ]}
          />
        </div>
        <div className="xp-opt">
          <span className="xp-opt__label">Frame rate</span>
          <Pills
            value={fps}
            onChange={setFps}
            ariaLabel="Frame rate"
            options={[
              { value: 30, label: '30 fps' },
              { value: 60, label: '60 fps' },
            ]}
          />
        </div>
      </div>

      <dl className="xp-spec">
        <div>
          <dt>Output</dt>
          <dd>
            {dims.width}×{dims.height}
          </dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{formatTimecode(doc.durationSec)}</dd>
        </div>
        <div>
          <dt>Frames</dt>
          <dd>{totalFrames}</dd>
        </div>
        <div>
          <dt>Engine</dt>
          <dd>{typeof VideoEncoder !== 'undefined' ? 'WebCodecs' : 'MediaRecorder'}</dd>
        </div>
      </dl>

      {busy && progress && (
        <div className="xp-progress" role="progressbar" aria-valuenow={Math.round(progress.p * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="xp-progress__track">
            <div className="xp-progress__fill" style={{ width: `${progress.p * 100}%` }} />
          </div>
          <div className="xp-progress__meta mono">
            <span>{Math.round(progress.p * 100).toString().padStart(3, ' ')}%</span>
            <span>
              frame {progress.f}/{progress.total || totalFrames}
            </span>
            <span>{eta !== null ? `~${eta.toFixed(1)}s left` : 'encoding…'}</span>
          </div>
        </div>
      )}

      {result && !busy && (
        <div className="xp-result">
          <Check size={15} />
          <span>
            <b>{result.filename}</b> · {formatBytes(result.blob.size)} · {result.width}×{result.height} · {result.engineUsed}
          </span>
          <button type="button" className="sc-btn sc-btn--ghost" onClick={() => downloadBlob(result.blob, result.filename)}>
            <Download size={14} /> Again
          </button>
        </div>
      )}
      {error && <div className="xp-error">{error}</div>}

      <footer className="xp-actions">
        {busy ? (
          <button type="button" className="sc-btn sc-btn--danger" onClick={() => abortRef.current?.abort()}>
            <X size={15} /> Cancel export
          </button>
        ) : (
          <button type="button" className="sc-btn sc-btn--primary sc-btn--lg" onClick={start}>
            <Film size={15} /> Render {format.toUpperCase()}
          </button>
        )}
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Animated SVG                                                        */
/* ------------------------------------------------------------------ */

function SvgPane() {
  const doc = useStudio((s) => s.doc);
  const base = ASPECT_DIMENSIONS[doc.aspectRatio];
  const [width, setWidth] = useState(Math.min(1280, base.width));
  const [steps, setSteps] = useState(24);
  const [adaptive, setAdaptive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SvgExportResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const height = Math.round((width / base.width) * base.height);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await exportSceneAnimatedSvg(studioStore.getState().doc, {
        width,
        height,
        keyframeSteps: steps,
        responsiveColorScheme: adaptive,
      });
      setResult(res);
      setPreviewUrl(URL.createObjectURL(res.blob));
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const filename = result?.filename || `${slugify(doc.title)}.svg`;
  const markdown = `<p align="center">\n  <img src="./assets/${filename}" alt="${doc.title.replace(/"/g, '&quot;')}" width="100%" />\n</p>`;
  const sizeClass = result ? (result.byteLength > 10 * 1024 * 1024 ? 'is-bad' : result.byteLength > 2 * 1024 * 1024 ? 'is-warn' : 'is-good') : '';

  return (
    <div className="xp-pane">
      <div className="xp-opts">
        <div className="xp-opt xp-opt--slider">
          <Slider label="Width" value={width} min={480} max={1920} step={16} format={(v) => `${v}×${Math.round((v / base.width) * base.height)}`} onChange={setWidth} accent="cyan" />
        </div>
        <div className="xp-opt xp-opt--slider">
          <Slider label="Keyframe steps" value={steps} min={8} max={60} step={1} format={(v) => `${v}`} onChange={setSteps} />
        </div>
        <div className="xp-opt">
          <span className="xp-opt__label">Frame border</span>
          <Pills
            value={adaptive ? 'adaptive' : 'fixed'}
            onChange={(v) => setAdaptive(v === 'adaptive')}
            ariaLabel="Color scheme"
            options={[
              { value: 'adaptive', label: 'Light/Dark adaptive' },
              { value: 'fixed', label: 'Fixed' },
            ]}
          />
        </div>
      </div>

      <div className="xp-svg">
        <div className="xp-svg__preview">
          {previewUrl ? (
            <img src={previewUrl} alt="Animated SVG preview" />
          ) : (
            <div className="xp-svg__placeholder">
              <FileCode size={22} />
              <span>No scripts · no external URLs · pure CSS + SMIL</span>
              <small>Renders inside GitHub’s camo &lt;img&gt; proxy</small>
            </div>
          )}
        </div>
        <div className="xp-svg__side">
          <div className={`xp-bytes ${sizeClass}`}>
            <span className="xp-bytes__num mono">{result ? formatBytes(result.byteLength) : '—'}</span>
            <span className="xp-bytes__label">{result ? `${result.width}×${result.height} · GitHub limit 10 MB` : 'byte size'}</span>
          </div>
          <pre className="xp-code">{markdown}</pre>
          <div className="xp-svg__btns">
            <button
              type="button"
              className="sc-btn sc-btn--ghost"
              disabled={!result}
              onClick={async () => toast((await copyText(markdown)) ? 'README markdown copied' : 'Clipboard unavailable', 'success')}
            >
              <Copy size={14} /> Copy README Markdown
            </button>
            <button type="button" className="sc-btn sc-btn--ghost" disabled={!result} onClick={() => result && downloadBlob(result.blob, filename)}>
              <Download size={14} /> Download .svg
            </button>
          </div>
        </div>
      </div>
      {error && <div className="xp-error">{error}</div>}

      <footer className="xp-actions">
        <button type="button" className="sc-btn sc-btn--primary sc-btn--lg" onClick={generate} disabled={busy}>
          <Github size={15} /> {busy ? 'Compiling SVG…' : result ? 'Regenerate preview' : 'Generate live preview'}
        </button>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PNG                                                                 */
/* ------------------------------------------------------------------ */

function PngPane() {
  const doc = useStudio((s) => s.doc);
  const timeSec = useStudio((s) => s.timeSec);
  const [scale, setScale] = useState<1 | 2 | 4>(4);
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<{ url: string; blob: Blob; name: string; w: number; h: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = ASPECT_DIMENSIONS[doc.aspectRatio];

  const render = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await exportScenePng(studioStore.getState().doc, studioStore.getState().timeSec, { scale });
      setShot({ url: res.dataUrl, blob: res.blob, name: res.filename, w: res.width, h: res.height });
      downloadBlob(res.blob, res.filename);
      toast('PNG exported', 'success', `${res.width}×${res.height} · ${formatBytes(res.blob.size)}`);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="xp-pane">
      <div className="xp-opts">
        <div className="xp-opt">
          <span className="xp-opt__label">Pixel density</span>
          <Pills
            value={scale}
            onChange={setScale}
            ariaLabel="PNG scale"
            options={[
              { value: 1, label: '1×' },
              { value: 2, label: '2×' },
              { value: 4, label: '4× Retina' },
            ]}
          />
        </div>
        <div className="xp-opt">
          <span className="xp-opt__label">Frame at playhead</span>
          <span className="xp-opt__value mono">{formatTimecode(timeSec)}</span>
        </div>
        <div className="xp-opt">
          <span className="xp-opt__label">Base canvas</span>
          <span className="xp-opt__value mono">
            {base.width}×{base.height} · {scale}×
          </span>
        </div>
      </div>
      {shot && (
        <div className="xp-png">
          <img src={shot.url} alt="PNG still preview" />
          <span className="mono">
            {shot.w}×{shot.h} · {formatBytes(shot.blob.size)}
          </span>
        </div>
      )}
      {error && <div className="xp-error">{error}</div>}
      <footer className="xp-actions">
        <button type="button" className="sc-btn sc-btn--primary sc-btn--lg" onClick={render} disabled={busy}>
          <ImageIcon size={15} /> {busy ? 'Rendering…' : `Export ${scale}× PNG`}
        </button>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* JSON / CLI                                                          */
/* ------------------------------------------------------------------ */

function JsonPane() {
  const doc = useStudio((s) => s.doc);
  const json = serializeSceneJson(doc);
  const name = `${slugify(doc.title)}.scene.json`;
  const aspect = doc.aspectRatio;
  const cli = [
    `# render the exact scene headlessly`,
    `npx stagecraft render --input ./${name} -o ./assets/${slugify(doc.title)}.svg`,
    `npx stagecraft render --preset ${doc.templateId} --aspect ${aspect} --image ./shot.png -o hero.png`,
    `npx stagecraft presets`,
  ].join('\n');

  const shareLink = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('scene', encodeSceneToUrlParam(doc));
      return url.toString();
    } catch {
      return null;
    }
  };

  return (
    <div className="xp-pane">
      <div className="xp-json">
        <div className="xp-json__col">
          <span className="xp-opt__label">Scene JSON · {formatBytes(json.length)}</span>
          <pre className="xp-code xp-code--tall">{json.length > 24_000 ? `${json.slice(0, 24_000)}\n… (${formatBytes(json.length)} total)` : json}</pre>
        </div>
        <div className="xp-json__col">
          <span className="xp-opt__label">Headless CLI</span>
          <pre className="xp-code">{cli}</pre>
          <div className="xp-svg__btns">
            <button type="button" className="sc-btn sc-btn--ghost" onClick={async () => toast((await copyText(cli)) ? 'CLI commands copied' : 'Clipboard unavailable', 'success')}>
              <Terminal size={14} /> Copy CLI
            </button>
            <button
              type="button"
              className="sc-btn sc-btn--ghost"
              onClick={async () => {
                const link = shareLink();
                if (!link) return toast('Could not build link', 'error');
                toast((await copyText(link)) ? 'Share link copied' : 'Clipboard unavailable', 'success', formatBytes(link.length));
              }}
            >
              <Copy size={14} /> Copy share link
            </button>
          </div>
        </div>
      </div>
      <footer className="xp-actions">
        <button type="button" className="sc-btn sc-btn--ghost" onClick={async () => toast((await copyText(json)) ? 'Scene JSON copied' : 'Clipboard unavailable', 'success')}>
          <Copy size={14} /> Copy JSON
        </button>
        <button type="button" className="sc-btn sc-btn--primary sc-btn--lg" onClick={() => downloadBlob(new Blob([json], { type: 'application/json' }), name)}>
          <Download size={15} /> Download {name}
        </button>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal shell                                                         */
/* ------------------------------------------------------------------ */

export function ExportModal() {
  const open = useStudio((s) => s.exportOpen);
  const doc = useStudio((s) => s.doc);
  const [tab, setTab] = useState<Tab>('video');
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') actions.setExportOpen(false);
    };
    window.addEventListener('keydown', onKey);
    dialogRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const dims = ASPECT_DIMENSIONS[doc.aspectRatio];

  return (
    <div className="xp-backdrop" onPointerDown={(e) => e.target === e.currentTarget && actions.setExportOpen(false)}>
      <div className="xp-modal" role="dialog" aria-modal="true" aria-labelledby="xp-title" tabIndex={-1} ref={dialogRef}>
        <header className="xp-head">
          <div>
            <h2 id="xp-title">Export Studio</h2>
            <p className="mono">
              {doc.title} · {dims.shortLabel} · {formatTimecode(doc.durationSec)} · {doc.fps}fps
            </p>
          </div>
          <button type="button" className="sc-icon-btn" onClick={() => actions.setExportOpen(false)} aria-label="Close export">
            <X size={16} />
          </button>
        </header>
        <div className="xp-body">
          <nav className="xp-tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={`xp-tab ${tab === t.id ? 'is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                <span className="xp-tab__icon">{t.icon}</span>
                <span className="xp-tab__text">
                  <b>{t.label}</b>
                  <small>{t.sub}</small>
                </span>
              </button>
            ))}
          </nav>
          <div className="xp-content">
            {/* Panes stay mounted so a running render survives tab switches. */}
            <div hidden={tab !== 'video'}>
              <VideoPane />
            </div>
            <div hidden={tab !== 'svg'}>
              <SvgPane />
            </div>
            <div hidden={tab !== 'png'}>
              <PngPane />
            </div>
            {tab === 'json' && <JsonPane />}
          </div>
        </div>
      </div>
    </div>
  );
}
