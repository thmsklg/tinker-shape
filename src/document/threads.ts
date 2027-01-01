import type { Body, Vec3 } from './types';

/** ISO metric coarse threads, with how far apart the flat sides of the nut are and its height (mm). */
export const METRIC = [
  { name: 'M3', diameter: 3, pitch: 0.5, flats: 5.5, nut: 2.4 },
  { name: 'M4', diameter: 4, pitch: 0.7, flats: 7, nut: 3.2 },
  { name: 'M5', diameter: 5, pitch: 0.8, flats: 8, nut: 4.7 },
  { name: 'M6', diameter: 6, pitch: 1, flats: 10, nut: 5.2 },
  { name: 'M8', diameter: 8, pitch: 1.25, flats: 13, nut: 6.8 },
  { name: 'M10', diameter: 10, pitch: 1.5, flats: 16, nut: 8.4 },
  { name: 'M12', diameter: 12, pitch: 1.75, flats: 18, nut: 10.8 },
  { name: 'M16', diameter: 16, pitch: 2, flats: 24, nut: 14.8 },
  { name: 'M20', diameter: 20, pitch: 2.5, flats: 30, nut: 18 },
];

/** Enough for most printers to make a screw that turns (mm). */
export const DEFAULT_CLEARANCE = 0.2;
/** More would take the kernel too long. */
const MOST_TURNS = 100;
/** Left around the hole of a nut, however large its thread is asked to be (mm). */
const THINNEST_WALL = 0.4;

export type ThreadedBody = Extract<Body, { kind: 'thread' | 'nut' }>;

/** A hexagon is wider across its corners than across its flat sides. */
export const nutSize = (outline: 'hexagon' | 'round', flats: number, height: number): Vec3 => [
  outline === 'hexagon' ? Math.round((flats * 2e4) / Math.sqrt(3)) / 1e4 : flats, flats, height,
];

/** The diameter the thread is made with. */
export function threadDiameter(body: ThreadedBody): number {
  const [width, depth] = body.size;
  if (body.kind === 'thread') return body.hole ? width + 2 * body.clearance : width;
  return Math.min(body.diameter + 2 * body.clearance, Math.min(width, depth) - THINNEST_WALL);
}

/** Why the thread cannot be cut, if it cannot. */
export function threadProblem(body: ThreadedBody): string | undefined {
  if (body.size[2] / body.pitch > MOST_TURNS) {
    return `a thread can have up to ${MOST_TURNS} turns; make the pitch larger or the length smaller`;
  }
  return threadDiameter(body) <= 0 ? 'there is no room for the thread' : undefined;
}
