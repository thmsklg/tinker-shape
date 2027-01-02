import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { addDimension, keep, setDimension, tryOut } from '../app/sketching';
import { between, drawn, placesOf, planeMatrix, pointsOf, traced } from '../document/sketch';
import type { SketchFeature, Vec2 } from '../document/types';
import { ruleFormula } from '../document/variables';
import { constrained, dimensionPlace, dimensionText, isDimension, ruleName, shownValue } from '../sketch/rules';
import { draw, findAt, type Spot } from '../sketch/draw';
import { cornerRadius, extended, isCorner, offset, offsetTo, rounded, trimmed } from '../sketch/edit';
import type { Drag } from '../sketch/solver';
import { useEditor } from '../state/editorStore';
import { isEditTool, useSketch, type EditTool } from '../state/sketchStore';
import { SELECTION_TOKEN } from '../state/lookStore';
import { themeColour } from './colours';
import { Projection } from './Projection';
import type { ValueEditor } from './ValueEditor';

const LINE_PX = 2;
const MARKED_PX = 3.5;
const POINT_PX = 7;
/** How close the pointer has to be to something to mean it. */
const REACH_PX = 10;
/** Dashes of construction lines (mm). */
const DASH = 2;
/** How far a dimension is written from what it measures. */
const LABEL_PX = 16;
/** Drawn over the parts, so that none hides the sketch. */
const ON_TOP = 10;

interface Held {
  /** What is dragged to `to`, both in the sketch's coordinates. */
  drags(to: Vec2): Drag[];
  point?: string;
}

/** Shows sketches in the scene, and turns the pointer into lines, circles and dimensions in the open one. */
export class SketchPad {
  readonly object = new THREE.Group();
  private open?: SketchFeature;
  private others: SketchFeature[] = [];
  /** The open sketch as it would be if the button were pressed or released now. */
  private ghost?: SketchFeature;
  private hovered?: Spot;
  private held?: Held;
  private labels = new Map<string, HTMLButtonElement>();

  constructor(
    private projection: Projection,
    private values: ValueEditor,
  ) {}

  update(open: SketchFeature | undefined, others: SketchFeature[]): void {
    if (open !== this.open) {
      this.ghost = undefined;
      const known = new Set(open && pointsOf(open).map((p) => p.id));
      const { clicks, set } = useSketch.getState();
      // Undo can take away the point that the next line was to start from.
      if (clicks.some((c) => c.point && !known.has(c.point))) {
        this.open = open;
        set({ clicks: [] });
      }
    }
    this.open = open;
    this.others = others;
    this.paint();
  }

  // ---- pointer ------------------------------------------------------------

  private local(ray: THREE.Ray): Vec2 | undefined {
    if (!this.open) return undefined;
    const matrix = planeMatrix(this.open.plane);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(matrix);
    const origin = new THREE.Vector3().setFromMatrixPosition(matrix);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin);
    const hit = ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return undefined;
    const { x, y } = hit.applyMatrix4(matrix.invert());
    return [x, y];
  }

  /** The reach of the pointer at a place, in mm. */
  private reach([x, y]: Vec2): number {
    const place = new THREE.Vector3(x, y, 0).applyMatrix4(planeMatrix(this.open!.plane));
    return REACH_PX * this.projection.perPixel(place);
  }

  /** What is meant by the pointer being here: something there, else the nearest place on the grid. */
  private spot(at: Vec2): Spot {
    const { tool, clicks } = useSketch.getState();
    const { snap } = useEditor.getState();
    const reach = this.reach(at);
    // The third click of an arc only says how far it bows.
    const found = tool === 'arc' && clicks.length === 2 ? undefined : findAt(this.open!, at, reach);
    if (found) return found;
    const round = (v: number) => (snap ? Math.round(v / snap) * snap : v);
    const start = clicks.at(-1)?.at;
    if (tool === 'circle' && start) {
      const length = between(start, at) || 1;
      const factor = round(length) / length;
      return { at: start.map((v, i) => v + (at[i] - v) * factor) as Vec2 };
    }
    // Nearly level or upright is meant to be exactly that.
    const align = (v: number, i: number) =>
      tool === 'line' && start && Math.abs(v - start[i]) < reach / 2 ? start[i] : round(v);
    return { at: at.map(align) as Vec2 };
  }

  /** Follows the pointer. Returns what the cursor should look like. */
  move(ray: THREE.Ray): string {
    const at = this.local(ray);
    if (!at || !this.open) return '';
    const { tool, clicks } = useSketch.getState();
    if (tool === 'edge') {
      this.hovered = this.ghost = undefined;
    } else if (tool === 'pick' || tool === 'dimension') {
      this.hovered = findAt(this.open, at, this.reach(at));
    } else if (isEditTool(tool)) {
      this.hovered = this.target(tool, at);
      this.ghost = this.hovered && this.edited(tool, this.hovered, at)?.sketch;
    } else {
      this.hovered = this.spot(at);
      this.ghost = clicks.length ? draw(tool, this.open, [...clicks, this.hovered]).sketch : undefined;
    }
    this.paint();
    if (tool === 'pick') return this.hovered ? 'pointer' : '';
    return 'crosshair';
  }

  /** What a tool that changes curves would change here. */
  private target(tool: EditTool, at: Vec2): Spot | undefined {
    const { clicks } = useSketch.getState();
    if (tool === 'offset' && clicks.length) return clicks[0];
    const open = this.open!;
    const found = findAt(open, at, this.reach(at), tool === 'round' ? 'point' : 'curve');
    return tool === 'round' && found && !isCorner(open, found.point!) ? undefined : found;
  }

  /** The sketch after such a tool, and the dimension it has added. Undefined where it is not possible. */
  private edited(tool: EditTool, { point, curve }: Spot, at: Vec2, onProblem?: (message: string) => void) {
    const open = this.open!;
    try {
      if (tool === 'trim') return { sketch: trimmed(open, curve!, at) };
      if (tool === 'extend') return { sketch: extended(open, curve!, at) };
      if (tool === 'round') {
        const { sketch, radius } = rounded(open, point!, cornerRadius(open, point!));
        return { sketch, dimension: radius };
      }
      if (!useSketch.getState().clicks.length) return undefined;
      const { snap } = useEditor.getState();
      const gap = offsetTo(open, curve!, at);
      const distance = snap ? Math.round(gap / snap) * snap : gap;
      if (!distance) return undefined;
      const copied = offset(open, curve!, distance);
      return { sketch: copied.sketch, dimension: copied.distance };
    } catch (error) {
      onProblem?.((error as Error).message);
      return undefined;
    }
  }

  private async edit(tool: EditTool, at: Vec2): Promise<void> {
    const { clicks, set } = useSketch.getState();
    const { notify } = useEditor.getState();
    const target = this.target(tool, at);
    if (!target) return notify(tool === 'round' ? 'Click a corner where two lines meet.' : 'Click a line, circle or arc.');
    notify('');
    if (tool === 'offset' && !clicks.length) return set({ clicks: [target] });
    const result = this.edited(tool, target, at, notify);
    if (!result) return;
    set({ clicks: [] });
    this.hovered = undefined;
    const { dimension } = result;
    if ((await keep(result.sketch)) && dimension) requestAnimationFrame(() => this.type(dimension));
  }

  /** Takes hold of what is under the pointer, if that can be dragged. */
  press(ray: THREE.Ray): boolean {
    const start = this.local(ray);
    this.held = undefined;
    if (!start || !this.open || useSketch.getState().tool !== 'pick') return false;
    const found = findAt(this.open, start, this.reach(start));
    const places = placesOf(this.open);
    if (found?.point) {
      const { point } = found;
      this.held = { point, drags: (to) => [{ point, to }] };
    } else if (found) {
      const curve = this.open.curves.find((c) => c.id === found.curve)!;
      if (curve.kind === 'circle') {
        const center = places.get(curve.center)!;
        this.held = { drags: (to) => [{ circle: curve.id, radius: between(center, to) }] };
      } else {
        const ends = [curve.from, curve.to];
        this.held = {
          drags: (to) => ends.map((point) => ({
            point, to: places.get(point)!.map((v, i) => v + to[i] - start[i]) as Vec2,
          })),
        };
      }
    }
    return !!this.held;
  }

  drag(ray: THREE.Ray): void {
    const at = this.local(ray);
    if (!at || !this.open || !this.held) return;
    const { snap } = useEditor.getState();
    const to = (snap ? at.map((v) => Math.round(v / snap) * snap) : at) as Vec2;
    this.ghost = tryOut(this.open, this.held.drags(to))?.sketch ?? this.ghost;
    this.paint();
  }

  /** Lets go. A point dropped on another becomes one with it. */
  release(ray: THREE.Ray): void {
    const { open, ghost, held } = this;
    const at = this.local(ray);
    this.held = undefined;
    if (!open || !ghost || !at) return;
    const rest = { ...open, points: open.points.filter((p) => p.id !== held?.point), curves: [] };
    const target = held?.point && findAt(rest, at, this.reach(at))?.point;
    const merged = target ? constrained(ghost, 'coincident', [target, held.point!]) : ghost;
    void keep(merged).then(async (isKept) => {
      if (!isKept && merged !== ghost) await keep(ghost);
      this.ghost = undefined;
      this.paint();
    });
  }

  click(ray: THREE.Ray): void {
    const at = this.local(ray);
    if (!at || !this.open) return;
    const { tool, clicks, picked, set } = useSketch.getState();
    if (tool === 'edge') return;
    if (tool === 'pick' || tool === 'dimension') {
      const found = findAt(this.open, at, this.reach(at));
      const id = found?.point ?? found?.curve;
      const isOn = id !== undefined && picked.includes(id);
      if (id) set({ picked: isOn ? picked.filter((p) => p !== id) : [...picked, id] });
      else if (tool === 'pick') set({ picked: [] });
      // One thing is measured by a click beside it, two as soon as both are picked.
      if (tool === 'dimension' && (useSketch.getState().picked.length === 2 || (!id && picked.length))) {
        void this.measure();
      }
      return;
    }
    if (isEditTool(tool)) return void this.edit(tool, at);
    const { sketch, hints, done, next } = draw(tool, this.open, [...clicks, this.spot(at)]);
    // Two clicks on the same spot draw nothing.
    if (!done && clicks.length && next.length > 1 && !between(next[0].at, next[1].at)) return;
    set({ clicks: next });
    if (done) void keep(sketch, { hints });
  }

  /** Puts a dimension on what is picked and asks for its value straight away. */
  async measure(): Promise<void> {
    const id = await addDimension();
    if (id) requestAnimationFrame(() => this.type(id));
  }

  /** Opens a field for the value of a dimension. */
  private type(id: string): void {
    const rule = this.open?.rules.find((r) => r.id === id);
    const place = rule && isDimension(rule) && this.labelPlace(id);
    if (!place) return;
    const text = ruleFormula(this.open!, id) ?? String(Math.round(shownValue(rule) * 100) / 100);
    this.values.ask(place, ruleName(rule), text, (typed) => void setDimension(id, typed));
  }

  // ---- drawing ------------------------------------------------------------

  private paint(): void {
    this.clear();
    if (this.open) this.add(this.ghost ?? this.open, true);
    for (const sketch of this.others) this.add(sketch, false);
    this.syncLabels();
  }

  private add(sketch: SketchFeature, isOpen: boolean): void {
    const group = new THREE.Group();
    group.applyMatrix4(planeMatrix(sketch.plane));
    const colours = { marked: themeColour(SELECTION_TOKEN), plain: themeColour('--text') };
    const { picked } = useSketch.getState();
    const isMarked = (id: string) =>
      isOpen && (picked.includes(id) || id === this.hovered?.point || id === this.hovered?.curve);
    const places = placesOf(sketch);

    for (const curve of sketch.curves) {
      const line = traced(drawn(curve, places));
      const ends = line.slice(1).flatMap((p, i) => [...line[i], 0, ...p, 0]);
      const marked = isMarked(curve.id);
      const material = new LineMaterial({
        color: marked ? colours.marked : colours.plain,
        linewidth: marked ? MARKED_PX : LINE_PX,
        dashed: !!curve.construction,
        dashSize: DASH,
        gapSize: DASH,
        depthTest: !isOpen,
        transparent: true,
      });
      const object = new LineSegments2(new LineSegmentsGeometry().setPositions(ends), material);
      object.computeLineDistances();
      object.renderOrder = ON_TOP;
      group.add(object);
    }
    if (isOpen) {
      for (const marked of [false, true]) {
        const points = pointsOf(sketch).filter((p) => isMarked(p.id) === marked);
        const geometry = new THREE.BufferGeometry().setFromPoints(
          points.map(({ at: [x, y] }) => new THREE.Vector3(x, y, 0)),
        );
        const material = new THREE.PointsMaterial({
          color: marked ? colours.marked : colours.plain,
          size: POINT_PX * window.devicePixelRatio,
          sizeAttenuation: false,
          depthTest: false,
          transparent: true,
        });
        const object = new THREE.Points(geometry, material);
        object.renderOrder = ON_TOP + 1;
        group.add(object);
      }
    }
    this.object.add(group);
  }

  private syncLabels(): void {
    const sketch = this.ghost ?? this.open;
    const dimensions = (this.open && sketch ? sketch.rules : []).filter(isDimension);
    const wanted = new Set(dimensions.map((d) => d.id));
    for (const [id, label] of this.labels) {
      if (wanted.has(id)) continue;
      label.remove();
      this.labels.delete(id);
    }
    for (const rule of dimensions) {
      let label = this.labels.get(rule.id);
      if (!label) {
        label = document.createElement('button');
        label.className = 'ts-dimension';
        label.addEventListener('click', () => this.type(rule.id));
        this.projection.host.appendChild(label);
        this.labels.set(rule.id, label);
      }
      label.textContent = dimensionText(rule);
      label.setAttribute('aria-label', `${ruleName(rule)} ${dimensionText(rule)}`);
      label.title = 'Click to change';
      // One that is only a preview must not be in the way of the click that would make it real.
      label.inert = !this.open!.rules.some((r) => r.id === rule.id);
    }
  }

  private labelPlace(id: string): { x: number; y: number } | undefined {
    const sketch = this.ghost ?? this.open;
    const rule = sketch?.rules.find((r) => r.id === id);
    const at = sketch && rule && isDimension(rule) ? dimensionPlace(sketch, rule) : undefined;
    if (!sketch || !at) return undefined;
    const matrix = planeMatrix(sketch.plane);
    const onScreen = ([x, y]: Vec2) =>
      this.projection.toScreen(new THREE.Vector3(x, y, 0).applyMatrix4(matrix));
    const place = onScreen(at);
    // Away from the middle of the drawing, where there is room.
    const all = sketch.points.map((p) => p.at);
    const middle = onScreen([0, 1].map((i) => all.reduce((sum, p) => sum + p[i], 0) / all.length) as Vec2);
    const length = Math.hypot(place.x - middle.x, place.y - middle.y);
    if (length < 1) return { x: place.x, y: place.y - LABEL_PX };
    const factor = LABEL_PX / length;
    return { x: place.x + (place.x - middle.x) * factor, y: place.y + (place.y - middle.y) * factor };
  }

  /** Puts the dimensions where they belong in this frame. */
  place(): void {
    for (const [id, label] of this.labels) {
      const place = this.labelPlace(id);
      label.hidden = !place;
      if (place) Projection.place(label, place);
    }
  }

  private clear(): void {
    this.object.traverse((part) => {
      if (!(part instanceof THREE.Mesh || part instanceof THREE.Points)) return;
      part.geometry.dispose();
      part.material.dispose();
    });
    this.object.clear();
  }

  dispose(): void {
    this.clear();
    this.labels.forEach((label) => label.remove());
  }
}
