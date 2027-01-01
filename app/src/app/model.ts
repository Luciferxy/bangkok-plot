import { generate, type Option } from "../designs/generate";
import { hotelBlockedBy, solve, type Project, type Solution } from "../envelope/solve";
import { contains, type EdgeKind, type Road } from "../geometry/plot";
import { distanceToSegment, polygonArea, segmentsTouch, type Point, type Ring } from "../geometry/polygon";
import { HOTEL_ROOMS, type BuildingUse } from "../rules/rules";
import { SideFinder, type SideGuess } from "../site/sides";
import type { Site } from "../site/site";

export interface Inputs {
  points: Ring;
  use: BuildingUse;
  /** Floor area bonus the user plans to earn, 0 to 0.2. */
  bonus?: number;
  /** What the user said a side is, by side number. Missing means "use the map's guess". */
  sides: Map<number, EdgeKind>;
  /** What the user said about a road, by road id. */
  roads: Map<string, { width?: number; runsThrough?: boolean }>;
}

export interface Side extends SideGuess { length: number; chosen: boolean; road?: Road; widthConfirmed: boolean }

export interface Result {
  area: number;
  sides: Side[];
  roads: Road[];
  solution?: Solution;
  /** Exactly what was asked of the rules, for the designs to work from. */
  project?: Project;
  options: Option[];
  /** False while the designs are still to be worked out. */
  designed: boolean;
  /** Why there is no answer, in words for the user. */
  problem?: string;
  warnings: string[];
  station?: { name: string; distance: number };
  /** Set when the 80-room rule is what keeps this hotel small: why it applies, and the largest hotel without it. */
  hotelLimit?: { reason: string; rooms: number; floorArea: number };
}

const largestOf = (options: Option[]) => options.map((o) => o.design).sort((a, b) => b.floorArea - a.floorArea)[0];
const ZONE_EDGE = 20;
export const STATION_LIMIT = 500;
const pairs = (ring: Ring) => ring.map((p, i): [Point, Point] => [p, ring[(i + 1) % ring.length]]);
const outlinesCross = (a: Ring, b: Ring) => pairs(a).some(([p, q]) => pairs(b).some(([r, s]) => segmentsTouch(p, q, r, s)));
export const gapBetweenRings = (a: Ring, b: Ring) =>
  outlinesCross(a, b) || contains(a, b[0]) || contains(b, a[0]) ? 0 : Math.min(...pairs(a).flatMap(([p, q]) => b.map((c) => distanceToSegment(c, p, q))), ...pairs(b).flatMap(([p, q]) => a.map((c) => distanceToSegment(c, p, q))));

export class Model {
  private readonly finder: SideFinder;
  constructor(private readonly site: Site) { this.finder = new SideFinder(site); }

  /**
   * Is the plot so close to the zone's edge that the drawing cannot settle which side it is on?
   * Where the edge is the very road or canal the plot faces, there is no doubt: the plot is on the near side.
   */
  private nearUncertainEdge(points: Ring, sides: Side[]): boolean {
    const faced = new Set(sides.filter((s) => s.edge.kind !== "neighbour").map((s) => s.label));
    const lines = [...this.site.roads.filter((r) => faced.has(r.name ?? "Unnamed soi")), ...this.site.canals.filter((c) => faced.has(c.name || "Canal"))].map((l) => l.line);
    return pairs(this.site.zone).some(([a, b]) => points.some((p) => {
      if (distanceToSegment(p, a, b) >= ZONE_EDGE) return false;
      const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2));
      const edge: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return !lines.some((line) => line.some((c, i) => i > 0 && distanceToSegment(edge, line[i - 1], c) < 15));
    }));
  }

  evaluate({ points, use, bonus = 0, sides: chosen, roads: corrections }: Inputs): Result {
    const found = this.finder.guess(points);
    const roads = new Map(found.roads.map((r) => [r.id, { ...r, ...corrections.get(r.id) }]));
    const sides = points.map((p, i): Side => {
      const q = points[(i + 1) % points.length], pick = chosen.get(i);
      const guess: SideGuess = pick ? { edge: pick, label: pick.kind === "road" ? (roads.get(pick.road)?.name ?? "Road") : pick.kind === "canal" ? "Canal" : "Neighbour", widthSource: "estimate" } : found.sides[i];
      if (guess.edge.kind === "road" && !roads.has(guess.edge.road)) roads.set(guess.edge.road, { id: guess.edge.road, name: "Road", width: 6, runsThrough: false, ...corrections.get(guess.edge.road) });
      const road = guess.edge.kind === "road" ? roads.get(guess.edge.road) : undefined;
      return { ...guess, road, length: Math.hypot(q[0] - p[0], q[1] - p[1]), chosen: !!pick, widthConfirmed: guess.widthSource === "tag" || (road ? corrections.get(road.id)?.width !== undefined : !!pick) };
    });

    const warnings: string[] = [];
    const inside = points.filter((p) => contains(this.site.zone, p)).length;
    if (inside === 0 && !outlinesCross(points, this.site.zone)) warnings.push("This plot is outside zone R10-4. The rules shown do not apply here.");
    else if (inside < points.length || outlinesCross(points, this.site.zone)) warnings.push("Part of this plot is outside zone R10-4. Different rules apply to that part.");
    else if (this.nearUncertainEdge(points, sides)) warnings.push(`This plot is within ${ZONE_EDGE} m of the zone edge, which is only drawn that accurately. Check the zone with the city.`);
    if (found.overlapping.length) warnings.push(`The plot covers part of ${found.overlapping.join(" and ")}.`);
    for (const road of new Set(sides.map((s) => s.road))) if (road?.plannedWidth && road.plannedWidth > road.width) warnings.push(`${road.name} is due to be widened to ${road.plannedWidth} m. Setbacks start from the future edge.`);

    let station: Result["station"];
    this.site.platforms.forEach((platform) => {
      const distance = gapBetweenRings(points, platform);
      if (!station || distance < station.distance) {
        const near = this.site.stations.reduce((a, b) => (Math.hypot(a.at[0] - platform[0][0], a.at[1] - platform[0][1]) < Math.hypot(b.at[0] - platform[0][0], b.at[1] - platform[0][1]) ? a : b));
        station = { name: near.name, distance };
      }
    });

    const result: Result = { area: polygonArea(points), sides, roads: [...roads.values()], warnings, station, options: [], designed: false };
    try {
      const project: Project = { plot: { points, edges: sides.map((s) => s.edge) }, roads: result.roads, use, bonus, nearStation: !!station && station.distance <= STATION_LIMIT };
      const solution = solve(project);
      result.project = project;
      if (solution.floors.length) result.solution = solution;
      else result.problem = "Nothing fits. The setbacks use up the whole plot.";
    } catch (error) {
      result.problem = (error as Error).message;
    }
    return result;
  }

  /** Adds the designs. Separate from the rules, so a slow computer can show the allowed space first. `quick` is for while the plot is being dragged. */
  design(result: Result, quick = false): Option[] {
    const { project, solution } = result;
    result.hotelLimit = undefined;
    result.designed = true;
    if (!project || !solution) return (result.options = []);
    result.options = generate(project, solution, quick).options;
    const reason = hotelBlockedBy(project);
    if (reason) {
      // For a hotel, a station close by lifts this one rule and no other. So this is the same plot without it.
      const free = largestOf(generate({ ...project, nearStation: true }, solution, quick).options), now = largestOf(result.options);
      if (free && now && free.floorArea > now.floorArea + 1 && free.rooms > HOTEL_ROOMS) result.hotelLimit = { reason, rooms: free.rooms, floorArea: free.floorArea };
    }
    return result.options;
  }
}

/**
 * The most floor area we can show is possible. Usually the engine's figure, which counts equal floors.
 * A design with low parking floors can sometimes fit one more, and then the design is the better evidence.
 */
export const mostFloorArea = (r: Result) => Math.max(r.solution?.floorArea ?? 0, ...r.options.map((o) => o.design.floorArea));
