import * as THREE from 'three';

/** Seen closer to end-on than this, an axis has no length on screen. */
const END_ON = 0.98;

/** Converts between the scene and pixels on the screen. */
export class Projection {
  constructor(
    readonly camera: THREE.PerspectiveCamera,
    readonly host: HTMLElement,
  ) {}

  toScreen(point: THREE.Vector3): { x: number; y: number } {
    const p = point.clone().project(this.camera);
    return {
      x: ((p.x + 1) / 2) * this.host.clientWidth,
      y: ((1 - p.y) / 2) * this.host.clientHeight,
    };
  }

  /** The same, or nothing for a point behind the camera, which would end up on the wrong side. */
  toScreenInFront(point: THREE.Vector3): { x: number; y: number } | undefined {
    const depth = point.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
    return depth < -this.camera.near ? this.toScreen(point) : undefined;
  }

  /** How many mm one pixel covers at this point. */
  perPixel(at: THREE.Vector3): number {
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return (
      (2 * this.camera.position.distanceTo(at) * halfHeight) / Math.max(this.host.clientHeight, 1)
    );
  }

  toCamera(from: THREE.Vector3): THREE.Vector3 {
    return this.camera.position.clone().sub(from).normalize();
  }

  isEndOn(axis: THREE.Vector3, at: THREE.Vector3): boolean {
    return Math.abs(axis.dot(this.toCamera(at))) > END_ON;
  }

  /** Puts an element of the host on top of a point in the scene. */
  static place(element: HTMLElement, { x, y }: { x: number; y: number }): void {
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  }
}
