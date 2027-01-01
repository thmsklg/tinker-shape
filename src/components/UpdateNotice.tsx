import { downloadOf, notesOf, skipUpdate, useUpdate, VERSION } from '../app/updates';
import { UI } from '../kit/react/kit';
import { useLook } from '../state/lookStore';

const open = (address: string) => void window.open(address, '_blank', 'noopener');

async function download(version: string): Promise<void> {
  const text = 'When the download is done, close TinkerShape and put the new file in the place of the old one. Your designs are kept apart from it and stay.';
  if (await UI.ask(`Download TinkerShape ${version}?`, text, 'Download')) window.location.assign(downloadOf(version));
}

/** Says on the start page that there is a newer version, until it is installed or skipped. */
export function UpdateNotice() {
  const { version } = useUpdate();
  const skipped = useLook((s) => s.skippedVersion);
  if (!version || version === skipped) return null;
  return (
    <p className="ts-update" title={`You have ${VERSION}.`}>
      TinkerShape {version} is out.
      <button className="small" onClick={() => void download(version)}>Download</button>
      <button className="small" onClick={() => open(notesOf(version))}>What is new</button>
      <button className="small" onClick={() => skipUpdate(version)}>Skip</button>
    </p>
  );
}
