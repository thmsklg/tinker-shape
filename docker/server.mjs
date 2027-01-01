// Runs TinkerShape as a server, in the Docker image and in the release for every system.
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { createLogin } from './login.mjs';
import { serve } from './serve.mjs';

const PORT = Number(process.env.PORT ?? 8080);
// Only this computer can reach it unless told otherwise.
const HOST = process.env.HOST ?? '127.0.0.1';
const DATA_DIR = resolve(process.env.DATA_DIR ?? '/data');
// Nobody is asked for a password unless one is set.
const PASSWORD = process.env.PASSWORD;
const APP_DIR = resolve(process.env.APP_DIR ?? 'dist');

async function readApp(name) {
  const file = resolve(APP_DIR, name);
  if (!file.startsWith(APP_DIR + sep)) return undefined;
  // A folder or a missing file is simply not there; anything else is a real problem.
  return readFile(file).catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') return undefined;
    throw error;
  });
}

const login = PASSWORD ? await createLogin({ password: PASSWORD, dataDir: DATA_DIR }) : undefined;
const server = await serve({ port: PORT, host: HOST, dataDir: DATA_DIR, readApp, login });
console.log(`TinkerShape on port ${PORT}, data in ${DATA_DIR}, ${login ? 'with a password' : 'without a password'}`);

// As the container's first process, Node ignores these signals unless told to stop.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
  });
}
