---
name: stagecraft
description: Generate animated GitHub README heroes, cinematic 3D device mockups, and Retina PNGs from a live app, screenshot, or editable Stagecraft scene.
---

# Stagecraft

Use Stagecraft to capture a live product, animate a screenshot in a device frame, or update an existing motion scene. Animated SVGs embed their assets and use CSS and SMIL for playback inside GitHub README images.

## Install from CourageHW/stagecraft

```bash
git clone https://github.com/CourageHW/stagecraft.git
cd stagecraft
npm ci
npx playwright install chromium
```

Chromium is needed for live URL capture, PNG exports, and rasterizing SVG slide media in older scene files. In the examples below, replace `/absolute/path/to/stagecraft` with the clone path.

- **Claude Code** loads the project `.mcp.json` when you open the Stagecraft checkout. To use the skill and `/stagecraft:stagecraft-hero` in another project, run `claude --plugin-dir /absolute/path/to/stagecraft` from that project.
- **Cursor** can use the Stagecraft entry from `.mcp.json` in its project `.cursor/mcp.json` or its user `~/.cursor/mcp.json`. Use `/absolute/path/to/stagecraft/cli/mcp-server.mjs` as the Node argument and copy this skill directory into `.cursor/skills/` to install the skill in the project. [Cursor MCP setup](https://cursor.com/guides/coding-agent-mcp)
- **Codex** can register the server with `codex mcp add stagecraft -- node /absolute/path/to/stagecraft/cli/mcp-server.mjs`. Copy this skill directory into the target project's `.agents/skills/` to install the skill. [Codex MCP setup](https://developers.openai.com/codex/mcp)

Use absolute asset paths when the agent's working directory differs from the project. The server resolves relative paths against its working directory.

## MCP tools

| Tool | Use |
| --- | --- |
| `stagecraft_list_presets` | Discover templates, aspect ratios, frames, backdrops, and overlays. |
| `stagecraft_create_scene` | Start from a preset, apply scene settings, and optionally embed an image and save the editable scene. |
| `stagecraft_direct_scene` | Apply a prompt or explicit operations to `sceneJson` or `scenePath`. Returns the updated `sceneJson`, `appliedLabels`, and `reply`. |
| `stagecraft_render_svg` | Export a zero-JavaScript animated SVG from a preset or scene. |
| `stagecraft_render_png` | Export a 1×, 2×, or 4× PNG still using `scale` and `timeSec`. |
| `stagecraft_capture_url` | Screenshot any HTTP(S) page, including localhost, and export `.svg`, `.png`, or `.json`. |

For a running app, call `stagecraft_capture_url` with `url` and `outputPath`. It defaults to the `keynote-glide` preset, `readme` aspect ratio, a 1440×900 viewport, and a 600 ms wait after DOMContentLoaded. Pass `viewport: { width, height }`, `waitMs`, `deviceFrame`, or `prompt` to customize the capture. Paste the returned `markdownSnippet` into the README, adjusting the path if the README is in a different directory.

For a screenshot, render directly with `stagecraft_render_svg` and `imagePath`, or create a scene first when you need a device frame or backdrop override. Use the returned `sceneJson` as input to either Director or renderer.

## CLI workflows

Run these from the project receiving the assets. In the Stagecraft checkout itself, you can use `./cli/stagecraft.mjs` as the script path.

```bash
STAGECRAFT_CLI=/absolute/path/to/stagecraft/cli/stagecraft.mjs
node "$STAGECRAFT_CLI" presets

node "$STAGECRAFT_CLI" capture http://localhost:3000 \
  --preset keynote-glide --aspect readme --frame macos-dark --wait 600 \
  --prompt "Add a silky 1.7x zoom at 2.2s" -o ./assets/readme-hero.svg

node "$STAGECRAFT_CLI" render --preset keynote-glide \
  --image ./docs/app-screenshot.png --aspect readme -o ./assets/readme-hero.svg

node "$STAGECRAFT_CLI" direct --input ./launch-scene.json \
  --prompt "Add a highlight callout and use silky springs" -o ./assets/launch.svg

node "$STAGECRAFT_CLI" render --input ./launch-scene.json \
  --time 2.4 --scale 4 -o ./assets/social-preview.png
```

For an editable Director result, use a `.json` output path with `direct`. To run the stdio MCP server from the CLI, use `node "$STAGECRAFT_CLI" mcp`.
