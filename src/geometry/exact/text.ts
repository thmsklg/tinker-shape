import type { Font } from 'opentype.js';

export type Point = [number, number];

/** Control points: 2 for a line, 3 or 4 for a Bezier curve. */
export type Segment = Point[];

/** A closed outline. */
export type Contour = Segment[];

/** An outline with the holes inside it. */
export interface Region {
  outer: Contour;
  holes: Contour[];
}

const FONT_SIZE = 100;
/** Points closer than this are the same (font units are about 0.05). */
const SAME = 1e-3;

const same = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) < SAME;

const paths = (font: Font, text: string) =>
  font.getPaths(text, 0, 0, FONT_SIZE).filter((path) => path.commands.length > 0);

/** The box around the lettering, with y pointing up as in the model (font paths are y-down). */
function bounds(font: Font, text: string) {
  const boxes = paths(font, text).map((path) => path.getBoundingBox());
  if (!boxes.length) return undefined;
  return {
    x: [Math.min(...boxes.map((b) => b.x1)), Math.max(...boxes.map((b) => b.x2))],
    y: [-Math.max(...boxes.map((b) => b.y2)), -Math.min(...boxes.map((b) => b.y1))],
  };
}

/** Width of `text` relative to its height, used to size new text. */
export function textAspect(font: Font, text: string): number {
  const box = bounds(font, text);
  return box ? (box.x[1] - box.x[0]) / (box.y[1] - box.y[0] || 1) : 1;
}

function contours(commands: ReturnType<typeof paths>[number]['commands']): Contour[] {
  const result: Contour[] = [];
  let contour: Contour = [];
  let first: Point = [0, 0];
  let last: Point = [0, 0];
  const add = (...points: Point[]) => {
    const end = points[points.length - 1];
    if (!same(last, end)) contour.push([last, ...points]);
    last = end;
  };
  const close = () => {
    if (contour.length) {
      add(first);
      // Ends exactly where it starts, however the numbers were rounded.
      contour[contour.length - 1][contour[contour.length - 1].length - 1] = contour[0][0];
      result.push(contour);
    }
    contour = [];
  };
  for (const c of commands) {
    if (c.type === 'M') {
      close();
      first = last = [c.x, c.y];
    } else if (c.type === 'L') add([c.x, c.y]);
    else if (c.type === 'Q') add([c.x1, c.y1], [c.x, c.y]);
    else if (c.type === 'C') add([c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]);
    else close();
  }
  close();
  return result;
}

function inside([x, y]: Point, contour: Contour): boolean {
  let result = false;
  for (const segment of contour) {
    const [x1, y1] = segment[0];
    const [x2, y2] = segment[segment.length - 1];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) result = !result;
  }
  return result;
}

/** Sorts one glyph's outlines into regions: an outline inside an odd number of others is a hole. */
function regions(glyph: Contour[]): Region[] {
  const around = (contour: Contour) =>
    glyph.filter((other) => other !== contour && inside(contour[0][0], other));
  const outers = glyph.filter((c) => around(c).length % 2 === 0);
  return outers.map((outer) => {
    const depth = around(outer).length;
    const holes = glyph.filter((c) => around(c).length === depth + 1 && around(c).includes(outer));
    return { outer, holes };
  });
}

/** The outlines of `text`, centred and stretched to exactly `width` by `height`. */
export function textRegions(font: Font, text: string, width: number, height: number): Region[] {
  const box = bounds(font, text);
  if (!box) return [];
  const place = (value: number, [min, max]: number[], size: number) =>
    ((value - (min + max) / 2) / (max - min || 1)) * size;
  const placed = (contour: Contour): Contour =>
    contour.map((segment) =>
      segment.map(([x, y]): Point => [place(x, box.x, width), place(-y, box.y, height)]),
    );
  return paths(font, text)
    .flatMap((path) => regions(contours(path.commands)))
    .map(({ outer, holes }) => ({ outer: placed(outer), holes: holes.map(placed) }));
}
