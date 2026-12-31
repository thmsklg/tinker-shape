import * as THREE from 'three';
import { align, mirror } from '../app/actions';
import type { AlignMode } from '../document/operations';
import { Projection } from './Projection';

type Axis = 0 | 1 | 2;

const AXIS_NAMES = ['X', 'Y', 'Z'];
const DOUBLE_ARROW =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5"/></svg>';
const ALIGN_MODES: AlignMode[] = ['min', 'center', 'max'];
const ALIGN_TITLES = [
  ['Align left', 'Align middle (X)', 'Align right'],
  ['Align front', 'Align middle (Y)', 'Align back'],
  ['Align bottom', 'Align middle (Z)', 'Align top'],
];
/** Gap between the selection and its buttons, and the closest two dots may get. */
const GAP_PX = 28;
const SPACING_PX = 28;

interface Button {
  element: HTMLButtonElement;
  mode: 'mirror' | 'align';
  axis: Axis;
  /** -1, 0 or 1: where along its axis an align dot sits. */
  side: number;
}

/** The buttons floating around the selection in mirror and align mode. */
export class AxisButtons {
  private buttons: Button[] = [];

  constructor(private projection: Projection) {
    for (const axis of [0, 1, 2] as Axis[]) {
      const arrow = this.add('mirror', axis, 0, `Mirror ${AXIS_NAMES[axis]}`, () => mirror(axis));
      arrow.innerHTML = DOUBLE_ARROW;
      arrow.classList.add('ts-mirror');
      ALIGN_MODES.forEach((mode, i) => {
        const dot = this.add('align', axis, i - 1, ALIGN_TITLES[axis][i], () => align(axis, mode));
        dot.classList.add('ts-align');
      });
    }
  }

  private add(
    mode: Button['mode'],
    axis: Axis,
    side: number,
    title: string,
    action: () => Promise<void>,
  ): HTMLButtonElement {
    const element = document.createElement('button');
    element.hidden = true;
    element.title = title;
    element.setAttribute('aria-label', title);
    element.addEventListener('click', () => void action());
    this.projection.host.appendChild(element);
    this.buttons.push({ element, mode, axis, side });
    return element;
  }

  hide(): void {
    for (const { element } of this.buttons) element.hidden = true;
  }

  /**
   * Lays the buttons out along the edges of `box` that face the camera: X along the near front or
   * back edge, Y along the near left or right edge, Z up the remaining near corner.
   */
  place(mode: Button['mode'], box: THREE.Box3): void {
    const { camera } = this.projection;
    const center = box.getCenter(new THREE.Vector3());
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const perPixel = this.projection.perPixel(center);
    const gap = GAP_PX * perPixel;
    const nearX = camera.position.x < center.x ? -1 : 1;
    const nearY = camera.position.y < center.y ? -1 : 1;
    const anchors = [
      new THREE.Vector3(center.x, center.y + nearY * (half.y + gap), box.min.z),
      new THREE.Vector3(center.x + nearX * (half.x + gap), center.y, box.min.z),
      new THREE.Vector3(center.x - nearX * (half.x + gap), center.y + nearY * (half.y + gap), center.z),
    ];
    for (const button of this.buttons) {
      const { element, axis, side } = button;
      element.hidden = button.mode !== mode;
      if (button.mode !== mode) continue;
      const point = anchors[axis].clone();
      const reach = Math.max(half.getComponent(axis), SPACING_PX * perPixel);
      point.setComponent(axis, point.getComponent(axis) + side * reach);
      const at = this.projection.toScreen(point);
      Projection.place(element, at);
      if (mode === 'mirror') {
        // Turn the arrow to point along its axis as seen on screen.
        const ahead = this.projection.toScreen(point.clone().setComponent(axis, point.getComponent(axis) + gap));
        element.style.rotate = `${Math.atan2(ahead.y - at.y, ahead.x - at.x)}rad`;
      }
    }
  }

  dispose(): void {
    for (const { element } of this.buttons) element.remove();
  }
}
