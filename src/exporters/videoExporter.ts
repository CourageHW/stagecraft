import { computeExportDimensions, isVideoSource, preloadSceneImages, renderSceneFrame, syncVideoSlideTime } from '../core';
import type { SceneDocument, VideoExportOptions, VideoExportResult } from '../core';
import { createSurface, filenameFor } from './exportUtils';

type Format = VideoExportOptions['format'];
const BITRATES = { '720p': 8_000_000, '1080p': 16_000_000, '4k': 32_000_000 };
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function abortable<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new DOMException('Export cancelled.', 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function selectEncoder(format: Format, width: number, height: number, framerate: number, bitrate: number) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return;
  const codecs = format === 'mp4'
    ? ['avc1.640028', 'avc1.4d002a', 'avc1.42001f', 'avc1.640033', 'avc1.640034']
    : ['vp09.00.10.08', 'vp09.00.51.08', 'vp8'];
  for (const codec of codecs) {
    const config: VideoEncoderConfig = { codec, width, height, framerate, bitrate, latencyMode: 'quality' };
    if (format === 'mp4') config.avc = { format: 'avc' };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch { /* Some browsers throw when probing an unknown codec. */ }
  }
}

async function createMuxer(format: Format, config: VideoEncoderConfig, frameRate: number) {
  const size = { width: config.width, height: config.height, frameRate };
  if (format === 'mp4') {
    const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');
    return new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', ...size }, fastStart: 'in-memory' });
  }
  const { Muxer, ArrayBufferTarget } = await import('webm-muxer');
  return new Muxer({ target: new ArrayBufferTarget(), video: { codec: config.codec === 'vp8' ? 'V_VP8' : 'V_VP9', ...size } });
}

interface FrameLoop {
  canvas: HTMLCanvasElement;
  render: (index: number) => void | Promise<void>;
  fps: number;
  frames: number;
  options: VideoExportOptions;
}

async function encodeFrames(loop: FrameLoop, config: VideoEncoderConfig) {
  const { canvas, render, fps, frames, options } = loop;
  const muxer = await createMuxer(options.format, config, fps);
  let failure: unknown;
  let outputIndex = 0;
  const timestamp = (index: number) => Math.round(index * 1_000_000 / fps);
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      try {
        // H.264 may reorder presentation timestamps. Output callbacks arrive in decoding order.
        const offset = options.format === 'mp4' ? chunk.timestamp - timestamp(outputIndex) : undefined;
        muxer.addVideoChunk(chunk, metadata, chunk.timestamp, offset);
        outputIndex++;
      } catch (error) { failure = error; }
    },
    error(error) { failure = error; },
  });
  try {
    encoder.configure(config);
    for (let index = 0; index < frames; index++) {
      options.signal?.throwIfAborted();
      if (failure) throw failure;
      await render(index);
      const frame = new VideoFrame(canvas, { timestamp: timestamp(index), duration: timestamp(index + 1) - timestamp(index) });
      try { encoder.encode(frame, { keyFrame: index % (2 * fps) === 0 }); }
      finally { frame.close(); }
      if (encoder.encodeQueueSize >= 8) await abortable(encoder.flush(), options.signal);
      if ((index + 1) % 4 === 0) await pause(0);
      if (index + 1 < frames) options.onProgress?.((index + 1) / frames, index + 1, frames);
    }
    await abortable(encoder.flush(), options.signal);
    if (failure) throw failure;
    if (outputIndex !== frames) throw new Error(`The encoder produced ${outputIndex} of ${frames} frames.`);
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: `video/${options.format}` });
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

async function recordStream(loop: FrameLoop, bitrate: number) {
  const { canvas, render, fps, frames, options } = loop;
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
    throw new Error('This browser has no compatible video encoder or canvas recorder.');
  }
  const mp4 = ['video/mp4;codecs=avc1', 'video/mp4'];
  const webm = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const types = options.format === 'mp4' ? [...mp4, ...webm] : [...webm, ...mp4];
  const mimeType = types.find(type => MediaRecorder.isTypeSupported(type));
  const stream = canvas.captureStream(fps);
  let recorder: MediaRecorder | undefined;
  try {
    recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), videoBitsPerSecond: bitrate });
    const chunks: Blob[] = [];
    const stopped = new Promise<void>((resolve, reject) => {
      recorder!.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder!.onstop = () => resolve();
      recorder!.onerror = event => reject('error' in event ? event.error : new Error('MediaRecorder failed.'));
    });
    recorder.start();
    const start = performance.now();
    // A captured media stream uses wall time. Schedule against one clock to avoid accumulating timer drift.
    const draw = async () => {
      for (let i = 0; i < frames; i++) {
        options.signal?.throwIfAborted();
        if (recorder?.state === 'inactive') throw new Error('Video recorder stopped early.');
        await render(i);
        if (i + 1 < frames) options.onProgress?.((i + 1) / frames, i + 1, frames);
        await pause(Math.max(0, start + (i + 1) * 1000 / fps - performance.now()));
      }
    };
    await abortable(Promise.race([draw(), stopped.then(() => { throw new Error('Recording ended early.'); })]), options.signal);
    recorder.stop();
    await abortable(stopped, options.signal);
    if (!chunks.length) throw new Error('The recorder produced no video frames.');
    return new Blob(chunks, { type: (chunks[0].type || recorder.mimeType).split(';')[0] });
  } finally {
    if (recorder?.state === 'recording') recorder.stop();
    stream.getTracks().forEach(track => track.stop());
  }
}

export async function exportSceneVideo(doc: SceneDocument, options: VideoExportOptions): Promise<VideoExportResult> {
  const { signal, resolution, format } = options;
  signal?.throwIfAborted();
  const size = computeExportDimensions(doc.aspectRatio, resolution);
  const width = Math.max(2, Math.round(size.width / 2) * 2);
  const height = Math.max(2, Math.round(size.height / 2) * 2);
  const fps = options.fps ?? doc.fps;
  const frames = Math.ceil(doc.durationSec * fps);
  if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('Invalid video duration or frame rate.');
  options.onProgress?.(0, 0, frames);
  const [imageCache, config] = await abortable(Promise.all([
    preloadSceneImages(doc), selectEncoder(format, width, height, fps, BITRATES[resolution]),
  ]), signal);
  const { canvas, ctx } = createSurface(width, height);
  const videoEntries = doc.slides
    .map((slide) => ({ slide, source: imageCache.get(slide.id) }))
    .filter((entry): entry is { slide: typeof doc.slides[number]; source: HTMLVideoElement } => isVideoSource(entry.source));
  const loop: FrameLoop = {
    canvas, fps, frames, options,
    render: async (index) => {
      const t = index / fps;
      if (videoEntries.length > 0) {
        await Promise.all(videoEntries.map(({ slide, source }) => syncVideoSlideTime(source, slide, t, true)));
      }
      renderSceneFrame(ctx, doc, t, { width, height, imageCache, quality: 'export' });
    },
  };
  try {
    const blob = config ? await encodeFrames(loop, config) : await recordStream(loop, BITRATES[resolution]);
    signal?.throwIfAborted();
    options.onProgress?.(1, frames, frames);
    return {
      blob, filename: filenameFor(doc, blob.type.includes('mp4') ? 'mp4' : 'webm'), mimeType: blob.type,
      width, height, durationSec: frames / fps, totalFrames: frames,
      engineUsed: config ? (format === 'mp4' ? 'webcodecs-mp4' : 'webcodecs-webm') : 'mediarecorder-fallback',
    };
  } finally {
    canvas.width = canvas.height = 1;
  }
}
