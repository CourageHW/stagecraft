# Stagecraft Architecture & Module Contract

This document defines the strict module boundaries and exact exports so all modules integrate cleanly with zero circular dependencies or file collisions.

## Directory Ownership & Contracts

### 1. `src/core/` (Deterministic Physics, 3D Projection, Procedural Screens & Presets)
**Shared Types**: `src/core/types.ts` (read-only contract — DO NOT break existing fields).

**Required Exports from `src/core/index.ts`**:
- `export * from './types';`
- `SPRING_PRESETS: Record<'silky' | 'snappy' | 'bouncy' | 'cinema', { stiffness: number; damping: number; mass: number }>`
- `createSpringConfig(preset: Exclude<SpringPresetId, 'custom'>): SpringConfig`
- `evaluateSpring(from: number, to: number, elapsedSec: number, config: SpringConfig): { value: number; velocity: number }`
- `sampleSpringCurve(config: SpringConfig, durationSec?: number, samples?: number): number[]`
- `BACKGROUND_PRESETS: Record<Exclude<BackgroundPresetId, 'custom'>, Omit<BackgroundConfig, 'preset'>>`
- `applyBackgroundPreset(preset: Exclude<BackgroundPresetId, 'custom'>, currentPadding?: number): BackgroundConfig`
- `TEMPLATE_META_LIST: TemplateMeta[]`
- `createTemplateScene(templateId: TemplateId): SceneDocument`
- `evaluateSceneAtTime(doc: SceneDocument, timeSec: number): EvaluatedSceneState`
- `preloadSceneImages(doc: SceneDocument): Promise<ImageCacheMap>`
- `getProceduralSlideCanvas(theme: ProceduralThemeId, width?: number, height?: number): HTMLCanvasElement | OffscreenCanvas`
- `getSlideDataUrl(slide: SlideMedia): string` (returns `slide.imageDataUrl` for `'image'` slides, or renders the procedural slide to a PNG/JPEG data URL for `'procedural'` slides — used by SVG exporter & thumbnails!)
- `renderSceneFrame(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, doc: SceneDocument, timeSec: number, options: RenderFrameOptions): StageHitMap`
- `computeExportDimensions(aspectRatio: AspectRatioPreset, resolution: ExportResolutionScale): { width: number; height: number }`

**Visual Quality Requirements for `src/core/`**:
1. **True 3D Perspective Projection**: Subdivide the device card + screen into a perspective-correct mesh/grid (or homography strip/triangle mesh) using a 3D camera matrix (`fov`, `rotateXDeg`, `rotateYDeg`, `rotateZDeg`, `zoom`, `focusX`, `focusY`) so rotating the MacBook/Browser/iPhone in X/Y/Z creates genuine 3D foreshortening (near edge larger, far edge narrower!), layered soft 3D drop shadows on the stage floor, subtle 3D rim thickness/bezel edge when tilted, and dynamic diagonal glass reflection sheen!
2. **Inverse Homography Hit-Testing**: `StageHitMap.canvasToNormalizedScreen(x, y)` must accurately invert the 3D projection so clicking anywhere on the tilted device screen in the studio viewport returns the exact normalized `{ x: [0..1], y: [0..1] }` screen coordinate.
3. **Art-Directed Procedural Demo Screens (`src/core/proceduralScreens.ts`)**: Render ultra-crisp, high-craft UI canvases (Stripe/Linear dark SaaS analytics dashboard, iOS Fintech card & revenue chart, AI Spotlight search UI, Checkout conversion UI, Before/After performance dashboard) with crisp typography, sparklines, badges, and realistic visual hierarchy so all 5 built-in presets look like $50M product launches immediately on boot!
4. **Hook Overlays**: Render crisp frosted-glass iOS notification cards (with Stripe/Star/Bolt vector badges), Spotlight search bar with live keystroke typing & blinking caret, Kinetic metric racing bars with tabular odometer numbers, Callout pills, and Before/After glowing laser split wipe.

---

### 2. `src/exporters/` & `cli/` (Zero-Server Video, GitHub-Safe Animated SVG, PNG, Codec, CLI)
**Required Exports from `src/exporters/index.ts`**:
- `exportSceneVideo(doc: SceneDocument, options: VideoExportOptions): Promise<VideoExportResult>`
  - Primary path: Offline deterministic frame loop (`t = frameIdx / fps`) rendered onto an offscreen/detached `<canvas>`, encoded via WebCodecs `VideoEncoder` + `mp4-muxer` (`avc1.640028` / `avc1.42001f` fallback, even dimensions guaranteed!) or `webm-muxer` (`vp09.00.10.08` / `vp8`).
  - Fallback path: If `typeof VideoEncoder === 'undefined'` or `VideoEncoder.isConfigSupported` rejects all profiles, seamlessly fallback to `canvas.captureStream` + `MediaRecorder` so video export succeeds in every browser.
- `exportSceneAnimatedSvg(doc: SceneDocument, options?: SvgExportOptions): Promise<SvgExportResult>`
  - **CRITICAL GITHUB CAMO RULES**:
    - ZERO `<script>` tags.
    - ZERO external `http://` or `https://` URLs (all slide images embedded via `getSlideDataUrl(slide)` as `data:image/...` inside `<image href="..."/>` or pure SVG primitives).
    - Pure CSS `@keyframes` inside `<style>` + SMIL `<animateMotion>` / `<animate>` for smooth 60fps looping camera zoom/pan/3D perspective transform, device frame chrome, cursor glide path, click ripple rings, typing text reveal, and overlay pop-ins!
    - Optional `@media (prefers-color-scheme: light)` / `dark` adaptive outer frame border & subtle glow.
    - Must produce valid XML `<svg xmlns="http://www.w3.org/2000/svg" ...>` that renders cleanly inside `<img src="output.svg">`.
- `exportScenePng(doc: SceneDocument, timeSec: number, options?: PngExportOptions): Promise<PngExportResult>`
- `serializeSceneJson(doc: SceneDocument): string` & `parseSceneJson(json: string): SceneDocument`
- `encodeSceneToUrlParam(doc: SceneDocument): string` & `decodeSceneFromUrlParam(encoded: string): SceneDocument | null`
- `downloadBlob(blob: Blob, filename: string): void`

**Headless CLI (`cli/stagecraft.mjs`)**:
- Executable Node ESM script (`#!/usr/bin/env node`) supporting:
  - `node ./cli/stagecraft.mjs presets` — lists all 5 built-in presets & aspect ratios.
  - `node ./cli/stagecraft.mjs render --preset <id> [--input <scene.json>] [--image <screenshot.png>] [--aspect 16:9|9:16|1:1|readme] -o <output.svg|output.png|output.json>` — uses Playwright headless Chromium (or pure SVG compiler via Vite/tsx) to generate production `.svg` and `.png` assets directly from the command line!

---

### 3. `src/state/`, `src/ui/`, `src/styles/` (Impeccable Industrial Studio UI)
**Aesthetic Direction**:
- Matte obsidian precision instrument (`#09090B` base, `#111115` panels, `#18181E` controls, `rgba(255,255,255,0.08)` 1px hairlines, warm optical amber `#F97316` & signal cyan `#38BDF8` accents — NO purple gradients, NO generic SaaS cards!).
- Full `100vw × 100vh` studio workspace (`overflow: hidden`):
  - **Top Bar**: Logo + editable scene title, 5-Preset Quick Switcher, Aspect Ratio selector (`16:9`, `9:16`, `1:1`, `README`), Undo/Redo buttons, `"Click Stage to Zoom"` toggle mode badge, and primary **Export** button opening the Export Studio Modal (`MP4`, `WebM`, `Animated SVG`, `4x PNG`, `Scene JSON`).
  - **Left Inspector (tabbed: `Media & Frame`, `Backdrop & 3D`, `Hooks & Overlays`)**:
    - Drag-and-drop / File picker / `Ctrl+V` global clipboard paste to replace screenshot immediately + switch built-in procedural demo themes.
    - Device Frame picker (`macOS Dark`, `Arc`, `iPhone 16 Pro`, `Floating Glass`, `Frameless`), Browser URL bar input, Shadow, Glass Reflection, Motion Blur, Padding sliders.
    - Backdrop 8 presets + custom color pickers, grain, vignette, spotlight sliders.
    - Hook Overlays manager: add/edit/delete Notification Cards, Search Typing Bars, Metric Racing Badges, Callout Pills, Before/After Wipe!
  - **Center Viewport**: Live 60fps `requestAnimationFrame` Canvas stage, interactive **Click-to-Add-Zoom** (clicking anywhere on the projected device screen uses `StageHitMap.canvasToNormalizedScreen` to insert a Camera Zoom + Cursor Click keyframe at the current playhead time!), transport bar (`Play/Pause [Space]`, `Restart`, `Loop`, tabular timecode `00:02.40 / 00:08.00`, FPS indicator).
  - **Bottom 3-Track Timeline + Right/Popover Keyframe Inspector**:
    - Scrubbable time ruler, draggable playhead, visual blocks/diamonds for `Camera & 3D Orbit`, `Cursor & Clicks`, and `Hook Overlays`.
    - Clicking any Camera/Cursor/Overlay keyframe lets you fine-tune `Zoom`, `Rotate X/Y/Z`, `Focus X/Y`, `Time`, and **Spring Preset (`Silky`, `Snappy`, `Bouncy`, `Cinema`)** with a live mini SVG graph of the spring oscillation curve (`sampleSpringCurve`)!
