import * as THREE from 'three';
import { clean } from '../document/transform';
import { SELECTION_TOKEN } from '../state/lookStore';
import { AXIS_COLOURS, themeColour } from './colours';
import { Projection } from './Projection';
import type { ValueEditor } from './ValueEditor';

export type Axis = 0 | 1 | 2;

const AXES: Axis[] = [0, 1, 2];
const AXIS_NAMES = ['X', 'Y', 'Z'];
/** The ring to drag, and the one around it that appears meanwhile for single degrees. */
const RING_PX = 75;
const FINE_RING_PX = 105;
const FINE_STEP = 1;
const LINE_PX = 1.4;
/** A ring can be grabbed this far beside its line. */
const REACH_PX = 8;
const HANDLE_PX = 6;
/** Distance of a label from the outermost ring that is shown. */
const LABEL_GAP_PX = 24;
const MARGIN_PX = 30;
/** Seen closer to edge-on than this, a ring is only a line that cannot be followed with the pointer. */
const EDGE_ON = 0.15;

const unit = (axis: number) => new THREE.Vector3().setComponent(axis % 3, 1);

/** The same angle, more than -180 and up to 180 degrees. */
export const wrapDegrees = (degrees: number) => clean(degrees - 360 * Math.ceil((degrees - 180) / 360));

/** Where a direction points, seen along an axis. */
function angleSeen(axis: Axis, direction: THREE.Vector3): { angle: number; length: number } {
  const x = direction.getComponent((axis + 1) % 3);
  const y = direction.getComponent((axis + 2) % 3);
  return { angle: THREE.MathUtils.radToDeg(Math.atan2(y, x)), length: Math.hypot(x, y) };
}

/**
 * How far something is turned about an axis of the scene. Turning it about that axis changes this by just as
 * much, and for a shape turned about one axis only it is the same as its rotation.
 */
export function angleAbout(axis: Axis, turn: THREE.Quaternion): number {
  const first = angleSeen(axis, unit(axis + 1).applyQuaternion(turn));
  if (first.length > 0.5) return wrapDegrees(first.angle);
  // It points along the axis, where it shows no direction, so the next one stands in for it.
  return wrapDegrees(angleSeen(axis, unit(axis + 2).applyQuaternion(turn)).angle - 90);
}

/** The angle a ring is pulled to. Further out than halfway to the fine ring, it goes by single degrees. */
export function steppedAngle(angle: number, distance: number, step: number): number {
  const used = isFine(distance) ? FINE_STEP : step;
  return wrapDegrees(used ? Math.round(angle / used) * used : angle);
}

const isFine = (distance: number) => distance > (RING_PX + FINE_RING_PX) / 2;

interface Ring {
  axis: Axis;
  fine: boolean;
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  handle: THREE.Mesh;
}

interface Held {
  axis: Axis;
  /** Where the pointer and the selection were when it began. */
  pointer: number;
  angle: number;
  /** How far the selection has been turned since. */
  turned: number;
  fine: boolean;
}

/** What is turned: the point it turns about, and how it stands. */
export interface Turning {
  centre: THREE.Vector3;
  turn: THREE.Quaternion;
}

/** A ring around each axis to turn the selection with, and its angles written beside them. */
export class RotationRings {
  readonly object = new THREE.Group();
  private rings: Ring[];
  private labels: HTMLButtonElement[];
  private shown?: Turning;
  private held?: Held;
  private hovered?: Axis;

  constructor(
    private projection: Projection,
    private values: ValueEditor,
    private onType: (axis: Axis, degrees: number) => void,
  ) {
    this.rings = AXES.flatMap((axis) => [this.buildRing(axis, false), this.buildRing(axis, true)]);
    this.labels = AXES.map((axis) => this.buildLabel(axis));
    this.object.visible = false;
  }

  private buildRing(axis: Axis, fine: boolean): Ring {
    const radius = fine ? FINE_RING_PX : RING_PX;
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false });
    const group = new THREE.Group();
    // Drawn flat, then turned so that the two other axes lie in it.
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(unit(axis + 1), unit(axis + 2), unit(axis)));
    const line = new THREE.Mesh(new THREE.TorusGeometry(radius, LINE_PX, 6, 128), material);
    const handle = new THREE.Mesh(new THREE.SphereGeometry(HANDLE_PX, 16, 12), material);
    for (const mesh of [line, handle]) mesh.renderOrder = 10;
    group.add(line, handle);
    this.object.add(group);
    return { axis, fine, group, material, handle };
  }

  private buildLabel(axis: Axis): HTMLButtonElement {
    const label = document.createElement('button');
    label.className = 'ts-dimension';
    label.hidden = true;
    label.dataset.testid = `angle-${AXIS_NAMES[axis].toLowerCase()}`;
    label.title = `Click to type the angle about ${AXIS_NAMES[axis]}`;
    label.addEventListener('click', () => {
      if (!this.shown) return;
      const at = { x: label.offsetLeft, y: label.offsetTop };
      const angle = angleAbout(axis, this.shown.turn);
      this.values.open(at, `Angle ${AXIS_NAMES[axis]}`, angle, (typed) => this.onType(axis, typed - angle));
    });
    this.projection.host.appendChild(label);
    return label;
  }

  /** Shows the rings around something, or none. */
  show(turning: Turning | undefined): void {
    this.shown = turning;
    if (!turning) this.held = this.hovered = undefined;
    this.place();
  }

  /** Runs every frame, as the rings keep their size on screen and the labels follow the camera. */
  place(): void {
    const { shown, held } = this;
    this.object.visible = !!shown;
    for (const label of this.labels) label.hidden = !shown;
    if (!shown) return;
    const { centre } = shown;
    const perPixel = this.projection.perPixel(centre);
    this.object.position.copy(centre);
    this.object.scale.setScalar(perPixel);

    const angleOf = (axis: Axis) => wrapDegrees(angleAbout(axis, shown.turn) + (held?.axis === axis ? held.turned : 0));
    for (const { axis, fine, group, material, handle } of this.rings) {
      group.visible = held ? axis === held.axis : !fine && !this.isEdgeOn(axis);
      const isInUse = held ? fine === held.fine : axis === this.hovered;
      if (isInUse) material.color.copy(themeColour(SELECTION_TOKEN));
      else material.color.set(AXIS_COLOURS[axis]);
      material.opacity = held && !isInUse ? 0.4 : 1;
      handle.visible = !held || isInUse;
      const at = THREE.MathUtils.degToRad(angleOf(axis));
      handle.position.set(Math.cos(at), Math.sin(at), 0).multiplyScalar(fine ? FINE_RING_PX : RING_PX);
    }

    // Each label is outside its ring, between the two other axes, on the side of the camera.
    const towards = this.projection.toCamera(centre).toArray().map((v) => (v < 0 ? -1 : 1));
    const reach = (held ? FINE_RING_PX : RING_PX) + LABEL_GAP_PX;
    const middle = this.projection.toScreen(centre);
    const { clientWidth, clientHeight } = this.projection.host;
    for (const axis of AXES) {
      const label = this.labels[axis];
      label.hidden = !!held && held.axis !== axis;
      label.textContent = `${AXIS_NAMES[axis]} ${+angleOf(axis).toFixed(2)}°`;
      const out = new THREE.Vector3(...towards).setComponent(axis, 0).setLength(perPixel).add(centre);
      const to = this.projection.toScreen(out);
      // Measured on the screen, or a label would be on its ring where it points at the camera.
      const factor = reach / (Math.hypot(to.x - middle.x, to.y - middle.y) || 1);
      Projection.place(label, {
        x: THREE.MathUtils.clamp(middle.x + (to.x - middle.x) * factor, MARGIN_PX, clientWidth - MARGIN_PX),
        y: THREE.MathUtils.clamp(middle.y + (to.y - middle.y) * factor, MARGIN_PX, clientHeight - MARGIN_PX),
      });
    }
  }

  private isEdgeOn = (axis: Axis) =>
    !!this.shown && Math.abs(this.projection.toCamera(this.shown.centre).getComponent(axis)) < EDGE_ON;

  /** Where a ray meets the plane of a ring: its direction in degrees, and its distance from the middle in pixels. */
  private seen(axis: Axis, ray: THREE.Ray): { angle: number; distance: number; depth: number } | undefined {
    if (!this.shown) return undefined;
    const { centre } = this.shown;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(unit(axis), centre);
    const point = ray.intersectPlane(plane, new THREE.Vector3());
    if (!point) return undefined;
    const depth = point.distanceTo(ray.origin);
    const { angle, length } = angleSeen(axis, point.sub(centre));
    return { angle, distance: length / this.projection.perPixel(centre), depth };
  }

  /** The ring under the pointer, the nearest one where two cross. */
  private ringAt(ray: THREE.Ray): Axis | undefined {
    const found = AXES.filter((axis) => !this.isEdgeOn(axis)).flatMap((axis) => {
      const seen = this.seen(axis, ray);
      if (!seen) return [];
      // A ring seen at a slant is narrower on screen in one direction, where its plane is passed faster.
      const slant = Math.abs(ray.direction.getComponent(axis));
      return Math.abs(seen.distance - RING_PX) * Math.max(slant, EDGE_ON) < REACH_PX ? [{ axis, depth: seen.depth }] : [];
    });
    return found.sort((a, b) => a.depth - b.depth)[0]?.axis;
  }

  /** Lights up the ring under the pointer, and says whether there is one. */
  hover(ray: THREE.Ray): boolean {
    this.hovered = this.ringAt(ray);
    return this.hovered !== undefined;
  }

  /** Takes hold of the ring under the pointer, if there is one. */
  grab(ray: THREE.Ray): boolean {
    const axis = this.ringAt(ray);
    const seen = axis !== undefined && this.seen(axis, ray);
    if (axis === undefined || !seen || !this.shown) return false;
    this.held = { axis, pointer: seen.angle, angle: angleAbout(axis, this.shown.turn), turned: 0, fine: false };
    return true;
  }

  /** Follows the pointer with the held ring, in steps of so many degrees, and returns the turn since it was grabbed. */
  drag(ray: THREE.Ray, step: number): THREE.Quaternion {
    const { held } = this;
    if (!held) return new THREE.Quaternion();
    const seen = this.seen(held.axis, ray);
    if (seen) {
      held.fine = isFine(seen.distance);
      const wanted = held.angle + wrapDegrees(seen.angle - held.pointer);
      held.turned = wrapDegrees(steppedAngle(wanted, seen.distance, step) - held.angle);
    }
    return turnAbout(held.axis, held.turned);
  }

  release(): void {
    this.held = undefined;
  }

  dispose(): void {
    this.object.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
    for (const label of this.labels) label.remove();
  }
}

export const turnAbout = (axis: Axis, degrees: number) =>
  new THREE.Quaternion().setFromAxisAngle(unit(axis), THREE.MathUtils.degToRad(degrees));
