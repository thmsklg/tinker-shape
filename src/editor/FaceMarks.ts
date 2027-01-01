import * as THREE from 'three';
import type { FaceArea } from '../geometry/evaluate';
import type { BodyView } from './BodyViews';
import { themeColour } from './colours';

const OPACITY = 0.55;

/** A face of a body on show. */
export interface MarkedFace {
  view: BodyView;
  area: FaceArea;
}

/** Colours faces of bodies, to show which are picked. */
export class FaceMarks {
  readonly object = new THREE.Group();

  show(faces: MarkedFace[]): void {
    this.clear();
    for (const { view, area } of faces) {
      const whole = view.mesh.geometry;
      const indices = whole.getIndex()?.array.slice(area.first * 3, (area.first + area.count) * 3);
      if (!indices) continue;
      const geometry = new THREE.BufferGeometry();
      // Only the corners of this face, so that the body can go away without taking them along.
      const positions = whole.getAttribute('position');
      const points = Array.from(indices, (i) => new THREE.Vector3().fromBufferAttribute(positions, i));
      geometry.setFromPoints(points);
      const material = new THREE.MeshBasicMaterial({
        color: themeColour('--accent'), transparent: true, opacity: OPACITY, depthWrite: false,
      });
      const mark = new THREE.Mesh(geometry, material);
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
