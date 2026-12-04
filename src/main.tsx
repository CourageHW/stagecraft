import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './styles/studio.css';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Stagecraft: #root element missing');
const root = createRoot(rootEl);

/*
 * The store boots a scene at module load (URL hydration / template build).
 * Import App lazily so a failure there still lands in the error boundary
 * instead of leaving a blank page.
 */
import('./App')
  .then(({ default: App }) => {
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
  })
  .catch((err: unknown) => {
    console.error('[stagecraft] failed to boot', err);
    const Crash = () => {
      throw err instanceof Error ? err : new Error(String(err));
    };
    root.render(
      <ErrorBoundary>
        <Crash />
      </ErrorBoundary>,
    );
  });
