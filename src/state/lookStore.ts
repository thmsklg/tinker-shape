import { create } from 'zustand';
import type { StyleChoice, ThemeMode } from '../kit/react/ui';
import type { Bar, Layout } from './toolbars';

/** How shapes are drawn in the 3D view: filled, see-through, or only their lines. */
export type Shading = 'edges' | 'plain' | 'xray' | 'lines';
/** Which new versions the Windows app tells about: those that have proved themselves, every one, or none. */
export type Updates = 'stable' | 'preview' | 'off';

/** How the app looks and how much of it is shown. */
export interface Look {
  theme: ThemeMode;
  accent: string;
  /** The colour of what is selected or pointed at in the 3D view, apart from the accent so that it can stand out from the parts. */
  selectionColour: string;
  style?: StyleChoice;
  /** Size of the whole app in percent. */
  scale: number;
  /**
   * Basic hides everything that needs knowledge of CAD. Both work on the same design, so switching
   * never converts or loses anything.
   */
  advanced: boolean;
  /** Whether Advanced has Basic's grid too, beside its planes. */
  grid: boolean;
  /** Whether things further away look smaller. Without it, parallel edges stay parallel and sizes can be compared. */
  perspective: boolean;
  shading: Shading;
  /** Whether the left panel is shown. */
  sidebar: boolean;
  /** Whether Basic shows the properties on the right. */
  properties: boolean;
  /** Whether Advanced shows the variable table on the right. */
  variables: boolean;
  updates: Updates;
  /** The new version that the user does not want to be told about again. */
  skippedVersion?: string;
  /** The toolbars the user has arranged; the others are as they come. */
  toolbars: Partial<Record<Bar, Layout>>;
}

/** Holds the colour of what is selected or pointed at, which the user chooses in the settings, for the 3D view. */
export const SELECTION_TOKEN = '--ts-selection';

/** A yellow that few parts have. */
const SELECTION_COLOUR = '#f2b33d';

export const useLook = create<Look>()(() => ({
  theme: 'system',
  accent: 'green',
  selectionColour: SELECTION_COLOUR,
  style: { style: 'compact', parts: {} },
  scale: 100,
  advanced: false,
  grid: false,
  perspective: true,
  shading: 'edges',
  sidebar: true,
  properties: true,
  variables: false,
  updates: 'stable',
  toolbars: {},
}));
