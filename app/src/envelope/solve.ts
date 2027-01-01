import { cutAway, polygonArea, regionArea, stripAround, type Region, type Ring } from "../geometry/polygon";
import { extentAlong, frontages, gapBetween, roadLine, tidyPlot, type Frontage, type Plot, type Road } from "../geometry/plot";
import * as R from "../rules/rules";

export interface Project {
  plot: Plot;
  roads: Road[];
  use: R.BuildingUse;
  floorHeight?: number;
  /** A rail station platform is within 500 m. */
  nearStation?: boolean;
  /** Extra floor area earned under the bonus clauses, as a share: 0 to 0.2. */
  bonus?: number;
}

export interface Floor {
  bottom: number;
  top: number;
  /** Where the rules allow this floor to be. */
  allowed: Region;
  allowedArea: number;
  /** Floor area counted here once the whole-plot limits are applied. */
  usedArea: number;
}

export type LimitId = "far" | "openSpace" | "heightSlope" | "setbacks" | "roadWidth" | "officeRoad";

export interface Envelope {
  /** "big" means a high-rise or extra-large building under Regulation 33. */
  size: "small" | "big";
  plotArea: number;
  floors: Floor[];
  height: number;
  floorArea: number;
  far: number;
  footprint: number;
  openSpace: number;
  openSpaceRequired: number;
  /** Every floor the setbacks and height slope allow, including those above the floor area limit. */
  space: Floor[];
}

export interface Solution extends Envelope {
  /** Floor area gained if this one rule did not exist, largest first. The first is what stops you. */
  limits: { rule: LimitId; gain: number }[];
  bigAllowed: boolean;
  /** Plain reasons why a large building is not allowed here. */
  bigBlockedBy: string[];
}

type Ignore = ReadonlySet<LimitId>;
const NOTHING: Ignore = new Set();
const MAX_FLOORS = 150;
/** "From 10,000 sq m" is already too much for a small building. */
const JUST_UNDER = 0.01;

interface Site {
  plot: Plot;
  area: number;
  fronts: { front: Frontage; line: ReturnType<typeof roadLine>; extra: number; width: number }[];
  slopeFronts: Site["fronts"];
  use: R.BuildingUse;
  floorHeight: number;
  nearStation: boolean;
  /** Floor area ratio, bonus included. */
  far: number;
}

export const farLimit = (p: Pick<Project, "bonus">) => R.FAR_MAX * (1 + Math.min(R.BONUS_MAX, Math.max(0, p.bonus ?? 0)));

function readSite(project: Project): Site {
  const plot = tidyPlot(project.plot);
  const fronts = frontages(plot, project.roads).map((front) => {
    const width = Math.max(front.road.width, front.road.plannedWidth ?? 0);
    return { front, line: roadLine(front, plot.points), width, extra: (width - front.road.width) / 2 };
  });
  if (fronts.length === 0) throw new Error("The plot does not touch a public road. Mark at least one side as a road.");
  const floorHeight = project.floorHeight ?? R.FLOOR_HEIGHT[project.use];
  if (!(floorHeight > 0)) throw new Error("Floor height must be above zero.");
  return { plot, area: polygonArea(plot.points), fronts, slopeFronts: slopeFronts(fronts, plot.points), use: project.use, floorHeight, nearStation: project.nearStation ?? false, far: farLimit(project) };
}

/** Which roads limit height. Normally all; with two unequal roads the wider one can be enough. */
function slopeFronts(fronts: Site["fronts"], plot: Ring): Site["fronts"] {
  if (fronts.length !== 2 || fronts[0].width === fronts[1].width) return fronts;
  const [wide, narrow] = fronts[0].width > fronts[1].width ? fronts : [fronts[1], fronts[0]];
  const gap = gapBetween(wide.front, narrow.front);
  const corner = gap < 0.01;
  const qualifies = corner ? extentAlong(narrow.front, plot) <= R.TWO_ROAD_LIMIT : gap <= R.TWO_ROAD_LIMIT && extentAlong(wide.front, plot) <= R.TWO_ROAD_LIMIT;
  return qualifies ? [wide] : fronts;
}

/** Land left after setbacks, for a building of this height and size. */
function afterSetbacks(site: Site, size: Envelope["size"], height: number, ignore: Ignore): Region {
  const { points, edges } = site.plot;
  const whole: Region = [points];
  if (ignore.has("setbacks")) return whole;
  const cutters: Ring[] = [];
  const clear = R.clearSpace(height);
  edges.forEach((edge, i) => {
    if (edge.kind === "road") return;
    const small = edge.kind === "canal" ? Math.max(clear, R.canalSetback(edge.width)) : Math.max(clear, R.neighbourSetback(height));
    cutters.push(stripAround(points[i], points[(i + 1) % points.length], size === "big" ? R.BIG_SETBACK : small));
  });
  for (const { line, width, extra } of site.fronts) {
    const distance = extra + (size === "big" ? R.BIG_SETBACK : Math.max(clear, R.roadSetback(width)));
    for (const [a, b] of line) cutters.push(stripAround(a, b, distance));
  }
  return cutAway(whole, cutters);
}

/** The part of a floor that stays under the height slope when its top is at `top`. */
function underSlope(site: Site, region: Region, top: number, ignore: Ignore): Region {
  if (ignore.has("heightSlope")) return region;
  const cutters: Ring[] = [];
  for (const { front, line, extra } of site.slopeFronts) {
    const distance = top / 2 - front.road.width - extra;
    if (distance > 0) for (const [a, b] of line) cutters.push(stripAround(a, b, distance));
  }
  return cutAway(region, cutters);
}

/** Applies the whole-plot limits: open space, floor area ratio and any cap on total area. */
function applyTotals(site: Site, size: Envelope["size"], slices: Floor[], cap: number, ignore: Ignore): Envelope {
  const ratio = ignore.has("openSpace") ? 0 : R.OPEN_SPACE_RATIO;
  const minimum = ignore.has("openSpace") ? 0 : R.openSpaceMinimum(site.use) * site.area;
  const limit = Math.min(cap, ignore.has("far") ? Infinity : site.far * site.area);
  const total = (cover: number) => Math.min(limit, slices.reduce((sum, s) => sum + Math.min(s.allowedArea, cover), 0));
  const fits = (cover: number) => cover + ratio * total(cover) <= site.area;

  // A bigger footprint gives more area per floor but needs more open space per floor area. Find where they meet.
  let cover = site.area - minimum;
  if (!fits(cover)) {
    let low = 0, high = cover;
    for (let i = 0; i < 60; i++) {
      const middle = (low + high) / 2;
      if (fits(middle)) low = middle;
      else high = middle;
    }
    cover = low;
  }

  let left = total(cover);
  const floors: Floor[] = [];
  for (const slice of slices) {
    const usedArea = Math.min(slice.allowedArea, cover, left);
    if (usedArea < 1e-6) break;
    floors.push({ ...slice, usedArea });
    left -= usedArea;
  }
  const floorArea = floors.reduce((sum, f) => sum + f.usedArea, 0);
  const footprint = floors.reduce((most, f) => Math.max(most, f.usedArea), 0);
  return {
    size,
    plotArea: site.area,
    floors,
    height: floors.length ? floors[floors.length - 1].top : 0,
    floorArea,
    far: floorArea / site.area,
    footprint,
    openSpace: site.area - footprint,
    openSpaceRequired: Math.max(minimum, ratio * floorArea),
    space: slices,
  };
}

function slicesFor(site: Site, size: Envelope["size"], height: number, count: number, ignore: Ignore, enough: number): Floor[] {
  const base = afterSetbacks(site, size, height, ignore);
  const floors: Floor[] = [];
  let sum = 0;
  for (let i = 0; i < count && sum < enough; i++) {
    const top = (i + 1) * site.floorHeight;
    const allowed = underSlope(site, base, top, ignore);
    const allowedArea = regionArea(allowed);
    if (allowedArea < 1) break;
    floors.push({ bottom: i * site.floorHeight, top, allowed, allowedArea, usedArea: 0 });
    // Count each floor at half the plot at most: a footprint that always leaves enough open space.
    sum += Math.min(allowedArea, site.area / 2);
  }
  return floors;
}

const qualifying = (site: Site, roadWidth: number) =>
  site.fronts.some(({ front }) => front.length >= R.BIG_FRONTAGE - 1e-9 && front.road.width >= roadWidth && front.road.runsThrough);

/** Why no road here counts as this wide, in plain words. Only for a width that does not qualify. */
function whyNot(site: Site, roadWidth: number): string {
  const wide = site.fronts.filter(({ front }) => front.road.width >= roadWidth);
  if (wide.length === 0) return `No road here is ${roadWidth} m wide.`;
  if (!wide.some(({ front }) => front.length >= R.BIG_FRONTAGE - 1e-9)) return `Less than ${R.BIG_FRONTAGE} m of the plot faces the wide road.`;
  return `The road does not stay ${R.BIG_ROAD} m wide up to the next wide road.`;
}

/** Why a hotel here may not have more than 80 rooms, or nothing if it may. */
export function hotelBlockedBy(project: Project): string | undefined {
  const site = readSite(project);
  return site.use === "hotel" && !site.nearStation && !qualifying(site, R.HOTEL_ROAD) ? whyNot(site, R.HOTEL_ROAD) : undefined;
}

function solveWith(site: Site, ignore: Ignore): Envelope {
  const officeCap = site.use === "office" && !site.nearStation && !ignore.has("officeRoad") && !qualifying(site, R.OFFICE_ROAD) ? R.OFFICE_AREA : Infinity;
  const options: Envelope[] = [];

  // Small building: setbacks depend on its height, so try each number of floors.
  const most = Math.ceil(R.BIG_HEIGHT / site.floorHeight - 1e-9) - 1;
  const smallCap = Math.min(R.BIG_AREA - JUST_UNDER, officeCap);
  for (let count = 1; count <= most; count++) {
    const slices = slicesFor(site, "small", count * site.floorHeight, count, ignore, Infinity);
    options.push(applyTotals(site, "small", slices, smallCap, ignore));
  }

  if (ignore.has("roadWidth") || qualifying(site, R.BIG_ROAD)) {
    const bigCap = Math.min(ignore.has("roadWidth") || qualifying(site, R.HUGE_ROAD) ? Infinity : R.HUGE_AREA, officeCap);
    // Without a floor area limit a tower could go on for ever. Twice the limit is enough to show what the limit costs.
    const enough = (ignore.has("far") ? 2 : 1) * site.far * site.area;
    options.push(applyTotals(site, "big", slicesFor(site, "big", Infinity, MAX_FLOORS, ignore, enough), bigCap, ignore));
  }
  return options.reduce((best, option) => (option.floorArea > best.floorArea + 1e-6 ? option : best), options[0] ?? applyTotals(site, "small", [], 0, ignore));
}

/** The limits a design has to work within, for a building of one size. */
export interface Brief {
  plot: Plot;
  area: number;
  use: R.BuildingUse;
  /** Largest total floor area. */
  cap: number;
  /** Most rooms a hotel may have here. */
  rooms: number;
  /** Where a floor may be, given the whole building's height and the height of that floor's top. */
  at(buildingHeight: number, top: number): Region;
}

export function briefFor(project: Project, size: Envelope["size"]): Brief {
  const site = readSite(project), bases = new Map<string, Region>();
  const office = site.use === "office" && !site.nearStation && !qualifying(site, R.OFFICE_ROAD) ? R.OFFICE_AREA : Infinity;
  const sized = size === "small" ? R.BIG_AREA - JUST_UNDER : qualifying(site, R.HUGE_ROAD) ? Infinity : R.HUGE_AREA;
  return {
    plot: site.plot, area: site.area, use: site.use, cap: Math.min(site.far * site.area, office, sized),
    rooms: site.use === "hotel" && !site.nearStation && !qualifying(site, R.HOTEL_ROAD) ? R.HOTEL_ROOMS : Infinity,
    at(buildingHeight, top) {
      const key = size === "big" ? "big" : `${R.neighbourSetback(buildingHeight)}/${R.clearSpace(buildingHeight)}`;
      if (!bases.has(key)) bases.set(key, afterSetbacks(site, size, buildingHeight, NOTHING));
      return underSlope(site, bases.get(key)!, top, NOTHING);
    },
  };
}

/** The space there would be if some rules did not exist, to show what they take away. */
export function spaceWithout(project: Project, rules: ("setbacks" | "heightSlope")[], like: Solution, count = Math.max(like.floors.length, 1)): Floor[] {
  return slicesFor(readSite(project), like.size, like.height, count, new Set(rules), Infinity);
}

const LIMITS: LimitId[] = ["far", "openSpace", "heightSlope", "setbacks", "roadWidth", "officeRoad"];

export function solve(project: Project): Solution {
  const site = readSite(project);
  const best = solveWith(site, NOTHING);
  if (best.size === "big") best.space = slicesFor(site, "big", Infinity, MAX_FLOORS, NOTHING, Infinity);
  const limits = LIMITS.map((rule) => ({ rule, gain: solveWith(site, new Set([rule])).floorArea - best.floorArea }))
    .filter(({ gain }) => gain > 1)
    .sort((a, b) => b.gain - a.gain);

  const bigAllowed = qualifying(site, R.BIG_ROAD);
  const bigBlockedBy = bigAllowed ? [] : [whyNot(site, R.BIG_ROAD)];
  return { ...best, limits, bigAllowed, bigBlockedBy };
}
