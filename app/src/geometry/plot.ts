import { distanceToSegment, hitAlong, polygonArea, segmentsTouch, signedArea, type Point, type Ring } from "./polygon";

export type EdgeKind = { kind: "neighbour" } | { kind: "canal"; width: number } | { kind: "road"; road: string };

export interface Road {
  id: string;
  name?: string;
  /** Today's width between the land on both sides, including pavements. */
  width: number;
  /** Width after an official planned widening, if there is one. */
  plannedWidth?: number;
  /** The road keeps this width all the way to another road that is just as wide. */
  runsThrough: boolean;
}

/** `edges[i]` describes the side from `points[i]` to the next point. */
export interface Plot {
  points: Ring;
  edges: EdgeKind[];
}

/** A continuous run of plot edges along one road. */
export interface Frontage {
  road: Road;
  segments: [Point, Point][];
  length: number;
}

const MIN_EDGE = 0.05;
const MIN_AREA = 20;

/** Cleans the drawing and puts it in anticlockwise order. Throws a message fit to show the user. */
export function tidyPlot(plot: Plot): Plot {
  if (plot.points.length !== plot.edges.length) throw new Error("Every side of the plot needs a type.");
  if (plot.points.some((p) => !p.every(Number.isFinite))) throw new Error("A corner of the plot has no valid position.");
  let points: Ring = [], edges: EdgeKind[] = [];
  plot.points.forEach((p, i) => {
    const next = plot.points[(i + 1) % plot.points.length];
    if (Math.hypot(next[0] - p[0], next[1] - p[1]) < MIN_EDGE) return;
    points.push(p);
    edges.push(plot.edges[i]);
  });
  const n = points.length;
  if (n < 3) throw new Error("A plot needs at least three corners.");
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsTouch(points[i], points[i + 1], points[j], points[(j + 1) % n])) throw new Error("The plot outline crosses itself.");
    }
  if (polygonArea(points) < MIN_AREA) throw new Error(`The plot is smaller than ${MIN_AREA} sq m.`);
  if (signedArea(points) < 0) {
    points = points.slice().reverse();
    edges = edges.map((_, i) => edges[(2 * n - 2 - i) % n]);
  }
  return { points, edges };
}

/** Groups neighbouring edges that face the same road. Expects a tidied plot. */
export function frontages({ points, edges }: Plot, roads: Road[]): Frontage[] {
  const n = points.length;
  const roadAt = (i: number) => {
    const edge = edges[(i + n) % n];
    return edge.kind === "road" ? edge.road : undefined;
  };
  const result: Frontage[] = [];
  const allOneRoad = roadAt(0) !== undefined && edges.every((_, i) => roadAt(i) === roadAt(0));
  for (let i = 0; i < n; i++) {
    const id = roadAt(i);
    if (id === undefined || (allOneRoad ? i > 0 : roadAt(i - 1) === id)) continue;
    const road = roads.find((r) => r.id === id);
    if (!road) throw new Error(`Road "${id}" has no details.`);
    if (!(road.width > 0)) throw new Error("Every road needs a width.");
    const segments: [Point, Point][] = [];
    for (let k = i; k < i + n && roadAt(k) === id; k++) segments.push([points[k % n], points[(k + 1) % n]]);
    result.push({ road, segments, length: segments.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0) });
  }
  return result;
}

const ROAD_REACH = 300;

/**
 * A road does not stop where the plot's frontage stops. Carry both ends of the run straight on, so land behind a
 * neighbour is still measured from the road. Stop if the line would enter the plot, where the road has clearly turned.
 */
export function roadLine(frontage: Frontage, plot: Ring): [Point, Point][] {
  const extend = (from: Point, to: Point): [Point, Point][] => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const ux = (to[0] - from[0]) / length, uy = (to[1] - from[1]) / length;
    const ahead: Point = [to[0] + ux * 0.02, to[1] + uy * 0.02];
    if (contains(plot, ahead)) return [];
    const far: Point = [to[0] + ux * ROAD_REACH, to[1] + uy * ROAD_REACH];
    let t = 1;
    for (let i = 0; i < plot.length; i++) {
      const hit = hitAlong(ahead, far, plot[i], plot[(i + 1) % plot.length]);
      t = Math.min(t, hit);
    }
    return [[to, [ahead[0] + (far[0] - ahead[0]) * t, ahead[1] + (far[1] - ahead[1]) * t]]];
  };
  const first = frontage.segments[0], last = frontage.segments[frontage.segments.length - 1];
  return [...extend(first[1], first[0]), ...frontage.segments, ...extend(last[0], last[1])];
}

export function contains(ring: Ring, [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const gapBetween = (a: Frontage, b: Frontage) =>
  Math.min(
    ...a.segments.flatMap(([p, q]) => b.segments.flatMap(([r, s]) => [distanceToSegment(p, r, s), distanceToSegment(q, r, s), distanceToSegment(r, p, q), distanceToSegment(s, p, q)])),
  );

/** How long the plot is when measured along the road's direction. */
export function extentAlong(frontage: Frontage, plot: Ring): number {
  const a = frontage.segments[0][0], b = frontage.segments[frontage.segments.length - 1][1];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const along = plot.map(([x, y]) => (x * (b[0] - a[0]) + y * (b[1] - a[1])) / length);
  return Math.max(...along) - Math.min(...along);
}
