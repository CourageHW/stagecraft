# Contributing to Stagecraft

Thank you for helping build the open-source cinematic motion studio for everyone!

## Local Development

```bash
git clone https://github.com/CourageHW/stagecraft.git
cd stagecraft
npm install
npm run dev
```

Run checks before submitting a Pull Request:

```bash
npm run typecheck
npm test
npm run build
```

## Architecture Overview

Stagecraft separates deterministic physics/scene math from output renderers so interactive 60fps preview, offline WebCodecs video encoding, and pure CSS/SVG compilation never drift apart:

- `src/core/` — Zero-DOM analytical harmonic spring solver (`spring.ts`), deterministic frame evaluator (`evaluator.ts`), 3D perspective mesh projection & inverse homography hit-testing (`projection3d.ts`, `renderer.ts`), art-directed procedural screens (`proceduralScreens.ts`), and showcase templates (`presets.ts`).
- `src/exporters/` — Hardware-accelerated WebCodecs `MP4`/`WebM` encoder (`videoExporter.ts`), GitHub-Camo-safe Zero-JS animated SVG compiler (`svgExporter.ts`), 4x Retina PNG exporter (`pngExporter.ts`), and URL/JSON scene codec (`sceneCodec.ts`).
- `src/ui/` & `src/state/` — React 19 Studio interface, Undo/Redo store, interactive Click-to-Zoom viewport, and multi-track keyframe timeline.
- `cli/` — Headless Node CLI (`stagecraft.mjs`) for automated CI and AI coding agent workflows.

## Adding a New Template or Backdrop

1. Add your preset metadata and `SceneDocument` factory in `src/core/presets.ts` (or backdrop palette in `src/core/backgrounds.ts`).
2. Ensure `npx vitest run` passes, including zero-JS SVG validation tests.
3. Include a rendered `.svg` or `.png` preview in your PR description!
