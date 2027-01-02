import * as THREE from 'three';
import { SELECTION_TOKEN } from '../state/lookStore';

/** The colours of X, Y and Z that are common in 3D, bright enough for a dark and a light background. */
export const AXIS_COLOURS = ['#e5484d', '#30a46c', '#3e8bff'] as const;

let context: CanvasRenderingContext2D | null | undefined;

/**
 * A colour of the interface for use in the scene. Drawing it is the one way to read every kind of
 * CSS colour, as tokens may be mixed from others.
 */
export function themeColour(token: '--text' | '--accent' | typeof SELECTION_TOKEN): THREE.Color {
  context ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
    '2d',
    { willReadFrequently: true },
  );
  if (!context) return new THREE.Color('gray');
  context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token);
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return new THREE.Color(`rgb(${r}, ${g}, ${b})`);
}

/** Calls back whenever the theme or one of the user's colours may have changed. */
export function onThemeChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'style'] });
  const system = matchMedia('(prefers-color-scheme: light)');
  system.addEventListener('change', callback);
  return () => {
    observer.disconnect();
    system.removeEventListener('change', callback);
  };
}
