import * as THREE from 'three';
import { recipeFor, visibleBodies } from '../document/features';
import { bodyMatrix } from '../document/transform';
import type { Doc } from '../document/types';
import { getMesh } from '../geometry/client';
import {
  createGeometry, createLights, createMaterial, createRenderer, HOME_DIRECTION, styleMaterial,
} from './appearance';

const WIDTH = 480;
const HEIGHT = 360;

// Browsers allow only a few WebGL contexts, so every preview shares one.
let renderer: THREE.WebGLRenderer | undefined;

async function render(doc: Doc): Promise<string> {
  const bodies = visibleBodies(doc);
  const meshes = await Promise.all(bodies.map((b) => getMesh(recipeFor(doc, b.id), doc.assets)));
  const scene = new THREE.Scene();
  scene.add(...createLights());
  const shapes = new THREE.Group();
  scene.add(shapes);
  bodies.forEach((body, i) => {
    const { surface, edges } = createGeometry(meshes[i]);
    edges.dispose();
    const material = createMaterial();
    styleMaterial(material, body);
    const mesh = new THREE.Mesh(surface, material);
    mesh.applyMatrix4(bodyMatrix(body));
    shapes.add(mesh);
  });

  // Frame everything from the same direction as the editor's home view.
  const sphere = new THREE.Box3().setFromObject(shapes).getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 100000);
  camera.up.set(0, 0, 1);
  const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
  camera.position
    .set(...HOME_DIRECTION)
    .normalize()
    .multiplyScalar(distance)
    .add(sphere.center);
  camera.lookAt(sphere.center);

  if (!renderer) {
    renderer = createRenderer();
    renderer.setSize(WIDTH, HEIGHT);
  }
  renderer.render(scene, camera);
  // Must be read in the same task as the render, before the buffer is cleared.
  const image = renderer.domElement.toDataURL('image/png');
  shapes.children.forEach((child) => {
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  return image;
}

const cache = new Map<string, { updatedAt: number; image: Promise<string> }>();

/** A picture of the design as a data URL, redrawn only after the project has changed. */
export function thumbnail(id: string, updatedAt: number, doc: Doc): Promise<string> {
  let entry = cache.get(id);
  if (entry?.updatedAt !== updatedAt) {
    entry = { updatedAt, image: render(doc) };
    entry.image.catch(() => cache.delete(id));
    cache.set(id, entry);
  }
  return entry.image;
}
