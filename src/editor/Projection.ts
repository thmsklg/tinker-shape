import * as THREE from 'three';

/** Seen closer to end-on than this, an axis has no length on screen. */
const END_ON = 0.98;

/** Without perspective the camera stands at least this far back (mm), so nothing beside or behind it is cut off. */
const SMALLEST_BACK = 2000;
/** The same, in distances between the eye and what it looks at. */
const BACK = 4;

/**
 * The camera, and the conversion between the scene and pixels on the screen.
 *
 * `eye` is what the user moves. Without perspective the view is drawn with a second camera that follows it and shows
 * the same area, so turning, moving and zooming work the same in both.
 */
export class Projection {
  private flat = new THREE.OrthographicCamera();
  private isFlat = false;
  /** From the eye to what it looks at. */
  private distance = 1;

  constructor(
    private eye: THREE.PerspectiveCamera,
    readonly host: HTMLElement,
  ) {}

  /** The camera that the view is drawn with. */
  get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.isFlat ? this.flat : this.eye;
  }

  setPerspective(isOn: boolean): void {
    this.isFlat = !isOn;
  }

  /** Call whenever the eye may have moved; `target` is what it looks at. */
  follow(target: THREE.Vector3): void {
    const { eye, flat } = this;
    eye.updateMatrixWorld();
    this.distance = eye.position.distanceTo(target);
    const back = Math.max(BACK * this.distance, SMALLEST_BACK);
    flat.quaternion.copy(eye.quaternion);
    flat.position.copy(target).addScaledVector(this.backwards(), back);
    flat.top = this.distance * this.halfHeight();
    flat.right = flat.top * eye.aspect;
    flat.bottom = -flat.top;
    flat.left = -flat.right;
    flat.far = 2 * back;
    flat.updateProjectionMatrix();
    flat.updateMatrixWorld();
  }

  /** Half the height of the view, in distances from the eye. */
  private halfHeight = () => Math.tan(THREE.MathUtils.degToRad(this.eye.fov / 2));

  /** From what is looked at towards the eye. */
  private backwards = () => new THREE.Vector3(0, 0, 1).applyQuaternion(this.eye.quaternion);

  /** The scale of a sprite that keeps its size on screen: three.js only evens out the distance with perspective. */
  spriteScale(size: number): number {
    return this.isFlat ? size * this.distance : size;
  }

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
    const distance = this.isFlat ? this.distance : this.eye.position.distanceTo(at);
    return (2 * distance * this.halfHeight()) / Math.max(this.host.clientHeight, 1);
  }

  toCamera(from: THREE.Vector3): THREE.Vector3 {
    return this.isFlat ? this.backwards() : this.eye.position.clone().sub(from).normalize();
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
