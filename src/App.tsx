import { DirectorPanel, directorUi, useDirectorOpen } from './ui/DirectorPanel';
import { DropOverlay } from './ui/DropOverlay';
import { ExportModal } from './ui/ExportModal';
import { LeftInspector } from './ui/LeftInspector';
import { StageViewport } from './ui/StageViewport';
import { TimelinePanel } from './ui/TimelinePanel';
import { Toasts } from './ui/Toasts';
import { TopBar } from './ui/TopBar';
import { useGlobalInput } from './ui/useGlobalInput';
import { actions, useStudio } from './state/useStudioStore';

export default function App() {
  useGlobalInput();
  const inspectorOpen = useStudio((s) => s.inspectorOpen);
  const directorOpen = useDirectorOpen();
  return (
    <div className={`studio ${directorOpen ? 'studio--director' : ''}`}>
      <TopBar />
      <LeftInspector />
      {inspectorOpen && <div className="inspector-scrim" onClick={() => actions.setInspectorOpen(false)} />}
      <StageViewport />
      <TimelinePanel />
      <DirectorPanel />
      {directorOpen && <div className="director-scrim" onClick={() => directorUi.setOpen(false)} />}
      <ExportModal />
      <DropOverlay />
      <Toasts />
    </div>
  );
}
