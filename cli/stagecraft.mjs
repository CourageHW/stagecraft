#!/usr/bin/env node
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { createServer as httpServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = fileURLToPath(new URL('../', import.meta.url));
const deviceFrames = ['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none'];
const overlayKinds = ['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare'];
const help = `Usage:
  stagecraft presets
  stagecraft render (--preset <id> | --input <scene.json>) -o <out.svg|out.png|out.json>
                    [--image <slide.png|slide.jpg|slide.webp>] [--aspect 16:9|9:16|1:1|readme]
                    [--time <seconds>] [--scale 1|2|4]
  stagecraft capture <url> -o <out.svg|out.png|out.json> [--preset keynote-glide]
                     [--aspect readme] [--frame macos-dark] [--prompt "..."] [--wait 600]
                     [--width <pixels> --height <pixels>] [--time <seconds>] [--scale 1|2|4]
  stagecraft direct --input <in.json> --prompt "..." -o <out.json|out.svg>
  stagecraft mcp

SVG includes the full animation. PNG defaults to 2× resolution at 0 seconds.
Capture defaults to a 1440×900 viewport and a 600 ms wait after DOMContentLoaded.
JSON saves the resulting editable scene.`;

const sourceModules = new Map();
function loadSource(path) {
  if (!sourceModules.has(path)) {
    // Use one tsx scope so overlapping imports share the same core modules.
    sourceModules.set(path, import('tsx/esm/api').then(({ tsImport }) =>
      tsImport(path, { parentURL: import.meta.url, namespace: 'stagecraft-cli' })));
  }
  return sourceModules.get(path);
}

const loadCore = () => loadSource('../src/core/index.ts');
const loadCodec = () => loadSource('../src/exporters/sceneCodec.ts');

async function launchChromium() {
  const { chromium } = await import('playwright');
  try { return await chromium.launch(); } catch (originalError) {
    const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache', 'ms-playwright');
    const dirs = await readdir(cache).catch(() => []);
    const candidates = [chromium.executablePath()];
    for (const dir of dirs.filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
      for (const platform of ['chrome-linux64', 'chrome-linux']) candidates.push(join(cache, dir, platform, 'chrome'));
    }
    const errors = [];
    for (const executablePath of new Set(candidates)) {
      if (!await access(executablePath).then(() => true, () => false)) continue;
      try { return await chromium.launch({ executablePath }); }
      catch (error) { errors.push(error.message); }
    }
    throw new Error(`Unable to launch Chromium for browser rendering. Install it with "npx playwright install chromium".\n${errors[0] || originalError.message}`);
  }
}

// A loopback-only ephemeral HTTP server gives Chromium the same canvas and core renderer as the studio.
async function browserRender(scene, timeSec, extension, scale) {
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'stagecraft-vite-'));
  let vite, http, browser;
  try {
    http = httpServer((req, res) => {
      if (req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><title>Stagecraft export</title>');
      } else vite.middlewares(req, res);
    });
    vite = await createServer({
      root, cacheDir, configFile: false, appType: 'custom', logLevel: 'error',
      server: { middlewareMode: { server: http }, hmr: { server: http }, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
    });
    await new Promise((yes, no) => { http.once('error', no); http.listen(0, '127.0.0.1', yes); });
    browser = await launchChromium();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${http.address().port}/`);
    const { data, width, height } = await page.evaluate(async ({ scene, timeSec, extension, scale }) => {
      if (extension === '.svg') {
        const { exportSceneAnimatedSvg } = await import('/src/exporters/svgExporter.ts');
        const { svgText, width, height } = await exportSceneAnimatedSvg(scene);
        return { data: svgText, width, height };
      }
      const { exportScenePng } = await import('/src/exporters/pngExporter.ts');
      const { dataUrl, width, height } = await exportScenePng(scene, timeSec, { scale });
      return { data: dataUrl, width, height };
    }, { scene, timeSec, extension, scale });
    const bytes = extension === '.svg' ? data : Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    return { bytes, width, height };
  } finally {
    try { await browser?.close(); } finally {
      try {
        if (http?.listening) {
          http.closeAllConnections();
          await new Promise(resolve => http.close(resolve));
        }
        await vite?.close();
      } finally { await rm(cacheDir, { recursive: true, force: true }); }
    }
  }
}

function jpegDimensions(bytes) {
  let offset = 2;
  while (bytes[offset++] === 0xff) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9 || offset + 2 > bytes.length) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) break;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
      return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
    }
    offset += length;
  }
  return [];
}

function webpDimensions(bytes) {
  const chunk = bytes.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && bytes.length >= 30) {
    return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  }
  if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
    const dimensions = bytes.readUInt32LE(21);
    return [1 + (dimensions & 0x3fff), 1 + ((dimensions >>> 14) & 0x3fff)];
  }
  if (chunk === 'VP8 ' && bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
    return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  }
  return [];
}

function embedImage(scene, bytes) {
  let mime, dimensions;
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      && bytes.toString('ascii', 12, 16) === 'IHDR') {
    mime = 'image/png';
    dimensions = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    mime = 'image/jpeg';
    dimensions = jpegDimensions(bytes);
  } else if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    mime = 'image/webp';
    dimensions = webpDimensions(bytes);
  }
  const [naturalWidth, naturalHeight] = dimensions ?? [];
  if (!naturalWidth || !naturalHeight) throw new Error('Expected a PNG, JPEG, or WebP image with valid dimensions.');
  const slide = scene.slides.find(item => item.id === scene.activeSlideId);
  Object.assign(slide, {
    kind: 'image', imageDataUrl: `data:${mime};base64,${bytes.toString('base64')}`, naturalWidth, naturalHeight,
  });
}

async function validateScene(scene) {
  const { parseSceneJson, serializeSceneJson } = await loadCodec();
  return parseSceneJson(serializeSceneJson(scene));
}

export async function listPresets() {
  const { TEMPLATE_META_LIST, ASPECT_DIMENSIONS, BACKGROUND_PRESETS } = await loadCore();
  return {
    presets: TEMPLATE_META_LIST,
    aspectRatios: Object.values(ASPECT_DIMENSIONS),
    deviceFrames,
    backdrops: Object.keys(BACKGROUND_PRESETS),
    overlayKinds,
  };
}

export async function createScene(options = {}) {
  const { preset = 'keynote-glide', title, aspectRatio, deviceFrame, backdrop, browserUrl, durationSec, imagePath } = options;
  const core = await loadCore();
  if (!core.TEMPLATE_META_LIST.some(meta => meta.id === preset)) throw new Error('Unknown preset. Run stagecraft presets to list available IDs.');
  if (aspectRatio !== undefined && !Object.hasOwn(core.ASPECT_DIMENSIONS, aspectRatio)) throw new Error('Unknown aspect ratio.');
  if (deviceFrame !== undefined && !deviceFrames.includes(deviceFrame)) throw new Error('Unknown device frame.');
  if (backdrop !== undefined && !Object.hasOwn(core.BACKGROUND_PRESETS, backdrop)) throw new Error('Unknown backdrop.');
  const scene = core.createTemplateScene(preset);
  for (const [key, value] of Object.entries({ title, aspectRatio, deviceFrame, browserUrl })) {
    if (value !== undefined) scene[key] = value;
  }
  if (backdrop !== undefined) scene.background = core.applyBackgroundPreset(backdrop, scene.background.paddingRatio);
  if (durationSec !== undefined) {
    if (!Number.isFinite(durationSec) || durationSec <= 0) throw new Error('durationSec must be positive and finite.');
    const rescale = time => (time / scene.durationSec) * durationSec;
    for (const frame of [...scene.cameraTrack, ...scene.cursorTrack]) frame.timeSec = rescale(frame.timeSec);
    for (const item of scene.overlayTrack) {
      item.startSec = rescale(item.startSec);
      item.endSec = rescale(item.endSec);
    }
    scene.durationSec = durationSec;
  }
  if (imagePath !== undefined) embedImage(scene, await readFile(imagePath));
  return validateScene(scene);
}

async function loadScene({ sceneJson, scenePath }) {
  if ((sceneJson === undefined) === (scenePath === undefined)) throw new Error('Provide exactly one of sceneJson or scenePath.');
  const { parseSceneJson } = await loadCodec();
  const json = scenePath !== undefined ? await readFile(scenePath, 'utf8') : sceneJson;
  return parseSceneJson(typeof json === 'string' ? json : JSON.stringify(json));
}

async function directScene(scene, prompt, operations) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('A Director prompt is required.');
  const director = await loadSource('../src/director/index.ts');
  if (operations === undefined) {
    const { doc, appliedLabels, reply } = await director.directScene(scene, prompt);
    return { scene: await validateScene(doc), appliedLabels, reply };
  }
  if (!Array.isArray(operations) || operations.some(operation => typeof operation?.type !== 'string')) {
    throw new Error('operations must be an array of SceneOperation objects.');
  }
  const { doc, appliedLabels, warnings } = director.applySceneOperations(scene, operations);
  const reply = appliedLabels.length ? `Applied ${appliedLabels.join(', ')}.` : 'No scene operations were applied.';
  return { scene: await validateScene(doc), appliedLabels, reply, warnings };
}

function resolveOutput(path, extensions) {
  if (typeof path !== 'string' || !path.trim()) throw new Error('An output path is required.');
  const outputPath = resolve(path);
  const extension = extname(outputPath).toLowerCase();
  if (!extensions.includes(extension)) throw new Error(`Output must use one of these extensions: ${extensions.join(', ')}.`);
  return { outputPath, extension };
}

async function save(outputPath, bytes) {
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, bytes);
}

export async function sceneResult(scene, path) {
  const { serializeSceneJson } = await loadCodec();
  const sceneJson = serializeSceneJson(scene);
  if (path === undefined) return { sceneJson };
  const { outputPath } = resolveOutput(path, ['.json']);
  await save(outputPath, sceneJson + '\n');
  return { sceneJson, outputPath };
}

function markdownSnippet(outputPath, title, extension) {
  const path = relative(process.cwd(), outputPath).split(sep).map(part =>
    encodeURIComponent(part).replace(/[()]/g, char => char === '(' ? '%28' : '%29')).join('/');
  const link = path.startsWith('../') ? path : './' + path;
  const alt = title.replace(/[\r\n]+/g, ' ').replace(/[\\\[\]<>`*_]/g, '\\$&');
  return extension === '.json' ? `[Download ${alt} Stagecraft scene](${link})` : `![${alt}](${link})`;
}

function validateFrame(timeSec, scale) {
  if (!Number.isFinite(timeSec) || timeSec < 0) throw new Error('timeSec must be a finite, nonnegative number of seconds.');
  if (![1, 2, 4].includes(scale)) throw new Error('PNG scale must be 1, 2, or 4.');
}

async function writeScene(scene, { outputPath, extension }, timeSec = 0, scale = 2) {
  validateFrame(timeSec, scale);
  let bytes, width, height;
  if (extension === '.json') {
    const { serializeSceneJson } = await loadCodec();
    bytes = serializeSceneJson(scene) + '\n';
  } else if (extension === '.png' || scene.slides.some(slide => /^data:image\/svg\+xml[;,]/i.test(slide.imageDataUrl ?? ''))) {
    ({ bytes, width, height } = await browserRender(scene, timeSec, extension, scale));
  } else {
    const { exportSceneAnimatedSvg } = await loadSource('../src/exporters/svgExporter.ts');
    ({ svgText: bytes, width, height } = await exportSceneAnimatedSvg(scene));
  }
  await save(outputPath, bytes);
  return {
    outputPath, byteLength: Buffer.byteLength(bytes), width, height,
    markdownSnippet: markdownSnippet(outputPath, scene.title, extension),
  };
}

export async function directSceneInput({ prompt, operations, outputPath, ...input }, extensions = ['.json']) {
  const destination = outputPath === undefined ? undefined : resolveOutput(outputPath, extensions);
  const { scene, ...result } = await directScene(await loadScene(input), prompt, operations);
  const { serializeSceneJson } = await loadCodec();
  return { ...result, sceneJson: serializeSceneJson(scene), ...(destination && await writeScene(scene, destination)) };
}

export async function renderScene(options, extensions = ['.svg', '.png', '.json']) {
  const { sceneJson, scenePath, prompt, imagePath, aspectRatio, timeSec, scale, preset, outputPath } = options;
  const destination = resolveOutput(outputPath, extensions);
  const hasInput = sceneJson !== undefined || scenePath !== undefined;
  let scene;
  if (hasInput) {
    scene = await loadScene({ sceneJson, scenePath });
    if (preset !== undefined) {
      const { TEMPLATE_META_LIST } = await loadCore();
      if (!TEMPLATE_META_LIST.some(meta => meta.id === preset)) throw new Error('Unknown preset. Run stagecraft presets to list available IDs.');
    }
    if (aspectRatio !== undefined) scene.aspectRatio = aspectRatio;
    if (imagePath !== undefined) embedImage(scene, await readFile(imagePath));
    scene = await validateScene(scene);
  } else {
    scene = await createScene({ preset, imagePath, aspectRatio });
  }
  if (prompt !== undefined) ({ scene } = await directScene(scene, prompt));
  return writeScene(scene, destination, timeSec, scale);
}

export async function captureUrl({
  url, outputPath, prompt, viewport = { width: 1440, height: 900 }, waitMs = 600,
  preset, aspectRatio = 'readme', deviceFrame, timeSec = 0, scale = 2,
}) {
  const destination = resolveOutput(outputPath, ['.svg', '.png', '.json']);
  const address = URL.canParse(url) && new URL(url);
  if (!address || !['http:', 'https:'].includes(address.protocol)) throw new Error('Capture requires an HTTP or HTTPS URL.');
  if (!viewport || !['width', 'height'].every(key => Number.isSafeInteger(viewport[key]) && viewport[key] > 0)) {
    throw new Error('Viewport width and height must be positive integers.');
  }
  if (!Number.isFinite(waitMs) || waitMs < 0) throw new Error('waitMs must be finite and nonnegative.');
  validateFrame(timeSec, scale);
  let scene = await createScene({ preset, aspectRatio, deviceFrame });
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    await page.goto(address.href, { waitUntil: 'domcontentloaded' });
    if (waitMs) await page.waitForTimeout(waitMs);
    embedImage(scene, await page.screenshot({ type: 'png' }));
    scene.title = (await page.title()).trim() || scene.title;
    scene.browserUrl = page.url();
  } finally {
    await browser.close();
  }
  if (prompt !== undefined) ({ scene } = await directScene(scene, prompt));
  return writeScene(scene, destination, timeSec, scale);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { console.log(help); return; }
  const { values, positionals } = parseArgs({
    args, allowPositionals: cmd === 'capture', options: {
      preset: { type: 'string' }, input: { type: 'string' }, image: { type: 'string' }, aspect: { type: 'string' },
      frame: { type: 'string' }, prompt: { type: 'string' }, wait: { type: 'string' },
      width: { type: 'string' }, height: { type: 'string' }, time: { type: 'string' }, scale: { type: 'string' },
      output: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' },
    }
  });
  if (values.help) { console.log(help); return; }
  if (cmd === 'mcp') {
    if (args.length) throw new Error('mcp takes no arguments.');
    const { startMcpServer } = await import('./mcp-server.mjs');
    startMcpServer();
    return;
  }
  if (cmd === 'presets') {
    const { presets, aspectRatios } = await listPresets();
    console.log('PRESET                 ASPECT    NAME');
    for (const meta of presets) {
      console.log(meta.id.padEnd(23) + meta.recommendedAspect.padEnd(9) + meta.name);
    }
    console.log('\nAspect ratios: ' + aspectRatios.map(aspect => aspect.id).join('  '));
    return;
  }
  const { input: scenePath, output: outputPath, image: imagePath, aspect: aspectRatio, preset, prompt } = values;
  const timeSec = Number(values.time ?? 0);
  const scale = Number(values.scale ?? 2);
  let result;
  switch (cmd) {
    case 'render':
      if (!outputPath || (!preset && !scenePath)) throw new Error('render requires --preset or --input, and -o <file>.');
      result = await renderScene({ scenePath, outputPath, imagePath, aspectRatio, preset, prompt, timeSec, scale });
      break;
    case 'capture':
      if (!outputPath || positionals.length !== 1) throw new Error('capture requires a URL and -o <file>.');
      result = await captureUrl({
        url: positionals[0], outputPath, aspectRatio, deviceFrame: values.frame, preset, prompt, timeSec, scale,
        waitMs: Number(values.wait ?? 600),
        viewport: { width: Number(values.width ?? 1440), height: Number(values.height ?? 900) },
      });
      break;
    case 'direct':
      if (!scenePath || !prompt || !outputPath) throw new Error('direct requires --input, --prompt, and -o <file>.');
      result = await directSceneInput({ scenePath, prompt, outputPath }, ['.json', '.svg']);
      console.log(result.reply);
      break;
    default:
      throw new Error(`Unknown command "${cmd}". Run stagecraft --help.`);
  }
  console.log(`Wrote ${result.outputPath}`);
  if (cmd === 'capture') console.log(result.markdownSnippet);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error('stagecraft: ' + error.message); process.exitCode = 1; });
}
