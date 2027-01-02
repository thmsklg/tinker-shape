import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { activeTool, addShape, pickEdge, pickFace, placeBodies } from '../app/actions';
import { addsToSelection } from '../app/shortcuts';
import { choosePlane, deselect, hasGrid, isPartHidden } from '../app/showing';
import { openSketch, sketchOn, startShapeSketch, takeEdge } from '../app/sketching';
import { sameFace } from '../document/edges';
import { findFeature, findSketch, madeFrom, visibleBodies } from '../document/features';
import { onPlane, planeTurn, pointsOf } from '../document/sketch';
import { clean, toQuaternion, toRotation } from '../document/transform';
import type { Body, EdgeRef, PrimitiveKind, SketchFeature, Vec3 } from '../document/types';
import { UI } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { GROUND, isShown, ORIGIN, PICKS_FACES, PLANES, useEditor, type Mode, type ViewControls, type ViewName, type Workplane as Placement } from '../state/editorStore';
import { useSketch } from '../state/sketchStore';
import { SELECTION_TOKEN, useLook } from '../state/lookStore';
import { createLights, createRenderer, HOME_DIRECTION } from './appearance';
import { areaBetween, type Point } from './area';
import { AxisButtons } from './AxisButtons';
import { BodyViews } from './BodyViews';
import { AXIS_COLOURS, onThemeChange, themeColour } from './colours';
import { DefaultPlanes } from './DefaultPlanes';
import { EdgePicker } from './EdgePicker';
import { FaceMarks, type MarkedFace } from './FaceMarks';
import { Projection } from './Projection';
import { RotationRings, turnAbout } from './RotationRings';
import { Ruler } from './Ruler';
import { DRAG_THRESHOLD_PX, SizeHandles } from './SizeHandles';
import { SketchPad } from './SketchPad';
import { ValueEditor } from './ValueEditor';
import { ViewCube } from './ViewCube';
import { UP, Workplane } from './Workplane';

export const SHAPE_DRAG_TYPE = 'application/x-knubbel';
/** What is dragged for the shape that is drawn first, on the face it is dropped on. */
export const SKETCH_DRAG_TYPE = 'application/x-knubbel-sketch';

/** How far the move arrows float above the body, clear of the height knob. */
const GIZMO_LIFT_PX = 30;
/** How close to a corner the ruler has to be to snap to it. */
const VERTEX_REACH_PX = 12;
/** How close to the edge of a plane a click selects it. */
const PLANE_REACH_PX = 5;
const HOME_DISTANCE = 260;
/** The least a view shows around the middle of the design (mm). */
const SMALLEST_RADIUS = 50;

/** Where Shift and a drag from empty space selects an area. */
const SELECTS_AREA: Mode[] = ['select', 'mirror', 'align'];

/** Whether a click takes an edge of a part into the open sketch. */
const isTakingEdges = () => useEditor.getState().mode === 'sketch' && useSketch.getState().tool === 'edge';

/**
 * Whether a click selects the face under the pointer. Basic only knows whole shapes, and an open dialog is about
 * the whole part too.
 */
function isSelectingFaces(): boolean {
  const { mode, openFeature } = useEditor.getState();
  return useLook.getState().advanced && mode === 'select' && openFeature === undefined;
}

/** A body as it was when a drag began. */
interface Start {
  id: string;
  body: Body;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

type Gesture =
  | { kind: 'click'; x: number; y: number }
  /** Something in the open sketch is held. */
  | { kind: 'draw'; x: number; y: number; moved: boolean }
  | {
      kind: 'move';
      /** The body that is held. */
      id: string;
      x: number;
      y: number;
      plane: THREE.Plane;
      from: THREE.Vector3;
      starts: Start[];
      moved: boolean;
    }
  /** A ring is held. */
  | { kind: 'turn'; x: number; y: number; moved: boolean; centre: THREE.Vector3; starts: Start[]; turn: THREE.Quaternion }
  /** A rectangle is drawn from empty space, to select what it touches. */
  | { kind: 'area'; x: number; y: number; from: Point; element?: HTMLDivElement };

/** Highest point of a body's (rotated) bounding box. */
function topOf({ body, quaternion }: Start): number {
  const reach = body.size.reduce((sum, size, axis) => {
    const direction = new THREE.Vector3().setComponent(axis, 1).applyQuaternion(quaternion);
    return sum + (Math.abs(direction.z) * size) / 2;
  }, 0);
  return body.position[2] + reach;
}

const VIEW_DIRECTIONS: Record<Exclude<ViewName, 'fit'>, readonly [number, number, number]> = {
  home: HOME_DIRECTION,
  // Not quite straight down, or the camera would not know which way is up.
  top: [0, -0.001, 1],
  bottom: [0, -0.001, -1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  right: [1, 0, 0],
  left: [-1, 0, 0],
  isometric: [1, -1, 1],
};
/** As close to straight up or down as the arrow keys turn the view (radians). */
const POLE_GAP = 0.001;

/** Where bodies end up when they are turned together about a point. */
const turnedAbout = (starts: Start[], centre: THREE.Vector3, turn: THREE.Quaternion) =>
  new Map(
    starts.map(({ id, position, quaternion }) => [
      id,
      {
        position: position.clone().sub(centre).applyQuaternion(turn).add(centre).toArray().map(clean) as Vec3,
        rotation: toRotation(turn.clone().multiply(quaternion)),
      },
    ]),
  );

/** The 3D view: the camera, and what the pointer does in it. Each kind of handle is its own class. */
export class SceneController implements ViewControls {
  private renderer = createRenderer();
  private canvas = this.renderer.domElement;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 1, 20000);
  private projection: Projection;
  private orbit: OrbitControls;
  /** The arrows. */
  private gizmo: TransformControls;
  private rings: RotationRings;
  private pivot = new THREE.Object3D();
  private raycaster = new THREE.Raycaster();

  private bodies = new BodyViews(() => this.sync(), (isBusy) => this.host.setAttribute('aria-busy', `${isBusy}`));
  private workplane = new Workplane();
  private planes = new DefaultPlanes();
  private edges: EdgePicker;
  private ruler: Ruler;
  private faces = new FaceMarks();
  /** The face under the pointer, while faces are picked. */
  private hoveredFace?: MarkedFace;
  private sketches: SketchPad;
  /** The part whose edges can be taken into the sketch: the last one under the pointer. */
  private edgeBody?: string;
  private sizes: SizeHandles;
  private axisButtons: AxisButtons;
  private values: ValueEditor;
  private cube: ViewCube;

  private gesture?: Gesture;
  private gizmoStarts: Start[] = [];
  private pivotStart = new THREE.Object3D();
  /** What the value editor was opened for; it is dropped if any of this changes. */
  private context: unknown[] = [];
  private cleanup: (() => void)[] = [];

  constructor(private host: HTMLElement, cubeHost: HTMLElement) {
    host.appendChild(this.canvas);
    this.projection = new Projection(this.camera, host);
    this.edges = new EdgePicker(this.projection);
    this.ruler = new Ruler(this.projection);
    this.values = new ValueEditor(host);
    this.sketches = new SketchPad(this.projection, this.values);
    this.cube = new ViewCube(cubeHost, (view) => this.setView(view));
    this.axisButtons = new AxisButtons(this.projection);
    this.rings = new RotationRings(this.projection, this.values, (axis, degrees) => {
      const starts = this.starts();
      placeBodies(turnedAbout(starts, this.turning(starts).centre, turnAbout(axis, degrees)));
    });
    this.sizes = new SizeHandles(this.projection, this.values, {
      target: () => this.sizeTarget(),
      ray: (event) => this.aim(event).ray,
      hold: () => {
        this.orbit.enabled = false;
        this.gizmo.detach();
      },
      release: () => {
        this.orbit.enabled = true;
        this.sync();
      },
    });

    this.camera.up.copy(UP);
    this.scene.add(
      ...createLights(), this.workplane.object, this.planes.object, this.bodies.object, this.edges.object,
      this.faces.object, this.ruler.object, this.sketches.object, this.rings.object, this.pivot,
    );

    // Registered before the controls so it can claim presses on bodies first.
    this.listen(this.canvas, 'pointerdown', this.onPointerDown);
    this.orbit = new OrbitControls(this.camera, this.canvas);
    this.orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.gizmo = new TransformControls(this.camera, this.canvas);
    this.gizmo.size = 0.75;
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('mouseDown', this.onGizmoStart);
    this.gizmo.addEventListener('objectChange', this.onGizmoChange);
    this.gizmo.addEventListener('mouseUp', this.onGizmoEnd);

    this.listen(window, 'pointermove', this.onPointerMove);
    this.listen(window, 'pointerup', this.onPointerUp);
    this.listen(this.canvas, 'dblclick', this.onDoubleClick);
    this.listen(window, 'pointercancel', this.cancelGesture);
    this.listen(host, 'dragover', (e: DragEvent) => {
      if ([SHAPE_DRAG_TYPE, SKETCH_DRAG_TYPE].some((type) => e.dataTransfer?.types.includes(type))) e.preventDefault();
    });
    this.listen(host, 'drop', this.onDrop);

    const resize = new ResizeObserver(() => this.fitCanvas());
    resize.observe(host);
    this.cleanup.push(
      () => resize.disconnect(),
      onThemeChange(() => this.sync()),
      useDocument.subscribe(() => this.sync()),
      useEditor.subscribe(() => this.sync()),
      useLook.subscribe(() => {
        this.chooseCamera();
        this.sync();
      }),
      useSketch.subscribe(() => {
        this.syncSketches();
        this.syncEdges();
      }),
    );

    this.setView('home');
    this.chooseCamera();
    this.sync();
    this.renderer.setAnimationLoop(() => {
      this.liftGizmo();
      this.projection.follow(this.orbit.target);
      this.planes.turnTo(this.projection);
      this.renderer.render(this.scene, this.projection.camera);
      this.ruler.place();
      this.sketches.place();
      this.sizes.place();
      this.rings.place();
      this.placeAxisButtons();
      this.cube.turn(this.projection.camera);
    });
  }

  dispose(): void {
    this.renderer.setAnimationLoop(null);
    this.cleanup.forEach((f) => f());
    this.values.close();
    const parts = [
      this.bodies, this.workplane, this.planes, this.edges, this.faces, this.ruler, this.sketches, this.sizes,
      this.axisButtons, this.rings, this.gizmo, this.orbit, this.cube, this.renderer,
    ];
    parts.forEach((part) => part.dispose());
    this.canvas.remove();
  }

  private listen(target: EventTarget, type: string, handler: (event: never) => void): void {
    target.addEventListener(type, handler as EventListener);
    this.cleanup.push(() => target.removeEventListener(type, handler as EventListener));
  }

  private fitCanvas(): void {
    const { clientWidth, clientHeight } = this.host;
    // The app's own size counts too, or the picture would be blurry in an enlarged app.
    const scale = UI.rectOf(this.host).width
      ? this.host.getBoundingClientRect().width / UI.rectOf(this.host).width
      : 1;
    this.renderer.setPixelRatio(window.devicePixelRatio * scale);
    this.renderer.setSize(clientWidth, clientHeight);
    this.camera.aspect = clientWidth / Math.max(clientHeight, 1);
    this.camera.updateProjectionMatrix();
  }

  private chooseCamera(): void {
    this.projection.setPerspective(useLook.getState().perspective);
    this.projection.follow(this.orbit.target);
    this.gizmo.camera = this.projection.camera;
  }

  setView(view: ViewName): void {
    const box = this.bodies.roughBox();
    const target = new THREE.Vector3();
    if (view !== 'home' && !box.isEmpty()) box.getCenter(target);
    const radius = box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length() / 2;
    const direction =
      view === 'fit'
        ? this.camera.position.clone().sub(this.orbit.target)
        : new THREE.Vector3(...VIEW_DIRECTIONS[view]);
    const distance = view === 'home' ? HOME_DISTANCE : Math.max(radius, SMALLEST_RADIUS) * 3.2;
    this.orbit.target.copy(target);
    this.camera.position.copy(target).addScaledVector(direction.normalize(), distance);
    this.orbit.update();
  }

  face(sketch: SketchFeature): void {
    const points = pointsOf(sketch).map(({ at }) => new THREE.Vector3(...onPlane(sketch.plane, at)));
    this.lookAlong(this.normalOf(sketch.plane), new THREE.Box3().setFromPoints(points));
  }

  lookStraight(): void {
    const { workplane, hovered, notify } = useEditor.getState();
    const pointedAt = PLANES.find((p) => p.name === hovered)?.plane;
    const plane = openSketch()?.plane ?? pointedAt ?? this.pickedPlane() ?? (workplane === GROUND ? undefined : workplane);
    if (!plane) return notify('Select a flat face or a plane first, or open a sketch.');
    const normal = this.normalOf(plane);
    const isThereAlready = this.camera.position.clone().sub(this.orbit.target).angleTo(normal) < 2 * POLE_GAP;
    this.lookAlong(isThereAlready ? normal.negate() : normal, this.bodies.roughBox());
  }

  pickedPlane(): Placement | undefined {
    const [face, ...others] = this.pickedFaces();
    return face && !others.length ? this.planeOf(face) : undefined;
  }

  private normalOf = (plane: Placement) => new THREE.Vector3(0, 0, 1).applyQuaternion(planeTurn(plane));

  /** Shows all of `around`, seen from the side the normal points to. */
  private lookAlong(normal: THREE.Vector3, around: THREE.Box3): void {
    const direction = normal.clone();
    // Not quite straight down, or the camera would not know which way is up.
    direction.y -= POLE_GAP;
    const radius = Math.max(around.getSize(new THREE.Vector3()).length() / 2, SMALLEST_RADIUS);
    around.getCenter(this.orbit.target);
    this.camera.position.copy(this.orbit.target).addScaledVector(direction.normalize(), radius * 3.2);
    this.orbit.update();
  }

  turn(right: number, up: number): void {
    const offset = this.camera.position.clone().sub(this.orbit.target);
    const fromUp = offset.angleTo(UP);
    // The camera goes the other way round than the design seems to.
    const tilt = THREE.MathUtils.clamp(
      fromUp + THREE.MathUtils.degToRad(up), POLE_GAP, Math.PI - POLE_GAP,
    ) - fromUp;
    offset
      .applyAxisAngle(new THREE.Vector3().crossVectors(UP, offset).normalize(), tilt)
      .applyAxisAngle(UP, -THREE.MathUtils.degToRad(right));
    this.camera.position.copy(this.orbit.target).add(offset);
    this.orbit.update();
  }

  pan(right: number, up: number): void {
    const distance = this.camera.position.distanceTo(this.orbit.target);
    const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const move = new THREE.Vector3(-right, -up, 0)
      .multiplyScalar(height)
      .applyQuaternion(this.camera.quaternion);
    this.camera.position.add(move);
    this.orbit.target.add(move);
    this.orbit.update();
  }

  zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.orbit.target).multiplyScalar(factor);
    this.camera.position.copy(this.orbit.target).add(offset);
    this.orbit.update();
  }

  // ---- document → scene ---------------------------------------------------

  /** The open sketch, and those that nothing has been made from yet or that the user shows. Basic shows none. */
  private syncSketches(): void {
    const { doc } = useDocument.getState();
    const editor = useEditor.getState();
    const open = openSketch();
    const others = doc.features.flatMap((f) =>
      f.kind === 'sketch' && f.id !== open?.id && isShown(editor, f.id, !madeFrom(doc, f.id).length) ? (findSketch(doc, f.id) ?? []) : [],
    );
    this.sketches.update(open, useLook.getState().advanced ? others : []);
  }

  private sync(): void {
    const { doc } = useDocument.getState();
    const { selection, workplane, mode, snap, shapeSketch, pickedFaces } = useEditor.getState();

    const context = [doc, selection, mode];
    if (context.some((value, i) => value !== this.context[i])) this.values.close();
    this.context = context;

    // While edges or faces are picked, only those are coloured.
    this.bodies.sync(doc, mode === 'edges' || pickedFaces.length ? [] : selection, mode === 'sketch' && shapeSketch !== undefined);
    this.workplane.update(workplane, snap, mode === 'sketch' ? planeTurn(workplane) : undefined);
    this.workplane.object.visible = hasGrid();
    this.syncPlanes();
    this.syncSketches();
    this.syncEdges();
    this.syncFaces();
    if (mode !== 'ruler') this.ruler.clear();
    this.canvas.style.cursor = mode === 'workplane' || mode === 'ruler' ? 'crosshair' : '';

    // Leave the gizmo alone while the user is holding it.
    if (!this.gizmo.dragging) this.attachGizmo();
    if (this.gesture?.kind !== 'turn') this.showRings();
  }

  private syncPlanes(): void {
    const editor = useEditor.getState();
    const isAdvanced = useLook.getState().advanced;
    const names = PLANES.map((p) => p.name);
    const chosen = PLANES.find((p) => p.plane === editor.workplane)?.name;
    this.planes.update({
      shown: isAdvanced ? names.filter((name) => isShown(editor, name)) : [],
      marked: names.filter((name) => name === chosen || name === editor.hovered),
      isOriginShown: isAdvanced && isShown(editor, ORIGIN),
      isOriginMarked: editor.hovered === ORIGIN,
      around: this.bodies.roughBox(),
    });
  }

  /** The default plane under the pointer, where no part is. To draw on, all of it counts, otherwise its edge and name. */
  private planeAt(raycaster: THREE.Raycaster): string | undefined {
    if (this.bodies.hit(raycaster)) return undefined;
    const reach = PLANE_REACH_PX * this.projection.perPixel(new THREE.Vector3());
    return this.planes.pick(raycaster, useEditor.getState().mode === 'plane' ? undefined : reach);
  }

  /** Lights up the plane that a click would select. */
  private hoverPlane(event: PointerEvent): void {
    const { mode, hovered, set } = useEditor.getState();
    const isOnRing = this.rings.hover(this.aim(event).ray);
    const plane = this.gizmo.axis || isOnRing ? undefined : this.planeAt(this.aim(event));
    if (plane !== hovered) set({ hovered: plane });
    if (isOnRing) this.canvas.style.cursor = 'grab';
    else if (mode === 'select') this.canvas.style.cursor = plane ? 'pointer' : '';
    else if (plane) this.canvas.style.cursor = 'pointer';
  }

  /** Shows the edges that can be picked: to be rounded, or to be used in a sketch. */
  private syncEdges(): void {
    const { mode, selection, pickedEdges } = useEditor.getState();
    if (!isTakingEdges()) this.edgeBody = undefined;
    const id = mode === 'edges' && selection.length === 1 ? selection[0] : this.edgeBody;
    this.edges.update(id === undefined ? undefined : this.bodies.get(id), pickedEdges);
  }

  /** Finds the edge under the pointer that the sketch could use. */
  private edgeAt(raycaster: THREE.Raycaster): { body: string; edge: EdgeRef } | undefined {
    const hit = this.bodies.hit(raycaster);
    this.edgeBody = (hit?.object.userData.id as string | undefined) ?? this.edgeBody;
    this.syncEdges();
    const edge = this.edges.pick(raycaster, hit?.distance);
    return edge && this.edgeBody !== undefined ? { body: this.edgeBody, edge } : undefined;
  }

  /** Colours the faces that are picked, and the one that would be. */
  private syncFaces(): void {
    const { hoveredFace } = this;
    const isCurrent = hoveredFace?.view.data?.exact?.faces.includes(hoveredFace.area);
    if (!isCurrent || !(PICKS_FACES.includes(useEditor.getState().mode) || isSelectingFaces())) this.hoveredFace = undefined;
    this.faces.show(this.pickedFaces(), this.hoveredFace);
  }

  private pickedFaces(): MarkedFace[] {
    const { selection, pickedFaces } = useEditor.getState();
    const view = pickedFaces.length ? this.bodies.get(selection[0]) : undefined;
    return view?.data?.exact?.faces.filter(({ ref }) => pickedFaces.some((f) => sameFace(f, ref))).map((area) => ({ view, area })) ?? [];
  }

  /** Lights up the face that a click would pick. */
  private hoverFace(face?: MarkedFace): void {
    if (face?.area === this.hoveredFace?.area && face?.view === this.hoveredFace?.view) return;
    this.hoveredFace = face;
    this.syncFaces();
  }

  /** The face of a part under the pointer. Imported models have none. */
  private faceAt(raycaster: THREE.Raycaster): MarkedFace | undefined {
    const hit = this.bodies.hit(raycaster);
    const view = hit && this.bodies.get(hit.object.userData.id as string);
    const triangle = hit?.faceIndex ?? -1;
    const area = view?.data?.exact?.faces.find(({ first, count }) => triangle >= first && triangle < first + count);
    return view && area && { view, area };
  }

  /** A flat face as a place to put things, with its middle as the origin. */
  private planeOf({ view, area }: MarkedFace): Placement | undefined {
    if (!area.flat) return undefined;
    const { mesh } = view;
    mesh.updateMatrixWorld();
    const rounded = (v: THREE.Vector3) => v.toArray().map(clean) as Vec3;
    return {
      origin: rounded(new THREE.Vector3(...area.flat.origin).applyMatrix4(mesh.matrixWorld)),
      normal: rounded(new THREE.Vector3(...area.flat.normal).transformDirection(mesh.matrixWorld)),
      on: { body: view.id, face: area.ref },
    };
  }

  private starts(ids = useEditor.getState().selection): Start[] {
    return visibleBodies(useDocument.getState().doc)
      .filter((b) => ids.includes(b.id))
      .map((body) => ({
        id: body.id,
        body,
        position: new THREE.Vector3(...body.position),
        quaternion: toQuaternion(body.rotation),
      }));
  }

  /** The one selected body, whose dimensions are shown. */
  private sizeTarget() {
    const { selection, mode, openFeature, pickedFaces } = useEditor.getState();
    const { doc } = useDocument.getState();
    const isOpen = openFeature !== undefined && findFeature(doc, openFeature) !== undefined;
    // While turning, the sizes and knobs would sit on top of the rings.
    if (isOpen || pickedFaces.length || mode !== 'select' || selection.length !== 1 || activeTool() === 'rotate') return null;
    const body = visibleBodies(doc).find((b) => b.id === selection[0]);
    const view = body && this.bodies.get(body.id);
    return body && view && !isPartHidden(body.id) ? { body, view } : null;
  }

  private placeAxisButtons(): void {
    const { selection, mode } = useEditor.getState();
    const needed = mode === 'mirror' ? 1 : 2;
    // Hidden while bodies are being dragged, so the buttons never trail behind them.
    const isDragging = this.gesture?.kind === 'move' && this.gesture.moved;
    const box =
      (mode === 'mirror' || mode === 'align') && selection.length >= needed && !isDragging
        ? this.bodies.boxAround(selection)
        : undefined;
    // Nothing to surround until the geometry worker has delivered the shapes.
    if (!box || box.isEmpty()) this.axisButtons.hide();
    else this.axisButtons.place(mode as 'mirror' | 'align', box);
  }

  // ---- arrows and rings ---------------------------------------------------

  private attachGizmo(): void {
    const starts = this.starts();
    if (activeTool() !== 'translate' || !starts.length) {
      this.gizmo.detach();
      return;
    }
    this.pivot.position.copy(this.turning(starts).centre);
    this.gizmo.setColors(...AXIS_COLOURS, themeColour(SELECTION_TOKEN));
    this.gizmo.attach(this.pivot);
  }

  /** The point that bodies turn about, and how they stand. Several have no angle in common, so they start from 0. */
  private turning(starts: Start[]): { centre: THREE.Vector3; turn: THREE.Quaternion } {
    const centre = new THREE.Box3().setFromPoints(starts.map((s) => s.position)).getCenter(new THREE.Vector3());
    return { centre, turn: starts.length === 1 ? starts[0].quaternion : new THREE.Quaternion() };
  }

  private showRings(): void {
    const starts = activeTool() === 'rotate' ? this.starts() : [];
    this.rings.show(starts.length ? this.turning(starts) : undefined);
  }

  /** Move arrows float above the selection, so the body stays free for direct dragging. */
  private liftGizmo(): void {
    if (activeTool() !== 'translate' || !this.gizmo.object || this.gizmo.dragging) return;
    const starts = this.starts();
    if (!starts.length) return;
    const lift = GIZMO_LIFT_PX * this.projection.perPixel(this.pivot.position);
    this.pivot.position.z = Math.max(...starts.map(topOf)) + lift;
  }

  private onGizmoStart = (): void => {
    this.orbit.enabled = false;
    this.gizmoStarts = this.starts();
    this.pivotStart.copy(this.pivot, false);
  };

  /** Where the bodies would be if the gizmo were released now. */
  private gizmoResult(): Map<string, Partial<Body>> {
    const { snap } = useEditor.getState();
    const toVec3 = (v: THREE.Vector3) => v.toArray().map(clean) as Vec3;
    const snapped = (v: number) => clean(snap ? Math.round(v / snap) * snap : v);
    const delta = this.pivot.position.clone().sub(this.pivotStart.position);
    delta.set(snapped(delta.x), snapped(delta.y), snapped(delta.z));
    return new Map(
      this.gizmoStarts.map((s) => [s.id, { position: toVec3(s.position.clone().add(delta)) }]),
    );
  }

  private onGizmoChange = (): void => {
    if (!this.gizmo.dragging) return;
    this.preview(this.gizmoResult());
  };

  /** Shows bodies somewhere else without changing the design yet. */
  private preview(places: Map<string, Partial<Body>>): void {
    for (const [id, { position, rotation }] of places) {
      const mesh = this.bodies.get(id)?.mesh;
      if (position) mesh?.position.set(...position);
      if (rotation) mesh?.quaternion.copy(toQuaternion(rotation));
    }
  }

  private onGizmoEnd = (): void => {
    this.orbit.enabled = true;
    const result = this.gizmoResult();
    const changed = this.gizmoStarts.some(({ id, body }) =>
      Object.entries(result.get(id) ?? {}).some(
        ([key, value]) => String(value) !== String(body[key as keyof Body]),
      ),
    );
    this.gizmoStarts = [];
    if (changed) placeBodies(result);
    // mouseUp fires while `dragging` is still true.
    queueMicrotask(() => this.sync());
  };

  // ---- pointer ------------------------------------------------------------

  private aim(event: { clientX: number; clientY: number }): THREE.Raycaster {
    const rect = this.canvas.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.projection.camera,
    );
    return this.raycaster;
  }

  /** The surface under the pointer: a body's face, else the workplane. */
  private surface(): { point: THREE.Vector3; normal: THREE.Vector3; onBody: boolean } | null {
    const hit = this.bodies.hit(this.raycaster);
    if (hit?.face) {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      return { point: hit.point, normal, onBody: true };
    }
    const { origin, normal } = useEditor.getState().workplane;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      new THREE.Vector3(...normal),
      new THREE.Vector3(...origin),
    );
    const point = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    return point ? { point, normal: plane.normal, onBody: false } : null;
  }

  private snapOnPlane(point: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
    const { snap } = useEditor.getState();
    if (!snap) return point;
    const frame = new THREE.Quaternion().setFromUnitVectors(UP, normal);
    const local = point.clone().applyQuaternion(frame.clone().invert());
    local.x = Math.round(local.x / snap) * snap;
    local.y = Math.round(local.y / snap) * snap;
    return local.applyQuaternion(frame);
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.values.commit();
    if (event.button !== 0 || this.gizmo.axis) return;
    const { mode, selection, pickedFaces, toggle, select, workplane } = useEditor.getState();
    if (mode === 'sketch') {
      const isHeld = this.sketches.press(this.aim(event).ray);
      this.orbit.enabled = !isHeld;
      const at = { x: event.clientX, y: event.clientY };
      this.gesture = isHeld ? { kind: 'draw', ...at, moved: false } : { kind: 'click', ...at };
      return;
    }
    if (this.rings.grab(this.aim(event).ray)) {
      this.orbit.enabled = false;
      const starts = this.starts();
      this.gesture = {
        kind: 'turn', x: event.clientX, y: event.clientY, moved: false,
        starts, centre: this.turning(starts).centre, turn: new THREE.Quaternion(),
      };
      return;
    }
    const hit = this.bodies.hit(this.aim(event));
    if (!hit && addsToSelection(event) && SELECTS_AREA.includes(mode)) {
      this.orbit.enabled = false;
      this.gesture = { kind: 'area', x: event.clientX, y: event.clientY, from: this.pointIn(event) };
      return;
    }
    if (mode === 'workplane' || mode === 'ruler' || mode === 'edges' || PICKS_FACES.includes(mode) || !hit) {
      this.gesture = { kind: 'click', x: event.clientX, y: event.clientY };
      return;
    }

    this.orbit.enabled = false;
    const id = hit.object.userData.id as string;
    const face = isSelectingFaces() ? this.faceAt(this.raycaster) : undefined;
    if (addsToSelection(event)) {
      const isOnSamePart = pickedFaces.length > 0 && selection[0] === id;
      if (face && isOnSamePart) pickFace(face.area.ref);
      else toggle(id);
      if (isOnSamePart && !useEditor.getState().pickedFaces.length) select([]);
      return;
    }
    if (!selection.includes(id)) this.selectFace(id);
    this.gesture = {
      kind: 'move',
      id,
      x: event.clientX,
      y: event.clientY,
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(
        new THREE.Vector3(...workplane.normal),
        hit.point,
      ),
      from: hit.point.clone(),
      starts: this.starts(),
      moved: false,
    };
  };

  /** Selects a part by the face under the pointer, or all of it where there are no faces to pick. */
  private selectFace(id: string): void {
    useEditor.getState().select([id]);
    const face = isSelectingFaces() ? this.faceAt(this.raycaster) : undefined;
    if (face) pickFace(face.area.ref);
  }

  private onDoubleClick = (event: MouseEvent): void => {
    const hit = isSelectingFaces() && !event.ctrlKey && this.bodies.hit(this.raycaster);
    if (hit) useEditor.getState().select([hit.object.userData.id as string]);
  };

  /** Where the pointer is in the view, kept inside it. */
  private pointIn(event: PointerEvent): Point {
    const pointer = UI.pointOf(event);
    const view = UI.rectOf(this.host);
    return {
      x: THREE.MathUtils.clamp(pointer.x - view.left, 0, this.host.clientWidth),
      y: THREE.MathUtils.clamp(pointer.y - view.top, 0, this.host.clientHeight),
    };
  }

  private drawArea(event: PointerEvent, gesture: Extract<Gesture, { kind: 'area' }>): void {
    if (!gesture.element) {
      gesture.element = document.createElement('div');
      gesture.element.className = 'ui-marquee';
      this.host.appendChild(gesture.element);
    }
    const { left, top, right, bottom } = areaBetween(gesture.from, this.pointIn(event));
    Object.assign(gesture.element.style, {
      left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px`,
    });
  }

  private dragDelta(
    event: PointerEvent,
    { plane, from }: Extract<Gesture, { kind: 'move' }>,
  ): THREE.Vector3 | null {
    const to = this.aim(event).ray.intersectPlane(plane, new THREE.Vector3());
    return to && this.snapOnPlane(to.sub(from), plane.normal);
  }

  private onPointerMove = (event: PointerEvent): void => {
    const { gesture } = this;
    if (!gesture && event.target === this.canvas && useEditor.getState().mode === 'sketch') {
      const raycaster = this.aim(event);
      const cursor = this.sketches.move(raycaster.ray);
      const isOver = isTakingEdges() && this.edgeAt(raycaster) && this.edges.hover(raycaster, this.bodies.hit(raycaster)?.distance);
      this.canvas.style.cursor = isOver ? 'pointer' : cursor;
    }
    if (gesture?.kind === 'draw') {
      gesture.moved ||= Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= DRAG_THRESHOLD_PX;
      if (gesture.moved) this.sketches.drag(this.aim(event).ray);
      return;
    }
    if (!gesture && event.target === this.canvas && PICKS_FACES.includes(useEditor.getState().mode)) {
      const face = this.faceAt(this.aim(event));
      const isUsable = face && (useEditor.getState().mode !== 'plane' || face.area.flat);
      this.hoverFace(isUsable ? face : undefined);
      this.canvas.style.cursor = isUsable ? 'pointer' : '';
    } else if (!gesture && isSelectingFaces()) {
      this.hoverFace(event.target === this.canvas && !this.gizmo.axis ? this.faceAt(this.aim(event)) : undefined);
    }
    if (!gesture && event.target === this.canvas && useEditor.getState().mode === 'edges') {
      const raycaster = this.aim(event);
      const isOver = this.edges.hover(raycaster, this.bodies.hit(raycaster)?.distance);
      this.canvas.style.cursor = isOver ? 'pointer' : '';
    }
    if (!gesture && event.target === this.canvas && ['select', 'plane'].includes(useEditor.getState().mode)) this.hoverPlane(event);
    if (gesture?.kind === 'turn') {
      // A click that wobbles must not snap the angle to a step.
      gesture.moved ||= Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= DRAG_THRESHOLD_PX;
      if (!gesture.moved) return;
      gesture.turn = this.rings.drag(this.aim(event).ray, useEditor.getState().angleSnap);
      this.preview(turnedAbout(gesture.starts, gesture.centre, gesture.turn));
      return;
    }
    if (gesture?.kind === 'area') {
      const travelled = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
      if (gesture.element || travelled >= DRAG_THRESHOLD_PX) this.drawArea(event, gesture);
      return;
    }
    if (gesture?.kind !== 'move') return;
    const travelled = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (!gesture.moved && travelled < DRAG_THRESHOLD_PX) return;
    // It is the whole part that moves.
    if (!gesture.moved && useEditor.getState().pickedFaces.length) useEditor.getState().set({ pickedFaces: [] });
    gesture.moved = true;
    this.hoverFace();
    const delta = this.dragDelta(event, gesture);
    if (!delta) return;
    for (const { id, position } of gesture.starts) {
      this.bodies.get(id)?.mesh.position.copy(position).add(delta);
    }
    this.gizmo.detach();
  };

  /** Lets go of what the pointer holds. */
  private endGesture(): void {
    if (this.gesture?.kind === 'area') this.gesture.element?.remove();
    this.rings.release();
    this.gesture = undefined;
    this.orbit.enabled = true;
  }

  private cancelGesture = (): void => {
    this.endGesture();
    this.sync();
  };

  private onPointerUp = (event: PointerEvent): void => {
    const { gesture } = this;
    this.endGesture();
    if (!gesture || event.button !== 0) return;

    if (gesture.kind === 'turn') {
      if (gesture.turn.angleTo(new THREE.Quaternion())) placeBodies(turnedAbout(gesture.starts, gesture.centre, gesture.turn));
      this.sync();
      return;
    }
    if (gesture.kind === 'area' && gesture.element) {
      const { selection, select } = useEditor.getState();
      const touched = this.bodies.within(areaBetween(gesture.from, this.pointIn(event)), this.projection);
      if (touched.some((id) => !selection.includes(id))) select([...new Set([...selection, ...touched])]);
      return;
    }

    if (gesture.kind === 'move') {
      if (!gesture.moved && isSelectingFaces()) {
        this.aim(event);
        this.selectFace(gesture.id);
      }
      const delta = gesture.moved ? this.dragDelta(event, gesture) : null;
      if (!delta?.lengthSq()) {
        this.sync();
        return;
      }
      const moved = ({ position }: Start) => position.clone().add(delta).toArray().map(clean) as Vec3;
      placeBodies(new Map(gesture.starts.map((s) => [s.id, { position: moved(s) }])));
      return;
    }
    if (gesture.kind === 'draw') {
      const { ray } = this.aim(event);
      if (gesture.moved) this.sketches.release(ray);
      else this.sketches.click(ray);
      return;
    }
    // A press that turned into an orbit is not a click.
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < DRAG_THRESHOLD_PX) {
      this.click(event);
    }
  };

  private click(event: PointerEvent): void {
    const editor = useEditor.getState();
    const raycaster = this.aim(event);
    switch (editor.mode) {
      case 'sketch': {
        const found = isTakingEdges() && this.edgeAt(raycaster);
        if (found) void takeEdge(found.body, found.edge);
        else this.sketches.click(raycaster.ray);
        return;
      }
      case 'workplane': {
        const surface = this.surface();
        const face = this.faceAt(raycaster);
        const plane = face && this.planeOf(face);
        const workplane = plane ?? (surface?.onBody
          ? {
              origin: surface.point.toArray().map(clean) as Vec3,
              normal: surface.normal.toArray().map(clean) as Vec3,
            }
          : GROUND);
        editor.set({ workplane, mode: 'select' });
        return;
      }
      case 'ruler': {
        const point = this.rulerTarget(event);
        if (point) this.ruler.add(point);
        return;
      }
      case 'plane': {
        const face = this.faceAt(raycaster);
        const plane = face && this.planeOf(face);
        const chosen = PLANES.find((p) => p.name === this.planeAt(raycaster));
        if (!face) void sketchOn(chosen?.plane ?? GROUND);
        else if (plane) void sketchOn(plane);
        else editor.notify('A sketch needs a flat face.');
        return;
      }
      case 'shell':
      case 'draft': {
        const face = this.faceAt(raycaster);
        if (face && editor.selection[0] === face.view.id && editor.selection.length === 1) pickFace(face.area.ref);
        else if (face) {
          editor.select([face.view.id]);
          pickFace(face.area.ref);
        }
        return;
      }
      case 'edges': {
        const hit = this.bodies.hit(raycaster);
        const edge = this.edges.pick(raycaster, hit?.distance);
        if (edge) pickEdge(edge);
        else if (hit) editor.select([hit.object.userData.id as string]);
        return;
      }
      default: {
        const chosen = PLANES.find((p) => p.name === this.planeAt(raycaster));
        if (chosen) choosePlane(chosen.plane);
        else if (!addsToSelection(event)) deselect();
      }
    }
  }

  private onDrop = (event: DragEvent): void => {
    if (event.dataTransfer?.types.includes(SKETCH_DRAG_TYPE)) {
      event.preventDefault();
      const face = this.faceAt(this.aim(event));
      void startShapeSketch(face && this.planeOf(face));
      return;
    }
    const kind = event.dataTransfer?.getData(SHAPE_DRAG_TYPE) as PrimitiveKind | undefined;
    if (!kind) return;
    event.preventDefault();
    this.aim(event);
    const surface = this.surface();
    if (!surface) return;
    const { point, normal, onBody } = surface;
    void addShape(kind, { point: onBody ? point : this.snapOnPlane(point, normal), normal });
  };

  /** Where the ruler measures from: a corner of the face under the pointer if one is close. */
  private rulerTarget(event: PointerEvent): THREE.Vector3 | null {
    const hit = this.bodies.hit(this.raycaster);
    if (!hit?.face) {
      const surface = this.surface();
      return surface && this.snapOnPlane(surface.point, surface.normal);
    }
    const pointer = UI.pointOf(event);
    const canvas = UI.rectOf(this.canvas);
    const positions = hit.object.geometry.getAttribute('position');
    const corners = [hit.face.a, hit.face.b, hit.face.c].map((index) => {
      const point = new THREE.Vector3()
        .fromBufferAttribute(positions, index)
        .applyMatrix4(hit.object.matrixWorld);
      const { x, y } = this.projection.toScreen(point);
      const distance = Math.hypot(x + canvas.left - pointer.x, y + canvas.top - pointer.y);
      return { point, distance };
    });
    const nearest = corners.reduce((a, b) => (b.distance < a.distance ? b : a));
    return nearest.distance < VERTEX_REACH_PX ? nearest.point : hit.point;
  }
}
