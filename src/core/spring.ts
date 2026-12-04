import type { SpringConfig, SpringPresetId } from './types';

type Preset = Exclude<SpringPresetId, 'custom'>;
export const SPRING_PRESETS: Record<Preset, Omit<SpringConfig, 'preset'>> = {
  silky: { stiffness: 140, damping: 20, mass: 1 },
  snappy: { stiffness: 260, damping: 24, mass: 0.9 },
  bouncy: { stiffness: 220, damping: 13, mass: 1 },
  cinema: { stiffness: 85, damping: 18, mass: 1.2 },
};

export function createSpringConfig(preset: Preset): SpringConfig {
  return { preset, ...SPRING_PRESETS[preset] };
}

/** Closed-form response to a step target, starting at rest. Velocity is units/second. */
export function evaluateSpring(from: number, to: number, elapsedSec: number, config: SpringConfig) {
  if (elapsedSec <= 0 || from === to) return { value: from, velocity: 0 };
  const t = elapsedSec;
  const mass = Math.max(1e-8, config.mass);
  const k = Math.max(0, config.stiffness) / mass;
  if (k === 0) return { value: from, velocity: 0 };
  const decay = Math.max(0, config.damping) / (2 * mass);
  const disc = decay * decay - k;
  let residual: number;
  let speed: number;
  if (Math.abs(disc) <= k * 1e-10) {
    const envelope = Math.exp(-decay * t);
    residual = envelope * (1 + decay * t);
    speed = envelope * k * t;
  } else if (disc < 0) {
    const w = Math.sqrt(-disc);
    const envelope = Math.exp(-decay * t);
    const wave = Math.sin(w * t) / w;
    residual = envelope * (Math.cos(w * t) + decay * wave);
    speed = envelope * k * wave;
  } else {
    // Use the product of the roots to retain precision at very high damping.
    const gap = 2 * Math.sqrt(disc);
    const fast = -decay - gap / 2;
    const slow = k / fast;
    const tail = Math.exp(slow * t);
    const difference = -Math.expm1(-gap * t);
    residual = tail * (1 - slow * difference / gap);
    speed = k * tail * difference / gap;
  }
  return { value: to + (from - to) * residual, velocity: (to - from) * speed };
}

export function sampleSpringCurve(config: SpringConfig, durationSec = 1.2, samples = 48): number[] {
  const count = Math.max(0, Math.floor(samples));
  return Array.from({ length: count }, (_, i) =>
    evaluateSpring(0, 1, durationSec * i / Math.max(1, count - 1), config).value);
}
