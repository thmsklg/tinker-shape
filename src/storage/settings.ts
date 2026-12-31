import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { loadSettings, saveSettings } from './projectDatabase';

/** The editor preferences that are kept between visits. */
const KEYS = ['snap', 'angleSnap'] as const;

type Stored = Partial<Record<(typeof KEYS)[number] | 'look', unknown>>;

const report = (error: Error) => useEditor.getState().notify(`Settings: ${error.message}`);

/** Restores the settings, ignoring anything that is not what it should be. */
function restore(stored: Stored): void {
  for (const key of KEYS) {
    const value = stored[key];
    if (typeof value === 'number' && value >= 0) useEditor.getState().set({ [key]: value });
  }
  // The kit falls back to its defaults for names it does not know.
  if (typeof stored.look === 'object' && stored.look) useLook.setState(stored.look);
}

export async function startSettings(): Promise<void> {
  try {
    restore(((await loadSettings()) ?? {}) as Stored);
  } catch (error) {
    report(error as Error);
  }
  let saving = Promise.resolve();
  const save = () => {
    const editor = useEditor.getState();
    const settings = {
      ...Object.fromEntries(KEYS.map((key) => [key, editor[key]])),
      look: useLook.getState(),
    };
    saving = saving.then(() => saveSettings(settings)).catch(report);
  };
  useLook.subscribe(save);
  useEditor.subscribe((state, previous) => {
    if (KEYS.some((key) => state[key] !== previous[key])) save();
  });
}
