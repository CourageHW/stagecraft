import { useEffect } from 'react';
import { isEditableTarget } from '../state/format';
import { actions, studioStore } from '../state/useStudioStore';
import { directorUi, isInsideDirectorPanel } from './DirectorPanel';

const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');

/** Window-level clipboard paste, drag-and-drop and keyboard shortcuts. */
export function useGlobalInput() {
  /* Ctrl/Cmd+V image paste anywhere */
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imageItem = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
      const file = imageItem?.getAsFile();
      if (!file) return; // plain text paste into inputs proceeds normally
      e.preventDefault();
      void actions.uploadImage(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  /* Drag-and-drop anywhere on the window */
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      actions.setDraggingFile(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) actions.setDraggingFile(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      actions.setDraggingFile(false);
      const file = Array.from(e.dataTransfer?.files ?? []).find(
        (f) => f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(f.name),
      );
      if (file) void actions.uploadImage(file);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  /* Keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = studioStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z' && !isEditableTarget(e.target)) {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
        return;
      }
      if (mod && key === 'y' && !isEditableTarget(e.target)) {
        e.preventDefault();
        actions.redo();
        return;
      }
      if (mod && key === 'k' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        if (e.repeat || s.exportOpen) return;
        const d = directorUi.getState();
        // Closed → open + focus. Open but focus elsewhere → focus. Focus inside → close.
        if (d.open && isInsideDirectorPanel(e.target)) directorUi.setOpen(false);
        else directorUi.focusComposer();
        return;
      }
      if (mod && key === 'e') {
        e.preventDefault();
        actions.setExportOpen(!s.exportOpen);
        return;
      }
      // Single-key shortcuts (Space, Delete, T, K…) stand down while typing and
      // anywhere inside the AI Director rail (buttons, checkboxes, chat).
      if (mod || e.altKey || isEditableTarget(e.target) || isInsideDirectorPanel(e.target) || s.exportOpen) return;

      switch (e.key) {
        case ' ':
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur?.();
          actions.togglePlay();
          break;
        case 'Home':
          e.preventDefault();
          actions.restart();
          break;
        case 'End':
          e.preventDefault();
          actions.setTime(s.doc.durationSec);
          break;
        case 'ArrowLeft':
        case 'ArrowRight': {
          if ((e.target as HTMLElement)?.tagName === 'INPUT') return; // let range sliders handle arrows
          e.preventDefault();
          const step = e.shiftKey ? 1 : 1 / s.doc.fps;
          actions.pause();
          actions.setTime(s.timeSec + (e.key === 'ArrowLeft' ? -step : step));
          break;
        }
        case 'Delete':
        case 'Backspace':
          if (actions.deleteSelection()) e.preventDefault();
          break;
        case 'Escape':
          if (s.targetMode) actions.setTargetMode(false);
          else actions.select(null);
          break;
        case 't':
        case 'T':
          actions.setTargetMode(!s.targetMode);
          break;
        case 'l':
        case 'L':
          actions.toggleLoop();
          break;
        case 'k':
        case 'K':
          actions.addCameraKeyframe();
          break;
        case 'c':
        case 'C':
          actions.addCursorKeyframe();
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
