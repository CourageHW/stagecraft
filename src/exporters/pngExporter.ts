import { ASPECT_DIMENSIONS, preloadSceneImages, renderSceneFrame } from '../core';
import type { PngExportOptions, PngExportResult, SceneDocument } from '../core';
import { createSurface, filenameFor } from './exportUtils';

export async function exportScenePng(doc: SceneDocument, timeSec: number, options: PngExportOptions = {}): Promise<PngExportResult> {
  const scale = options.scale ?? 1;
  if (![1, 2, 4].includes(scale) || !Number.isFinite(timeSec)) throw new Error('Invalid PNG scale or playhead time.');
  const aspect = ASPECT_DIMENSIONS[doc.aspectRatio];
  const width = aspect.width * scale;
  const height = aspect.height * scale;
  const imageCache = await preloadSceneImages(doc);
  const { canvas, ctx } = createSurface(width, height);
  try {
    renderSceneFrame(ctx, doc, Math.max(0, Math.min(timeSec, doc.durationSec)), { width, height, imageCache, quality: 'export' });
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed.')), 'image/png'));
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    return { width, height, blob, dataUrl, filename: filenameFor(doc, 'png') };
  } finally {
    canvas.width = canvas.height = 1;
  }
}
