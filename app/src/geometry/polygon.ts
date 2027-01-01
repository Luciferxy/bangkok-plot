import { differenceD, EndType, FillRule, inflatePaths, intersectD, JoinType, simplifyPaths, type PathsD } from "clipper2-ts";

/** Metres. x is east, y is north. */
export type Point = [x: number, y: number];
export type Ring = Point[];
/** Outer rings run anticlockwise, holes clockwise. */
export type Region = Ring[];

/** Decimal places kept when cutting: a tenth of a millimetre. */
const PRECISION = 4;
/** Pieces smaller than this are rounding dust, not floor space. */
const DUST = 0.01;

export function signedArea(ring: Ring): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    twice += x1 * y2 - x2 * y1;
  }
  return twice / 2;
}

/** Area of a simple polygon, whichever way it is wound. */
export const polygonArea = (ring: Ring) => Math.abs(signedArea(ring));

export const regionArea = (region: Region) => region.reduce((sum, ring) => sum + signedArea(ring), 0);

export function distanceToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const inBox = (p: Point, a: Point, b: Point) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

export function segmentsTouch(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (d1 === 0 && inBox(a, c, d)) || (d2 === 0 && inBox(b, c, d)) || (d3 === 0 && inBox(c, a, b)) || (d4 === 0 && inBox(d, a, b));
}

/** How far along a→b the line first meets c→d, as a multiple of a→b. Infinity if it never does. */
export function hitAlong(a: Point, b: Point, c: Point, d: Point): number {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-12) return Infinity;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / denominator;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / denominator;
  return t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
}

const ARC_STEPS = 12;

/**
 * Everything within `distance` of the segment. The straight sides are exact. The round ends are drawn
 * just outside the true circle, so cutting with this shape never leaves a point that is too close.
 */
export function stripAround(a: Point, b: Point, distance: number): Ring {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const ring: Ring = [];
  const outer = distance / Math.cos(Math.PI / (2 * ARC_STEPS));
  for (const [centre, start] of [[b, angle - Math.PI / 2], [a, angle + Math.PI / 2]] as const) {
    const at = (theta: number, r: number) => ring.push([centre[0] + r * Math.cos(theta), centre[1] + r * Math.sin(theta)]);
    at(start, distance);
    for (let k = 0; k < ARC_STEPS; k++) at(start + ((k + 0.5) * Math.PI) / ARC_STEPS, outer);
    at(start + Math.PI, distance);
  }
  return ring;
}

const toPaths = (region: Region): PathsD => region.map((ring) => ring.map(([x, y]) => ({ x, y })));

const fromPaths = (paths: PathsD): Region => paths.map((path) => path.map(({ x, y }): Point => [x, y])).filter((ring) => polygonArea(ring) > DUST);

/** The part that two shapes share. */
export function overlap(a: Region, b: Region): Region {
  return a.length && b.length ? fromPaths(intersectD(toPaths(a), toPaths(b), FillRule.NonZero, PRECISION)) : [];
}

const GRID = 10 ** PRECISION;
const toGrid = (region: Region) => region.map((ring) => ring.map(([x, y]) => ({ x: Math.round(x * GRID), y: Math.round(y * GRID) })));
const fromGrid = (paths: { x: number; y: number }[][]): Region => paths.map((path) => path.map(({ x, y }): Point => [x / GRID, y / GRID])).filter((ring) => polygonArea(ring) > DUST);

/**
 * The shape pulled in (or pushed out, if negative) by the same distance on every side.
 * Quick and right to about a centimetre: for shaping designs. Legal distances use `stripAround`, which never falls short.
 */
export function inset(region: Region, distance: number): Region {
  return distance === 0 || !region.length ? region : fromGrid(inflatePaths(toGrid(region), -distance * GRID, JoinType.Round, EndType.Polygon, 2, 0.01 * GRID));
}

/** A slightly smaller shape with far fewer corners. Never sticks out of the original. */
export function plainer(region: Region, tolerance = 0.05): Region {
  return region.length ? fromGrid(simplifyPaths(inflatePaths(toGrid(region), -tolerance * 1.2 * GRID, JoinType.Round, EndType.Polygon, 2, 0.02 * GRID), tolerance * GRID)) : region;
}

/** What is left of `region` after removing every cutter. */
export function cutAway(region: Region, cutters: Ring[]): Region {
  if (region.length === 0 || cutters.length === 0) return region;
  return fromPaths(differenceD(toPaths(region), toPaths(cutters), FillRule.NonZero, PRECISION));
}
