import { briefFor, type Brief, type Project, type Solution } from "../envelope/solve";
import { bestRectangle, shorten } from "../geometry/rectangle";
import { cutAway, inset, overlap, plainer, regionArea, signedArea, stripAround, type Point, type Region } from "../geometry/polygon";
import { BIG_SETBACK, BONUS_STEPS, FAR_MAX, FLOOR_HEIGHT, OPEN_SPACE_RATIO, openSpaceMinimum } from "../rules/rules";
import { carsNeeded, checkDesign, frontSpace, type Check } from "./check";
import { AREA_PER_CAR, DAYLIGHT_DEPTH, PARAPET, ROOMS, type Design, type DesignFloor } from "./design";

export interface Option { design: Design; checks: Check[] }

const PARKING_FLOOR = 3;
const MAX_FLOORS = 70;
/** A floor narrower than this cannot hold a corridor with rooms. */
const MIN_WIDTH = 8;

const area = regionArea;
const wide = (region: Region, width: number) => inset(region, width / 2).length > 0;

/** The largest single piece of a shape, with its holes. */
function largest(region: Region): Region {
  const outers = region.filter((r) => signedArea(r) > 0);
  if (outers.length <= 1) return region;
  const best = outers.reduce((a, b) => (signedArea(b) > signedArea(a) ? b : a));
  return overlap(region, [best]);
}

/** Ground that can be planted: clear of the building, and of the fire lane around a large one. */
function plantable(brief: Brief, base: Region, big: boolean): Region {
  const distance = big ? BIG_SETBACK : 1;
  return cutAway([brief.plot.points], [...inset(base.filter((r) => signedArea(r) > 0), -distance - 0.02)]).filter((r) => Math.abs(signedArea(r)) > 4);
}

/** Pulls the ground floor in until the plot keeps enough open and planted land. */
function fitBase(brief: Brief, allowed: Region, floorArea: number, big: boolean): Region | undefined {
  const open = Math.max(openSpaceMinimum(brief.use) * brief.area, OPEN_SPACE_RATIO * floorArea) * 1.002;
  const known = bases.get(allowed) ?? bases.set(allowed, new Map()).get(allowed)!;
  if (!known.has(open)) known.set(open, pullIn(brief, allowed, open, big));
  return known.get(open);
}
/** Ground floors already worked out. Every plan starts from the same one. A piece of land belongs to one size of building. */
const bases = new WeakMap<Region, Map<number, Region | undefined>>();

function pullIn(brief: Brief, allowed: Region, open: number, big: boolean): Region | undefined {
  const fits = (r: Region) => area(r) <= brief.area - open && area(plantable(brief, r, big)) >= open / 2;
  const start = largest(allowed);
  if (!start.length) return undefined;
  if (fits(start)) return start;
  let low = 0, high = 24;
  for (let i = 0; i < 9; i++) { const middle = (low + high) / 2, r = largest(inset(start, middle)); if (r.length && !fits(r)) low = middle; else high = middle; }
  const result = largest(inset(start, high));
  return result.length && fits(result) ? result : undefined;
}

type Side = [Point, Point];
const sidesOf = (brief: Brief): Side[] => brief.plot.points.map((p, i) => [p, brief.plot.points[(i + 1) % brief.plot.points.length]]);

/**
 * Most buildings simply face the road. Where the frontage is too short for that, the law wants a deep open space
 * in front instead, so this tries leaving 12 m clear along the road, then along each of the longest sides, then a shallower building.
 */
function withFront(brief: Brief, allowed: Region, shape: (allowed: Region) => Region | undefined): Region | undefined {
  const sides = sidesOf(brief), road = sides.filter((_, i) => brief.plot.edges[i].kind === "road"), length = ([a, b]: Side) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const good = (base: Region | undefined) => !!base && frontSpace(base, road, sides, 4)[2];
  const first = shape(allowed);
  if (!first || good(first)) return first;
  for (const clear of [road, ...sides.slice().sort((a, b) => length(b) - length(a)).slice(0, 2).map((s) => [s])]) {
    const base = shape(cutAway(allowed, clear.map(([a, b]) => stripAround(a, b, 12.1))));
    if (good(base)) return base;
  }
  // A short street front on a deep plot: stop the building earlier and leave a garden behind it.
  for (const depth of [44, 34, 26, 20]) {
    const base = shape(overlap(allowed, road.map(([a, b]) => stripAround(a, b, depth))));
    if (good(base)) return base;
  }
  return undefined;
}

interface Plan { id: Design["id"]; name: string; idea: string; base(allowed: Region, big: boolean): Region | undefined; /** The upper floors, given the land they may use and how much area is left. */ tower(stack: Stack): Region[]; /** Stay under this floor area and height, with only small homes. */ modest?: { area: number; height: number } }
interface Stack { brief: Brief; base: Region; from: number; storey: number; most: number; left: number; height: number; big: boolean }

const lands = new WeakMap<Brief["at"], Map<string, Region>>();
/** The land a floor may use, remembered because every design asks for the same heights. */
function land(s: Pick<Stack, "brief" | "height">, top: number): Region {
  const known = lands.get(s.brief.at) ?? lands.set(s.brief.at, new Map()).get(s.brief.at)!, key = `${s.height}/${top.toFixed(2)}`;
  return known.get(key) ?? known.set(key, plainer(s.brief.at(s.height, top + PARAPET))).get(key)!;
}

/** The smallest floor worth building. */
const plate = (big: boolean) => (big ? 180 : 95);

/** Upper floors that step back in groups as the height slope requires. */
function terraces(s: Stack): Region[] {
  const group = s.big ? 4 : 2, start = s.big ? 1.5 : 0;
  const build = (pull: number, most = s.most) => {
    const floors: Region[] = [], within = inset(s.base, start + pull);
    let sum = 0;
    while (floors.length < most && sum < s.left) {
      const count = Math.min(group, most - floors.length), top = s.from + (floors.length + count) * s.storey, region = largest(overlap(within, land(s, top))), each = area(region);
      if (each < plate(s.big) || !wide(region, MIN_WIDTH)) break;
      for (let k = 0; k < count && sum < s.left; k++) { floors.push(region); sum += each; }
    }
    return { floors, sum };
  };
  const first = build(0);
  if (first.sum <= s.left) return first.floors;
  // One floor too many: slim every floor a little so the total lands just under the limit.
  let low = 0, high = 6, best = first.floors.slice(0, -1);
  const wanted = first.floors.length;
  for (let i = 0; i < 9; i++) {
    const middle = (low + high) / 2, { floors, sum } = build(middle, wanted);
    if (sum > s.left) low = middle;
    else { high = middle; if (floors.length >= wanted - 1 && sum > best.reduce((t, r) => t + area(r), 0)) best = floors; }
  }
  return best;
}

/** Identical floors. Finds the height where enough of them fit, since taller floors have less room near the road. */
function repeated(s: Stack, shape: (region: Region) => Region | undefined, trim: (r: Region, share: number) => Region = (r) => r): Region[] {
  let best: { floors: number; region: Region; total: number } | undefined, count = Math.max(1, Math.min(s.most, Math.ceil(s.left / Math.max(1, area(s.base)))));
  for (let i = 0; i < 7; i++) {
    const region = shape(largest(overlap(s.base, land(s, s.from + count * s.storey)))), each = region ? area(region) : 0;
    if (!region || each < plate(s.big)) { if (count <= 1) break; count = Math.max(1, Math.floor(count * 0.7)); continue; }
    const total = Math.min(s.left, each * count);
    if (!best || total > best.total + 1) best = { floors: count, region, total };
    const needed = Math.min(s.most, Math.ceil(s.left / each - 1e-9));
    if (needed <= count) break;
    count = needed;
  }
  if (!best) return [];
  const each = area(best.region), over = (each * best.floors) / s.left;
  let region = best.region, floors = best.floors;
  if (over > 1) { region = trim(region, 1 / over - 1e-6); if (area(region) * floors > s.left) floors = Math.floor(s.left / area(region)); }
  return Array.from({ length: floors }, () => region);
}

const slab = (depths: number[], longest: number) => (region: Region): Region | undefined => { const r = region.length ? bestRectangle(region, depths, longest) : undefined; return r && [r]; };
const trimSlab = (r: Region, share: number): Region => [shorten(r[0], share)];
const COURT_WING = 15;
function court(region: Region): Region | undefined {
  const gap = largest(inset(region, COURT_WING)).filter((r) => signedArea(r) > 0);
  return gap.length && area(gap) >= 110 && wide(gap, 8) ? cutAway(region, gap) : undefined;
}

const PLANS: Plan[] = [
  { id: "most", name: "Stepped tower", idea: "Follows the allowed space and steps back with the height slope.", base: (a) => a, tower: terraces },
  { id: "slim", name: "Slim tower", idea: "A regular slab on a podium, shallow enough to bring daylight in.", base: (a) => { const r = bestRectangle(a, [16, 20, 24, 28, 32, 36, 40, 46, 54]); return r && [r]; }, tower: (s) => repeated(s, slab([15, 17, 19, 21], 56), trimSlab) },
  { id: "court", name: "Courtyard", idea: "Wings around a garden above the parking.", base: (a) => a, tower: (s) => repeated(s, court) },
  { id: "garden", name: "Garden tower", idea: "A small footprint, with the rest of the plot kept green.", base: (a) => { const r = bestRectangle(a, [17, 19, 21, 23], 52); return r && [r]; }, tower: (s) => repeated(s, (r) => (area(s.base) - area(r) < 1 ? s.base : slab([15, 17, 19, 21, 23], 52)(r)), trimSlab) },
  // Above 2,000 sq m, or 1,000 sq m from 15 m tall, a building is "large" and owes a parking space per 120 sq m. This stays below that.
  { id: "low", name: "Low-rise", idea: "Kept under 2,000 sq m and 15 m, so far less parking is required.", base: (a) => a, tower: terraces, modest: { area: 1995, height: 14.9 } },
];

function make(plan: Plan, whole: Brief, size: Design["size"]): Design | undefined {
  const brief = plan.modest ? { ...whole, cap: Math.min(whole.cap, plan.modest.area) } : whole, share = plan.modest ? 0 : ROOMS[whole.use].large;
  const big = size === "big", storey = FLOOR_HEIGHT[brief.use], ground = big ? 5 : 3.5, limit = plan.modest?.height ?? (big ? Infinity : 23 - 0.01), target = big ? Infinity : limit, kinds = ROOMS[brief.use];
  let result: Design | undefined;
  for (let parking = 0; parking <= 14; parking++) {
    const from = ground + parking * PARKING_FLOOR, most = Math.min(MAX_FLOORS, Math.floor((limit - from) / storey));
    if (most < 1) break;
    const base = withFront(brief, land({ brief, height: target }, from), (allowed) => { const fitted = fitBase(brief, allowed, brief.cap, big); return fitted && plan.base(fitted, big); });
    if (!base || area(base) < plate(big) || !wide(base, MIN_WIDTH)) break;
    const each = area(base), left = brief.cap - each * (1 + parking);
    if (left < plate(big)) break;
    // Skip ahead if this little parking clearly cannot be enough for a building this size.
    const possible = Math.min(brief.cap, each * (1 + parking + most), each * (1 + parking) + (Number.isFinite(brief.rooms) ? (brief.rooms * kinds.size) / kinds.efficiency : Infinity));
    if (!plan.modest && (parking + 0.5) * each < (possible / 120) * AREA_PER_CAR * 0.55) continue;
    // Where the road is too narrow for a larger hotel, stop at the area that 80 rooms need.
    const roomy = Number.isFinite(brief.rooms) ? ((brief.rooms + 0.5) * kinds.size) / kinds.efficiency : Infinity;
    const upper = plan.tower({ brief, base, from, storey, most, left: Math.min(left, roomy), height: target, big });
    if (!upper.length) break;

    const floors: DesignFloor[] = [{ kind: "ground", bottom: 0, top: ground, outline: base, area: each }];
    for (let k = 0; k < parking; k++) floors.push({ kind: "parking", bottom: ground + k * PARKING_FLOOR, top: ground + (k + 1) * PARKING_FLOOR, outline: base, area: each });
    upper.forEach((outline, k) => floors.push({ kind: "rooms", bottom: from + k * storey, top: from + (k + 1) * storey, outline, area: area(outline) }));
    const roomArea = upper.reduce((t, r) => t + area(r), 0), floorArea = floors.reduce((t, f) => t + f.area, 0), rooms = Math.floor((roomArea * kinds.efficiency) / kinds.size), height = floors[floors.length - 1].top;
    const need = carsNeeded(brief.use, rooms, Math.ceil(rooms * share), roomArea, floorArea, height), spaces = Math.floor(((parking + 0.5) * each) / AREA_PER_CAR);
    result = { id: plan.id, name: big ? plan.name : plan.name.replace("tower", "block"), idea: plan.idea, size, floors, height, planting: [], floorArea, footprint: each, rooms, largeRooms: Math.ceil(rooms * share), roomArea, smallestHome: 35, carsNeeded: need, carSpaces: spaces, daylight: 0 };
    if (spaces >= need) break;
  }
  if (!result || result.carSpaces < result.carsNeeded) return undefined;
  result.planting = plantable(brief, result.floors[0].outline, big);
  let dark = 0, seen: Region | undefined, core = 0;
  for (const f of result.floors) if (f.kind === "rooms") { if (f.outline !== seen) { seen = f.outline; core = area(inset(f.outline, DAYLIGHT_DEPTH)); } dark += core; }
  result.daylight = 1 - dark / result.roomArea;
  const roof = result.floors[result.floors.length - 1].outline, top = result.height + 3.4, room = bestRectangle(overlap(inset(roof, 2.5), brief.at(target, top)), [6, 8], 13, 6);
  if (room) result.plant = { outline: [room], top };
  return result;
}

/**
 * The floor areas to design for, largest first. A design made for the full allowance keeps open land and parking for all of it,
 * even if the height slope stops it earlier, and can end up smaller. A bonus is a choice, so every smaller allowance is legal too.
 * `quick` tries only the full allowance and the one without a bonus.
 */
const allowances = (project: Project, brief: Brief, quick: boolean) => [...new Set([brief.cap, ...(quick ? [0] : BONUS_STEPS).filter((b) => b < (project.bonus ?? 0)).map((b) => Math.min(brief.cap, FAR_MAX * (1 + b) * brief.area))])].sort((a, b) => b - a);

/** The largest version of one plan that passes, or else one that does not. */
function bestOf(plan: Plan, project: Project, brief: Brief, size: Design["size"], quick: boolean): Option | undefined {
  let best: Option | undefined, failed: Option | undefined;
  for (const cap of allowances(project, brief, quick)) {
    if (best && best.design.floorArea >= cap) break;
    const design = make(plan, { ...brief, cap }, size);
    if (!design || (best && design.floorArea <= best.design.floorArea + 0.01)) continue;
    const option = { design, checks: checkDesign(project, design) };
    if (option.checks.every((c) => c.pass)) best = option;
    else failed ??= option;
  }
  return best ?? failed;
}

/** Designs that pass every check. `dropped` lists any that did not, for testing. */
export function generate(project: Project, solution: Solution, quick = false): { options: Option[]; dropped: Option[] } {
  const options: Option[] = [], dropped: Option[] = [];
  const sizes: Design["size"][] = solution.size === "big" ? ["big", "small"] : ["small"];
  for (const size of sizes) {
    const brief = briefFor(project, size);
    for (const plan of PLANS) {
      if ((plan.modest && (size !== "small" || options.length >= 2)) || options.some((o) => o.design.id === plan.id) || (plan.id === "garden" && options.some((o) => o.design.id === "court"))) continue;
      const option = bestOf(plan, project, brief, size, quick);
      if (!option) continue;
      (option.checks.every((c) => c.pass) ? options : dropped).push(option);
    }
    if (options.length >= 2) break;
  }
  return { options, dropped };
}
