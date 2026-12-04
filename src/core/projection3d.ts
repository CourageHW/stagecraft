import type { DeviceFrameStyle, EvaluatedCameraState, Point2D, SceneDocument, SlideMedia, StageHitMap } from './types';

export interface DeviceLayout {
  width: number; height: number; radius: number;
  screenX: number; screenY: number; screenW: number; screenH: number; screenRadius: number;
  thickness: number; unit: number;
}

export function deviceLayout(style: DeviceFrameStyle, slide?: SlideMedia): DeviceLayout {
  const phone = style === 'iphone-pro';
  const aspect = phone ? 900 / 1950 : (slide?.naturalWidth || 1600) / (slide?.naturalHeight || 1000);
  // Keep device-local geometry independent of the output resolution.
  const screenW = aspect >= 1 ? 1600 : 900;
  const screenH = screenW / aspect;
  const unit = Math.min(screenW, screenH) / (phone ? 400 : 940);
  const rim = ({ 'iphone-pro': 7, 'arc-browser': 8, 'macos-dark': 2, 'floating-glass': 9, none: 0 })[style] * unit;
  const header = (style === 'macos-dark' ? 37 : style === 'arc-browser' ? 29 : 0) * unit;
  const radius = (phone ? 51 : style === 'none' ? 0 : 13) * unit;
  return {
    width: screenW + rim * 2, height: screenH + rim * 2 + header, radius,
    screenX: rim, screenY: rim + header, screenW, screenH,
    screenRadius: phone ? radius - rim : style === 'arc-browser' || style === 'floating-glass' ? 7 * unit : 0,
    // Physical chassis depth, extruded behind the display plane (z < 0).
    thickness: ({ 'iphone-pro': 24, 'arc-browser': 13, 'macos-dark': 15, 'floating-glass': 17, none: 0 })[style] * unit, unit,
  };
}

export interface Vec3 { x: number; y: number; z: number }

export interface DeviceProjection extends StageHitMap {
  layout: DeviceLayout;
  projectDevice: (x: number, y: number, z?: number) => Point2D;
  /** Rotates a device-local direction into eye space (x right, y down, z toward the viewer). */
  rotateVector: (x: number, y: number, z: number) => Vec3;
  /** Device-local point in eye space, in output pixels; the eye sits at (0, 0, cameraDistance). */
  toEye: (x: number, y: number, z?: number) => Vec3;
  cameraDistance: number;
}

export function createDeviceProjection(
  doc: SceneDocument, camera: EvaluatedCameraState, width: number, height: number,
): DeviceProjection {
  const slide = doc.slides.find(s => s.id === doc.activeSlideId) ?? doc.slides[0];
  const layout = deviceLayout(doc.deviceFrame, slide);
  const { screenW, screenH, screenX, screenY } = layout;
  const padding = Math.max(0, Math.min(.45, doc.background.paddingRatio));
  const fit = (1 - 2 * padding) * Math.min(width / layout.width, height / layout.height);
  const distance = height / (2 * Math.tan(42 * Math.PI / 360));
  const rad = Math.PI / 180;
  const sx = Math.sin(camera.rotateXDeg * rad), cx = Math.cos(camera.rotateXDeg * rad);
  const sy = Math.sin(camera.rotateYDeg * rad), cy = Math.cos(camera.rotateYDeg * rad);
  const sz = Math.sin(camera.rotateZDeg * rad), cz = Math.cos(camera.rotateZDeg * rad);
  // Columns of Rz * Ry * Rx. Positive z points toward the eye.
  const xx = cz * cy, xy = cz * sy * sx - sz * cx, xz = cz * sy * cx + sz * sx;
  const yx = sz * cy, yy = sz * sy * sx + cz * cx, yz = sz * sy * cx - cz * sx;
  const zx = -sy, zy = cy * sx, zz = cy * cx;
  const zoom = Math.max(.05, camera.zoom);
  function eye(x: number, y: number, z: number) {
    const dx = x - layout.width / 2, dy = y - layout.height / 2;
    const k = fit * distance * zoom / (distance - fit * (zx * dx + zy * dy + zz * z));
    return { x: (xx * dx + xy * dy + xz * z) * k, y: (yx * dx + yy * dy + yz * z) * k };
  }
  const focus = eye(screenX + screenW * camera.focusX, screenY + screenH * camera.focusY, 0);
  const ox = width / 2 - focus.x, oy = height / 2 - focus.y;
  function projectDevice(x: number, y: number, z = 0) {
    const p = eye(x, y, z);
    return { x: p.x + ox, y: p.y + oy };
  }
  function normalizedScreenToCanvas(x: number, y: number) {
    return projectDevice(screenX + x * screenW, screenY + y * screenH);
  }
  function canvasToNormalizedScreen(x: number, y: number) {
    // Intersect the camera ray with z_local = 0 by solving the two projection equations.
    const rx = (x - ox) / (distance * zoom), ry = (y - oy) / (distance * zoom);
    const a = xx + rx * zx, b = xy + rx * zy;
    const c = yx + ry * zx, d = yy + ry * zy;
    const det = a * d - b * c;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-10) return null;
    const k = distance / (fit * det);
    const u = ((rx * d - ry * b) * k + layout.width / 2 - screenX) / screenW;
    const v = ((ry * a - rx * c) * k + layout.height / 2 - screenY) / screenH;
    if (u < -1e-8 || v < -1e-8 || u > 1 + 1e-8 || v > 1 + 1e-8) return null;
    return { x: Math.max(0, Math.min(1, u)), y: Math.max(0, Math.min(1, v)) };
  }
  function rotateVector(x: number, y: number, z: number): Vec3 {
    return { x: xx * x + xy * y + xz * z, y: yx * x + yy * y + yz * z, z: zx * x + zy * y + zz * z };
  }
  function toEye(x: number, y: number, z = 0): Vec3 {
    const r = rotateVector(x - layout.width / 2, y - layout.height / 2, z);
    return { x: r.x * fit, y: r.y * fit, z: r.z * fit };
  }
  return {
    layout, projectDevice, normalizedScreenToCanvas, canvasToNormalizedScreen, rotateVector, toEye, cameraDistance: distance,
    screenQuad: [normalizedScreenToCanvas(0, 0), normalizedScreenToCanvas(1, 0),
      normalizedScreenToCanvas(1, 1), normalizedScreenToCanvas(0, 1)],
  };
}
