// Serves the built app and keeps workspaces and settings as files in DATA_DIR.
// Plain Node, no dependencies.
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const PORT = Number(process.env.PORT ?? 8080);
// Only this computer can reach it unless told otherwise: there is no login.
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(process.env.DATA_DIR ?? '/data');
const APP_DIR = resolve(process.env.APP_DIR ?? 'dist');
const WORKSPACES = join(DATA_DIR, 'workspaces');
const SETTINGS = join(DATA_DIR, 'settings.json');
const MAX_BODY = 200 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const send = (response, status, body = '') => {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  response.end(body);
};

async function readBody(request) {
  // Other websites cannot send this content type here without permission, which is never given.
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Expected application/json');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY) throw new HttpError(413, 'Too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return { text, data: JSON.parse(text) };
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

/** Replaces a file in one step, so a crash never leaves half a workspace behind. */
let writes = 0;
async function writeAtomic(path, text) {
  const temporary = `${path}.${process.pid}.${writes++}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, path);
}

const readOptional = (path) =>
  readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });

async function listWorkspaces() {
  const names = (await readdir(WORKSPACES)).filter((name) => name.endsWith('.json'));
  const texts = await Promise.all(names.map((name) => readFile(join(WORKSPACES, name), 'utf8')));
  // One damaged file must not hide all the others.
  const valid = texts.filter((text, i) => {
    try {
      JSON.parse(text);
      return true;
    } catch {
      console.warn(`Skipping damaged workspace file ${names[i]}`);
      return false;
    }
  });
  return `[${valid.join(',')}]`;
}

async function api(request, response, path) {
  const { method } = request;
  if (path === '/api/health' && method === 'GET') {
    return send(response, 200, '{"app":"tinker-shape"}');
  }
  if (path === '/api/settings') {
    if (method === 'GET') return send(response, 200, (await readOptional(SETTINGS)) ?? '{}');
    if (method === 'PUT') {
      await writeAtomic(SETTINGS, (await readBody(request)).text);
      return send(response, 204);
    }
  }
  if (path === '/api/workspaces' && method === 'GET') {
    return send(response, 200, await listWorkspaces());
  }
  const id = /^\/api\/workspaces\/([\w-]{1,64})$/.exec(path)?.[1];
  if (id) {
    const file = join(WORKSPACES, `${id}.json`);
    if (method === 'GET') {
      const text = await readOptional(file);
      if (text === undefined) throw new HttpError(404, 'No such workspace');
      return send(response, 200, text);
    }
    if (method === 'PUT') {
      const { text, data } = await readBody(request);
      if (data?.format !== 'tinker-shape' || data.id !== id) {
        throw new HttpError(400, 'Not a workspace');
      }
      await writeAtomic(file, text);
      return send(response, 204);
    }
    if (method === 'DELETE') {
      await rm(file, { force: true });
      return send(response, 204);
    }
  }
  throw new HttpError(404, 'Not found');
}

async function serveApp(request, response, path) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed');
  }
  const file = resolve(APP_DIR, `.${path === '/' ? '/index.html' : path}`);
  if (!file.startsWith(APP_DIR + sep)) throw new HttpError(404, 'Not found');
  const info = await stat(file).catch(() => undefined);
  if (!info?.isFile()) throw new HttpError(404, 'Not found');
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': info.size,
    // Built assets have content hashes in their names; the page itself must stay fresh.
    'Cache-Control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
  });
  if (request.method === 'HEAD') return response.end();
  createReadStream(file).pipe(response);
}

await mkdir(WORKSPACES, { recursive: true });

const server = createServer(async (request, response) => {
  try {
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      throw new HttpError(400, 'Bad address');
    }
    if (path.startsWith('/api/')) await api(request, response, path);
    else await serveApp(request, response, path);
  } catch (error) {
    if (!error.status) console.error(error);
    const message = error.status ? error.message : `Server error: ${error.code ?? 'unknown'}`;
    send(response, error.status ?? 500, JSON.stringify({ error: message }));
  }
});

server.listen(PORT, HOST, () => console.log(`TinkerShape on port ${PORT}, data in ${DATA_DIR}`));

// As the container's first process, Node ignores these signals unless told to stop.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
  });
}
