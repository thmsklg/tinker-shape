import { UI } from '../kit/react/kit';
import { useLook, type Look } from '../state/lookStore';

/** Applies the look now and whenever it changes. */
export function startLook(): void {
  const scaling = UI.scaling(useLook.getState().scale, (scale) => useLook.setState({ scale }));
  const apply = ({ theme, accent, style, scale }: Look) => {
    UI.applyTheme(theme, accent);
    UI.applyStyle(style);
    scaling.set(scale);
  };
  apply(useLook.getState());
  useLook.subscribe(apply);
}
