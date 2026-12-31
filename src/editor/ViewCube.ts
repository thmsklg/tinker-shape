import * as THREE from 'three';
import type { ViewName } from '../state/editorStore';

type Axis3 = [number, number, number];

/** Each side of the cube: which way it faces, and where right and up are for someone reading it. */
const SIDES: { view: ViewName; label: string; right: Axis3; up: Axis3 }[] = [
  { view: 'top', label: 'Top', right: [1, 0, 0], up: [0, 1, 0] },
  { view: 'bottom', label: 'Bottom', right: [1, 0, 0], up: [0, -1, 0] },
  { view: 'front', label: 'Front', right: [1, 0, 0], up: [0, 0, 1] },
  { view: 'back', label: 'Back', right: [-1, 0, 0], up: [0, 0, 1] },
  { view: 'right', label: 'Right', right: [0, 1, 0], up: [0, 0, 1] },
  { view: 'left', label: 'Left', right: [0, -1, 0], up: [0, 0, 1] },
];
/** Length of an edge; the size of the sides in app.css follows it. */
const SIZE_PX = 52;
/** Pages count downwards, the scene upwards. */
const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);

const css = (matrix: THREE.Matrix4) =>
  `matrix3d(${matrix.elements.map((v) => (Math.abs(v) < 1e-6 ? 0 : v)).join()})`;

/** The cube that turns with the camera; a click on a side looks at the design from there. */
export class ViewCube {
  private cube = document.createElement('div');
  private drawn = '';

  constructor(host: HTMLElement, onPick: (view: ViewName) => void) {
    this.cube.className = 'ts-cube';
    this.cube.style.setProperty('--cube', `${SIZE_PX}px`);
    for (const { view, label, right, up } of SIDES) {
      const [x, y] = [new THREE.Vector3(...right), new THREE.Vector3(...up)];
      const outwards = new THREE.Vector3().crossVectors(x, y);
      const side = document.createElement('button');
      side.textContent = label;
      side.title = `View from the ${label.toLowerCase()}`;
      side.setAttribute('aria-label', label);
      side.style.transform = css(
        new THREE.Matrix4()
          .makeBasis(x, y, outwards)
          .setPosition(outwards.clone().multiplyScalar(SIZE_PX / 2))
          .multiply(FLIP),
      );
      side.addEventListener('click', () => onPick(view));
      this.cube.appendChild(side);
    }
    host.appendChild(this.cube);
  }

  turn(camera: THREE.Camera): void {
    const rotation = new THREE.Matrix4().extractRotation(camera.matrixWorldInverse);
    const wanted = css(FLIP.clone().multiply(rotation));
    if (wanted !== this.drawn) this.cube.style.transform = this.drawn = wanted;
  }

  dispose(): void {
    this.cube.remove();
  }
}
