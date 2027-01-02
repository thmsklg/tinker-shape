import { downloadOf, notesOf, skipUpdate, useUpdate, VERSION } from '../app/updates';
import { UI } from '../kit/react/kit';
import { useLook } from '../state/lookStore';

/** Offers a newer version: to get it now, later, or not to hear of it again. */
export async function showUpdate(version: string): Promise<void> {
  let skip: HTMLInputElement;
  const choice = await UI.openDialog({
    title: `TinkerShape ${version} is out`,
    html: `
      <div>You have ${VERSION}.</div>
      <div>When the download is done, close TinkerShape and put the new file in the place of the old one. Your designs stay.</div>
      <label class="check"><input type="checkbox" /> Do not ask again for this version</label>`,
    actions: [
      { label: 'What is new', value: 'notes' },
      { label: 'Not now', value: null },
      { label: 'Download', value: 'download', kind: 'primary' },
    ],
    onOpen: (box) => void (skip = box.querySelector('input')!),
    onAction: (value) => {
      if (value !== 'notes') return true;
      window.open(notesOf(version), '_blank', 'noopener');
      return false; // stays open, to decide after reading
    },
  });
  if (skip!.checked) skipUpdate(version);
  if (choice) window.location.assign(downloadOf(version));
}

/** Asks once after the start, unless the user has chosen not to hear of this version again. */
export function offerUpdate(): void {
  const { version, isNews } = useUpdate.getState();
  if (!version || !isNews) return;
  useUpdate.setState({ isNews: false });
  if (version !== useLook.getState().skippedVersion) void showUpdate(version);
}
