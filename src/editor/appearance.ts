import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Body } from '../document/types';
import type { BodyMesh } from '../geometry/evaluate';
import { SELECTION_TOKEN, type Shading } from '../state/lookStore';
import { themeColour } from './colours';

/** How bodies look, shared by the editor viewport and the workspace previews. */

const HOLE_COLOR = '#8b93a1';
const HOLE_OPACITY = 0.45;
/** With x-ray, what is inside shows through. */
const XRAY_OPACITY = { solid: 0.35, hole: 0.15 };
const EDGE_OPACITY = { edges: 0.35, plain: 0, xray: 0.6, lines: 1 } satisfies Record<Shading, number>;
/** Parts that are only there to draw against. */
const FADED = { surface: 0.2, edges: 0.25 };
const OUTLINE_PX = 1.5;
/** Triangles of an imported mesh that meet at less than this look like one smooth surface. */
const SMOOTH_DEGREES = 30;
/** Steeper bends of an imported mesh are drawn as edges. */
const EDGE_DEGREES = 25;

const BLACK = new THREE.Color('black');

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

export function styleMaterial(material: THREE.MeshStandardMaterial, body: Body, shading: Shading = 'edges', isFaded = false): void {
  const seeThrough = shading === 'xray' ? XRAY_OPACITY : { solid: 1, hole: HOLE_OPACITY };
  const opacity = isFaded ? FADED.surface : shading === 'lines' ? 1 : seeThrough[body.hole ? 'hole' : 'solid'];
  material.color.set(body.hole ? HOLE_COLOR : body.color);
  // Whether a surface is see-through is built into its shader, which has to be made again.
  if (material.transparent !== opacity < 1) material.needsUpdate = true;
  material.transparent = opacity < 1;
  material.opacity = opacity;
  material.depthWrite = opacity === 1;
  // Only lines: the surface is not painted, but still covers the lines behind it.
  material.colorWrite = shading !== 'lines';
}

/** The lines of a body: its edges, and the outline that only the style with nothing but lines needs. */
export function styleLines(edges: THREE.LineBasicMaterial, outline: THREE.ShaderMaterial, body: Body, shading: Shading, isSelected: boolean, isFaded = false): void {
  if (isSelected) edges.color.copy(themeColour(SELECTION_TOKEN));
  else if (shading === 'lines' && body.hole) edges.color.set(HOLE_COLOR);
  // On a surface the edges are darker than it. With less or nothing behind them they have to stand out from the page.
  else edges.color.copy(shading === 'lines' || shading === 'xray' ? themeColour('--text') : BLACK);
  edges.opacity = isFaded ? FADED.edges : isSelected ? 1 : EDGE_OPACITY[shading];
  edges.visible = edges.opacity > 0;
  outline.visible = shading === 'lines';
  outline.uniforms.color.value.copy(edges.color);
}

/**
 * Draws the outline of round shapes, which have no edge there: the far side of the surface, pushed outwards by the
 * width of the line, so that only its rim looks out from behind the shape.
 */
export const createOutline = () =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { color: { value: new THREE.Color() }, pixel: { value: new THREE.Vector2(1, 1) } },
    vertexShader: `
      uniform vec2 pixel;
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec2 outwards = (projectionMatrix * vec4(normalMatrix * normal, 0.0)).xy / pixel;
        float size = length(outwards);
        if (size > 0.0) gl_Position.xy += outwards / size * pixel * gl_Position.w;
      }`,
    fragmentShader: `
      uniform vec3 color;
      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });

/** Keeps the outline as wide as it should be, in parts of the view it is drawn in. */
export function fitOutline(this: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>, renderer: THREE.WebGLRenderer): void {
  const size = renderer.getSize(new THREE.Vector2());
  this.material.uniforms.pixel.value.set((2 * OUTLINE_PX) / size.x, (2 * OUTLINE_PX) / size.y);
  this.material.uniformsNeedUpdate = true;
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
