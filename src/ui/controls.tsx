import { useId, type CSSProperties, type ReactNode } from 'react';
import { beginGesture } from '../state/useStudioStore';

/* ------------------------------------------------------------------ */
/* Slider — tactile range with mono readout                            */
/* ------------------------------------------------------------------ */

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  defaultValue?: number;
  accent?: 'amber' | 'cyan';
  icon?: ReactNode;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  format,
  onChange,
  defaultValue,
  accent = 'amber',
  icon,
}: SliderProps) {
  const id = useId();
  const v = Number.isFinite(value) ? value : min;
  const fill = ((v - min) / (max - min || 1)) * 100;
  const zero = min < 0 && max > 0 ? (-min / (max - min)) * 100 : null;
  return (
    <div className={`sc-slider sc-slider--${accent}`}>
      <div className="sc-slider__head">
        <label
          htmlFor={id}
          className="sc-slider__label"
          title={defaultValue !== undefined ? 'Double-click to reset' : undefined}
          onDoubleClick={() => defaultValue !== undefined && onChange(defaultValue)}
        >
          {icon}
          {label}
        </label>
        <output htmlFor={id} className="sc-readout">
          {format ? format(v) : v.toFixed(2)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onPointerDown={beginGesture}
        onChange={(e) => onChange(Number(e.target.value))}
        style={
          {
            '--fill': `${zero !== null ? Math.max(fill, zero) : fill}%`,
            '--fill-start': `${zero !== null ? Math.min(fill, zero) : 0}%`,
          } as CSSProperties
        }
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented pills                                                     */
/* ------------------------------------------------------------------ */

interface PillOption<T extends string | number> {
  value: T;
  label: ReactNode;
  title?: string;
}

export function Pills<T extends string | number>({
  options,
  value,
  onChange,
  size = 'md',
  ariaLabel,
  className = '',
}: {
  options: PillOption<T>[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={`sc-pills sc-pills--${size} ${className}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`sc-pill ${o.value === value ? 'is-active' : ''}`}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Text field                                                          */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  value,
  onChange,
  placeholder,
  mono,
  type = 'text',
  prefix,
}: {
  label: string;
  value: string | number | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  type?: 'text' | 'number';
  prefix?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="sc-field">
      <label htmlFor={id} className="sc-field__label">
        {label}
      </label>
      <div className="sc-field__box">
        {prefix && <span className="sc-field__prefix">{prefix}</span>}
        <input
          id={id}
          type={type}
          className={mono ? 'is-mono' : ''}
          value={value ?? ''}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Toggle switch                                                       */
/* ------------------------------------------------------------------ */

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`sc-toggle ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="sc-toggle__text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span className="sc-toggle__track">
        <span className="sc-toggle__knob" />
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Section                                                             */
/* ------------------------------------------------------------------ */

export function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <section className="sc-section">
      <header className="sc-section__head">
        <h3>{title}</h3>
        {aside}
      </header>
      <div className="sc-section__body">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Color input                                                         */
/* ------------------------------------------------------------------ */

export function ColorInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const safe = /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  return (
    <label className="sc-color" htmlFor={id}>
      <span className="sc-color__chip" style={{ background: safe }}>
        <input
          id={id}
          type="color"
          value={safe}
          onPointerDown={beginGesture}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
      <span className="sc-color__meta">
        <span className="sc-color__label">{label}</span>
        <span className="sc-readout">{safe.toUpperCase()}</span>
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Kbd                                                                  */
/* ------------------------------------------------------------------ */

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="sc-kbd">{children}</kbd>;

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';
