---
name: stagecraft
description: Generate Apple-grade 3D motion product showcases, GitHub-safe zero-JS animated hero SVGs, and high-DPI mockups from screenshots or declarative JSON scenes using Stagecraft CLI.
---

# Stagecraft Agent Skill

Use Stagecraft whenever a user wants to create:
- **Animated GitHub `README.md` hero banners** (100% pure CSS/SMIL animated `.svg` with zero `<script>`, compatible with GitHub's Camo proxy and dark/light mode).
- **3D perspective device mockups** (`macOS Dark`, `Arc Browser`, `iPhone 16 Pro`, `Floating Glass`) from flat screenshots.
- **Launch social cards & kinetic benchmark visuals** (`16:9`, `9:16` Reels/Shorts, `1:1`, or `2:1` README hero).

## Quick Commands

### 1. List available showcase templates & aspect ratios
```bash
npx stagecraft presets
```

### 2. Render a GitHub-safe animated SVG hero from a screenshot
```bash
npx stagecraft render \
  --preset keynote-glide \
  --image ./docs/app-screenshot.png \
  --aspect readme \
  -o ./assets/readme-hero.svg
```

### 3. Render a 4x Retina PNG social preview card
```bash
npx stagecraft render \
  --preset kinetic-metrics \
  --image ./docs/dashboard.png \
  --aspect 16:9 \
  --time 2.4 \
  -o ./assets/og-card.png
```

### 4. Render from a custom `.stagecraft.json` choreography file
```bash
npx stagecraft render --input ./launch-scene.json -o ./assets/launch.svg
```

## Embedding in GitHub `README.md`
Because Stagecraft SVGs contain zero `<script>` tags and embed all assets inline, embed them directly in Markdown:

```markdown
<p align="center">
  <img src="./assets/readme-hero.svg" alt="Product Showcase" width="100%" />
</p>
```
