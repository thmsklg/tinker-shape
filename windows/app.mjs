// The Windows app: one file that serves Knubbel to a window of its own, and ends when that window is closed.
// build.mjs packs it together with Node and the built app.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sea from 'node:sea';
import { promisify } from 'node:util';
import { serve } from '../docker/serve.mjs';

const run = promisify(execFile);

/** The app's name before. Who already has designs there keeps that folder. */
const OLD_NAME = 'TinkerShape';
function dataDir() {
  const [folder, old] = ['Knubbel', OLD_NAME].map((name) => join(process.env.LOCALAPPDATA, name));
  return !existsSync(folder) && existsSync(old) ? old : folder;
}
const DATA_DIR = process.env.DATA_DIR ?? dataDir();
/** Where the running app can be reached, for when it is started a second time. */
const ADDRESS = join(DATA_DIR, 'address.txt');
/** Browsers that can show a page as a window of its own. Windows comes with the first. */
const BROWSERS = ['msedge.exe', 'chrome.exe'];
const ANSWER_MS = 2000;
/** The browser remembers the size after the first time. */
const FIRST_SIZE = '1400,900';

/** A reason the user can do something about. */
class Hint extends Error {}

const assets = new Set(sea.getAssetKeys());
const readApp = async (name) => (assets.has(name) ? new Uint8Array(sea.getRawAsset(name)) : undefined);

async function findBrowser() {
  for (const name of BROWSERS) {
    for (const root of ['HKCU', 'HKLM']) {
      const key = `${root}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${name}`;
      const found = await run('reg', ['query', key, '/ve'], { windowsHide: true }).catch(() => undefined);
      const path = found && /REG_SZ\s+"?([^"\r\n]+)/.exec(found.stdout)?.[1].trim();
      if (path) return path;
    }
  }
  throw new Hint('Knubbel needs Microsoft Edge or Google Chrome to show its window. Install one of them and try again.');
}

/** Opens the window, and resolves once it and all others of the app are closed. */
async function openWindow(address) {
  const browser = await findBrowser();
  // With a profile of its own, the browser runs apart from the user's and ends with the last window.
  const profile = join(DATA_DIR, 'window');
  const options = [
    `--app=${address}`,
    `--user-data-dir=${profile}`,
    ...(existsSync(profile) ? [] : [`--window-size=${FIRST_SIZE}`]),
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode',
    // For the test, which must not open a window.
    ...(process.env.BROWSER_OPTIONS?.split(' ') ?? []),
  ];
  await new Promise((resolve, reject) => {
    spawn(browser, options, { stdio: 'ignore' }).once('error', reject).once('exit', resolve);
  });
}

async function runningAddress() {
  const address = await readFile(ADDRESS, 'utf8').catch(() => undefined);
  if (!address) return undefined;
  const answer = await fetch(`${address}/api/health`, { signal: AbortSignal.timeout(ANSWER_MS) })
    .then((response) => response.json())
    .catch(() => undefined);
  return answer?.app === 'knubbel' ? address : undefined;
}

function showError(error) {
  const text = error instanceof Hint ? error.message : `Knubbel could not start.\n\n${error.message}`;
  const script =
    "Add-Type -AssemblyName System.Windows.Forms; [void][Windows.Forms.MessageBox]::Show($env:TEXT, 'Knubbel')";
  return run('powershell', ['-NoProfile', '-Command', script], { windowsHide: true, env: { ...process.env, TEXT: text } });
}

async function main() {
  const running = await runningAddress();
  if (running) return openWindow(running);

  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(join(DATA_DIR, 'licences.txt'), sea.getAsset('licences.txt', 'utf8'));
  // Any free port, so that nothing else on the computer can be in the way.
  const server = await serve({ port: 0, host: '127.0.0.1', dataDir: DATA_DIR, readApp, about: { windowsApp: true } });
  const address = `http://127.0.0.1:${server.address().port}`;
  await writeFile(ADDRESS, address);
  await openWindow(address);
  // What the window saved while closing is written before this returns.
  await new Promise((resolve) => server.close(resolve));
}

main()
  .catch(showError)
  .finally(() => process.exit());
