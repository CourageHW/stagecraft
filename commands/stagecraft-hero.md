---
description: Generate a zero-JavaScript animated GitHub README hero from a running app or screenshot.
argument-hint: <url-or-screenshot> [output.svg] [choreography prompt]
---

# Stagecraft README hero

Use the source, output path, and direction in `$ARGUMENTS`. If the source is missing, ask for a running HTTP(S) URL or a local PNG, JPEG, or WebP screenshot. Default to `assets/readme-hero.svg` in the current project, the `keynote-glide` preset, and the `readme` aspect ratio.

1. For a live URL, call `stagecraft_capture_url` with `url`, `preset`, `aspectRatio`, and `outputPath`. Pass the requested `prompt` and `deviceFrame` when supplied. Use `viewport` or `waitMs` for a page that needs a specific layout or time to finish loading.
2. For a screenshot, call `stagecraft_render_svg` with `imagePath`, `preset`, `aspectRatio`, and `outputPath`. Pass the requested `prompt` when supplied. If the user wants a specific device frame or backdrop, use `stagecraft_create_scene` with those options first, then pass its `sceneJson` to the renderer.
3. Share the generated SVG path and returned `markdownSnippet`. If the README lives elsewhere, make the link relative to that file. Edit the README when asked.

If MCP is unavailable, use the capture or screenshot CLI commands in the Stagecraft skill. URL capture requires Playwright Chromium.
