import type { PaintContext } from './canvas';
import type { DeviceProjection } from './projection3d';
import type { LivingMotionConfig, LivingMotionKind, SlideMedia } from './types';

export interface LivingMotionPresetMeta {
  id: LivingMotionKind;
  label: string;
  hint: string;
}

export const LIVING_MOTION_PRESETS: LivingMotionPresetMeta[] = [
  { id: 'none', label: 'Off', hint: 'Static image or raw video only' },
  { id: 'steam-pour', label: 'Steam & Pour', hint: 'Rising volumetric steam & golden liquid shimmer' },
  { id: 'studio-caustics', label: 'Caustics', hint: 'Traveling metallic light waves & micro-glints' },
  { id: 'ambient-cinematic', label: 'Cinema Dust', hint: 'Warm light leaks & drifting bokeh motes' },
];

export function isVideoSource(source: CanvasImageSource | undefined): source is HTMLVideoElement {
  return typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement;
}

export function computeTargetVideoTime(slide: SlideMedia, sceneTimeSec: number, videoDuration: number): number {
  const rate = slide.videoPlaybackRate && slide.videoPlaybackRate > 0 ? slide.videoPlaybackRate : 1;
  const trimStart = Math.max(0, slide.videoTrimStartSec ?? 0);
  const loop = slide.videoLoop !== false;
  const dur = Number.isFinite(videoDuration) && videoDuration > 0.05 ? videoDuration : slide.videoDurationSec ?? 0;
  const raw = trimStart + Math.max(0, sceneTimeSec) * rate;
  if (dur <= 0.05) return raw;
  const playable = Math.max(0.05, dur - trimStart);
  if (loop) return trimStart + ((Math.max(0, sceneTimeSec) * rate) % playable);
  return Math.min(dur - 0.01, raw);
}

/**
 * Sync an HTMLVideoElement to the deterministic scene timestamp.
 * In `exact` mode (offline WebCodecs export), awaits the `seeked` event so every frame is crisp.
 */
export async function syncVideoSlideTime(
  video: HTMLVideoElement,
  slide: SlideMedia,
  sceneTimeSec: number,
  exact = false,
): Promise<void> {
  if (video.readyState < 1) return;
  const rate = slide.videoPlaybackRate && slide.videoPlaybackRate > 0 ? slide.videoPlaybackRate : 1;
  if (!exact && Math.abs(video.playbackRate - rate) > 0.01) {
    try {
      video.playbackRate = rate;
    } catch {
      /* ignore unsupported rate */
    }
  }
  const target = computeTargetVideoTime(slide, sceneTimeSec, video.duration);
  const drift = Math.abs(video.currentTime - target);
  if (!exact) {
    // When actively playing in live preview, give hardware decoding breathing room
    // so we don't re-seek every frame and stall readyState below HAVE_CURRENT_DATA.
    const threshold = video.paused ? 0.04 : 0.35;
    if (drift > threshold && !video.seeking) {
      try {
        video.currentTime = target;
      } catch {
        /* ignore non-seekable state */
      }
    }
    return;
  }
  if (!video.paused) {
    try {
      video.pause();
    } catch {
      /* ignore */
    }
  }
  if (drift < 0.008 && video.readyState >= 2 && video.videoWidth > 0) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('canplay', finish);
      video.removeEventListener('loadeddata', finish);
      clearTimeout(timer);
      resolve();
    };
    const onSeeked = () => {
      if (video.readyState >= 2 && video.videoWidth > 0) {
        finish();
      } else {
        video.addEventListener('canplay', finish, { once: true });
        video.addEventListener('loadeddata', finish, { once: true });
      }
    };
    const timer = setTimeout(finish, 500);
    video.addEventListener('seeked', onSeeked, { once: true });
    try {
      video.currentTime = target;
    } catch {
      finish();
    }
  });
}

function drawSteamPour(c: PaintContext, p: DeviceProjection, timeSec: number, intensity: number, unit: number) {
  const pt = p.normalizedScreenToCanvas;
  const topLeft = pt(0, 0);
  const botRight = pt(1, 1);
  const span = Math.hypot(botRight.x - topLeft.x, botRight.y - topLeft.y) || 600;

  c.save();
  c.globalCompositeOperation = 'screen';

  // 1. Subtle rising volumetric steam ribbons curling organically upward (soft optical vapor blur)
  c.save();
  c.filter = `blur(${Math.max(4, span * 0.011).toFixed(1)}px)`;
  for (let i = 0; i < 6; i++) {
    const phase = (timeSec * (0.14 + (i % 3) * 0.03) + i * 0.17) % 1;
    const fade = Math.sin(phase * Math.PI);
    if (fade <= 0.01) continue;

    const baseX = 0.48 + (i - 2.5) * 0.032 + Math.sin(timeSec * 0.9 + i * 1.7) * 0.014;
    const startY = 0.68 - phase * 0.12;
    const endY = Math.max(0.06, startY - 0.36);
    const sway1 = Math.sin(timeSec * 1.45 + i * 2.1) * 0.042;
    const sway2 = Math.cos(timeSec * 1.15 + i * 1.3) * 0.05;

    const p0 = pt(baseX, startY);
    const p1 = pt(baseX + sway1, startY - (startY - endY) * 0.35);
    const p2 = pt(baseX - sway2, startY - (startY - endY) * 0.72);
    const p3 = pt(baseX + sway1 * 0.6, endY);

    const grad = c.createLinearGradient(p0.x, p0.y, p3.x, p3.y);
    const a = 0.12 * intensity * fade;
    grad.addColorStop(0, 'rgba(255,244,230,0)');
    grad.addColorStop(0.28, `rgba(255,240,220,${(a * 1.15).toFixed(4)})`);
    grad.addColorStop(0.68, `rgba(245,235,225,${(a * 0.7).toFixed(4)})`);
    grad.addColorStop(1, 'rgba(245,235,225,0)');

    c.strokeStyle = grad;
    c.lineCap = 'round';
    c.lineWidth = Math.max(8, span * (0.02 + (i % 3) * 0.008) * (0.75 + phase * 0.5));
    c.beginPath();
    c.moveTo(p0.x, p0.y);
    c.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
    c.stroke();
  }
  c.restore();

  // 2. Flowing warm golden extraction shimmer along center pour column
  const pourTop = pt(0.515, 0.48);
  const pourBot = pt(0.515, 0.72);
  const pulsePos = (timeSec * 0.85) % 1;
  const pourGrad = c.createLinearGradient(pourTop.x, pourTop.y, pourBot.x, pourBot.y);
  const glowA = 0.24 * intensity;
  pourGrad.addColorStop(0, 'rgba(255,196,110,0)');
  pourGrad.addColorStop(Math.max(0.05, pulsePos * 0.7), `rgba(255,210,130,${glowA.toFixed(4)})`);
  pourGrad.addColorStop(Math.min(0.95, pulsePos * 0.7 + 0.18), `rgba(255,245,215,${(glowA * 1.3).toFixed(4)})`);
  pourGrad.addColorStop(1, 'rgba(255,180,85,0)');
  c.strokeStyle = pourGrad;
  c.lineWidth = Math.max(2, span * 0.008);
  c.beginPath();
  c.moveTo(pourTop.x, pourTop.y);
  c.lineTo(pourBot.x, pourBot.y);
  c.stroke();

  // 3. Soft warm crema shimmer pulse + drifting golden dust motes
  const cup = pt(0.515, 0.74);
  const cremaR = span * (0.065 + 0.012 * Math.sin(timeSec * 2.4));
  const crema = c.createRadialGradient(cup.x, cup.y, 0, cup.x, cup.y, cremaR);
  crema.addColorStop(0, `rgba(255,205,120,${(0.22 * intensity).toFixed(4)})`);
  crema.addColorStop(0.55, `rgba(235,150,65,${(0.09 * intensity).toFixed(4)})`);
  crema.addColorStop(1, 'rgba(235,150,65,0)');
  c.fillStyle = crema;
  c.beginPath();
  c.arc(cup.x, cup.y, cremaR, 0, Math.PI * 2);
  c.fill();

  for (let i = 0; i < 12; i++) {
    const life = (timeSec * (0.1 + (i % 4) * 0.025) + i * 0.13) % 1;
    const mx = 0.22 + ((i * 0.618034) % 0.6) + Math.sin(timeSec * 0.8 + i) * 0.02;
    const my = 0.82 - life * 0.68;
    const pos = pt(mx, my);
    const alpha = Math.sin(life * Math.PI) * 0.36 * intensity;
    const r = (1.4 + (i % 3) * 0.85) * unit;
    c.fillStyle = `rgba(255,232,195,${alpha.toFixed(4)})`;
    c.beginPath();
    c.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

function drawStudioCaustics(c: PaintContext, p: DeviceProjection, timeSec: number, intensity: number, unit: number) {
  const pt = p.normalizedScreenToCanvas;
  const tl = pt(0, 0);
  const br = pt(1, 1);
  const span = Math.hypot(br.x - tl.x, br.y - tl.y) || 600;

  c.save();
  c.globalCompositeOperation = 'screen';

  // Traveling metallic caustic sheen waves
  for (let i = 0; i < 3; i++) {
    const sweep = ((timeSec * (0.13 + i * 0.03) + i * 0.34) % 1.4) - 0.2;
    const a = pt(sweep - 0.12, 0);
    const b = pt(sweep + 0.28, 1);
    const g = c.createLinearGradient(a.x - span * 0.08, a.y, a.x + span * 0.08, a.y + span * 0.12);
    const tint = i === 1 ? '125,215,255' : '255,230,198';
    const alpha = (i === 1 ? 0.14 : 0.11) * intensity;
    g.addColorStop(0, `rgba(${tint},0)`);
    g.addColorStop(0.5, `rgba(${tint},${alpha.toFixed(4)})`);
    g.addColorStop(1, `rgba(${tint},0)`);
    c.strokeStyle = g;
    c.lineWidth = span * (0.045 + i * 0.015);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  // Subtle specular metallic micro-glints & floating depth motes
  for (let i = 0; i < 8; i++) {
    const twinkle = Math.max(0, Math.sin(timeSec * (1.8 + (i % 3) * 0.5) + i * 1.9));
    if (twinkle < 0.15) continue;
    const gx = 0.24 + ((i * 0.37) % 0.54);
    const gy = 0.28 + ((i * 0.29) % 0.44);
    const pos = pt(gx, gy);
    const r = (4 + 7 * twinkle) * unit;
    const rg = c.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r);
    const a = 0.38 * intensity * twinkle * twinkle;
    rg.addColorStop(0, `rgba(245,252,255,${a.toFixed(4)})`);
    rg.addColorStop(0.4, `rgba(140,220,255,${(a * 0.45).toFixed(4)})`);
    rg.addColorStop(1, 'rgba(140,220,255,0)');
    c.fillStyle = rg;
    c.beginPath();
    c.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

function drawAmbientCinematic(c: PaintContext, p: DeviceProjection, timeSec: number, intensity: number, unit: number) {
  const pt = p.normalizedScreenToCanvas;
  const tl = pt(0, 0);
  const br = pt(1, 1);
  const span = Math.hypot(br.x - tl.x, br.y - tl.y) || 600;

  c.save();
  c.globalCompositeOperation = 'screen';

  // Breathing warm cinematic light leak along edge
  const breathe = 0.65 + 0.35 * Math.sin(timeSec * 0.9);
  const leakPos = pt(0.12 + Math.sin(timeSec * 0.35) * 0.06, 0.18 + Math.cos(timeSec * 0.28) * 0.05);
  const leakR = span * 0.42;
  const leak = c.createRadialGradient(leakPos.x, leakPos.y, 0, leakPos.x, leakPos.y, leakR);
  leak.addColorStop(0, `rgba(255,180,105,${(0.16 * intensity * breathe).toFixed(4)})`);
  leak.addColorStop(0.55, `rgba(255,130,85,${(0.05 * intensity * breathe).toFixed(4)})`);
  leak.addColorStop(1, 'rgba(255,130,85,0)');
  c.fillStyle = leak;
  c.beginPath();
  c.arc(leakPos.x, leakPos.y, leakR, 0, Math.PI * 2);
  c.fill();

  // Drifting golden dust particles
  for (let i = 0; i < 14; i++) {
    const x = (0.1 + ((i * 0.618034) % 0.85) + timeSec * (0.012 + (i % 3) * 0.006)) % 1;
    const y = (0.95 - ((i * 0.414213 + timeSec * (0.018 + (i % 4) * 0.005)) % 0.9));
    const pos = pt(x, y);
    const flicker = 0.45 + 0.55 * Math.sin(timeSec * 1.6 + i * 2.3);
    const r = (1.5 + (i % 3) * 1.1) * unit;
    c.fillStyle = `rgba(255,240,218,${(0.28 * intensity * flicker).toFixed(4)})`;
    c.beginPath();
    c.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    c.fill();
  }

  c.restore();
}

export function renderLivingMotionFx(
  c: PaintContext,
  p: DeviceProjection,
  config: LivingMotionConfig | undefined,
  timeSec: number,
  unit: number,
): void {
  if (!config || config.kind === 'none' || config.intensity <= 0) return;
  const intensity = Math.max(0, Math.min(1, config.intensity));
  if (config.kind === 'steam-pour') {
    drawSteamPour(c, p, timeSec, intensity, unit);
  } else if (config.kind === 'studio-caustics') {
    drawStudioCaustics(c, p, timeSec, intensity, unit);
  } else if (config.kind === 'ambient-cinematic') {
    drawAmbientCinematic(c, p, timeSec, intensity, unit);
  }
}
