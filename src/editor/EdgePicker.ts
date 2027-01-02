import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { sameEdge } from '../document/edges';
import type { EdgeRef } from '../document/types';
import type { BodyMesh } from '../geometry/evaluate';
import { SELECTION_TOKEN } from '../state/lookStore';
import type { BodyView } from './BodyViews';
import { themeColour } from './colours';
import type { Projection } from './Projection';

const LINE_PX = 2.5;
const PICKED_PX = 5;
/** How close to an edge the pointer has to be. */
const REACH_PX = 10;

interface Line {
  object: LineSegments2;
  ref: EdgeRef;
}

/** Draws the edges of one body that can be rounded, and finds the one under the pointer. */
export class EdgePicker {
  readonly object = new THREE.Group();
  private lines: Line[] = [];
  private data?: BodyMesh;
  private hovered?: Line;
  private picked: EdgeRef[] = [];

  constructor(private projection: Projection) {}

  /** Shows the edges of this body, or none. */
  update(view: BodyView | undefined, picked: EdgeRef[]): void {
    if (view?.data !== this.data) {
      this.clear();
      this.data = view?.data;
      for (const { points, ref } of view?.data?.exact?.edges ?? []) if (ref) this.add(points, ref);
    }
    if (view) {
      this.object.position.copy(view.mesh.position);
      this.object.quaternion.copy(view.mesh.quaternion);
    }
    this.picked = picked;
    this.paint();
  }

  get count(): number {
    return this.lines.length;
  }

  private add(points: Float32Array, ref: EdgeRef): void {
    const geometry = new LineSegmentsGeometry().setPositions(points);
    const object = new LineSegments2(geometry, new LineMaterial({ linewidth: LINE_PX }));
    this.object.add(object);
    this.lines.push({ object, ref });
  }

  private paint(): void {
    const marked = themeColour(SELECTION_TOKEN);
    const text = themeColour('--text');
    for (const line of this.lines) {
      const isPicked = this.picked.some((ref) => sameEdge(ref, line.ref));
      const { material } = line.object;
      material.color.copy(isPicked || line === this.hovered ? marked : text);
      material.linewidth = isPicked ? PICKED_PX : LINE_PX;
    }
  }

  /** The edge under the pointer, unless a surface (at `surfaceDistance`) hides it. */
  private find(raycaster: THREE.Raycaster, surfaceDistance: number): Line | undefined {
    raycaster.params.Line2 = { threshold: REACH_PX * 2 };
    // Drawing sets these too, but an edge can be clicked before it has been drawn.
    const { clientWidth, clientHeight } = this.projection.host;
    for (const { object } of this.lines) object.material.resolution.set(clientWidth, clientHeight);
    this.object.updateMatrixWorld();
    const hits = raycaster.intersectObjects(this.lines.map((l) => l.object), false);
    const visible = hits.filter(({ point, distance }) => {
      // Beside an edge the pointer is on the surface in front of it, so allow for the reach.
      const slack = REACH_PX * 2 * this.projection.perPixel(point);
      return distance <= surfaceDistance + slack;
    });
    const offCentre = ({ point }: THREE.Intersection) => raycaster.ray.distanceToPoint(point);
    const nearest = visible.sort((a, b) => offCentre(a) - offCentre(b))[0];
    return this.lines.find((l) => l.object === nearest?.object);
  }

  hover(raycaster: THREE.Raycaster, surfaceDistance = Infinity): boolean {
    this.hovered = this.find(raycaster, surfaceDistance);
    this.paint();
    return !!this.hovered;
  }

  pick(raycaster: THREE.Raycaster, surfaceDistance = Infinity): EdgeRef | undefined {
    return this.find(raycaster, surfaceDistance)?.ref;
  }

  private clear(): void {
    for (const { object } of this.lines) {
      object.geometry.dispose();
      object.material.dispose();
      this.object.remove(object);
    }
    this.lines = [];
    this.hovered = undefined;
  }

  dispose(): void {
    this.clear();
  }
}
