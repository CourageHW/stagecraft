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
  return (
    <div className="studio">
      <TopBar />
      <LeftInspector />
      {inspectorOpen && <div className="inspector-scrim" onClick={() => actions.setInspectorOpen(false)} />}
      <StageViewport />
      <TimelinePanel />
      <ExportModal />
      <DropOverlay />
      <Toasts />
    </div>
  );
}
