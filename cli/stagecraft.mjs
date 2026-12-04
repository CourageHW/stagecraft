#!/usr/bin/env node
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { tsImport } from 'tsx/esm/api';

const root = fileURLToPath(new URL('../', import.meta.url));
const help = `Usage:
  stagecraft presets
  stagecraft render --preset <id> -o <out.svg|out.png|out.json>
  stagecraft render --input <scene.json> -o <file> [--image <slide.png>]
                    [--aspect 16:9|9:16|1:1|readme] [--time <seconds>]

--input loads a saved scene in place of the preset. --image replaces its active
slide. PNG renders at 2× resolution at the given time (default 0 seconds).
SVG includes the full animation. JSON saves the resulting editable scene.`;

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
async function browserRender(scene, time, extension) {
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
    const data = await page.evaluate(async ({ scene, time, extension }) => {
      if (extension === '.svg') {
        const { exportSceneAnimatedSvg } = await import('/src/exporters/svgExporter.ts');
        return (await exportSceneAnimatedSvg(scene)).svgText;
      }
      const { exportScenePng } = await import('/src/exporters/pngExporter.ts');
      return (await exportScenePng(scene, time, { scale: 2 })).dataUrl;
    }, { scene, time, extension });
    return extension === '.svg' ? data : Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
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

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { console.log(help); return; }
  const { values } = parseArgs({
    args, options: {
      preset: { type: 'string' }, input: { type: 'string' }, image: { type: 'string' }, aspect: { type: 'string' },
      time: { type: 'string' }, output: { type: 'string', short: 'o' }, help: { type: 'boolean', short: 'h' },
    }
  });
  if (values.help) { console.log(help); return; }
  const core = await tsImport('../src/core/index.ts', import.meta.url);
  if (cmd === 'presets') {
    console.log('PRESET                 ASPECT    NAME');
    for (const meta of core.TEMPLATE_META_LIST) {
      console.log(meta.id.padEnd(23) + meta.recommendedAspect.padEnd(9) + meta.name);
    }
    console.log('\nAspect ratios: ' + Object.keys(core.ASPECT_DIMENSIONS).join('  '));
    return;
  }
  if (cmd !== 'render') throw new Error(`Unknown command "${cmd}". Run stagecraft --help.`);
  if (!values.output || (!values.preset && !values.input)) throw new Error('render requires --preset or --input, and -o <file>.');
  if (values.preset && !core.TEMPLATE_META_LIST.some(m => m.id === values.preset)) throw new Error('Unknown preset. Run stagecraft presets to list available IDs.');
  const ext = extname(values.output).toLowerCase();
  if (!['.json', '.png', '.svg'].includes(ext)) throw new Error('Output must have an .svg, .png, or .json extension.');
  if (values.aspect && !Object.hasOwn(core.ASPECT_DIMENSIONS, values.aspect)) throw new Error('Unknown aspect ratio.');
  const time = Number(values.time ?? 0);
  if (!Number.isFinite(time) || time < 0) throw new Error('--time must be a finite, nonnegative number of seconds.');
  const { parseSceneJson, serializeSceneJson } = await tsImport('../src/exporters/sceneCodec.ts', import.meta.url);
  const scene = values.input ? parseSceneJson(await readFile(values.input, 'utf8')) : core.createTemplateScene(values.preset);
  if (values.aspect) scene.aspectRatio = values.aspect;
  if (values.image) {
    const bytes = await readFile(values.image);
    if (bytes.length < 33 || !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) || bytes.toString('ascii', 12, 16) !== 'IHDR') {
      throw new Error('--image expects a PNG file.');
    }
    const naturalWidth = bytes.readUInt32BE(16), naturalHeight = bytes.readUInt32BE(20);
    if (!naturalWidth || !naturalHeight) throw new Error('The PNG has invalid dimensions.');
    const slide = scene.slides.find(s => s.id === scene.activeSlideId);
    slide.kind = 'image';
    slide.imageDataUrl = 'data:image/png;base64,' + bytes.toString('base64');
    Object.assign(slide, { naturalWidth, naturalHeight });
  }
  let bytes;
  if (ext === '.json') bytes = serializeSceneJson(scene) + '\n';
  else if (ext === '.png' || scene.slides.some(s => /^data:image\/svg\+xml[;,]/i.test(s.imageDataUrl ?? ''))) {
    bytes = await browserRender(scene, time, ext);
  }
  else {
    const { exportSceneAnimatedSvg } = await tsImport('../src/exporters/svgExporter.ts', import.meta.url);
    bytes = (await exportSceneAnimatedSvg(scene)).svgText;
  }
  const destination = resolve(values.output);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
  console.log(`Wrote ${destination}`);
}

main().catch(error => { console.error('stagecraft: ' + error.message); process.exitCode = 1; });
