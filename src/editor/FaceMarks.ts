import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { FaceArea } from '../geometry/evaluate';
import { SELECTION_TOKEN } from '../state/lookStore';
import type { BodyView } from './BodyViews';
import { themeColour } from './colours';

/** What is only pointed at is fainter than what is picked. */
const OPACITY = { picked: 0.75, hovered: 0.3 };
const OUTLINE_PX = 2;

/** A face of a body on show. */
export interface MarkedFace {
  view: BodyView;
  area: FaceArea;
}

/** The sides of these triangles that only one of them has: the outline of the face they make up. */
function outlineOf(corners: THREE.Vector3[]): number[] {
  const sides = new Map<string, number[] | undefined>();
  const keys = corners.map((p) => p.toArray().map((v) => v.toFixed(4)).join());
  for (let i = 0; i < corners.length; i++) {
    const next = i % 3 === 2 ? i - 2 : i + 1;
    const key = [keys[i], keys[next]].sort().join(' ');
    sides.set(key, sides.has(key) ? undefined : [...corners[i].toArray(), ...corners[next].toArray()]);
  }
  return [...sides.values()].flatMap((side) => side ?? []);
}

/** Colours faces of bodies, to show which are picked and which one would be. */
export class FaceMarks {
  readonly object = new THREE.Group();

  show(picked: MarkedFace[], hovered?: MarkedFace): void {
    this.clear();
    for (const face of picked) this.add(face, OPACITY.picked);
    if (hovered && !picked.some(({ area }) => area === hovered.area)) this.add(hovered, OPACITY.hovered);
  }

  private add({ view, area }: MarkedFace, opacity: number): void {
    const whole = view.mesh.geometry;
    const indices = whole.getIndex()?.array.slice(area.first * 3, (area.first + area.count) * 3);
    if (!indices) return;
    // Only the corners of this face, so that the body can go away without taking them along.
    const positions = whole.getAttribute('position');
    const corners = Array.from(indices, (i) => new THREE.Vector3().fromBufferAttribute(positions, i));
    const color = themeColour(SELECTION_TOKEN);
    const fill = new THREE.Mesh(
      new THREE.BufferGeometry().setFromPoints(corners),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    const outline = new LineSegments2(
      new LineSegmentsGeometry().setPositions(outlineOf(corners)),
      new LineMaterial({ color, linewidth: OUTLINE_PX }),
    );
    for (const mark of [fill, outline]) {
      mark.position.copy(view.mesh.position);
      mark.quaternion.copy(view.mesh.quaternion);
      this.object.add(mark);
    }
  }

  private clear(): void {
    for (const mark of [...this.object.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      mark.geometry.dispose();
      mark.material.dispose();
      this.object.remove(mark);
    }
  }

  dispose(): void {
    this.clear();
  }
}
