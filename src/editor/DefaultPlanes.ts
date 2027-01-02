import * as THREE from 'three';
import { planeTurn } from '../document/sketch';
import { PLANES } from '../state/editorStore';
import { SELECTION_TOKEN } from '../state/lookStore';
import { themeColour } from './colours';
import type { Projection } from './Projection';

/** From the middle of a plane to its edge: at least this much, and always past the parts (mm). */
const SMALLEST_HALF = 50;
const MARGIN = 1.15;
const SIZE_STEP = 10;

const FILL = { plain: 0.04, marked: 0.14 };
const OUTLINE = { plain: 0.45, marked: 1 };
/** Height of a name, as a part of the plane's half size, and its distance from the corner. */
const NAME_HEIGHT = 0.16;
const NAME_GAP = 0.04;
const FONT_PX = 64;
const LINE_HEIGHT = 1.25;
/** Kept under the plane, so it does not flicker where a part stands on it (mm). */
const DEPTH = 0.03;

/** The origin is as large on screen from everywhere. Its picture has this many pixels. */
const ORIGIN_SIZE = 0.022;
const ORIGIN_PX = 64;

const pen = () => document.createElement('canvas').getContext('2d')!;

const textureOf = ({ canvas }: CanvasRenderingContext2D) => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

interface Side {
  group: THREE.Group;
  name: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** From the middle of the plane to the middle of its name. */
  nameAt: number;
}

export interface PlanesLook {
  /** Names of those on show. */
  shown: string[];
  /** Names of those in use or pointed at. */
  marked: string[];
  isOriginShown: boolean;
  isOriginMarked: boolean;
  /** Around the parts that are shown. */
  around: THREE.Box3;
}

/** The planes every design has, outlined with their name in the corner, and the origin. */
export class DefaultPlanes {
  readonly object = new THREE.Group();
  private sides = new Map<string, Side>();
  private originSprite?: THREE.Sprite;
  private half = SMALLEST_HALF;
  private drawn = '';

  update({ shown, marked, isOriginShown, isOriginMarked, around }: PlanesLook): void {
    const reach = around.isEmpty() ? 0 : Math.max(...[...around.min.toArray(), ...around.max.toArray()].map(Math.abs));
    const half = Math.max(SMALLEST_HALF, Math.ceil((reach * MARGIN) / SIZE_STEP) * SIZE_STEP);
    const colours = { plain: themeColour('--text'), marked: themeColour(SELECTION_TOKEN) };
    const wanted = JSON.stringify([shown, marked, isOriginShown, isOriginMarked, half, colours]);
    if (wanted === this.drawn) return;
    this.drawn = wanted;
    this.half = half;
    this.clear();
    for (const { name, plane } of PLANES) {
      if (!shown.includes(name)) continue;
      const look = marked.includes(name) ? 'marked' : 'plain';
      const side = this.side(name, colours[look], FILL[look], OUTLINE[look]);
      side.group.quaternion.copy(planeTurn(plane));
      this.sides.set(name, side);
      this.object.add(side.group);
    }
    if (isOriginShown) this.object.add(this.origin(isOriginMarked ? colours.marked : colours.plain));
  }

  private side(text: string, color: THREE.Color, fill: number, outline: number): Side {
    const group = new THREE.Group();
    const { half } = this;
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(2 * half, 2 * half),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fill, side: THREE.DoubleSide, depthWrite: false }),
    );
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => new THREE.Vector3(x, y, 0));
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(corners),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: outline }),
    );

    const draw = pen();
    const font = `600 ${FONT_PX}px ${getComputedStyle(document.body).fontFamily}`;
    draw.font = font;
    draw.canvas.width = Math.ceil(draw.measureText(text).width);
    draw.canvas.height = FONT_PX * LINE_HEIGHT;
    // Changing the size of a canvas resets its pen.
    draw.font = font;
    draw.textBaseline = 'middle';
    draw.fillStyle = `#${color.getHexString()}`;
    draw.fillText(text, 0, draw.canvas.height / 2);
    const height = half * NAME_HEIGHT;
    const width = (height * draw.canvas.width) / draw.canvas.height;
    const name = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: textureOf(draw), transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    );
    const gap = half * NAME_GAP;
    name.position.y = half - gap - height / 2;
    for (const part of [sheet, border, name]) {
      part.position.z = -DEPTH;
      group.add(part);
    }
    return { group, name, nameAt: half - gap - width / 2 };
  }

  private origin(color: THREE.Color): THREE.Sprite {
    const draw = pen();
    const middle = ORIGIN_PX / 2;
    draw.canvas.width = draw.canvas.height = ORIGIN_PX;
    draw.strokeStyle = draw.fillStyle = `#${color.getHexString()}`;
    draw.lineWidth = ORIGIN_PX / 10;
    draw.beginPath();
    draw.arc(middle, middle, middle * 0.75, 0, 2 * Math.PI);
    draw.stroke();
    draw.beginPath();
    draw.arc(middle, middle, middle * 0.25, 0, 2 * Math.PI);
    draw.fill();
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: textureOf(draw), transparent: true, depthTest: false, sizeAttenuation: false }),
    );
    this.originSprite = sprite;
    return sprite;
  }

  /** Keeps the origin its size on screen, and every name readable and in the left corner, from both sides of its plane. */
  turnTo(projection: Projection): void {
    const { camera } = projection;
    this.originSprite?.scale.setScalar(projection.spriteScale(ORIGIN_SIZE));
    for (const { group, name, nameAt } of this.sides.values()) {
      const isBehind = camera.position.clone().applyQuaternion(group.quaternion.clone().invert()).z < 0;
      name.scale.x = isBehind ? -1 : 1;
      name.position.x = isBehind ? nameAt : -nameAt;
    }
  }

  /**
   * The nearest plane under the pointer. With `reach` (mm) only its edge and its name count, as its
   * middle is usually in front of something else.
   */
  pick({ ray }: THREE.Raycaster, reach?: number): string | undefined {
    const found = [...this.sides].flatMap(([id, { group, name }]) => {
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion);
      const point = ray.intersectPlane(new THREE.Plane(normal), new THREE.Vector3());
      if (!point) return [];
      const distance = point.distanceTo(ray.origin);
      const { x, y } = point.applyQuaternion(group.quaternion.clone().invert());
      const out = Math.max(Math.abs(x), Math.abs(y)) - this.half;
      const { width, height } = name.geometry.parameters;
      const isOnName = Math.abs(x - name.position.x) < width / 2 && Math.abs(y - name.position.y) < height / 2;
      const isHit = reach === undefined ? out < 0 : isOnName || Math.abs(out) < reach;
      return isHit ? [{ id, distance }] : [];
    });
    return found.sort((a, b) => a.distance - b.distance)[0]?.id;
  }

  private clear(): void {
    this.object.traverse((part) => {
      if (!(part instanceof THREE.Mesh || part instanceof THREE.LineLoop || part instanceof THREE.Sprite)) return;
      // All sprites share one geometry of three.js' own.
      if (!(part instanceof THREE.Sprite)) part.geometry.dispose();
      const material = part.material as THREE.MeshBasicMaterial;
      material.map?.dispose();
      material.dispose();
    });
    this.object.clear();
    this.originSprite = undefined;
    this.sides.clear();
  }

  dispose(): void {
    this.clear();
  }
}
