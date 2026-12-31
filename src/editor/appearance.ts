import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Body } from '../document/types';
import type { BodyMesh } from '../geometry/evaluate';

/** How bodies look, shared by the editor viewport and the workspace previews. */

const HOLE_COLOR = '#8b93a1';
const HOLE_OPACITY = 0.45;
/** Triangles of an imported mesh that meet at less than this look like one smooth surface. */
const SMOOTH_DEGREES = 30;
/** Steeper bends of an imported mesh are drawn as edges. */
const EDGE_DEGREES = 25;

/** The direction the home view and the previews look from. */
export const HOME_DIRECTION = [0.55, -0.75, 0.6] as const;

export function createLights(): THREE.Light[] {
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(0.4, -0.6, 1);
  const fill = new THREE.DirectionalLight('#ffffff', 0.5);
  fill.position.set(-0.7, 0.5, 0.2);
  return [new THREE.HemisphereLight('#ffffff', '#8a8f98', 1.4), sun, fill];
}

/** Without a background of its own, so whatever the page has behind it shows through. */
export function createRenderer(): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearColor('#000000', 0);
  return renderer;
}

/** Pushed back a little, so lines drawn on the surface are not lost in it. */
export const createMaterial = () =>
  new THREE.MeshStandardMaterial({
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

export function styleMaterial(material: THREE.MeshStandardMaterial, body: Body): void {
  material.color.set(body.hole ? HOLE_COLOR : body.color);
  material.transparent = body.hole;
  material.opacity = body.hole ? HOLE_OPACITY : 1;
  material.depthWrite = !body.hole;
}

export interface BodyGeometry {
  surface: THREE.BufferGeometry;
  edges: THREE.BufferGeometry;
}

/** Exact bodies know their normals and edges; those of an imported mesh are worked out. */
export function createGeometry({ positions, indices, exact }: BodyMesh): BodyGeometry {
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  surface.setIndex(new THREE.BufferAttribute(indices, 1));
  if (!exact) {
    const shaded = toCreasedNormals(surface, THREE.MathUtils.degToRad(SMOOTH_DEGREES));
    const edges = new THREE.EdgesGeometry(surface, EDGE_DEGREES);
    surface.dispose();
    return { surface: shaded, edges };
  }
  surface.setAttribute('normal', new THREE.BufferAttribute(exact.normals, 3));
  const points = new Float32Array(exact.edges.reduce((n, e) => n + e.points.length, 0));
  let offset = 0;
  for (const edge of exact.edges) {
    points.set(edge.points, offset);
    offset += edge.points.length;
  }
  const edges = new THREE.BufferGeometry();
  edges.setAttribute('position', new THREE.BufferAttribute(points, 3));
  return { surface, edges };
}
