import { getSlideDataUrl, type AspectRatioPreset, type SceneDocument, type SlideMedia } from '../core';

export type VideoGenProviderId = 'gemini-veo' | 'fal-ai' | 'custom';

export interface VideoGenConfig {
  provider: VideoGenProviderId;
  apiKey: string;
  model: string;
  customEndpoint?: string;
  durationSec?: number;
}

export interface VideoGenProgress {
  stage: 'preparing' | 'submitting' | 'generating' | 'downloading' | 'ready';
  percent: number;
  message: string;
}

export interface VideoGenResult {
  videoUrl: string;
  posterDataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  durationSec: number;
  provider: VideoGenProviderId;
  refinedPrompt: string;
}

export const VIDEO_GEN_PROVIDERS: Record<
  VideoGenProviderId,
  { label: string; defaultModel: string; keyPlaceholder: string; requiresKey: boolean; hint: string }
> = {
  'gemini-veo': {
    label: 'Google Veo (Gemini)',
    defaultModel: 'veo-2.0-generate-001',
    keyPlaceholder: 'AIza…',
    requiresKey: true,
    hint: 'Direct browser call to Gemini Veo Image-to-Video API',
  },
  'fal-ai': {
    label: 'fal.ai (Kling / Wan)',
    defaultModel: 'fal-ai/kling-video/v2/master/image-to-video',
    keyPlaceholder: 'fal-key-id:secret…',
    requiresKey: true,
    hint: 'Queue Kling v2, Wan 2.1, or Luma directly from browser',
  },
  custom: {
    label: 'Custom / ComfyUI',
    defaultModel: 'wan2.1-i2v',
    keyPlaceholder: 'Optional Bearer token',
    requiresKey: false,
    hint: 'POST { prompt, imageDataUrl, aspectRatio, durationSec } → { videoUrl }',
  },
};

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Cancelled', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Cancelled', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl);
  if (!m) return null;
  return { mimeType: m[1].toLowerCase(), base64: m[2] };
}

function mapAspectForI2V(aspect: AspectRatioPreset): '16:9' | '9:16' | '1:1' {
  if (aspect === '9:16') return '9:16';
  if (aspect === '1:1') return '1:1';
  return '16:9';
}

/**
 * Crafts a cinema-grade Image-to-Video motion prompt from Korean or English user input,
 * keeping camera framing coherent with Stagecraft's 3D stage.
 */
export function craftImageToVideoPrompt(userPrompt: string, doc: SceneDocument): string {
  const clean = userPrompt.trim();
  const lower = clean.toLowerCase();
  const isCoffee =
    /커피|에스프레소|추출|크레마|스팀|따라|라떼|카페|coffee|espresso|pour|crema|steam|brew/i.test(clean);
  const isProduct =
    /헤드폰|제품|광택|금속|티타늄|시계|신발|headphone|product|metal|titanium|watch|luxury|studio/i.test(clean);

  if (isCoffee) {
    return (
      'Photorealistic Apple-grade commercial macro shot: rich golden tiger-striped espresso steadily pouring from the portafilter into the glass cup, swirling velvety crema rising gently, delicate translucent steam wisps curling upward in warm chiaroscuro studio lighting, locked subtle tripod micro-drift, natural physics, 24fps cinema quality.' +
      (lower.length > 0 ? ` Direction: ${clean}` : '')
    );
  }
  if (isProduct) {
    return (
      'Photorealistic luxury studio product commercial: subtle traveling tungsten and cool cyan rim light gliding across machined brushed metal edges, soft micro-parallax depth of field, delicate floating studio dust motes, crisp reflections, ultra-clean commercial finish.' +
      (lower.length > 0 ? ` Direction: ${clean}` : '')
    );
  }
  const titleHint = doc.title ? ` Subject context: ${doc.title}.` : '';
  return `Photorealistic Apple-grade commercial motion bringing this still frame to life naturally with smooth physical movement, subtle studio lighting shift, crisp detail preservation, zero text distortion.${titleHint} Direction: ${clean || 'Subtle realistic commercial motion.'}`;
}

export async function extractVideoPosterAndMeta(
  videoUrl: string,
  fallbackPoster = '',
  fallbackW = 1280,
  fallbackH = 720,
): Promise<{ naturalWidth: number; naturalHeight: number; durationSec: number; posterDataUrl: string }> {
  if (typeof document === 'undefined' || (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))) {
    return { naturalWidth: fallbackW, naturalHeight: fallbackH, durationSec: 5, posterDataUrl: fallbackPoster };
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';
    video.preload = 'auto';
    let settled = false;
    const finish = (meta: { naturalWidth: number; naturalHeight: number; durationSec: number; posterDataUrl: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.src = '';
      resolve(meta);
    };
    const timer = setTimeout(
      () => finish({ naturalWidth: fallbackW, naturalHeight: fallbackH, durationSec: 5, posterDataUrl: fallbackPoster }),
      5000,
    );
    video.onerror = () =>
      finish({ naturalWidth: fallbackW, naturalHeight: fallbackH, durationSec: 5, posterDataUrl: fallbackPoster });
    video.onloadeddata = () => {
      const w = video.videoWidth || fallbackW;
      const h = video.videoHeight || fallbackH;
      const dur = Number.isFinite(video.duration) && video.duration > 0.1 ? video.duration : 5;
      let poster = fallbackPoster;
      try {
        const c = document.createElement('canvas');
        c.width = Math.min(1280, w);
        c.height = Math.round((c.width * h) / w);
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, c.width, c.height);
          poster = c.toDataURL('image/jpeg', 0.84);
        }
      } catch {
        /* cross-origin video canvas taint fallback */
      }
      finish({ naturalWidth: w, naturalHeight: h, durationSec: dur, posterDataUrl: poster });
    };
    video.src = videoUrl;
    try {
      video.load();
    } catch {
      finish({ naturalWidth: fallbackW, naturalHeight: fallbackH, durationSec: 5, posterDataUrl: fallbackPoster });
    }
  });
}

async function runGeminiVeo(
  imageDataUrl: string,
  refinedPrompt: string,
  doc: SceneDocument,
  config: VideoGenConfig,
  onProgress?: (p: VideoGenProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) throw new Error('Google Gemini API key is required for Veo Image-to-Video.');
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) throw new Error('Active slide must be a PNG/JPEG/WebP image to animate with Veo.');

  const model = config.model.trim() || VIDEO_GEN_PROVIDERS['gemini-veo'].defaultModel;
  onProgress?.({ stage: 'submitting', percent: 12, message: `Submitting photo to ${model}…` });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predictLongRunning?key=${encodeURIComponent(apiKey)}`;
  const startRes = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      instances: [
        {
          prompt: refinedPrompt,
          image: { bytesBase64Encoded: parsed.base64, mimeType: parsed.mimeType },
        },
      ],
      parameters: {
        aspectRatio: mapAspectForI2V(doc.aspectRatio),
        durationSeconds: Math.max(4, Math.min(8, Math.round(config.durationSec ?? 5))),
      },
    }),
  });
  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => '');
    throw new Error(`Gemini Veo request failed (${startRes.status}): ${errText.slice(0, 220)}`);
  }
  const op = (await startRes.json()) as { name?: string };
  if (!op.name) throw new Error('Gemini Veo did not return an operation name.');

  // Poll operation until done
  const maxPolls = 60;
  for (let i = 0; i < maxPolls; i++) {
    await sleep(3000, signal);
    const pct = Math.min(86, 18 + Math.round(((i + 1) / 22) * 68));
    onProgress?.({ stage: 'generating', percent: pct, message: `Veo rendering living motion (${pct}%)…` });
    const pollRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${op.name}?key=${encodeURIComponent(apiKey)}`,
      { signal },
    );
    if (!pollRes.ok) throw new Error(`Veo status poll failed (${pollRes.status})`);
    const state = (await pollRes.json()) as {
      done?: boolean;
      error?: { message?: string };
      response?: {
        generateVideoResponse?: { generatedSamples?: { video?: { uri?: string; bytesBase64Encoded?: string } }[] };
        generatedVideos?: { video?: { uri?: string; bytesBase64Encoded?: string } }[];
      };
    };
    if (state.error) throw new Error(`Veo generation error: ${state.error.message ?? 'Unknown error'}`);
    if (!state.done) continue;

    const sample =
      state.response?.generateVideoResponse?.generatedSamples?.[0]?.video ??
      state.response?.generatedVideos?.[0]?.video;
    if (sample?.bytesBase64Encoded) {
      const bin = atob(sample.bytesBase64Encoded);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      return URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    }
    if (sample?.uri) {
      onProgress?.({ stage: 'downloading', percent: 92, message: 'Downloading rendered MP4…' });
      const dlUrl = sample.uri.includes('key=')
        ? sample.uri
        : `${sample.uri}${sample.uri.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;
      const vidRes = await fetch(dlUrl, { signal });
      if (!vidRes.ok) throw new Error(`Failed to download Veo video (${vidRes.status})`);
      const blob = await vidRes.blob();
      return URL.createObjectURL(blob);
    }
    throw new Error('Veo completed but returned no video URI.');
  }
  throw new Error('Veo generation timed out after 3 minutes.');
}

async function runFalAi(
  imageDataUrl: string,
  refinedPrompt: string,
  doc: SceneDocument,
  config: VideoGenConfig,
  onProgress?: (p: VideoGenProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) throw new Error('fal.ai API key is required.');
  const model = config.model.trim() || VIDEO_GEN_PROVIDERS['fal-ai'].defaultModel;
  onProgress?.({ stage: 'submitting', percent: 12, message: `Queuing ${model} on fal.ai…` });

  const submitRes = await fetch(`https://queue.fal.run/${model}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal,
    body: JSON.stringify({
      prompt: refinedPrompt,
      image_url: imageDataUrl,
      duration: String(Math.max(5, Math.min(10, Math.round(config.durationSec ?? 5)))),
      aspect_ratio: mapAspectForI2V(doc.aspectRatio),
    }),
  });
  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => '');
    throw new Error(`fal.ai submit failed (${submitRes.status}): ${errText.slice(0, 220)}`);
  }
  const queued = (await submitRes.json()) as { status_url?: string; response_url?: string; video?: { url?: string } };
  if (queued.video?.url) return queued.video.url;
  if (!queued.status_url || !queued.response_url) {
    throw new Error('fal.ai did not return queue status URLs.');
  }

  for (let i = 0; i < 60; i++) {
    await sleep(3000, signal);
    const pct = Math.min(88, 18 + Math.round(((i + 1) / 24) * 70));
    onProgress?.({ stage: 'generating', percent: pct, message: `fal.ai synthesizing motion (${pct}%)…` });
    const stRes = await fetch(queued.status_url, {
      headers: { Authorization: `Key ${apiKey}` },
      signal,
    });
    if (!stRes.ok) throw new Error(`fal.ai status failed (${stRes.status})`);
    const st = (await stRes.json()) as { status?: string; error?: string };
    if (st.status === 'FAILED') throw new Error(`fal.ai generation failed: ${st.error ?? 'Unknown error'}`);
    if (st.status !== 'COMPLETED') continue;

    onProgress?.({ stage: 'downloading', percent: 94, message: 'Fetching generated MP4…' });
    const outRes = await fetch(queued.response_url, {
      headers: { Authorization: `Key ${apiKey}` },
      signal,
    });
    if (!outRes.ok) throw new Error(`fal.ai response fetch failed (${outRes.status})`);
    const out = (await outRes.json()) as { video?: { url?: string }; video_url?: string };
    const url = out.video?.url ?? out.video_url;
    if (!url) throw new Error('fal.ai response missing video.url');
    return url;
  }
  throw new Error('fal.ai generation timed out.');
}

async function runCustomEndpoint(
  imageDataUrl: string,
  refinedPrompt: string,
  doc: SceneDocument,
  config: VideoGenConfig,
  onProgress?: (p: VideoGenProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const endpoint = config.customEndpoint?.trim();
  if (!endpoint) throw new Error('Custom Image-to-Video endpoint URL is required (e.g. local ComfyUI or proxy).');
  onProgress?.({ stage: 'submitting', percent: 20, message: `Sending photo to ${endpoint}…` });
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      prompt: refinedPrompt,
      model: config.model.trim() || 'wan2.1-i2v',
      imageDataUrl,
      aspectRatio: mapAspectForI2V(doc.aspectRatio),
      durationSec: config.durationSec ?? 5,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Custom I2V endpoint failed (${res.status}): ${errText.slice(0, 220)}`);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (ct.startsWith('video/')) {
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }
  const data = (await res.json()) as { videoUrl?: string; video_url?: string; url?: string };
  const videoUrl = data.videoUrl ?? data.video_url ?? data.url;
  if (!videoUrl) throw new Error('Custom endpoint JSON must include "videoUrl".');
  return videoUrl;
}

export async function generateVideoFromActiveSlide(
  doc: SceneDocument,
  userPrompt: string,
  config: VideoGenConfig,
  onProgress?: (p: VideoGenProgress) => void,
  signal?: AbortSignal,
): Promise<VideoGenResult> {
  const active: SlideMedia | undefined = doc.slides.find((s) => s.id === doc.activeSlideId) ?? doc.slides[0];
  if (!active) throw new Error('No active slide found to animate.');

  onProgress?.({ stage: 'preparing', percent: 5, message: 'Preparing source frame…' });
  const imageDataUrl = getSlideDataUrl(active);
  if (!imageDataUrl) throw new Error('Could not extract source image from active slide.');

  const refinedPrompt = craftImageToVideoPrompt(userPrompt, doc);

  let videoUrl: string;
  if (config.provider === 'gemini-veo') {
    videoUrl = await runGeminiVeo(imageDataUrl, refinedPrompt, doc, config, onProgress, signal);
  } else if (config.provider === 'fal-ai') {
    videoUrl = await runFalAi(imageDataUrl, refinedPrompt, doc, config, onProgress, signal);
  } else {
    videoUrl = await runCustomEndpoint(imageDataUrl, refinedPrompt, doc, config, onProgress, signal);
  }

  const meta = await extractVideoPosterAndMeta(videoUrl, imageDataUrl, active.naturalWidth, active.naturalHeight);
  onProgress?.({ stage: 'ready', percent: 100, message: 'Living video ready on 3D stage' });

  return {
    videoUrl,
    posterDataUrl: meta.posterDataUrl || imageDataUrl,
    naturalWidth: meta.naturalWidth,
    naturalHeight: meta.naturalHeight,
    durationSec: meta.durationSec,
    provider: config.provider,
    refinedPrompt,
  };
}
