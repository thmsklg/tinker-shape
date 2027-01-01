import { pitchRadius } from '../../document/gears';
import type { Vec2 } from '../../document/types';
import type { Contour } from './text';

export interface GearTeeth {
  teeth: number;
  /** Diameter at which two gears meet, divided by the number of teeth (mm). */
  module: number;
  /** Of the flanks, in degrees. */
  pressureAngle: number;
  /** Taken off the thickness of each tooth, so that two gears turn freely (mm). */
  backlash: number;
}

/** How far the space between teeth goes in from where two gears meet, in modules. They reach out by one. */
const DEDENDUM = 1.25;
/** Narrowest tip of a tooth, as part of the space it has. */
const NARROWEST = 0.02;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const polar = (radius: number, angle: number): Vec2 => [radius * Math.cos(angle), radius * Math.sin(angle)];
/** How far an involute has turned where it is at this angle to the radius. */
const involute = (angle: number) => Math.tan(angle) - angle;

/** Control points of the cubic curve that runs through four points, a third of the way apart. */
function through([a, b, c, d]: Vec2[]): Vec2[] {
  const control = (near: Vec2, close: Vec2, next: Vec2, far: Vec2) =>
    [0, 1].map((i) => (-5 * near[i] + 18 * close[i] - 9 * next[i] + 2 * far[i]) / 6) as Vec2;
  return [a, control(a, b, c, d), control(d, c, b, a), d];
}

/** Radius of the circle between the teeth. */
export const rootRadius = (gear: GearTeeth): number =>
  Math.max(pitchRadius(gear) - DEDENDUM * gear.module, gear.module / 2);

/** Outline with involute flanks, the first tooth pointing along +X. Curves where it is round. */
export function gearOutline(gear: GearTeeth): Contour {
  const { teeth, module, pressureAngle, backlash } = gear;
  const pitch = pitchRadius(gear);
  const base = pitch * Math.cos(radians(pressureAngle));
  const tip = pitch + module;
  const root = rootRadius(gear);
  const space = (2 * Math.PI) / teeth;
  const atPitch = ((Math.PI * module) / 2 - backlash) / 2 / pitch + involute(radians(pressureAngle));
  /** Half the angle a tooth covers at a radius. */
  const half = (radius: number) =>
    Math.min(Math.max(atPitch - involute(Math.acos(Math.min(1, base / radius))), (NARROWEST * space) / 2), 0.48 * space);

  // Below the base circle there is no involute; the flank goes straight in from there.
  const start = Math.max(root, base);
  // Evenly along the involute, not along the radius: it starts off straight outwards.
  const roll = (radius: number) => Math.sqrt(Math.max(0, (radius / base) ** 2 - 1));
  const radii = [0, 1, 2, 3].map((i) => base * Math.hypot(1, roll(start) + ((roll(tip) - roll(start)) * i) / 3));
  /** A circle's arc as a cubic curve; short enough here to be exact to a fraction of a micrometre. */
  const arc = (radius: number, from: number, to: number) =>
    through([0, 1, 2, 3].map((i) => polar(radius, from + ((to - from) * i) / 3)));

  return Array.from({ length: teeth }, (_, tooth): Contour => {
    const middle = tooth * space;
    const inwards = start > root;
    const next = middle + space - half(start);
    return [
      ...(inwards ? [[polar(root, middle - half(start)), polar(start, middle - half(start))]] : []),
      through(radii.map((r) => polar(r, middle - half(r)))),
      arc(tip, middle - half(tip), middle + half(tip)),
      through(radii.toReversed().map((r) => polar(r, middle + half(r)))),
      ...(inwards ? [[polar(start, middle + half(start)), polar(root, middle + half(start))]] : []),
      arc(root, middle + half(start), next),
    ];
  }).flat();
}

export const turned = (outline: Contour, angle: number): Contour => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return outline.map((segment) => segment.map(([x, y]) => [x * cos - y * sin, x * sin + y * cos]));
};

/** Where a line or curve is at `part` (0 to 1) of its way. */
export function pointOn(segment: Vec2[], part: number): Vec2 {
  if (segment.length === 1) return segment[0];
  const next = segment.slice(1).map((p, i) => p.map((v, axis) => segment[i][axis] * (1 - part) + v * part) as Vec2);
  return pointOn(next, part);
}
