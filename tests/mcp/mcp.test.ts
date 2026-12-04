import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTemplateScene } from '../../src/core/presets';
import { directScene } from '../../src/director';
import { parseSceneJson } from '../../src/exporters/sceneCodec';

const serverPath = resolve('cli/mcp-server.mjs');
const cliPath = resolve('cli/stagecraft.mjs');
const toolNames = [
  'stagecraft_list_presets', 'stagecraft_create_scene', 'stagecraft_direct_scene',
  'stagecraft_render_svg', 'stagecraft_render_png', 'stagecraft_capture_url',
];
const initialize = {
  jsonrpc: '2.0', id: 1, method: 'initialize',
  params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'Stagecraft test', version: '1.0.0' } },
};
const initialized = { jsonrpc: '2.0', method: 'notifications/initialized' };
const ping = { jsonrpc: '2.0', id: 2, method: 'ping' };
const initializedResult = {
  protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'stagecraft', version: '1.0.0' },
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64');

type RpcResponse = {
  jsonrpc: string;
  id: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
};

let cwd: string;

beforeEach(async () => { cwd = await mkdtemp(join(tmpdir(), 'stagecraft-mcp-test-')); });
afterEach(async () => { await rm(cwd, { recursive: true, force: true }); });

async function exchange(chunks: (string | Buffer)[], entry = [serverPath]) {
  const child = spawn(process.execPath, entry, { cwd, stdio: 'pipe' });
  const stdout: Buffer[] = [];
  const stderr: Buffer[] = [];
  child.stdout.on('data', chunk => stdout.push(chunk));
  child.stderr.on('data', chunk => stderr.push(chunk));
  const closed = once(child, 'close');
  const timeout = setTimeout(() => child.kill(), 8000);
  try {
    for (const chunk of chunks) child.stdin.write(chunk);
    child.stdin.end();
    const [code] = await closed;
    expect(code, Buffer.concat(stderr).toString()).toBe(0);
    return Buffer.concat(stdout);
  } finally {
    clearTimeout(timeout);
    child.kill();
  }
}

const line = (value: unknown) => JSON.stringify(value) + '\n';

async function send(...messages: unknown[]): Promise<RpcResponse[]> {
  const bytes = await exchange([line(initialize), line(initialized), ...messages.map(line)]);
  const responses = bytes.toString().trim().split('\n').map(value => JSON.parse(value) as RpcResponse);
  expect(responses).toHaveLength(messages.length + 1);
  expect(responses[0]).toEqual({ jsonrpc: '2.0', id: 1, result: initializedResult });
  return responses.slice(1);
}

async function call<T>(name: string, args = {}) {
  const [response] = await send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } });
  expect(response.error).toBeUndefined();
  const result = response.result as { isError?: boolean; content: { type: string; text: string }[]; structuredContent: T };
  expect(result.isError, result.content[0]?.text).toBeUndefined();
  expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(result.structuredContent) }]);
  return result.structuredContent;
}

describe('Stagecraft stdio MCP', { timeout: 10000 }, () => {
  it('initializes, ignores the initialized notification, and answers ping through the CLI entry', async () => {
    const bytes = await exchange([line(initialize) + line(initialized) + line(ping)], [cliPath, 'mcp']);
    expect(bytes.toString().trim().split('\n').map(value => JSON.parse(value))).toEqual([
      { jsonrpc: '2.0', id: 1, result: initializedResult },
      { jsonrpc: '2.0', id: 2, result: {} },
    ]);
  });

  it('reads Content-Length as UTF-8 bytes and answers in the request framing', async () => {
    const body = Buffer.from(JSON.stringify({ ...initialize, id: '시작' }, null, 2));
    const response = await exchange([
      'content-len', `gth: ${body.length}\r\nContent-Type: application/json\r\n\r\n`,
      body.subarray(0, 26), body.subarray(26), line(initialized), line(ping),
    ]);
    const headerEnd = response.indexOf('\r\n\r\n');
    const header = response.subarray(0, headerEnd).toString();
    expect(header).toMatch(/^Content-Length: \d+$/);
    const bodyStart = headerEnd + 4;
    const bodyEnd = bodyStart + Number(header.split(':')[1]);
    expect(JSON.parse(response.subarray(bodyStart, bodyEnd).toString())).toEqual({
      jsonrpc: '2.0', id: '시작', result: initializedResult,
    });
    expect(response.subarray(bodyEnd).toString()).toBe(line({ jsonrpc: '2.0', id: 2, result: {} }));
  });

  it('recovers after malformed JSON and reports an unknown request method', async () => {
    const bytes = await exchange(['{\n', line({ ...ping, method: 'missing' }), line({ ...ping, id: 3 })]);
    const responses = bytes.toString().trim().split('\n').map(value => JSON.parse(value));
    expect(responses).toEqual([
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found' } },
      { jsonrpc: '2.0', id: 3, result: {} },
    ]);
  });

  it('advertises every tool with an object input schema', async () => {
    const [response] = await send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const { tools } = response.result as { tools: { name: string; inputSchema: { type: string } }[] };
    expect(tools.map(tool => tool.name)).toEqual(toolNames);
    expect(tools.every(tool => tool.inputSchema.type === 'object')).toBe(true);
  });

  it('lists all presets and scene options', async () => {
    const result = await call<{
      presets: { id: string }[]; aspectRatios: { id: string }[];
      deviceFrames: string[]; backdrops: string[]; overlayKinds: string[];
    }>('stagecraft_list_presets');
    expect(result.presets.map(preset => preset.id)).toEqual([
      'keynote-glide', 'ios-revenue-hook', 'search-opener', 'kinetic-metrics', 'before-after-wipe',
    ]);
    expect(result.aspectRatios.map(aspect => aspect.id)).toEqual(['16:9', '9:16', '1:1', 'readme']);
    expect(result.deviceFrames).toEqual(['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none']);
    expect(new Set(result.backdrops)).toEqual(new Set([
      'obsidian-aurora', 'warm-studio', 'editorial-sand', 'sunset-ray', 'blueprint-noir', 'emerald-carbon', 'titanium-mist',
    ]));
    expect(result.overlayKinds).toEqual(['notification-card', 'search-bar', 'metric-badge', 'callout-pill', 'wipe-compare']);
  });

  it('creates and saves a validated scene with embedded media and retimed keyframes', async () => {
    await writeFile(join(cwd, 'slide.png'), png);
    const { sceneJson, outputPath } = await call<{ sceneJson: string; outputPath: string }>('stagecraft_create_scene', {
      preset: 'keynote-glide', title: '런칭 & Demo', aspectRatio: 'readme', deviceFrame: 'arc-browser',
      backdrop: 'sunset-ray', browserUrl: 'example.com', imagePath: 'slide.png', durationSec: 4,
      outputPath: 'assets/scene.json',
    });
    const scene = parseSceneJson(sceneJson);
    expect(scene).toMatchObject({
      version: 1, title: '런칭 & Demo', templateId: 'keynote-glide', aspectRatio: 'readme', deviceFrame: 'arc-browser',
      browserUrl: 'example.com', durationSec: 4, background: { preset: 'sunset-ray' },
    });
    expect(scene.slides[0]).toMatchObject({
      kind: 'image', imageDataUrl: 'data:image/png;base64,' + png.toString('base64'), naturalWidth: 1, naturalHeight: 1,
    });
    expect(scene.cameraTrack.at(-1)?.timeSec).toBe(4);
    expect(outputPath).toBe(join(cwd, 'assets/scene.json'));
    expect(await readFile(outputPath, 'utf8')).toBe(sceneJson + '\n');
  });

  it('passes a saved scene and prompt through the Director', async () => {
    const scene = createTemplateScene('keynote-glide');
    const prompt = 'Switch to 9:16 with an iPhone frame and silky springs';
    await writeFile(join(cwd, 'before.json'), JSON.stringify(scene));
    const expected = await directScene(scene, prompt);
    const result = await call<{ sceneJson: string; appliedLabels: string[]; reply: string; outputPath: string }>(
      'stagecraft_direct_scene', { scenePath: 'before.json', prompt, outputPath: 'after.json' },
    );
    expect(parseSceneJson(result.sceneJson)).toEqual(expected.doc);
    expect(result.appliedLabels).toEqual(expected.appliedLabels);
    expect(result.reply).toBe(expected.reply);
    expect(await readFile(result.outputPath, 'utf8')).toBe(result.sceneJson + '\n');
  });

  it('applies explicit operations to a scene supplied as inline JSON', async () => {
    const scene = createTemplateScene('keynote-glide');
    const result = await call<{ sceneJson: string; appliedLabels: string[]; reply: string }>('stagecraft_direct_scene', {
      sceneJson: scene, prompt: 'Rename the scene',
      operations: [{ type: 'set_title', title: 'Directed launch' }],
    });
    expect(parseSceneJson(result.sceneJson).title).toBe('Directed launch');
    expect(result.appliedLabels).not.toHaveLength(0);
    expect(result.reply).toContain(result.appliedLabels[0]);
  });

  it('writes zero-JavaScript animated SVG as valid XML with embedded media', async () => {
    await writeFile(join(cwd, 'slide.png'), png);
    const { outputPath, byteLength, width, height, markdownSnippet } = await call<{
      outputPath: string; byteLength: number; width: number; height: number; markdownSnippet: string;
    }>('stagecraft_render_svg', {
      preset: 'keynote-glide', imagePath: 'slide.png', aspectRatio: 'readme', outputPath: 'assets/hero (wide).svg',
    });
    const svg = await readFile(outputPath, 'utf8');
    const xml = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(xml.querySelector('parsererror')).toBeNull();
    expect(xml.documentElement.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(xml.documentElement.localName).toBe('svg');
    expect(xml.querySelector('script, foreignObject')).toBeNull();
    expect(svg).toContain('@keyframes');
    expect(xml.querySelector('animate')).not.toBeNull();
    expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//i);
    expect(xml.querySelector('image')?.getAttribute('href')).toBe('data:image/png;base64,' + png.toString('base64'));
    expect(xml.documentElement.getAttribute('viewBox')).toBe('0 0 1280 640');
    expect([width, height, byteLength]).toEqual([1280, 640, Buffer.byteLength(svg)]);
    expect(markdownSnippet).toBe('![Keynote 3D Glide](./assets/hero%20%28wide%29.svg)');
  });
});
