import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
// @ts-expect-error The server is plain JavaScript.
import { createLogin } from '../docker/login.mjs';
// @ts-expect-error The server is plain JavaScript.
import { serve } from '../docker/serve.mjs';

const PASSWORD = 'correct horse';
const DAY = 24 * 60 * 60 * 1000;

let dataDir: string;
let time: number;
let stop: (() => Promise<void>)[];

beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'tinker-shape-'));
  time = Date.now();
  stop = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  await Promise.all(stop.map((f) => f()));
  await rm(dataDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** Starts a server on the same data, and gives what a browser can ask of it. */
async function start(password?: string) {
  const login = password && (await createLogin({ password, dataDir, now: () => time }));
  const server = await serve({ port: 0, host: '127.0.0.1', dataDir, readApp: async () => Buffer.from('the app'), login });
  stop.push(() => new Promise((done) => {
    server.close(() => done());
    server.closeAllConnections();
  }));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = (path: string, cookie = '', options: RequestInit = {}) =>
    fetch(address + path, { ...options, headers: { cookie, ...options.headers } });
  const logIn = (typed: unknown, headers = {}) =>
    ask('/api/login', '', {
      method: 'POST', body: JSON.stringify({ password: typed }), headers: { 'Content-Type': 'application/json', ...headers },
    });
  return { ask, logIn };
}

const cookieOf = (response: Response) => response.headers.get('set-cookie')!.split(';')[0];

describe('a server without a password', () => {
  test('asks nobody to log in', async () => {
    const { ask } = await start();
    expect(await (await ask('/api/health')).json()).toEqual({ app: 'tinker-shape' });
    expect((await ask('/api/workspaces')).status).toBe(200);
  });
});

describe('a server with a password', () => {
  test('gives designs and settings only to those who have it', async () => {
    const { ask, logIn } = await start(PASSWORD);
    const workspace = JSON.stringify({ format: 'tinker-shape', id: 'abc' });
    const put = { method: 'PUT', body: workspace, headers: { 'Content-Type': 'application/json' } };
    for (const [path, options] of [
      ['/api/workspaces'], ['/api/workspaces/abc'], ['/api/settings'], ['/api/anything'], ['/%61pi/workspaces'],
      ['/api/workspaces/abc', put], ['/api/settings', put], ['/api/workspaces/abc', { method: 'DELETE' }],
    ] as [string, RequestInit?][]) {
      expect((await ask(path, '', options)).status, `${options?.method ?? 'GET'} ${path}`).toBe(401);
    }
    // The app itself has to load, to ask for the password.
    expect(await (await ask('/')).text()).toBe('the app');
    expect(await (await ask('/api/health')).json()).toEqual({ app: 'tinker-shape', login: 'needed' });

    const answer = await logIn(PASSWORD);
    expect(answer.status).toBe(204);
    expect(answer.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Strict/);
    const cookie = cookieOf(answer);
    expect((await ask('/api/workspaces/abc', cookie, put)).status).toBe(204);
    expect(await (await ask('/api/workspaces', cookie)).json()).toHaveLength(1);
    expect(await (await ask('/api/health', cookie)).json()).toEqual({ app: 'tinker-shape', login: 'done' });
  });

  test.each(['', 'wrong', `${PASSWORD} `, null, 5, { length: 13 }])('does not take %j', async (typed) => {
    const answer = await (await start(PASSWORD)).logIn(typed);
    expect(answer.status).toBe(403);
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  test('does not take a login that was made up or changed', async () => {
    const { ask, logIn } = await start(PASSWORD);
    const [name, value] = cookieOf(await logIn(PASSWORD)).split('=');
    const [expires, signature] = value.split('.');
    for (const forged of ['', '.', expires, `${+expires + DAY}.${signature}`, `${expires}.${signature}0`, `${expires}.`]) {
      expect((await ask('/api/workspaces', `${name}=${forged}`)).status, forged).toBe(401);
    }
  });

  test('lets a login last through a restart, for a month, and until the password changes', async () => {
    const cookie = cookieOf(await (await start(PASSWORD)).logIn(PASSWORD));
    const again = await start(PASSWORD);
    expect((await again.ask('/api/workspaces', cookie)).status).toBe(200);
    expect((await (await start('a new one')).ask('/api/workspaces', cookie)).status).toBe(401);
    time += 29 * DAY;
    expect((await again.ask('/api/workspaces', cookie)).status).toBe(200);
    time += 2 * DAY;
    expect((await again.ask('/api/workspaces', cookie)).status).toBe(401);
  });

  test('slows down guessing, also for the right password, and forgets about it later', async () => {
    const { logIn } = await start(PASSWORD);
    for (let i = 0; i < 5; i++) expect((await logIn('guess')).status).toBe(403);
    const refused = await logIn(PASSWORD);
    expect([refused.status, refused.headers.get('retry-after')]).toEqual([429, '1']);
    time += 1000;
    expect((await logIn('guess')).status).toBe(403);
    expect((await logIn('guess')).headers.get('retry-after')).toBe('2');
    for (let i = 0; i < 10; i++) {
      time += 60_000;
      expect((await logIn('guess')).status).toBe(403);
    }
    expect((await logIn('guess')).headers.get('retry-after')).toBe('60');
    time += 16 * 60_000;
    expect((await logIn('guess')).status).toBe(403);
    expect((await logIn(PASSWORD)).status).toBe(204);
  });

  test('keeps the login to HTTPS where a proxy adds it', async () => {
    const { logIn } = await start(PASSWORD);
    expect((await logIn(PASSWORD)).headers.get('set-cookie')).not.toContain('Secure');
    expect((await logIn(PASSWORD, { 'X-Forwarded-Proto': 'https' })).headers.get('set-cookie')).toContain('; Secure');
  });
});
