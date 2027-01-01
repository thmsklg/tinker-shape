/** A place on the screen, in pixels. */
export interface Point {
  x: number;
  y: number;
}

/** A rectangle drawn on the screen. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The rectangle between two corners, whichever way it was drawn. */
export const areaBetween = (a: Point, b: Point): Area => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
});

/** Whether a triangle and a rectangle share any point: they do unless a line along one of their sides parts them. */
export function touches({ left, top, right, bottom }: Area, triangle: [Point, Point, Point]): boolean {
  const xs = triangle.map((p) => p.x);
  const ys = triangle.map((p) => p.y);
  if (Math.max(...xs) < left || Math.min(...xs) > right) return false;
  if (Math.max(...ys) < top || Math.min(...ys) > bottom) return false;
  const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  return triangle.every((from, i) => {
    const to = triangle[(i + 1) % 3];
    const side = (p: Point) => (to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x);
    const inside = side(triangle[(i + 2) % 3]);
    // Seen from its edge, a triangle is only a line: then the corners must not all be on one side of it.
    if (!inside) return corners.some((c) => side(c) >= 0) && corners.some((c) => side(c) <= 0);
    return corners.some((corner) => side(corner) * inside >= 0);
  });
}
