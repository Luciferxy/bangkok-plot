import type { Option } from "../designs/generate";
import { farLimit, spaceWithout, type Floor } from "../envelope/solve";
import { inset, polygonArea, regionArea, signedArea, type Region } from "../geometry/polygon";
import { canalSetback, clearSpace, FLOOR_HEIGHT, neighbourSetback, roadSetback, SOURCES, type BuildingUse, type RuleSource } from "../rules/rules";
import type { Result } from "./model";

export interface Step {
  title: string;
  /** The rule's number for this plot. */
  value: string;
  text: string;
  source?: RuleSource;
  colour: number;
  /** The space before this rule, and what is left after it. */
  before?: Floor[];
  after: Floor[];
  /** What the rule did to this plot, in numbers that do not depend on how the block was drawn. */
  effect: string;
}

export const BUILDING_STEP = 6;
const n = (v: number) => Math.round(v).toLocaleString("en"), m = (v: number) => `${Number(v.toFixed(2))} m`;
const total = (floors: Floor[]) => floors.reduce((t, f) => t + f.allowedArea, 0);

/** Builds the allowed space one rule at a time, in the order the rules bite. */
export function stepsFor(r: Result, use: BuildingUse, option: Option | undefined): Step[] {
  const s = r.solution, p = r.project;
  if (!s || !p) return [];
  const big = s.size === "big", used = s.floors.length, tall = big ? Math.min(s.space.length, used * 2) : used, storey = FLOOR_HEIGHT[use], far = farLimit(p);
  const plot: Region = [signedArea(p.plot.points) > 0 ? p.plot.points : p.plot.points.slice().reverse()], plotArea = polygonArea(p.plot.points);
  const block = (count: number): Floor[] => Array.from({ length: count }, (_, k) => ({ bottom: k * storey, top: (k + 1) * storey, allowed: plot, allowedArea: plotArea, usedArea: 0 }));

  const start = block(big ? tall : used + 5), afterRoad = block(tall), afterSetbacks = spaceWithout(p, ["heightSlope"], s, tall), afterSlope = s.space.slice(0, tall);
  // Show the open space rule as the floor plates pulled in until enough ground is left.
  const cover = s.footprint;
  let pull = 0;
  if (afterSlope.length && afterSlope[0].allowedArea > cover + 1) {
    let low = 0, high = 30;
    for (let i = 0; i < 12; i++) { const middle = (low + high) / 2; if (regionArea(inset(afterSlope[0].allowed, middle)) > cover) low = middle; else high = middle; }
    pull = high;
  }
  const afterOpen = pull ? afterSlope.map((f) => { const allowed = f.allowedArea > cover ? inset(f.allowed, pull) : f.allowed; return { ...f, allowed, allowedArea: regionArea(allowed) }; }) : afterSlope, afterFar = afterOpen.slice(0, used);

  const roads = r.roads.filter((road) => r.sides.some((side) => side.road?.id === road.id)), widest = roads.reduce((w, road) => Math.max(w, road.width), 0);
  const distances = big ? "6 m on every side" : [
    ...roads.map((road) => { const w = Math.max(road.width, road.plannedWidth ?? 0); return `${road.name ?? "road"} ${m((w - road.width) / 2 + Math.max(clearSpace(s.height), roadSetback(w)))}`; }),
    ...(r.sides.some((side) => side.edge.kind === "neighbour") ? [`neighbours ${m(Math.max(clearSpace(s.height), neighbourSetback(s.height)))}`] : []),
    ...[...new Set(r.sides.flatMap((side) => (side.edge.kind === "canal" ? [side.edge.width] : [])))].map((w) => `canal ${m(Math.max(clearSpace(s.height), canalSetback(w)))}`),
  ].join(", ");
  const first = (floors: Floor[]) => floors[0]?.allowedArea ?? 0, last = (floors: Floor[]) => floors[floors.length - 1]?.allowedArea ?? 0, nothing = "Takes nothing away here.";
  const sloped = total(afterSetbacks) - total(afterSlope) > 1, topAt = afterSlope.length ? afterSlope[afterSlope.length - 1].top : 0;
  const reached = s.far >= far - 0.01;

  return [
    { title: "Your plot", value: `${n(plotArea)} sq m`, text: "Start with everything above your land. Each rule now cuts into it.", colour: 0x8a7a55, after: start, effect: "" },
    { title: "Road width", value: big ? "Large building allowed" : "Small building only", text: big ? `The road is ${m(widest)} wide, so a building of 23 m or more is allowed here.` : `${s.bigBlockedBy[0] ?? ""} So stay under 23 m tall and under 10,000 sq m.`, source: SOURCES.bigRoad, colour: 0x2f6fa8, before: start, after: afterRoad, effect: big ? nothing : "Everything above 23 m goes." },
    { title: "Setbacks", value: distances, text: "Keep this much clear along each side of the plot.", source: big ? SOURCES.bigSetback : SOURCES.roadSetback, colour: 0xe2572b, before: afterRoad, after: afterSetbacks, effect: `Each floor shrinks from ${n(plotArea)} to ${n(first(afterSetbacks))} sq m.` },
    { title: "Height slope", value: "2 × distance to the road's far side", text: "The closer to the road, the lower the building must be.", source: SOURCES.heightSlope, colour: 0x7a4fd0, before: afterSetbacks, after: afterSlope, effect: !sloped ? nothing : afterSlope.length < afterSetbacks.length ? `No floor is possible above ${m(topAt)}.` : `At ${m(topAt)} up, a floor shrinks from ${n(last(afterSetbacks))} to ${n(last(afterSlope))} sq m.` },
    { title: "Open space", value: `${n(s.openSpaceRequired)} sq m kept open`, text: `At least half of it, ${n(s.openSpaceRequired / 2)} sq m, must be planted ground.`, source: 0.04 * s.floorArea > s.openSpaceRequired - 1 ? SOURCES.openRatio : SOURCES.openMinimum, colour: 0x5b8f3a, before: afterSlope, after: afterOpen, effect: pull ? `The largest floor shrinks from ${n(first(afterSlope))} to ${n(cover)} sq m.` : "The setbacks already leave enough open." },
    { title: "Floor area ratio", value: `${Number(far.toFixed(1))} : 1, so ${n(far * plotArea)} sq m`, text: reached ? "The total floor area runs out here, before the height does." : `Not reached. You stop at ${s.far.toFixed(1)} : 1 because of the other rules.`, source: SOURCES.far, colour: 0x0e8f86, before: afterOpen, after: afterFar, effect: reached ? `Used up at floor ${used}, ${m(s.height)} high.` : "" },
    { title: "Your building", value: option ? `${n(Math.floor(option.design.floorArea))} sq m` : "No design fits", text: option ? `${option.design.name}: fitted inside, with parking, planting and fire access. Passes all ${option.checks.length} checks.` : "The rules leave space, but no practical building fits it.", colour: 0x18211e, before: afterFar, after: afterFar, effect: "" },
  ];
}
