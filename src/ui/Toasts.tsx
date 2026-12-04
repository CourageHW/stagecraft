import { AlertTriangle, Check, Crosshair, Info, X } from 'lucide-react';
import { dismissToast, useStudio, type ToastTone } from '../state/useStudioStore';

const ICON: Record<ToastTone, typeof Info> = {
  info: Info,
  success: Check,
  error: AlertTriangle,
  target: Crosshair,
};

export function Toasts() {
  const toasts = useStudio((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICON[t.tone];
        return (
          <div key={t.id} className={`toast toast--${t.tone}`} role="status">
            <span className="toast__icon">
              <Icon size={14} />
            </span>
            <span className="toast__text">
              <strong>{t.message}</strong>
              {t.detail && <small>{t.detail}</small>}
            </span>
            <button type="button" className="toast__x" onClick={() => dismissToast(t.id)} aria-label="Dismiss">
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
