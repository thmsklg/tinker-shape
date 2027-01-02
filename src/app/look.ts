import { UI } from '../kit/react/kit';
import { SELECTION_TOKEN, useLook, type Look } from '../state/lookStore';

/** Applies the look now and whenever it changes. */
export function startLook(): void {
  const scaling = UI.scaling(useLook.getState().scale, (scale) => useLook.setState({ scale }));
  const apply = ({ theme, accent, selectionColour, style, scale }: Look) => {
    UI.applyTheme(theme, accent);
    document.documentElement.style.setProperty(SELECTION_TOKEN, selectionColour);
    UI.applyStyle(style);
    scaling.set(scale);
  };
  apply(useLook.getState());
  useLook.subscribe(apply);
}
