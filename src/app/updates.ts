import { create } from 'zustand';
import { useLook } from '../state/lookStore';
import { useServer } from '../storage/login';

/** Empty in a development build. */
export const VERSION: string = import.meta.env.APP_VERSION;

const REPO = 'thmsklg/tinker-shape';
const RELEASES = `https://api.github.com/repos/${REPO}/releases`;
/** More than enough to have the newest among them: GitHub lists the latest first, but does not promise it. */
const RECENT = 10;
/** Year, month with day, number of that day. */
const TAG = /^v(\d{4}\.\d{3,4}\.\d+)$/;

interface Release {
  tag_name?: unknown;
}

/** Whether `a` came out after `b`. Compared as numbers, as 2027.101.0 and 2027.0101.0 are the same version. */
export function isNewer(a: string, b: string): boolean {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  const at = left.findIndex((part, i) => part !== right[i]);
  return at >= 0 && left[at] > right[at];
}

/** The newest version among these releases that is newer than `current`. */
export function newest(releases: Release[], current: string): string | undefined {
  const versions = releases.flatMap(({ tag_name }) => TAG.exec(String(tag_name))?.[1] ?? []);
  return versions.reduce<string | undefined>((best, v) => (isNewer(v, best ?? current) ? v : best), undefined);
}

export const downloadOf = (version: string) => `https://github.com/${REPO}/releases/download/v${version}/TinkerShape.exe`;
export const notesOf = (version: string) => `https://github.com/${REPO}/releases/tag/v${version}`;

interface Update {
  /** A newer version than this one, if there is one of the kind that the user wants to hear of. */
  version?: string;
  /** Found at the start, and the user has not been asked about it yet. */
  isNews: boolean;
}
export const useUpdate = create<Update>(() => ({ isNews: false }));

async function look(isStart: boolean): Promise<void> {
  const { updates } = useLook.getState();
  useUpdate.setState({ version: undefined, isNews: false });
  if (updates === 'off') return;
  // There is no latest one until the first stable version is out, which is answered with an error page.
  const response = await fetch(updates === 'preview' ? `${RELEASES}?per_page=${RECENT}` : `${RELEASES}/latest`);
  if (!response.ok) return;
  const found = newest([await response.json()].flat(), VERSION);
  // The choice may have changed while GitHub was answering.
  if (useLook.getState().updates === updates) useUpdate.setState({ version: found, isNews: isStart });
}

/**
 * Looks for a newer version now and when the user changes which ones count. Only the Windows app does: a server is
 * updated by whoever runs it. Call once the settings are loaded, or it would ask before knowing that it must not.
 */
export function startUpdates(): void {
  if (!VERSION || !useServer.getState().isWindowsApp) return;
  // Without a connection there is nothing to say: the app works without one.
  const lookQuietly = (isStart: boolean) => void look(isStart).catch(() => {});
  lookQuietly(true);
  useLook.subscribe((state, previous) => {
    if (state.updates !== previous.updates) lookQuietly(false);
  });
}

export const skipUpdate = (version: string) => useLook.setState({ skippedVersion: version });
