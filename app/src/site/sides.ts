import { contains, type EdgeKind, type Road } from "../geometry/plot";
import { distanceToSegment, signedArea, type Point, type Ring } from "../geometry/polygon";
import { boxOf, type Box, type Canal, type RoadPiece, type Site } from "./site";

/** A road drawn this much outside the plot still counts as touching it: drawings are never exact. */
const REACH = 5;
const MAX_ANGLE = (35 * Math.PI) / 180;
/** Driveways and private lanes. They are not public roads, so never assume a plot can rely on one. */
const PRIVATE = new Set(["service"]);
const KEEPS_WIDTH = new Set(["motorway", "trunk", "primary", "secondary", "tertiary"]);

export const roadId = (piece: RoadPiece, index: number) => (piece.name ?? `lane-${index}`) + (piece.plannedWidth ? " (to be widened)" : "");

export interface SideGuess { edge: EdgeKind; label: string; widthSource?: "tag" | "estimate" }

const overlaps = (a: Box, b: Box, pad: number) => a[0] - pad <= b[2] && a[2] + pad >= b[0] && a[1] - pad <= b[3] && a[3] + pad >= b[1];

interface Near { segment: [Point, Point]; halfWidth: number; road?: number; canal?: number }

/** Looks up what each side of a plot faces: a public road, a canal or a neighbour. */
export class SideFinder {
  private readonly lines: { box: Box; near: Near }[] = [];
  constructor(private readonly site: Site) {
    const add = (line: Ring, near: Omit<Near, "segment">) => {
      for (let i = 0; i + 1 < line.length; i++) this.lines.push({ box: boxOf([line[i], line[i + 1]]), near: { ...near, segment: [line[i], line[i + 1]] } });
    };
    site.roads.forEach((r, road) => { if (!PRIVATE.has(r.kind) && !r.bridge) add(r.line, { halfWidth: r.width / 2, road }); });
    site.canals.forEach((c, canal) => add(c.line, { halfWidth: c.width / 2, canal }));
  }

  guess(points: Ring): { sides: SideGuess[]; roads: Road[]; overlapping: string[] } {
    const box = boxOf(points), outward = signedArea(points) > 0 ? 1 : -1;
    const close = this.lines.filter((l) => overlaps(l.box, box, l.near.halfWidth + REACH)).map((l) => l.near);
    const roads = new Map<string, Road>();
    const sides = points.map((a, i): SideGuess => {
      const b = points[(i + 1) % points.length];
      const best = this.facing(a, b, outward, close);
      if (!best) return { edge: { kind: "neighbour" }, label: "Neighbour" };
      if (best.canal !== undefined) {
        const canal: Canal = this.site.canals[best.canal];
        return { edge: { kind: "canal", width: canal.width }, label: canal.name || "Canal", widthSource: canal.widthSource };
      }
      const piece = this.site.roads[best.road!], id = roadId(piece, best.road!);
      if (!roads.has(id)) roads.set(id, { id, name: piece.name ?? "Unnamed soi", width: piece.width, plannedWidth: piece.plannedWidth, runsThrough: KEEPS_WIDTH.has(piece.kind) });
      return { edge: { kind: "road", road: id }, label: piece.name ?? "Unnamed soi", widthSource: piece.widthSource };
    });
    const overlapping = new Set<string>();
    for (const { segment: [p, q], road, canal } of close)
      for (let t = 0.05; t < 1; t += 0.1) {
        const at: Point = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        if (contains(points, at) && points.every((c, i) => distanceToSegment(at, c, points[(i + 1) % points.length]) > 1)) overlapping.add(road !== undefined ? (this.site.roads[road].name ?? "an unnamed soi") : this.site.canals[canal!].name || "a canal");
      }
    return { sides, roads: [...roads.values()], overlapping: [...overlapping] };
  }

  private facing(a: Point, b: Point, outward: number, close: Near[]): Near | undefined {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.05) return undefined;
    const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length, nx = uy * outward, ny = -ux * outward;
    let best: Near | undefined, bestGap = Infinity;
    for (const near of close) {
      const [p, q] = near.segment, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.05 || Math.abs((ux * (q[0] - p[0]) + uy * (q[1] - p[1])) / l) < Math.cos(MAX_ANGLE)) continue;
      // Part of the side must actually run alongside this stretch, not just point at it.
      for (const t of [0.5, 0.2, 0.8]) {
        const s: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const k = ((s[0] - p[0]) * (q[0] - p[0]) + (s[1] - p[1]) * (q[1] - p[1])) / (l * l);
        if (k < -1 / l || k > 1 + 1 / l) continue;
        const out = (p[0] + (q[0] - p[0]) * k - s[0]) * nx + (p[1] + (q[1] - p[1]) * k - s[1]) * ny;
        const gap = Math.abs(out - near.halfWidth);
        if (out > -near.halfWidth && out < near.halfWidth + REACH && gap < bestGap) { best = near; bestGap = gap; }
      }
    }
    return best;
  }
}
