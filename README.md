<div align="center">

# Stagecraft

**Turn flat screenshots, real photos, and AI video clips into Apple-keynote 3D motion commercials (60fps MP4/WebM) and GitHub-safe zero-JS animated SVGs — right in your browser & CLI.**

*`Screen Studio` + `Rotato` + `Shots.so` + `BYOK Image-to-Video`, open-source, cross-platform, with zero recording and zero server cost.*

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-f97316?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/export-WebCodecs%204K%20MP4%20%2F%20WebM-38bdf8?style=flat-square" alt="WebCodecs 4K MP4/WebM" />
  <img src="https://img.shields.io/badge/svg-Zero--JS%20GitHub%20Safe-22c55e?style=flat-square" alt="Zero-JS GitHub SVG" />
  <img src="https://img.shields.io/badge/AI-Director%20Chat%20%2B%20MCP%20Server-eab308?style=flat-square" alt="AI Director & MCP Server" />
  <img src="https://img.shields.io/badge/server%20cost-%240%20client--side-18181b?style=flat-square" alt="Zero Server Cost" />
</p>

<p>
  <strong>English</strong> · <a href="./README.ko.md">한국어</a> · <a href="./ARCHITECTURE.md">Architecture</a> · <a href="./skills/stagecraft/SKILL.md">Agent SKILL.md</a> · <a href="./.claude-plugin/plugin.json">Claude Plugin</a> · <a href="./CONTRIBUTING.md">Contributing</a>
</p>

</div>

---

<p align="center">
  <img src="./assets/hero-keynote.svg" alt="Stagecraft Live Zero-JS Animated SVG Hero" width="100%" />
  <br />
  <sub>▲ <strong>Not a GIF.</strong> That is a <strong>~68 KB pure CSS/SVG animation</strong> with optical glass sweeps, studio lighting &amp; bokeh generated directly by Stagecraft's CLI — zero <code>&lt;script&gt;</code>, infinite retina sharpness, native inside GitHub Markdown.</sub>
</p>

---

## Why Stagecraft?

Recording clean product demos is painful — cursors jitter, notifications leak private data, macOS-only apps lock out Windows/Linux teams, and 15 MB GIFs blur inside GitHub READMEs.

**Stagecraft flips the workflow:** paste any static screenshot (`Ctrl/Cmd+V`), click where you want the camera to zoom, and let an analytical spring-physics 3D engine choreograph the camera glide, cursor click ripple, frosted-glass hooks, and hardware-accelerated export — **100% locally on your GPU**.

| Capability | Stagecraft (MIT) | Screen Studio | Rotato | Shots.so | VHS |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Zero-recording screenshot → 3D motion** | ✅ | ❌ (recording only) | ✅ | ❌ (static) | ❌ (CLI only) |
| **Runs in any browser (macOS / Win / Linux)** | ✅ | ❌ (macOS only) | ❌ (macOS only) | ✅ | ✅ |
| **GitHub-safe Zero-JS Animated SVG (~68 KB)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **60fps 4K MP4 / WebM via WebCodecs** | ✅ | ✅ | ✅ | ❌ | GIF/MP4 |
| **Marketing Hooks (iOS Push, Search, Metrics, Wipe)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Headless CLI, stdio MCP Server & Claude Plugin** | ✅ | ❌ | ❌ | ❌ | CLI only |
| **Built-in AI Director Chat (Zero-Key + BYOK Vision & I2V)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Image → Living Video (MP4/WebM + Living FX + Veo/fal)** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Price & Cloud Server Cost** | **MIT Free / $0 infra** | $229 | $80+/yr | Freemium | Free |

---

## Interactive Pro Motion Studio

<p align="center">
  <img src="./assets/studio-preview.png" alt="Stagecraft Studio Workspace" width="100%" />
</p>

- **Zero-Friction Paste & Drop**: Drop or `Ctrl+V` paste any screenshot anywhere on the window — or launch instantly with 6 high-craft built-in demo screens.
- **Click-on-Stage 3D Targeting**: Enable **Target Click Mode**, click any button on the tilted 3D device screen, and Stagecraft uses inverse 3D homography to drop a synced camera zoom + cursor click ripple keyframe at the exact screen pixel.
- **3-Track Precision Timeline**: Scrub, drag, and edit `Camera & 3D Orbit`, `Cursor & Clicks`, and `Hook Overlays` with real-time spring curve previews (`Silky`, `Snappy`, `Bouncy`, `Cinema`).
- **4 Native Formats**: `16:9` (YouTube / Landing Pages), `9:16` (Reels / Shorts / TikTok), `1:1` (Social Feeds), and `2:1` (GitHub README Hero).
- **Built-in AI Director (`⌘K` / `Ctrl+K`)**: Direct camera zooms, 3D angles, backdrops, and hook overlays via **bilingual English & Korean natural language with zero API key**, or plug in your own OpenAI / Anthropic / Gemini / Ollama key (stored strictly in `localStorage`) for **Vision Auto-Direct** that inspects your screenshot and choreographs the entire storyboard automatically.

<p align="center">
  <img src="./assets/studio-ai-director.png" alt="Stagecraft Studio with AI Director Chat" width="100%" />
  <br />
  <sub>▲ Live bilingual <strong>AI Director</strong> inside the studio: one natural-language prompt applies camera zoom, sunset backdrop, and a Stripe notification card with 1-click Undo/Revert.</sub>
</p>

---

## Real Photo → Living Video & 3D Commercials (Not Just UI Mockups)

Stagecraft works with **any real photograph or video clip** — e-commerce products, cafés, architecture, hardware, or AI-generated footage (Veo, Sora, Kling, Runway).

- **Zero-Key Living Photo FX**: Drop a single flat photo and turn on `Steam & Pour` (rising volumetric vapor & golden extraction shimmer), `Studio Caustics` (metallic light waves & micro-glints), or `Cinema Dust` (warm light leaks & drifting bokeh) — rendered across live 60fps preview, WebCodecs MP4/WebM export, and ~100 KB GitHub-safe SVG.
- **Native Video Clips on the 3D Stage**: Drag and drop any `.mp4`, `.webm`, or `.mov` clip directly onto the floating glass / iPhone / macOS stage. Stagecraft plays it at 60fps in real time and deterministically seeks frame-by-frame during WebCodecs 4K export.
- **BYOK Image-to-Video inside AI Director (`⌘K`)**: Type *"Make the espresso pour with rising steam"* (or Korean *"커피가 추출되면서 스팀이 올라오게 해줘"*) — AI Director instantly applies Living FX + macro camera choreography, writes an optimized I2V prompt, and offers a **1-click `Generate AI Video (Veo / fal)`** action powered by your own **Google Gemini Veo**, **fal.ai (Kling v2 / Wan 2.1 / Luma)**, or **Custom / ComfyUI** endpoint (`localStorage` only, $0 server cost, 1-click Undo).

<table>
  <tr>
    <th width="36%">1 Flat Input Photo (Static)</th>
    <th width="64%">Stagecraft Output (Live ~100 KB Zero-JS Animated SVG)</th>
  </tr>
  <tr>
    <td align="center">
      <img src="./public/samples/studio-headphones.jpg" alt="Static Studio Headphones Photo" width="100%" />
      <br />
      <sub>Single 46 KB static product photo</sub>
    </td>
    <td align="center">
      <img src="./assets/photo-headphones-demo.svg" alt="Animated 3D Headphones Commercial SVG" width="100%" />
      <br />
      <sub>▲ Live 3D floating glass + Studio Caustics + macro zoom + glass reflection sweep + spec &amp; review callouts</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="./public/samples/espresso-craft.jpg" alt="Static Espresso Photo" width="100%" />
      <br />
      <sub>Single 50 KB static lifestyle photo</sub>
    </td>
    <td align="center">
      <img src="./assets/photo-espresso-demo.svg" alt="Animated 3D Espresso Commercial SVG" width="100%" />
      <br />
      <sub>▲ Live warm studio cyclorama + Steam &amp; Pour FX + crema macro dive + floating editorial badges</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./assets/studio-photo-mode.png" alt="Stagecraft Studio Real Photo & Living Video Mode" width="100%" />
  <br />
  <sub>▲ 1-click <strong>Real Photo Commercials</strong>, <strong>Living Photo FX</strong>, native <code>MP4/WebM</code> stage playback, and <strong>BYOK AI Video (Veo / fal.ai)</strong> right inside the AI Director — export to 4K 60fps MP4/WebM or ~100 KB animated SVG.</sub>
</p>

---

## Live Zero-JS Animated Preset Gallery

Every visual below is a **live, standalone ~65 KB `.svg` rendered by `stagecraft render`** — no JavaScript, no external assets, running natively inside GitHub's Camo proxy:

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/hook-search-opener.svg" alt="Search Opener Preset" width="100%" />
      <br />
      <strong>Search Opener</strong> — Spotlight typing + cursor glide
    </td>
    <td width="50%" align="center">
      <img src="./assets/before-after-wipe.svg" alt="Before After Wipe Preset" width="100%" />
      <br />
      <strong>Before / After Wipe</strong> — Glowing laser split comparison
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/kinetic-metrics.svg" alt="Kinetic Metrics Preset" width="100%" />
      <br />
      <strong>Kinetic Metrics</strong> — Odometer numbers + racing bar
    </td>
    <td width="50%" align="center">
      <img src="./assets/hook-ios-revenue.svg" alt="iOS Revenue Hook Preset" width="46%" />
      <br />
      <strong>iOS Revenue Hook (9:16)</strong> — Titanium iPhone + frosted push card
    </td>
  </tr>
</table>

---

## Quick Start

### 1. Run the Web Studio Locally (Zero Backend)

```bash
git clone https://github.com/CourageHW/stagecraft.git
cd stagecraft
npm install
npm run dev
```

Deploy anywhere statically (GitHub Pages workflow included in [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) or Cloudflare Pages) at **$0/month**.

### 2. Capture Any Live App URL → 3D Animated SVG (CLI & CI)

```bash
# List all built-in showcase templates & aspect ratios
node ./cli/stagecraft.mjs presets

# Capture a live localhost or production URL, direct it with natural language, and emit a GitHub-safe animated SVG
node ./cli/stagecraft.mjs capture http://localhost:3000 \
  --preset keynote-glide \
  --aspect readme \
  --prompt "Zoom 1.8x into top-right at 2s and add a +340% faster metric badge" \
  -o ./assets/readme-hero.svg

# Or render from any static screenshot
node ./cli/stagecraft.mjs render \
  --preset keynote-glide \
  --image ./path/to/your-app.png \
  --aspect readme \
  -o ./assets/readme-hero.svg
```

### 3. Connect to Claude Code, Cursor, Codex & Gemini via MCP / Plugin

Stagecraft ships a **zero-dependency, sub-20ms stdio MCP server** (`cli/mcp-server.mjs`), a Claude Code plugin manifest ([`.claude-plugin/plugin.json`](./.claude-plugin/plugin.json)), slash command ([`commands/stagecraft-hero.md`](./commands/stagecraft-hero.md)), and agent skill ([`skills/stagecraft/SKILL.md`](./skills/stagecraft/SKILL.md)).

Add Stagecraft to `.mcp.json` (or Cursor / Codex MCP settings):

```json
{
  "mcpServers": {
    "stagecraft": {
      "command": "node",
      "args": ["./cli/mcp-server.mjs"]
    }
  }
}
```

**Exposed MCP Tools (6):**
- `stagecraft_list_presets` — discover templates, aspect ratios, frames, backdrops & overlays
- `stagecraft_create_scene` — build a validated scene from a preset or local screenshot
- `stagecraft_direct_scene` — apply natural-language or structured `SceneOperation[]` choreography
- `stagecraft_render_svg` — compile a GitHub-Camo-safe Zero-JS animated `.svg` + Markdown snippet
- `stagecraft_render_png` — render a 1×/2×/4× Retina `.png` frame at timestamp `t`
- `stagecraft_capture_url` — capture any running `localhost` or live URL straight into a 3D animated `.svg` or `.png`!

---

## Engineering Highlights

1. **Analytical Spring Physics (`src/core/spring.ts`)** — Solves the exact closed-form damped harmonic oscillator equation (under-, critically-, and over-damped) at any timestamp `t`, guaranteeing zero frame-rate drift between 60fps live preview and offline video export.
2. **True 3D Perspective Mesh & Inverse Homography (`src/core/projection3d.ts`)** — Projects tilted macOS/Arc/iPhone frames through a perspective-correct subdivided mesh with multi-pass elevation shadows, specular glass reflection, and sub-pixel inverse homography (`< 1e-7` normalized round-trip error) for live Click-to-Zoom targeting.
3. **Zero-Server Hardware Video Encoding (`src/exporters/videoExporter.ts`)** — Drives deterministic offline frames through the browser's `VideoEncoder` (WebCodecs) + `mp4-muxer` (H.264) / `webm-muxer` (VP9), with automatic `MediaRecorder` fallback.
4. **GitHub Camo-Safe SVG Compiler (`src/exporters/svgExporter.ts`)** — Compiles camera transforms, cursor motion, click ripples, typing carets, racing bars, and `prefers-color-scheme` adaptation into pure CSS `@keyframes` + inline vectors with strictly zero `<script>` or external URLs.

---

## Development & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm test            # 157 tests across core physics, 3D homography, living video FX, exporters, AI Director & stdio MCP
npm run build       # Production Vite bundle
```

---

## License

MIT © Stagecraft Contributors. See [LICENSE](./LICENSE) for details.
