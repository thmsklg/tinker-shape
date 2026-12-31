import * as THREE from 'three';
import { themeColour } from './colours';
import { Projection } from './Projection';

const POINT_PX = 8;
/** Gap between the line and its label. */
const LABEL_GAP_PX = 6;

/** The distance between two points, drawn over everything else. */
export class Ruler {
  readonly object = new THREE.Group();
  private points: THREE.Vector3[] = [];
  private label = document.createElement('div');

  constructor(private projection: Projection) {
    this.label.className = 'ts-measure';
    this.label.hidden = true;
    projection.host.appendChild(this.label);
  }

  /** The second point completes a measurement; the next one starts another. */
  add(point: THREE.Vector3): void {
    this.set(this.points.length === 1 ? [this.points[0], point] : [point]);
  }

  clear(): void {
    if (this.points.length) this.set([]);
  }

  private set(points: THREE.Vector3[]): void {
    this.points = points;
    for (const child of [...this.object.children] as THREE.Line[]) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
      this.object.remove(child);
    }
    if (!points.length) return;
    const style = { color: themeColour('--accent'), depthTest: false };
    const geometry = () => new THREE.BufferGeometry().setFromPoints(points);
    this.object.add(
      new THREE.Points(
        geometry(),
        new THREE.PointsMaterial({ ...style, size: POINT_PX, sizeAttenuation: false }),
      ),
      new THREE.Line(geometry(), new THREE.LineBasicMaterial(style)),
    );
  }

  /** Keeps the label beside the line as the camera moves. */
  place(): void {
    const [from, to] = this.points;
    this.label.hidden = !to;
    if (!to) return;
    const { x, y } = this.projection.toScreen(from.clone().add(to).multiplyScalar(0.5));
    Projection.place(this.label, { x, y: y - LABEL_GAP_PX });
    const [dx, dy, dz] = to.clone().sub(from).toArray().map((v) => Math.abs(v).toFixed(2));
    this.label.textContent = `${from.distanceTo(to).toFixed(2)} mm\nX ${dx}  Y ${dy}  Z ${dz}`;
  }

  dispose(): void {
    this.set([]);
    this.label.remove();
  }
}
