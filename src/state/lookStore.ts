import { create } from 'zustand';
import type { StyleChoice, ThemeMode } from '../kit/react/ui';

/** How the app looks and how much of it is shown. */
export interface Look {
  theme: ThemeMode;
  accent: string;
  style?: StyleChoice;
  /** Size of the whole app in percent. */
  scale: number;
  /**
   * Basic hides everything Tinkercad would not have. Both work on the same design, so switching
   * never converts or loses anything.
   */
  advanced: boolean;
  /** Whether the left panel is shown. */
  sidebar: boolean;
}

export const useLook = create<Look>()(() => ({ theme: 'system', accent: 'green', scale: 100, advanced: false, sidebar: true }));
