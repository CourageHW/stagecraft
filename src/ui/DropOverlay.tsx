import { ImagePlus } from 'lucide-react';
import { useStudio } from '../state/useStudioStore';

export function DropOverlay() {
  const active = useStudio((s) => s.isDraggingFile);
  if (!active) return null;
  return (
    <div className="drop-overlay" aria-hidden="true">
      <div className="drop-overlay__frame">
        <span className="drop-overlay__corner drop-overlay__corner--tl" />
        <span className="drop-overlay__corner drop-overlay__corner--tr" />
        <span className="drop-overlay__corner drop-overlay__corner--bl" />
        <span className="drop-overlay__corner drop-overlay__corner--br" />
        <ImagePlus size={36} strokeWidth={1.4} />
        <strong>Drop to put it on stage</strong>
        <span className="mono">PNG · JPG · WEBP · MP4 · WEBM — stays in your browser</span>
      </div>
    </div>
  );
}
