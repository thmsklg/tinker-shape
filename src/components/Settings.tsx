import { createRoot } from 'react-dom/client';
import { showShortcuts } from '../app/shortcuts';
import { Dropdown, Segmented, StylePicker, UI } from '../kit/react/kit';
import type { ThemeMode } from '../kit/react/ui';
import { useLook } from '../state/lookStore';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'Windows' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'oled', label: 'Black' },
];
const SIZES = UI.SCALES.map((value) => ({ value, label: `${value}%` }));

function SettingsForm() {
  const { theme, accent, style, scale } = useLook();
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
        <label>Size</label>
        <div>
          <Dropdown label="Size" options={SIZES} value={scale} onChange={(v) => useLook.setState({ scale: v })} />
        </div>
      </div>
      <StylePicker value={style} skip={['rows']} onChange={(v) => useLook.setState({ style: v })} />
    </>
  );
}

/** Every setting applies and is saved straight away, so there is nothing to confirm. */
export async function showSettings(): Promise<void> {
  let root: ReturnType<typeof createRoot> | undefined;
  const next = await UI.openDialog({
    title: 'Settings',
    html: '<div class="ts-settings"></div>',
    actions: [{ label: 'Keyboard shortcuts', value: 'shortcuts' }, { label: 'Close', value: null }],
    onOpen: (box) => {
      root = createRoot(box.querySelector('.ts-settings')!);
      root.render(<SettingsForm />);
    },
  });
  root?.unmount();
  if (next === 'shortcuts') await showShortcuts();
}
