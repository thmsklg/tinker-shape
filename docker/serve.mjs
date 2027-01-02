// Serves the built app and keeps workspaces and settings as files. Used by server.mjs and by the Windows app.
// Plain Node, no dependencies.
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

/** The second is from before the app was renamed: a window that was open during the update still sends it. */
const FORMATS = ['knubbel', 'tinker-shape'];
const MAX_BODY = 200 * 1024 * 1024;
/** Enough for a password; anyone can send one, so it must not fill the memory. */
const MAX_LOGIN_BODY = 10 * 1024;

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

const send = (response, status, body = '', headers = {}) => {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(body);
};

async function readBody(request, limit = MAX_BODY) {
  // Other websites cannot send this content type here without permission, which is never given.
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'Expected application/json');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > limit) throw new HttpError(413, 'Too large');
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

async function listWorkspaces(folder) {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.json'));
  const texts = await Promise.all(names.map((name) => readFile(join(folder, name), 'utf8')));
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

/** Answers what has to do with the login, and refuses everything else without one. Returns whether it has answered. */
async function guard(request, response, path, login) {
  if (path === '/api/login' && request.method === 'POST') {
    const { data } = await readBody(request, MAX_LOGIN_BODY);
    const { cookie, wait } = login.tryPassword(request, data?.password);
    if (cookie) send(response, 204, '', { 'Set-Cookie': cookie });
    else if (wait) send(response, 429, '{"error":"Too many tries"}', { 'Retry-After': wait });
    else send(response, 403, '{"error":"Wrong password"}');
    return true;
  }
  if (path === '/api/logout' && request.method === 'POST') {
    send(response, 204, '', { 'Set-Cookie': login.logOut(request) });
    return true;
  }
  if (!login.isLoggedIn(request)) throw new HttpError(401, 'Not logged in');
  return false;
}

async function api(request, response, path, { workspaces, settings }, { login, about, onWindow }) {
  const { method } = request;
  if (path === '/api/health' && method === 'GET') {
    const state = login && { login: login.isLoggedIn(request) ? 'done' : 'needed' };
    return send(response, 200, JSON.stringify({ app: 'knubbel', ...about, ...state }));
  }
  if (login && (await guard(request, response, path, login))) return;
  if (path === '/api/window' && method === 'GET' && onWindow) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    response.flushHeaders();
    return onWindow(response);
  }
  if (path === '/api/settings') {
    if (method === 'GET') return send(response, 200, (await readOptional(settings)) ?? '{}');
    if (method === 'PUT') {
      await writeAtomic(settings, (await readBody(request)).text);
      return send(response, 204);
    }
  }
  if (path === '/api/workspaces' && method === 'GET') {
    return send(response, 200, await listWorkspaces(workspaces));
  }
  const id = /^\/api\/workspaces\/([\w-]{1,64})$/.exec(path)?.[1];
  if (id) {
    const file = join(workspaces, `${id}.json`);
    if (method === 'GET') {
      const text = await readOptional(file);
      if (text === undefined) throw new HttpError(404, 'No such workspace');
      return send(response, 200, text);
    }
    if (method === 'PUT') {
      const { text, data } = await readBody(request);
      if (!FORMATS.includes(data?.format) || data.id !== id) {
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

async function serveApp(request, response, path, readApp) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed');
  }
  const name = path === '/' ? 'index.html' : path.slice(1);
  const content = await readApp(name);
  if (!content) throw new HttpError(404, 'Not found');
  response.writeHead(200, {
    'Content-Type': TYPES[extname(name)] ?? 'application/octet-stream',
    'Content-Length': content.byteLength,
    // Built assets have content hashes in their names; the page itself must stay fresh.
    'Cache-Control': name.startsWith('assets/') ? 'max-age=31536000, immutable' : 'no-cache',
  });
  response.end(request.method === 'HEAD' ? undefined : content);
}

/**
 * Starts serving and resolves to the server once it listens.
 * `readApp` gives the content of a file of the built app by its name, such as `assets/index.js`, or undefined.
 * `about` is added to what the app is told about its server.
 * `onWindow` gets a response that stays open for as long as a window of the app does.
 * With a `login` (see login.mjs), designs and settings are only for those who have the password.
 */
export async function serve({ port, host, dataDir, readApp, login, about, onWindow }) {
  const files = { workspaces: join(dataDir, 'workspaces'), settings: join(dataDir, 'settings.json') };
  await mkdir(files.workspaces, { recursive: true });

  const server = createServer(async (request, response) => {
    try {
      let path;
      try {
        path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      } catch {
        throw new HttpError(400, 'Bad address');
      }
      if (path.startsWith('/api/')) await api(request, response, path, files, { login, about, onWindow });
      else await serveApp(request, response, path, readApp);
    } catch (error) {
      if (!error.status) console.error(error);
      const message = error.status ? error.message : `Server error: ${error.code ?? 'unknown'}`;
      send(response, error.status ?? 500, JSON.stringify({ error: message }));
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  return server;
}
