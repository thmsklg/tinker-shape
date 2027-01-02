import { createRoot } from 'react-dom/client';
import { showShortcuts } from '../app/shortcuts';
import { useUpdate, VERSION } from '../app/updates';
import { Dropdown, Segmented, StylePicker, UI } from '../kit/react/kit';
import type { ThemeMode } from '../kit/react/ui';
import { useEditor } from '../state/editorStore';
import { useLook, type Updates } from '../state/lookStore';
import { useServer } from '../storage/login';
import { showUpdate } from './UpdateDialog';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Windows' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'oled', label: 'Black' },
];
const UPDATES: { value: Updates; label: string }[] = [
  { value: 'stable', label: 'Stable' },
  { value: 'preview', label: 'Preview' },
  { value: 'off', label: 'Off' },
];
const SIZES = UI.SCALES.map((value) => ({ value, label: `${value}%` }));

function SettingsForm() {
  const { theme, accent, selectionColour, style, scale, grid, updates } = useLook();
  const { isWindowsApp } = useServer();
  const { version } = useUpdate();
  return (
    <>
      <div className="form">
        <label>Theme</label>
        <div>
          <Segmented label="Theme" options={THEMES} value={theme} onChange={(v) => useLook.setState({ theme: v })} />
        </div>
        <label>Accent colour</label>
        <div className="swatches">
          {UI.ACCENTS.map(({ name, label = name, dark }) => (
            <button
              key={name}
              type="button"
              className={accent === name ? 'swatch on' : 'swatch'}
              style={{ '--c': dark } as React.CSSProperties}
              title={label}
              aria-label={label}
              aria-pressed={accent === name}
              onClick={() => useLook.setState({ accent: name })}
            />
          ))}
        </div>
        <label title="What is selected or pointed at in the 3D view">Selection colour</label>
        <div className="swatches">
          {UI.ACCENTS.map(({ name, label = name, dark }) => (
            <button
              key={name}
              type="button"
              className={selectionColour === dark ? 'swatch on' : 'swatch'}
              style={{ '--c': dark } as React.CSSProperties}
              title={label}
              aria-label={`Selection ${label}`}
              aria-pressed={selectionColour === dark}
              onClick={() => useLook.setState({ selectionColour: dark })}
            />
          ))}
          <label className={UI.ACCENTS.some(({ dark }) => dark === selectionColour) ? 'swatch custom' : 'swatch custom on'} title="Any colour">
            <input
              aria-label="Selection in any colour"
              type="color"
              value={selectionColour}
              onChange={(e) => useLook.setState({ selectionColour: e.target.value })}
            />
          </label>
        </div>
        <label>Size</label>
        <div>
          <Dropdown label="Size" options={SIZES} value={scale} onChange={(v) => useLook.setState({ scale: v })} />
        </div>
        <label htmlFor="ts-grid">Grid in Advanced</label>
        <div>
          <input
            id="ts-grid"
            type="checkbox"
            role="switch"
            className="switch"
            title="Advanced shows its planes. This adds the grid that Basic has."
            checked={grid}
            onChange={(e) => useLook.setState({ grid: e.target.checked })}
          />
        </div>
        {isWindowsApp && (
          <>
            <label title="Asks GitHub for new versions when Knubbel starts. Preview has the newest changes, but they have been tried less.">
              Tell me about updates
            </label>
            <div>
              <Segmented label="Tell me about updates" options={UPDATES} value={updates} onChange={(v) => useLook.setState({ updates: v })} />
            </div>
          </>
        )}
      </div>
      <StylePicker value={style} skip={['rows']} onChange={(v) => useLook.setState({ style: v })} />
      <div className="ts-row">
        <span className="hint">{VERSION ? `Knubbel ${VERSION}` : 'Knubbel, development build'}</span>
        {version && <button className="small" onClick={() => void showUpdate(version)}>Get {version}</button>}
      </div>
    </>
  );
}

/** Every setting applies and is saved straight away, so there is nothing to confirm. */
export async function showSettings(inEditor = false): Promise<void> {
  let root: ReturnType<typeof createRoot> | undefined;
  const next = await UI.openDialog({
    title: 'Settings',
    html: '<div class="ts-settings"></div>',
    actions: [
      ...(inEditor ? [{ label: 'Arrange the toolbar', value: 'toolbar' }] : []),
      { label: 'Keyboard shortcuts', value: 'shortcuts' },
      { label: 'Close', value: null },
    ],
    onOpen: (box) => {
      root = createRoot(box.querySelector('.ts-settings')!);
      root.render(<SettingsForm />);
    },
  });
  root?.unmount();
  if (next === 'toolbar') useEditor.getState().set({ customising: true });
  if (next === 'shortcuts') await showShortcuts();
}
