import * as THREE from 'three';
import { updateBody } from '../app/actions';
import { clean, toQuaternion } from '../document/transform';
import type { Body, Vec3 } from '../document/types';
import { useEditor } from '../state/editorStore';
import type { BodyView } from './BodyViews';
import { Projection } from './Projection';
import type { ValueEditor } from './ValueEditor';
import { UP } from './Workplane';

/** A press has to travel this far to count as a drag. */
export const DRAG_THRESHOLD_PX = 4;
/** The smallest size a body can be dragged to when nothing snaps, and typed (mm). */
const SMALLEST_DRAGGED = 0.1;
const SMALLEST_TYPED = 0.01;
const SHORTEST_LABELLED_PX = 8;
/** Space between an edge and its label; the underside edges have a knob in the middle. */
const LABEL_GAP_PX = { beside: 5, besideKnob: 11 };
const AXIS_NAMES = ['Width', 'Depth', 'Height'];

/**
 * Which side of the body each knob sits on, per axis; 0 means that axis is not resized. Corners
 * and edge midpoints of the underside change width and depth, the top one height.
 */
const KNOB_SIDES: Vec3[] = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [0, -1, -1], [1, 0, -1], [0, 1, -1], [-1, 0, -1],
  [0, 0, 1],
];

interface Knob {
  element: HTMLDivElement;
  side: Vec3;
}

interface Target {
  body: Body;
  view: BodyView;
}

interface Drag {
  knob: Knob;
  target: Target;
  x: number;
  y: number;
  moved: boolean;
  plane: THREE.Plane;
  from: THREE.Vector3;
  size: Vec3;
  position: Vec3;
}

/** What the handles need from the viewport around them. */
export interface HandleHost {
  /** The body whose size is written beside it, and whether it can be dragged right now. */
  target(): (Target & { resizable: boolean }) | null;
  ray(event: PointerEvent): THREE.Ray;
  /** Called before and after a drag, so nothing else reacts to the pointer meanwhile. */
  hold(): void;
  release(): void;
}

/**
 * Where the centre goes when a body is resized from one side: the opposite side stays put.
 * An axis whose size is unchanged does not move.
 */
function anchored(body: Body, side: Vec3, size: Vec3): Vec3 {
  const shift = new THREE.Vector3(
    ...(size.map((s, i) => (side[i] * (s - body.size[i])) / 2) as Vec3),
  ).applyQuaternion(toQuaternion(body.rotation));
  return shift.add(new THREE.Vector3(...body.position)).toArray().map(clean) as Vec3;
}

/**
 * A point of the body's box where it is on screen, given as -1 to 1 on each axis. The mesh may
 * still be stretched to `size` from an older one, so its scale must not count again.
 */
function boxPoint({ view: { mesh } }: Target, size: Vec3, at: Vec3): THREE.Vector3 {
  const point = new THREE.Vector3(...(at.map((v, i) => (v * size[i]) / 2) as Vec3));
  return point.applyQuaternion(mesh.quaternion).add(mesh.position);
}

/** The knobs that change the size of the selected body, and its dimensions written beside it. */
export class SizeHandles {
  private knobs: Knob[];
  private labels: HTMLButtonElement[];
  private drag?: Drag;

  constructor(
    private projection: Projection,
    private values: ValueEditor,
    private host: HandleHost,
  ) {
    this.knobs = KNOB_SIDES.map((side) => this.buildKnob(side));
    this.labels = AXIS_NAMES.map((name, axis) => this.buildLabel(name, axis));
  }

  private buildKnob(side: Vec3): Knob {
    const element = document.createElement('div');
    const isHeight = side[2] > 0;
    element.className = isHeight ? 'ts-knob height' : 'ts-knob';
    element.title = `Drag to ${isHeight ? 'change the height' : 'resize'}, Shift keeps proportions`;
    element.dataset.testid = `knob-${side.join(',')}`;
    const knob = { element, side };
    element.addEventListener('pointerdown', (e) => this.start(e, knob));
    element.addEventListener('pointermove', (e) => this.move(e));
    element.addEventListener('pointerup', () => this.finish());
    element.addEventListener('pointercancel', () => this.end());
    this.projection.host.appendChild(element);
    return knob;
  }

  private buildLabel(name: string, axis: number): HTMLButtonElement {
    const label = document.createElement('button');
    label.className = 'ts-dimension';
    label.dataset.testid = `dimension-${name.toLowerCase()}`;
    label.title = `Click to type the ${name.toLowerCase()}`;
    label.addEventListener('click', () => this.type(axis));
    this.projection.host.appendChild(label);
    return label;
  }

  // ---- dragging -----------------------------------------------------------

  private start(event: PointerEvent, knob: Knob): void {
    this.values.commit();
    const target = this.host.target();
    if (event.button !== 0 || !target?.resizable) return;
    event.preventDefault();
    const point = boxPoint(target, target.body.size, knob.side);
    const axis = UP.clone().applyQuaternion(target.view.mesh.quaternion);
    let normal = axis;
    if (knob.side[2] > 0) {
      // A plane that contains the height axis and faces the camera as much as possible.
      const view = this.projection.toCamera(point);
      normal = view.addScaledVector(axis, -view.dot(axis)).normalize();
    }
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
    const from = this.host.ray(event).intersectPlane(plane, new THREE.Vector3());
    if (!from) return;
    knob.element.setPointerCapture(event.pointerId);
    this.host.hold();
    this.drag = {
      knob,
      target,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      plane,
      from,
      size: target.body.size,
      position: target.body.position,
    };
  }

  /** New size and centre for the pointer position; the opposite side stays where it is. */
  private move(event: PointerEvent): void {
    const { drag } = this;
    if (!drag) return;
    // A click or double-click that wobbles must not snap the size to the grid.
    const travelled = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
    if (!drag.moved && travelled < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
    const to = this.host.ray(event).intersectPlane(drag.plane, new THREE.Vector3());
    if (!to) return;
    const { body, view } = drag.target;
    const { snap } = useEditor.getState();
    const moved = to.sub(drag.from).applyQuaternion(toQuaternion(body.rotation).invert());
    const side = [...drag.knob.side] as Vec3;
    let size = body.size.map((old, i) => {
      // The underside knobs only change width and depth.
      if (!side[i] || (i === 2 && side[i] < 0)) return old;
      const wanted = old + side[i] * moved.getComponent(i);
      const snapped = snap ? Math.round(wanted / snap) * snap : wanted;
      return clean(Math.max(snapped, snap || SMALLEST_DRAGGED));
    }) as Vec3;
    if (event.shiftKey) {
      // Keep the proportions, following whichever dragged side changed the most.
      const factor = size
        .map((s, i) => s / body.size[i])
        .reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a));
      size = body.size.map((s) => clean(s * factor)) as Vec3;
      // Height grows upwards, so the body stays on its surface.
      side[2] = 1;
    }
    drag.size = size;
    drag.position = anchored(body, side, size);
    view.mesh.position.set(...drag.position);
    view.mesh.scale.set(...(size.map((s, i) => s / body.size[i]) as Vec3));
  }

  private finish(): void {
    if (!this.drag) return;
    const { size, position, target } = this.drag;
    if (String(size) !== String(target.body.size)) void updateBody(target.body.id, { size, position });
    this.end();
  }

  private end(): void {
    this.drag = undefined;
    this.host.release();
  }

  // ---- typing -------------------------------------------------------------

  /** Lets one size be typed. Width and depth grow about the centre, height upwards. */
  private type(axis: number): void {
    const body = this.host.target()?.body;
    if (!body) return;
    const { offsetLeft: x, offsetTop: y } = this.labels[axis];
    this.values.open({ x, y }, AXIS_NAMES[axis], body.size[axis], (value) => {
      const size = [...body.size] as Vec3;
      size[axis] = clean(Math.max(value, SMALLEST_TYPED));
      void updateBody(body.id, { size, position: anchored(body, [0, 0, 1], size) });
    });
  }

  // ---- following the camera -------------------------------------------------

  /** Runs every frame, so the handles follow the camera and any drag in progress. */
  place(): void {
    const target = this.host.target();
    this.placeKnobs(target?.resizable ? target : null);
    this.placeLabels(target);
  }

  private placeKnobs(target: Target | null): void {
    for (const { element, side } of this.knobs) {
      element.hidden = !target;
      if (!target) continue;
      const point = boxPoint(target, this.drag?.size ?? target.body.size, side);
      if (side[2] > 0) {
        const axis = UP.clone().applyQuaternion(target.view.mesh.quaternion);
        element.hidden = this.projection.isEndOn(axis, point);
      }
      Projection.place(element, this.projection.toScreen(point));
    }
  }

  private placeLabels(target: Target | null): void {
    if (!target) {
      for (const label of this.labels) label.hidden = true;
      return;
    }
    const { mesh } = target.view;
    mesh.updateMatrixWorld();
    const eye = mesh.worldToLocal(this.projection.camera.position.clone());
    const nearX = eye.x < 0 ? -1 : 1;
    const nearY = eye.y < 0 ? -1 : 1;
    // For each axis, the edge running along it: the near underside ones, and a side corner.
    const edges: Vec3[] = [
      [0, nearY, -1],
      [nearX, 0, -1],
      [-nearX, nearY, 0],
    ];
    const size = this.drag?.size ?? target.body.size;
    const onScreen = (at: Vec3) => this.projection.toScreen(boxPoint(target, size, at));
    const centre = onScreen([0, 0, 0]);
    const centreInScene = mesh.localToWorld(new THREE.Vector3());

    this.labels.forEach((label, axis) => {
      const edge = edges[axis];
      const from = onScreen(edge.map((v, i) => (i === axis ? -1 : v)) as Vec3);
      const to = onScreen(edge.map((v, i) => (i === axis ? 1 : v)) as Vec3);
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const along = new THREE.Vector3().setComponent(axis, 1).applyQuaternion(mesh.quaternion);
      label.hidden =
        this.projection.isEndOn(along, centreInScene) || length < SHORTEST_LABELLED_PX;
      if (label.hidden) return;
      label.textContent = `${+size[axis].toFixed(2)} mm`;
      // Straight out from the middle of the edge, leaving the same gap whichever way it runs.
      const middle = onScreen(edge);
      let [outX, outY] = [(from.y - to.y) / length, (to.x - from.x) / length];
      if (outX * (middle.x - centre.x) + outY * (middle.y - centre.y) < 0) {
        [outX, outY] = [-outX, -outY];
      }
      const gap = axis === 2 ? LABEL_GAP_PX.beside : LABEL_GAP_PX.besideKnob;
      const reach =
        gap + (Math.abs(outX) * label.offsetWidth + Math.abs(outY) * label.offsetHeight) / 2;
      Projection.place(label, { x: middle.x + outX * reach, y: middle.y + outY * reach });
    });
  }

  dispose(): void {
    for (const element of [...this.knobs.map((k) => k.element), ...this.labels]) element.remove();
  }
}
