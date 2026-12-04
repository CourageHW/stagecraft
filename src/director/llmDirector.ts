import { TEMPLATE_META_LIST, getSlideDataUrl } from '../core';
import type { SceneDocument, SlideMedia } from '../core/types';
import { applySceneOperations } from './operations';
import type { DirectorProviderConfig, DirectorProviderId, DirectorResponse, SceneOperation } from './types';

export const PROVIDER_DEFAULTS: Record<
  DirectorProviderId,
  { label: string; defaultModel: string; defaultBaseUrl?: string; supportsVision: boolean; requiresKey: boolean }
> = {
  local: { label: 'Local Engine (Free)', defaultModel: 'deterministic-v1', supportsVision: false, requiresKey: false },
  openai: { label: 'OpenAI', defaultModel: 'gpt-4.1', defaultBaseUrl: 'https://api.openai.com/v1', supportsVision: true, requiresKey: true },
  anthropic: { label: 'Anthropic Claude', defaultModel: 'claude-sonnet-5-5', defaultBaseUrl: 'https://api.anthropic.com/v1', supportsVision: true, requiresKey: true },
  gemini: { label: 'Google Gemini', defaultModel: 'gemini-2.5-flash', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', supportsVision: true, requiresKey: true },
  ollama: { label: 'Ollama (Local)', defaultModel: 'llama3.2-vision', defaultBaseUrl: 'http://localhost:11434/v1', supportsVision: true, requiresKey: false },
};

/* ------------------------------------------------------------------ */
/* Prompting                                                           */
/* ------------------------------------------------------------------ */

const OPERATION_SCHEMA = `SceneOperation (JSON objects, "type" discriminates):
- {"type":"switch_template","templateId":"keynote-glide"|"ios-revenue-hook"|"search-opener"|"kinetic-metrics"|"before-after-wipe","preserveMedia"?:boolean}
- {"type":"set_title","title":string}
- {"type":"set_aspect_ratio","aspectRatio":"16:9"|"9:16"|"1:1"|"readme"}
- {"type":"set_device_frame","deviceFrame":"macos-dark"|"arc-browser"|"iphone-pro"|"floating-glass"|"none","browserUrl"?:string}
- {"type":"set_backdrop","preset":"obsidian-aurora"|"warm-studio"|"editorial-sand"|"sunset-ray"|"blueprint-noir"|"emerald-carbon"|"titanium-mist"|"custom","primaryColor"?:"#rrggbb","secondaryColor"?:"#rrggbb","accentColor"?:"#rrggbb","paddingRatio"?:0.06-0.28}
- {"type":"set_timing","durationSec"?:3-20,"fps"?:30|60}
- {"type":"set_polish","shadowIntensity"?:0-1,"glassReflection"?:0-1,"motionBlur"?:0-1,"watermarkEnabled"?:boolean,"watermarkText"?:string}
- {"type":"add_camera_keyframe","timeSec":number,"zoom":0.75-3.2,"focusX":0.05-0.95,"focusY":0.05-0.95,"rotateXDeg"?:-35..35,"rotateYDeg"?:-35..35,"rotateZDeg"?:-20..20,"springPreset"?:"silky"|"snappy"|"bouncy"|"cinema"}
- {"type":"add_cursor_click","timeSec":number,"x":0-1,"y":0-1,"clicked"?:boolean,"style"?:"pointer"|"hand"}
- {"type":"add_overlay","kind":"notification-card"|"search-bar"|"metric-badge"|"callout-pill"|"wipe-compare","startSec":number,"endSec":number,"position":{"x":0-1,"y":0-1},"title":string,"subtitle"?:string,"appName"?:string,"badgeText"?:string,"accentColor"?:"#rrggbb","icon"?:"stripe"|"star"|"bolt"|"check"|"bell"|"search"|"trend","typingQuery"?:string,"metricValue"?:number,"metricPrefix"?:string,"metricSuffix"?:string,"comparisonRatio"?:0-1}
- {"type":"clear_overlays","kind"?:<overlay kind>}
- {"type":"set_all_springs","springPreset":"silky"|"snappy"|"bouncy"|"cinema"}
- {"type":"apply_storyboard","cameraTrack":[{"timeSec","zoom","focusX","focusY","rotateXDeg","rotateYDeg","rotateZDeg","spring":"silky"|"snappy"|"bouncy"|"cinema"}],"cursorTrack"?:[{"timeSec","x","y","clicked"?,"visible"?,"style"?}],"overlayTrack"?:[<add_overlay fields without "type">]}`;

export function buildSystemPrompt(vision: boolean): string {
  return [
    'You are Stagecraft Director, a senior motion designer who choreographs cinematic 3D product-launch videos (Apple Keynote, Screen Studio, Rotato style).',
    'You edit a scene by returning SceneOperation objects. Coordinates: focusX/focusY and cursor x/y are normalized 0..1 on the device SCREEN (0,0 = top-left). Overlay position is normalized on the whole STAGE.',
    vision
      ? 'A screenshot of the active slide is attached. Inspect its real UI: locate charts, buttons, KPIs, search fields and headings, and aim camera zooms / cursor clicks at their exact normalized coordinates. Base overlay copy on what the product actually shows.'
      : 'No screenshot is attached; rely on the scene summary and sensible layout conventions.',
    'Choreography rules: keep timeSec inside 0..durationSec, leave ~1s between big camera moves, return to a calm wide pose near the end for a seamless loop, prefer zoom 1.3-2.2 for detail shots, and lead cursor clicks with a camera move ~0.3s earlier.',
    'Reply in the same language as the user (Korean if they write Korean).',
    OPERATION_SCHEMA,
    'Respond with ONLY a JSON object, no prose: {"reply": string (1-2 sentences describing what you did), "operations": SceneOperation[], "suggestions": string[] (2-3 short follow-up prompts)}.',
  ].join('\n\n');
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export function summarizeScene(doc: SceneDocument): string {
  const active = doc.slides.find((s) => s.id === doc.activeSlideId);
  const template = TEMPLATE_META_LIST.find((t) => t.id === doc.templateId)?.name ?? doc.templateId;
  const lines = [
    `Title: ${doc.title} | Template: ${template} | ${doc.durationSec}s @ ${doc.fps}fps | Aspect ${doc.aspectRatio}`,
    `Frame: ${doc.deviceFrame}${doc.browserUrl ? ` (${doc.browserUrl})` : ''} | Backdrop: ${doc.background.preset} | Shadow ${r2(doc.shadowIntensity)} Reflection ${r2(doc.glassReflection)} Blur ${r2(doc.motionBlur)}`,
    `Active slide: ${active ? `${active.label} (${active.kind === 'image' ? 'user screenshot' : `demo ${active.proceduralTheme}`}, ${active.naturalWidth}x${active.naturalHeight})` : 'none'}; slides: ${doc.slides.map((s) => s.id).join(', ')}`,
    `Camera: ${doc.cameraTrack.map((k) => `${r2(k.timeSec)}s z${r2(k.zoom)} f(${r2(k.focusX)},${r2(k.focusY)}) r(${r2(k.rotateXDeg)},${r2(k.rotateYDeg)},${r2(k.rotateZDeg)}) ${k.spring.preset}`).join('; ') || 'none'}`,
    `Cursor: ${doc.cursorTrack.map((k) => `${r2(k.timeSec)}s (${r2(k.x)},${r2(k.y)})${k.clicked ? ' click' : ''}`).join('; ') || 'none'}`,
    `Overlays: ${doc.overlayTrack.map((o) => `${o.kind} "${o.title}" ${r2(o.startSec)}-${r2(o.endSec)}s`).join('; ') || 'none'}`,
  ];
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Vision                                                              */
/* ------------------------------------------------------------------ */

export interface VisionImage {
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  base64: string;
  dataUrl: string;
}

const RASTER_DATA_URL = /^data:(image\/(?:png|jpe?g|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

export function parseRasterDataUrl(dataUrl: string): VisionImage | null {
  const m = RASTER_DATA_URL.exec(dataUrl.trim());
  if (!m) return null;
  const mediaType = m[1].toLowerCase().replace('image/jpg', 'image/jpeg') as VisionImage['mediaType'];
  const base64 = m[2].replace(/\s+/g, '');
  return { mediaType, base64, dataUrl: `data:${mediaType};base64,${base64}` };
}

/** Downscales very large screenshots (vision APIs reject >5 MB / prefer ≤1568px). Best-effort; returns input on any failure. */
async function downscaleForVision(img: VisionImage): Promise<VisionImage> {
  const MAX_EDGE = 1568;
  const MAX_BASE64 = 3_500_000;
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return img;
  try {
    const bytes = Uint8Array.from(atob(img.base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: img.mediaType }));
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale >= 1 && img.base64.length <= MAX_BASE64) return img;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return img;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return parseRasterDataUrl(canvas.toDataURL('image/jpeg', 0.88)) ?? img;
  } catch {
    return img;
  }
}

export async function extractVisionImage(slide: SlideMedia | undefined): Promise<VisionImage | null> {
  if (!slide) return null;
  let url = '';
  try {
    url = getSlideDataUrl(slide);
  } catch {
    return null;
  }
  const parsed = url ? parseRasterDataUrl(url) : null;
  return parsed ? downscaleForVision(parsed) : null;
}

/* ------------------------------------------------------------------ */
/* JSON extraction                                                     */
/* ------------------------------------------------------------------ */

export interface DirectorPayload {
  reply: string;
  operations: SceneOperation[];
  suggestions: string[];
}

function balancedObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** Extracts the director JSON from raw JSON, a ```json fenced block, or prose around a JSON object. */
export function extractDirectorJson(text: string): DirectorPayload {
  const candidates: string[] = [];
  const trimmed = text.trim();
  candidates.push(trimmed);
  for (const m of trimmed.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) candidates.push(m[1].trim());
  const obj = balancedObject(trimmed);
  if (obj) candidates.push(obj);
  for (const c of candidates) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(c);
    } catch {
      continue;
    }
    if (Array.isArray(parsed)) return { reply: '', operations: parsed as SceneOperation[], suggestions: [] };
    if (parsed && typeof parsed === 'object') {
      const p = parsed as Record<string, unknown>;
      const ops = p.operations ?? p.ops ?? p.sceneOperations;
      return {
        reply: typeof p.reply === 'string' ? p.reply : typeof p.message === 'string' ? p.message : '',
        operations: Array.isArray(ops) ? (ops as SceneOperation[]) : [],
        suggestions: Array.isArray(p.suggestions) ? p.suggestions.filter((s): s is string => typeof s === 'string').slice(0, 4) : [],
      };
    }
  }
  throw new Error('The model did not return valid director JSON ({"reply","operations","suggestions"}). Try again or switch models.');
}

/* ------------------------------------------------------------------ */
/* Provider adapters                                                   */
/* ------------------------------------------------------------------ */

interface ProviderRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  readText: (json: unknown) => string;
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');
const get = (o: unknown, path: (string | number)[]): unknown =>
  path.reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string | number, unknown>)[k] : undefined), o);

function openAiCompatible(config: DirectorProviderConfig, system: string, user: string, image: VisionImage | null, jsonMode: boolean): ProviderRequest {
  const base = trimSlash(config.baseUrl || PROVIDER_DEFAULTS[config.provider].defaultBaseUrl!);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const content = image
    ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: image.dataUrl, detail: 'high' } }]
    : user;
  return {
    url: `${base}/chat/completions`,
    headers,
    body: {
      model: config.model,
      temperature: 0.2,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    },
    readText: (json) => {
      const c = get(json, ['choices', 0, 'message', 'content']);
      if (typeof c === 'string') return c;
      if (Array.isArray(c)) return c.map((p) => (typeof p === 'string' ? p : (p as { text?: string }).text ?? '')).join('');
      return '';
    },
  };
}

function anthropicRequest(config: DirectorProviderConfig, system: string, user: string, image: VisionImage | null): ProviderRequest {
  const base = trimSlash(config.baseUrl || PROVIDER_DEFAULTS.anthropic.defaultBaseUrl!);
  const content: unknown[] = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.base64 } });
  content.push({ type: 'text', text: user });
  return {
    url: `${base}/messages`,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: { model: config.model, max_tokens: 4096, system, messages: [{ role: 'user', content }] },
    readText: (json) => {
      const blocks = get(json, ['content']);
      return Array.isArray(blocks)
        ? blocks.filter((b) => b && (b as { type?: string }).type === 'text').map((b) => (b as { text: string }).text).join('')
        : '';
    },
  };
}

function geminiRequest(config: DirectorProviderConfig, system: string, user: string, image: VisionImage | null): ProviderRequest {
  const base = trimSlash(config.baseUrl || PROVIDER_DEFAULTS.gemini.defaultBaseUrl!);
  const model = config.model.replace(/^models\//, '');
  const parts: unknown[] = [{ text: user }];
  if (image) parts.push({ inlineData: { mimeType: image.mediaType, data: image.base64 } });
  return {
    url: `${base}/models/${encodeURIComponent(model)}:generateContent`,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    },
    readText: (json) => {
      const ps = get(json, ['candidates', 0, 'content', 'parts']);
      return Array.isArray(ps) ? ps.map((p) => (p as { text?: string }).text ?? '').join('') : '';
    },
  };
}

function errorMessageFrom(body: string): string {
  try {
    const j = JSON.parse(body) as unknown;
    const msg = get(j, ['error', 'message']) ?? get(j, ['message']) ?? get(j, ['error']);
    if (typeof msg === 'string') return msg;
  } catch { /* plain-text body */ }
  return body.slice(0, 240).trim();
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/**
 * Bring-your-own-key multimodal director. Sends the scene summary (and, when enabled,
 * the active slide screenshot) to the chosen provider, then validates the returned
 * operations through applySceneOperations so the scene can never be corrupted.
 */
export async function runByokDirector(
  doc: SceneDocument,
  prompt: string,
  config: DirectorProviderConfig,
  signal?: AbortSignal,
): Promise<DirectorResponse> {
  const meta = PROVIDER_DEFAULTS[config.provider];
  if (!meta || config.provider === 'local') {
    throw new Error(`Unsupported BYOK provider "${String(config.provider)}". Use the Local Engine instead.`);
  }
  if (meta.requiresKey && !config.apiKey?.trim()) {
    throw new Error(`${meta.label} API key is missing. Add your key in Director settings or switch to the free Local Engine.`);
  }
  if (!prompt?.trim()) throw new Error('Describe what you want the director to do.');
  const resolved: DirectorProviderConfig = { ...config, apiKey: config.apiKey?.trim() ?? '', model: config.model?.trim() || meta.defaultModel };

  const active = doc.slides.find((s) => s.id === doc.activeSlideId);
  const image = resolved.includeVision && meta.supportsVision ? await extractVisionImage(active) : null;
  const system = buildSystemPrompt(!!image);
  const user = `Current scene:\n${summarizeScene(doc)}\n\nDirection from the user:\n${prompt.trim()}\n\nReturn the JSON object now.`;

  const request =
    resolved.provider === 'anthropic' ? anthropicRequest(resolved, system, user, image)
    : resolved.provider === 'gemini' ? geminiRequest(resolved, system, user, image)
    : openAiCompatible(resolved, system, user, image, resolved.provider === 'openai');

  let res: Response;
  try {
    res = await fetch(request.url, { method: 'POST', headers: request.headers, body: JSON.stringify(request.body), signal });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') throw err;
    const hint = resolved.provider === 'ollama' ? ' Is Ollama running (OLLAMA_ORIGINS set for browser access)?' : '';
    throw new Error(`${meta.label} request failed: ${(err as Error)?.message ?? String(err)}.${hint}`);
  }
  const raw = await res.text();
  if (!res.ok) {
    const detail = errorMessageFrom(raw);
    const authHint = res.status === 401 || res.status === 403 ? ' Check that your API key is valid.' : '';
    throw new Error(`${meta.label} request failed (HTTP ${res.status})${detail ? `: ${detail}` : ''}.${authHint}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`${meta.label} returned a non-JSON response.`);
  }
  const text = request.readText(json);
  if (!text.trim()) throw new Error(`${meta.label} returned an empty response.`);
  const payload = extractDirectorJson(text);
  const result = applySceneOperations(doc, payload.operations);
  const ko = /[가-힣]/.test(prompt);
  let reply = payload.reply.trim() || (result.appliedLabels.length
    ? (ko ? `${result.appliedLabels.length}가지 연출을 적용했어요.` : `Applied ${result.appliedLabels.length} change(s).`)
    : (ko ? '적용할 변경이 없었어요.' : 'No changes were needed.'));
  if (result.warnings.length) reply += ko ? ` (건너뜀: ${result.warnings.slice(0, 2).join(' ')})` : ` (Skipped: ${result.warnings.slice(0, 2).join(' ')})`;
  return {
    doc: result.doc,
    operations: payload.operations,
    appliedLabels: result.appliedLabels,
    reply,
    suggestions: payload.suggestions,
    providerUsed: resolved.provider,
    usedVision: !!image,
  };
}
