import type { Body, Vec3 } from './types';

export type GearBody = Extract<Body, { kind: 'gear' }>;

/** Teeth reach out by one module from where two gears meet, on both sides. */
const REACH = 2;

/** How large the teeth are (mm). Two gears only fit together if it is the same. */
export const gearModule = ({ size, teeth }: Pick<GearBody, 'size' | 'teeth'>): number => size[0] / (teeth + REACH);

/** Radius at which two gears meet. */
export const pitchRadius = ({ teeth, module }: { teeth: number; module: number }): number => (teeth * module) / 2;

/** The size of a gear with teeth of a given module. */
export function gearSize(module: number, teeth: number, height: number): Vec3 {
  const outside = Math.round(module * (teeth + REACH) * 1e4) / 1e4;
  return [outside, outside, height];
}
