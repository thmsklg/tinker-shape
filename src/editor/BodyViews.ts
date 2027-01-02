import * as THREE from 'three';
import { recipeFor, recipeKey, rootOf, visibleBodies, type Recipe } from '../document/features';
import { boundsOf, toQuaternion } from '../document/transform';
import type { Doc, Vec3 } from '../document/types';
import { getMesh } from '../geometry/client';
import type { BodyMesh, Problem } from '../geometry/evaluate';
import { useEditor } from '../state/editorStore';
import { isPartHidden } from '../app/showing';
import { createGeometry, createMaterial, styleMaterial } from './appearance';
import { touches, type Area } from './area';
import { themeColour } from './colours';
import type { Projection } from './Projection';

/** Rebuilding that takes longer than this is mentioned in the status bar (ms). */
const SLOW_MS = 600;
const SLOW_MESSAGE = 'Rebuilding the shape…';
const EDGE_OPACITY = 0.35;
/** Parts that are only there to draw against. */
const FADED = { surface: 0.2, edges: 0.25 };

export interface BodyView {
  id: string;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  edges: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  /** Its size in the design, known before its shape has arrived. */
  size: Vec3;
  /** The geometry on show, once it has arrived. */
  data?: BodyMesh;
  /** Key of the geometry that is wanted, and of the one on show. */
  wanted: string;
  shown: string;
  problems: Problem[];
}

/** Shows the bodies of a design in the scene, asking the geometry worker for their shapes. */
export class BodyViews {
  readonly object = new THREE.Group();
  private views = new Map<string, BodyView>();
  private boxes = new WeakMap<THREE.BufferGeometry, { at: string; box: THREE.Box3 }>();

  /** `onChange` is called when a shape arrives. */
  constructor(
    private onChange: () => void,
    /** Whether shapes are on their way from the geometry worker. */
    private onBusy: (isBusy: boolean) => void,
  ) {}

  get = (id: string): BodyView | undefined => this.views.get(id);

  sync(doc: Doc, selection: string[], isFaded = false): void {
    const bodies = visibleBodies(doc);
    const present = new Set(bodies.map((b) => b.id));
    for (const id of [...this.views.keys()]) if (!present.has(id)) this.remove(id);

    const selected = new Set(selection.map((id) => rootOf(doc, id)));
    const colours = { selected: themeColour('--accent'), plain: new THREE.Color('black') };
    for (const body of bodies) {
      const view = this.views.get(body.id) ?? this.add(body.id);
      const { mesh, edges } = view;
      view.size = body.size;
      mesh.visible = !isPartHidden(body.id);
      mesh.position.set(...body.position);
      mesh.quaternion.copy(toQuaternion(body.rotation));
      const wasTransparent = mesh.material.transparent;
      styleMaterial(mesh.material, body);
      if (isFaded) Object.assign(mesh.material, { transparent: true, opacity: FADED.surface, depthWrite: false });
      if (mesh.material.transparent !== wasTransparent) mesh.material.needsUpdate = true;
      const isSelected = selected.has(body.id);
      edges.material.color.copy(isSelected ? colours.selected : colours.plain);
      edges.material.opacity = isFaded ? FADED.edges : isSelected ? 1 : EDGE_OPACITY;

      const recipe = recipeFor(doc, body.id);
      view.wanted = recipeKey(recipe);
      // A shape that was dragged to a new size keeps that look until the real one arrives.
      if (view.shown === view.wanted) mesh.scale.set(1, 1, 1);
      else this.load(view, recipe, doc);
    }
    this.reportProblems();
  }

  private loading = new Map<string, string>();

  private load(view: BodyView, recipe: Recipe, doc: Doc): void {
    const key = view.wanted;
    if (this.loading.get(view.id) === key) return;
    this.loading.set(view.id, key);
    this.onBusy(true);
    const editor = useEditor.getState();
    const notice = setTimeout(() => editor.notify(SLOW_MESSAGE), SLOW_MS);
    const isCurrent = () => view.wanted === key && this.views.get(view.id) === view;
    getMesh(recipe, doc.assets)
      .then(
        (data) => {
          if (isCurrent()) this.show(view, key, data);
        },
        (error: Error) => {
          if (!isCurrent()) return;
          view.problems = [{ featureId: view.id, message: error.message }];
          this.reportProblems();
        },
      )
      .finally(() => {
        clearTimeout(notice);
        if (useEditor.getState().message === SLOW_MESSAGE) editor.notify('');
        if (this.loading.get(view.id) === key) this.loading.delete(view.id);
        this.onBusy(this.loading.size > 0);
      });
  }

  private show(view: BodyView, key: string, data: BodyMesh): void {
    const { surface, edges } = createGeometry(data);
    view.mesh.geometry.dispose();
    view.edges.geometry.dispose();
    view.mesh.geometry = surface;
    view.edges.geometry = edges;
    view.mesh.scale.set(1, 1, 1);
    view.data = data;
    view.shown = key;
    view.problems = data.problems;
    this.reportProblems();
    this.onChange();
  }

  private reportProblems(): void {
    const problems = Object.fromEntries(
      [...this.views.values()].flatMap((v) => v.problems.map((p) => [p.featureId, p.message])),
    );
    const editor = useEditor.getState();
    if (JSON.stringify(problems) !== JSON.stringify(editor.problems)) editor.set({ problems });
  }

  private add(id: string): BodyView {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), createMaterial());
    mesh.userData.id = id;
    const edges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ transparent: true }),
    );
    mesh.add(edges);
    this.object.add(mesh);
    const view: BodyView = { id, mesh, edges, size: [0, 0, 0], wanted: '', shown: '', problems: [] };
    this.views.set(id, view);
    return view;
  }

  private remove(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    this.object.remove(view.mesh);
    for (const part of [view.mesh, view.edges]) {
      part.geometry.dispose();
      part.material.dispose();
    }
    this.views.delete(id);
  }

  private seen = () => [...this.views.values()].filter((v) => v.mesh.visible);

  /** The bodies that a rectangle on the screen touches. */
  within(area: Area, projection: Projection): string[] {
    return this.seen()
      .filter(({ mesh }) => {
        mesh.updateMatrixWorld();
        const positions = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex();
        const count = index?.count ?? positions?.count ?? 0;
        const corner = (i: number) =>
          projection.toScreenInFront(
            new THREE.Vector3().fromBufferAttribute(positions, index?.getX(i) ?? i).applyMatrix4(mesh.matrixWorld),
          );
        for (let i = 0; i < count; i += 3) {
          const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
          if (a && b && c && touches(area, [a, b, c])) return true;
        }
        return false;
      })
      .map((view) => view.id);
  }

  /** The nearest point of any body under the pointer. */
  hit(raycaster: THREE.Raycaster): THREE.Intersection<THREE.Mesh> | undefined {
    const meshes = this.seen().map((v) => v.mesh);
    return raycaster.intersectObjects<THREE.Mesh>(meshes, false)[0];
  }

  /** Tight bounds of a turned body, worked out again only when it moves or changes shape. */
  box({ mesh }: BodyView): THREE.Box3 {
    mesh.updateMatrixWorld();
    const at = mesh.matrixWorld.elements.join();
    let cached = this.boxes.get(mesh.geometry);
    if (cached?.at !== at) {
      const positions = mesh.geometry.getAttribute('position');
      cached = { at, box: boundsOf(positions?.array ?? [], mesh.matrixWorld) };
      this.boxes.set(mesh.geometry, cached);
    }
    return cached.box;
  }

  /** The box around these bodies, or around all that are shown. Empty until their shapes have arrived. */
  boxAround(ids: string[] = this.seen().map((v) => v.id)): THREE.Box3 {
    return ids
      .flatMap((id) => this.views.get(id) ?? [])
      .reduce((box, view) => box.union(this.box(view)), new THREE.Box3());
  }

  /** Around all bodies that are shown, for the camera and the planes: where a shape has not arrived yet, its size in the design will do. */
  roughBox(): THREE.Box3 {
    return this.seen().reduce((box, view) => {
      if (view.data) return box.union(this.box(view));
      view.mesh.updateMatrixWorld();
      const size = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(...view.size));
      return box.union(size.applyMatrix4(view.mesh.matrixWorld));
    }, new THREE.Box3());
  }

  dispose(): void {
    for (const id of [...this.views.keys()]) this.remove(id);
  }
}
