import { roadLine, frontages, tidyPlot, type Road } from "../geometry/plot";
import type { Point, Region, Ring } from "../geometry/polygon";
import type { Project } from "../envelope/solve";
import { SOURCES, type RuleSource } from "../rules/rules";
import { PARAPET, type Design } from "./design";

// This file measures a finished design from its corners outward. On purpose it does not use the engine's
// cutting code or the generator's numbers: if either has a bug, this is what should catch it.

export interface Check { id: string; title: string; need: string; got: string; pass: boolean; source: RuleSource }

type Segment = [Point, Point];
const TOLERANCE = 0.01;
const m = (v: number) => `${v.toFixed(v < 100 ? 1 : 0)} m`, sq = (v: number) => `${Math.floor(v + 1e-6).toLocaleString("en")} sq m`;
const sides = (ring: Ring): Segment[] => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);
const length = ([a, b]: Segment) => Math.hypot(b[0] - a[0], b[1] - a[1]);

function pointToSegment(p: Point, [a, b]: Segment) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}
const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = ([a, b]: Segment, [c, d]: Segment) => turn(a, b, c) * turn(a, b, d) < -1e-9 && turn(c, d, a) * turn(c, d, b) < -1e-9;
const segmentGap = (s: Segment, t: Segment) => (cross(s, t) ? 0 : Math.min(pointToSegment(s[0], t), pointToSegment(s[1], t), pointToSegment(t[0], s), pointToSegment(t[1], s)));
const gap = (region: Region, lines: Segment[]) => Math.min(Infinity, ...region.flatMap(sides).flatMap((s) => lines.map((t) => segmentGap(s, t))));
const area = (region: Region) => region.reduce((sum, r) => sum + r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0), 0);
function inside(region: Region, [x, y]: Point) {
  let odd = false;
  for (const [[a, b], [c, d]] of region.flatMap(sides)) if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) odd = !odd;
  return odd;
}

export function carsNeeded(use: Project["use"], rooms: number, largeRooms: number, roomFloors: number, floorArea: number, height: number): number {
  const own = use === "condo" ? largeRooms : use === "office" ? roomFloors / 60 : rooms <= 30 ? 10 : 10 + Math.min(rooms - 30, 70) / 5 + Math.max(0, rooms - 100) / 10;
  const large = floorArea > 2000 || (height >= 15 && floorArea > 1000) ? floorArea / 120 : 0;
  return Math.ceil(Math.max(own, large) - 1e-9);
}

export function checkDesign(project: Project, design: Design): Check[] {
  const plot = tidyPlot(project.plot), fronts = frontages(plot, project.roads), plotArea = area([plot.points]);
  const floors = design.floors, base = floors[0].outline, height = floors[floors.length - 1].top, big = height >= 23 || floors.reduce((t, f) => t + area(f.outline), 0) >= 10000;
  const total = floors.reduce((t, f) => t + area(f.outline), 0), checks: Check[] = [];
  const add = (id: string, source: RuleSource, need: string, got: string, pass: boolean, title = source.title) => checks.push({ id, title, need, got, pass, source });
  const everywhere = floors.map((f) => f.outline);

  // Whole-plot totals. Upper floors that overhang would cover more land, so they must sit inside the ground floor.
  const overhang = floors.some((f) => f.outline.flat().some((p) => !inside(base, p) && gap([[p, p, p]], base.flatMap(sides)) > TOLERANCE));
  const open = overhang ? 0 : plotArea - area(base), share = project.use === "office" ? 0.1 : 0.3, openNeed = Math.max(share * plotArea, 0.04 * total);
  const ratio = 8 * (1 + Math.min(0.2, Math.max(0, project.bonus ?? 0)));
  add("far", SOURCES.far, `at most ${sq(ratio * plotArea)}`, `${sq(total)} (${(total / plotArea).toFixed(2)} : 1)`, total <= ratio * plotArea + 0.5);
  add("open", 0.04 * total > share * plotArea ? SOURCES.openRatio : SOURCES.openMinimum, `at least ${sq(openNeed)}`, sq(open), open >= openNeed - 0.5, "Open space");
  // Far from the walls is not enough: planting drawn over the whole building is also far from its walls.
  const planted = area(design.planting), plantingClear = design.planting.length === 0 || (!base.some((r) => r.some((p) => inside(design.planting, p))) && gap(design.planting, base.flatMap(sides)) >= (big ? 6 : 1) - 0.05 && design.planting.flat().every((p) => inside([plot.points], p) || gap([[p, p, p]], sides(plot.points)) < 0.05));
  add("permeable", SOURCES.permeable, `at least ${sq(openNeed / 2)}`, sq(planted), planted >= openNeed / 2 - 0.5 && plantingClear);

  // Height slope, floor by floor, including the roof edge and plant room.
  const wideEnough = (road: Road) => Math.max(road.width, road.plannedWidth ?? 0);
  const ends = (k: number) => [fronts[k].segments[0][0], fronts[k].segments[fronts[k].segments.length - 1][1]];
  const along = (k: number) => { const [a, b] = ends(k), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = plot.points.map((p) => (p[0] * (b[0] - a[0]) + p[1] * (b[1] - a[1])) / l); return Math.max(...t) - Math.min(...t); };
  let slopeRoads = fronts.map((_, k) => k);
  if (fronts.length === 2 && wideEnough(fronts[0].road) !== wideEnough(fronts[1].road)) {
    const wide = wideEnough(fronts[0].road) > wideEnough(fronts[1].road) ? 0 : 1, narrow = 1 - wide;
    const apart = Math.min(...fronts[0].segments.flatMap((s) => fronts[1].segments.map((t) => segmentGap(s, t))));
    if (apart < 0.01 ? along(narrow) <= 60 : apart <= 60 && along(wide) <= 60) slopeRoads = [wide];
  }
  let tightest = { spare: Infinity, top: 0, limit: 0 };
  const levels = [...floors.map((f, i) => ({ outline: f.outline, top: f.top + (i === floors.length - 1 || area(floors[i + 1].outline) < area(f.outline) - 1 ? PARAPET : 0) })), ...(design.plant ? [design.plant] : [])];
  for (const k of slopeRoads) {
    const { road } = fronts[k], lines = roadLine(fronts[k], plot.points), extra = (wideEnough(road) - road.width) / 2;
    for (const level of levels) { const limit = 2 * (gap(level.outline, lines) + road.width + extra); if (limit - level.top < tightest.spare) tightest = { spare: limit - level.top, top: level.top, limit }; }
  }
  add("slope", SOURCES.heightSlope, `at most ${m(tightest.limit)} at the tightest point`, m(tightest.top), tightest.spare >= -TOLERANCE * 2);

  // Distances to every side of the plot.
  const clear = height > 15 ? 2 : 1;
  let road = { spare: Infinity, got: 0, need: 0 };
  fronts.forEach((front) => {
    const w = wideEnough(front.road), extra = (w - front.road.width) / 2, need = big ? 6 : Math.max(clear, w < 10 ? 6 - w / 2 : w <= 20 ? w / 10 : 2), got = Math.min(...everywhere.map((f) => gap(f, roadLine(front, plot.points)))) - extra;
    if (got - need < road.spare) road = { spare: got - need, got, need };
  });
  add("road", big ? SOURCES.bigSetback : SOURCES.roadSetback, `at least ${m(road.need)}`, m(road.got), road.spare >= -TOLERANCE, "Setback from the road");
  const other = (kind: string) => sides(plot.points).filter((_, i) => plot.edges[i].kind === kind);
  const neighbours = other("neighbour");
  if (neighbours.length) { const need = big ? 6 : Math.max(clear, height > 9 ? 3 : 2), got = Math.min(...everywhere.map((f) => gap(f, neighbours))); add("neighbour", big ? SOURCES.bigSetback : SOURCES.neighbour, `at least ${m(need)}`, m(got), got >= need - TOLERANCE, "Distance to neighbours"); }
  plot.edges.forEach((edge, i) => {
    if (edge.kind !== "canal") return;
    const need = big ? 6 : Math.max(clear, edge.width < 10 ? 3 : 6), got = Math.min(...everywhere.map((f) => gap(f, [sides(plot.points)[i]])));
    add(`canal${i}`, big ? SOURCES.bigSetback : SOURCES.canal, `at least ${m(need)}`, m(got), got >= need - TOLERANCE, "Setback from the canal");
  });

  // What the road allows.
  const roadFor = (w: number) => fronts.find((f) => f.road.width >= w && f.road.runsThrough && f.length >= 12 - 1e-9);
  if (big) {
    const need = total > 30000 ? 18 : 10, found = roadFor(need);
    add("bigRoad", SOURCES.bigRoad, `12 m of frontage on a ${need} m road`, found ? `${m(found.length)} on a ${m(found.road.width)} road` : "none", !!found);
    add("access", SOURCES.access, "a clear strip 12 m wide", ...strip(fronts.filter((f) => f.road.width >= need).flatMap((f) => f.segments), base, plot.points));
  } else {
    add("small", SOURCES.bigRoad, "under 23 m and under 10,000 sq m", `${m(height)}, ${sq(total)}`, height < 23 && total < 10000, "Stays a small building");
  }
  if (project.use === "office" && total > 10000) add("office", SOURCES.officeRoad, "12 m road, or station within 500 m", project.nearStation ? "station nearby" : roadFor(12) ? "12 m road" : "neither", !!project.nearStation || !!roadFor(12));
  if (project.use === "hotel" && design.rooms > 80) add("hotel", SOURCES.hotelRoad, "12 m road, or station within 500 m", project.nearStation ? "station nearby" : roadFor(12) ? "12 m road" : "neither", !!project.nearStation || !!roadFor(12));
  add("front", SOURCES.front, ...frontSpace(base, fronts.flatMap((f) => f.segments), sides(plot.points), floors.length));

  // Inside the building.
  const capacity = design.carSpaces, spaceArea = floors.filter((f) => f.kind === "parking").reduce((t, f) => t + area(f.outline), 0) + area(base) * 0.5;
  const cars = carsNeeded(project.use, design.rooms, design.largeRooms, floors.filter((f) => f.kind === "rooms").reduce((t, f) => t + area(f.outline), 0), total, height);
  add("cars", SOURCES.parking, `${cars} spaces`, `${capacity} spaces`, capacity >= cars && capacity <= spaceArea / 30 + 1);
  if (project.use === "condo") add("home", SOURCES.homeSize, "at least 20 sq m", `${design.smallestHome} sq m`, design.smallestHome >= 20);
  const least = Math.min(...floors.filter((f) => f.kind === "rooms").map((f) => f.top - f.bottom)), leastNeed = project.use === "office" ? 3 : 2.6;
  add("storey", SOURCES.storey, `at least ${leastNeed.toFixed(1)} m`, `${least.toFixed(1)} m`, least >= leastNeed - 1e-9);
  return checks;
}

/** Looks for a clear strip 12 m wide from the road straight to the building. */
function strip(road: Segment[], base: Region, plot: Ring): [string, boolean] {
  const walls = base.flatMap(sides), fence = sides(plot);
  for (const s of road) {
    const l = length(s), ux = (s[1][0] - s[0][0]) / l, uy = (s[1][1] - s[0][1]) / l;
    for (let from = 0; from + 12 <= l + 1e-6; from += Math.max(0.5, Math.min(1, l - 12 - from || 1))) {
      const at = (t: number, d: number): Point => [s[0][0] + ux * (from + t) - uy * d, s[0][1] + uy * (from + t) + ux * d];
      // Distance to the building along the middle and edges of the strip.
      const reach = (lines: Segment[], t: number) => { let best = Infinity; for (const w of lines) { const d = along(at(t, 0.02), [-uy, ux], w); if (d < best) best = d; } return best; };
      const building = Math.min(...[0.05, 3, 6, 9, 11.95].map((t) => reach(walls, t)));
      if (!Number.isFinite(building)) continue;
      const blocked = Math.min(...[0.05, 3, 6, 9, 11.95].map((t) => reach(fence, t)));
      const corners = plot.some((p) => { const dx = p[0] - at(0, 0)[0], dy = p[1] - at(0, 0)[1], t = dx * ux + dy * uy, d = -dx * uy + dy * ux; return t > 0.06 && t < 11.94 && d > 0.05 && d < building; });
      if (blocked > building && !corners) return [`clear, ${m(building)} long`, true];
    }
  }
  return ["no such strip", false];
}
function along(from: Point, [dx, dy]: Point, [a, b]: Segment) {
  const ex = b[0] - a[0], ey = b[1] - a[1], det = dx * ey - dy * ex;
  if (Math.abs(det) < 1e-12) return Infinity;
  const t = ((a[0] - from[0]) * ey - (a[1] - from[1]) * ex) / det, u = ((a[0] - from[0]) * dy - (a[1] - from[1]) * dx) / det;
  return t >= 0 && u >= 0 && u <= 1 ? t : Infinity;
}

/**
 * Either enough of the building faces a road close by, or it has a deep open space in front.
 * Walks around the outside wall a metre at a time.
 */
export function frontSpace(base: Region, road: Segment[], fence: Segment[], storeys: number): [string, string, boolean] {
  const outer = base.reduce((a, b) => (Math.abs(area([b])) > Math.abs(area([a])) ? b : a)), walls = sides(outer), around = walls.reduce((t, s) => t + length(s), 0), depth = storeys > 3 ? 12 : 6;
  let facing = 0;
  const open: boolean[] = [];
  for (const s of walls) {
    const l = length(s), steps = Math.max(1, Math.round(l)), nx = (s[1][1] - s[0][1]) / l, ny = -(s[1][0] - s[0][0]) / l;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps, p: Point = [s[0][0] + (s[1][0] - s[0][0]) * t, s[0][1] + (s[1][1] - s[0][1]) * t];
      if (Math.min(Infinity, ...road.map((r) => along(p, [nx, ny], r))) <= 20) facing += l / steps;
      const ahead = Math.min(...fence.map((f) => along(p, [nx, ny], f)));
      for (let n = Math.max(1, Math.round(l / steps)); n > 0; n--) open.push(ahead >= depth);
    }
  }
  if (facing >= around / 8) return [`an eighth of the outside wall facing a road within 20 m`, `${((100 * facing) / around).toFixed(0)}%`, true];
  let run = 0, best = 0;
  for (const o of [...open, ...open]) { run = o ? run + 1 : 0; best = Math.max(best, run); }
  best = Math.min(best, open.length);
  return [`${depth} m of open space along a sixth of the outside wall`, `${((100 * best) / open.length).toFixed(0)}% of the wall`, best >= open.length / 6];
}
