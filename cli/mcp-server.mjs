#!/usr/bin/env node
import { Console } from 'node:console';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const protocolVersions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const serverInfo = { name: 'stagecraft', version: '1.0.0' };
const text = description => ({ type: 'string', description });
const number = (description, minimum = 0) => ({ type: 'number', minimum, description });
const object = (properties, required = []) => ({ type: 'object', properties, required });
const preset = text('Template ID. Defaults to keynote-glide.');
const imagePath = text('Path to a local PNG, JPEG, or WebP screenshot.');
const aspectRatio = { type: 'string', enum: ['16:9', '9:16', '1:1', 'readme'] };
const deviceFrame = { type: 'string', enum: ['macos-dark', 'arc-browser', 'iphone-pro', 'floating-glass', 'none'] };
const prompt = text('Choreography instructions for the local Stagecraft Director.');
const sceneInput = {
  sceneJson: { type: ['string', 'object'], description: 'A SceneDocument as a JSON string or object.' },
  scenePath: text('Path to a saved SceneDocument JSON file. Supply either scenePath or sceneJson.'),
};
const renderInput = { ...sceneInput, preset, imagePath, aspectRatio, prompt };
const pngOptions = {
  timeSec: number('Playhead time in seconds. Defaults to 0.'),
  scale: { type: 'integer', enum: [1, 2, 4], description: 'PNG resolution multiplier. Defaults to 2.' },
};

const tools = [
  {
    name: 'stagecraft_list_presets',
    description: 'List Stagecraft templates, aspect ratios, device frames, backdrops, and overlay kinds.',
    inputSchema: object({}),
  }, {
    name: 'stagecraft_create_scene',
    description: 'Create a validated, editable Stagecraft scene and optionally save it to a JSON file.',
    inputSchema: object({
      preset, title: text('Scene title.'), aspectRatio, deviceFrame, imagePath,
      backdrop: text('Backdrop preset ID from stagecraft_list_presets.'),
      browserUrl: text('Address displayed in browser frame chrome.'),
      durationSec: { type: 'number', exclusiveMinimum: 0, description: 'Animation duration in seconds.' },
      outputPath: text('Optional destination .json path.'),
    }),
  }, {
    name: 'stagecraft_direct_scene',
    description: 'Direct a scene from a prompt or apply explicit SceneOperation objects.',
    inputSchema: {
      ...object({
        ...sceneInput, prompt,
        operations: {
          type: 'array', items: object({ type: text('SceneOperation type.') }, ['type']),
          description: 'Apply these operations in place of inferring operations from the prompt.',
        },
        outputPath: text('Optional destination .json path.'),
      }, ['prompt']),
      oneOf: [{ required: ['sceneJson'] }, { required: ['scenePath'] }],
    },
  }, {
    name: 'stagecraft_render_svg',
    description: 'Render a zero-JavaScript animated SVG with embedded assets for a GitHub README.',
    inputSchema: object({ ...renderInput, outputPath: text('Destination .svg path.') }, ['outputPath']),
  }, {
    name: 'stagecraft_render_png',
    description: 'Render a still PNG at the given time and resolution using headless Chromium.',
    inputSchema: object({ ...renderInput, ...pngOptions, outputPath: text('Destination .png path.') }, ['outputPath']),
  }, {
    name: 'stagecraft_capture_url',
    description: 'Capture a live page in Chromium and export it as an animated SVG, PNG, or editable scene with README Markdown.',
    inputSchema: object({
      url: text('HTTP or HTTPS page to capture. Localhost is supported.'),
      outputPath: text('Destination .svg, .png, or .json path.'),
      viewport: object({
        width: { type: 'integer', minimum: 1 }, height: { type: 'integer', minimum: 1 },
      }, ['width', 'height']),
      waitMs: number('Milliseconds to wait after DOMContentLoaded. Defaults to 600.'),
      preset, aspectRatio, deviceFrame, prompt, ...pngOptions,
    }, ['url', 'outputPath']),
  },
];

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const handlers = {
  stagecraft_list_presets: cli => cli.listPresets(),
  async stagecraft_create_scene(cli, args) {
    return cli.sceneResult(await cli.createScene(args), args.outputPath);
  },
  stagecraft_direct_scene: (cli, args) => cli.directSceneInput(args),
  stagecraft_render_svg: (cli, args) => cli.renderScene(args, ['.svg']),
  stagecraft_render_png: (cli, args) => cli.renderScene(args, ['.png']),
  stagecraft_capture_url: (cli, args) => cli.captureUrl(args),
};

async function callTool(name, args) {
  try {
    const cli = await import('./stagecraft.mjs');
    const structuredContent = await handlers[name](cli, args);
    return { structuredContent, content: [{ type: 'text', text: JSON.stringify(structuredContent) }] };
  } catch (error) {
    return { isError: true, content: [{ type: 'text', text: error.message }] };
  }
}

export function startMcpServer() {
  const { stdin, stdout, stderr } = process;
  // Reserve stdout for JSON-RPC, including when a lazily loaded tool logs.
  globalThis.console = new Console(stderr, stderr);

  function send(message, framed) {
    const json = JSON.stringify({ jsonrpc: '2.0', ...message });
    stdout.write(framed ? `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}` : json + '\n');
  }

  function sendError(id, code, message, framed) {
    send({ id, error: { code, message } }, framed);
  }

  function receive(bytes, framed) {
    let request;
    try {
      request = JSON.parse(bytes.toString('utf8'));
    } catch {
      sendError(null, -32700, 'Parse error', framed);
      return;
    }
    const { id, method, params } = request ?? {};
    if (!isObject(request) || request.jsonrpc !== '2.0' || typeof method !== 'string'
        || (id != null && typeof id !== 'string' && !Number.isFinite(id))) {
      sendError(null, -32600, 'Invalid Request', framed);
      return;
    }
    // Includes notifications/initialized. JSON-RPC notifications receive no reply.
    if (id === undefined) return;
    if (params !== undefined && !isObject(params)) {
      sendError(id, -32602, 'Invalid params', framed);
      return;
    }
    const reply = result => send({ id, result }, framed);
    switch (method) {
      case 'initialize': {
        const requested = params?.protocolVersion;
        const protocolVersion = protocolVersions.includes(requested) ? requested : protocolVersions[0];
        reply({ protocolVersion, capabilities: { tools: {} }, serverInfo });
        break;
      }
      case 'ping':
        reply({});
        break;
      case 'tools/list':
        reply({ tools });
        break;
      case 'tools/call': {
        const { name, arguments: args = {} } = params ?? {};
        if (typeof name !== 'string' || !Object.hasOwn(handlers, name) || !isObject(args)) {
          sendError(id, -32602, 'Expected a known tool name and an arguments object', framed);
          return;
        }
        void callTool(name, args).then(reply);
        break;
      }
      default:
        sendError(id, -32601, 'Method not found', framed);
    }
  }

  let headers;
  let remainingBodyBytes = 0;
  let pieces = [];

  function take(piece) {
    if (!pieces.length) return piece;
    pieces.push(piece);
    const bytes = Buffer.concat(pieces);
    pieces = [];
    return bytes;
  }

  function receiveLine(bytes) {
    const line = bytes.toString('utf8').trim();
    if (!headers && /^content-(?:length|type)\s*:/i.test(line)) headers = [];
    if (!headers) {
      if (line) receive(bytes, false);
      return;
    }
    if (line) {
      headers.push(line);
      return;
    }
    const lengths = headers.filter(header => /^content-length\s*:/i.test(header));
    headers = undefined;
    const match = lengths.length === 1 && /^content-length\s*:\s*(\d+)$/i.exec(lengths[0]);
    const length = match ? Number(match[1]) : 0;
    if (!Number.isSafeInteger(length) || length <= 0) {
      sendError(null, -32700, 'Invalid Content-Length', true);
      return;
    }
    remainingBodyBytes = length;
  }

  stdin.on('data', chunk => {
    let offset = 0;
    while (offset < chunk.length) {
      if (remainingBodyBytes) {
        const length = Math.min(remainingBodyBytes, chunk.length - offset);
        const piece = chunk.subarray(offset, offset + length);
        offset += length;
        remainingBodyBytes -= length;
        if (remainingBodyBytes) pieces.push(piece);
        else receive(take(piece), true);
        continue;
      }
      const newline = chunk.indexOf(0x0a, offset);
      if (newline === -1) {
        pieces.push(chunk.subarray(offset));
        break;
      }
      receiveLine(take(chunk.subarray(offset, newline)));
      offset = newline + 1;
    }
  });
  stdin.on('end', () => {
    if (!headers && !remainingBodyBytes && pieces.length) receiveLine(take(Buffer.alloc(0)));
    if (headers || remainingBodyBytes) sendError(null, -32700, 'Incomplete Content-Length message', true);
  });
  stdout.on('error', error => {
    if (error.code === 'EPIPE') process.exit(0);
    console.error(error);
    process.exit(1);
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) startMcpServer();
