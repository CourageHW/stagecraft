import type { SceneDocument } from '../core';

export function filenameFor(doc: SceneDocument, extension: string) {
  const stem = doc.title.normalize('NFKC').trim().replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '').slice(0, 96);
  return `${stem || 'stagecraft'}.${extension}`;
}

export function createSurface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('A 2D canvas is required to export this scene.');
  return { canvas, ctx };
}
