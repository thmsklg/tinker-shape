import * as THREE from 'three';
import type { Workplane as Placement } from '../state/editorStore';
import { themeColour } from './colours';

/** The grid covers this far from its middle (mm). */
const HALF_SIZE = 100;
const MAJOR_STEP = 10;
/** One square is one snap step, but finer than this would be an unreadable mesh of lines (mm). */
const FINEST_STEP = 1;
/** How far the lines lie below the plane, so they do not flicker on the underside of a body. */
const DEPTH = 0.02;

export const UP = new THREE.Vector3(0, 0, 1);

/** The grid that shapes are put on. */
export class Workplane {
  readonly object = new THREE.Group();
  private drawn = '';

  /** `turn` is how the grid lies on the plane, where something else decides that. */
  update({ origin, normal }: Placement, snap: number, turn?: THREE.Quaternion): void {
    const step = Math.max(snap, FINEST_STEP);
    const color = themeColour('--text');
    const wanted = `${step} ${color.getHexString()}`;
    if (wanted !== this.drawn) {
      this.drawn = wanted;
      this.clear();
      this.object.add(this.lines(step, color, 0.09, 2 * DEPTH), this.lines(MAJOR_STEP, color, 0.2, DEPTH));
    }
    this.object.position.set(...origin);
    if (turn) this.object.quaternion.copy(turn);
    else this.object.quaternion.setFromUnitVectors(UP, new THREE.Vector3(...normal));
  }

  private lines(step: number, color: THREE.Color, opacity: number, depth: number) {
    const points: number[] = [];
    for (let v = -HALF_SIZE; v <= HALF_SIZE; v += step) {
      points.push(v, -HALF_SIZE, 0, v, HALF_SIZE, 0, -HALF_SIZE, v, 0, HALF_SIZE, v, 0);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const lines = new THREE.LineSegments(geometry, material);
    lines.position.z = -depth;
    return lines;
  }

  private clear(): void {
    for (const line of [...this.object.children] as THREE.LineSegments[]) {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
      this.object.remove(line);
    }
  }

  dispose(): void {
    this.clear();
  }
}
