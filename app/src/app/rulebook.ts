import { canalSetback, clearSpace, neighbourSetback, openSpaceMinimum, roadSetback, SOURCES, type BuildingUse, type RuleSource } from "../rules/rules";
import type { Result } from "./model";

export type Reveal = "heightSlope" | "setbacks" | "far";
export interface RuleRow { title: string; value: string; note?: string; source: RuleSource; reveal?: Reveal }

const n = (v: number) => Math.round(v).toLocaleString("en"), m = (v: number) => `${Number(v.toFixed(2))} m`;

/** Every rule that applies to this plot, with its numbers worked out. */
export function rulesFor(r: Result, use: BuildingUse): RuleRow[] {
  const s = r.solution;
  if (!s) return [];
  const big = s.size === "big", rows: RuleRow[] = [], share = openSpaceMinimum(use), roads = r.roads.filter((road) => r.sides.some((side) => side.road?.id === road.id));
  rows.push({ title: "Floor area ratio", value: `8 : 1, so ${n(8 * r.area)} sq m`, source: SOURCES.far, note: SOURCES.far.ourReading, reveal: "far" });
  rows.push({ title: "Open space", value: `${n(s.openSpaceRequired)} sq m`, source: 0.04 * s.floorArea > share * r.area ? SOURCES.openRatio : SOURCES.openMinimum, note: `${share * 100}% of the plot, or 4% of the floor area if that is more.` });
  rows.push({ title: "Planted ground", value: `${n(s.openSpaceRequired / 2)} sq m`, source: SOURCES.permeable });
  rows.push({ title: "Height slope", value: roads.map((road) => `2 × (distance + ${m(Math.max(road.width, road.plannedWidth ?? 0))})`).join(" and "), source: SOURCES.heightSlope, note: "Distance is measured from the road edge to each point of the building.", reveal: "heightSlope" });
  for (const road of roads) {
    const w = Math.max(road.width, road.plannedWidth ?? 0), extra = (w - road.width) / 2, need = extra + (big ? 6 : Math.max(clearSpace(s.height), roadSetback(w)));
    rows.push({ title: `Setback from ${road.name ?? "the road"}`, value: m(need), source: big ? SOURCES.bigSetback : SOURCES.roadSetback, note: extra ? `Includes ${m(extra)} for the planned widening to ${m(w)}.` : undefined, reveal: "setbacks" });
  }
  if (r.sides.some((side) => side.edge.kind === "neighbour")) rows.push({ title: "Distance to neighbours", value: m(big ? 6 : Math.max(clearSpace(s.height), neighbourSetback(s.height))), source: big ? SOURCES.bigSetback : SOURCES.neighbour, note: big ? undefined : SOURCES.neighbour.ourReading, reveal: "setbacks" });
  for (const width of new Set(r.sides.flatMap((side) => (side.edge.kind === "canal" ? [side.edge.width] : [])))) rows.push({ title: "Setback from the canal", value: m(big ? 6 : Math.max(clearSpace(s.height), canalSetback(width))), source: big ? SOURCES.bigSetback : SOURCES.canal, reveal: "setbacks" });
  rows.push({ title: "High-rise or over 10,000 sq m", value: s.bigAllowed ? "Allowed here" : "Not allowed here", source: SOURCES.bigRoad, note: s.bigBlockedBy[0] });
  return rows;
}

/** Whether a project this size needs an environmental report. From the architects' association's summary of the notices. */
export function needsEnvironmentalReport(use: BuildingUse, rooms: number, floorArea: number, height: number): string | undefined {
  if (use === "office") return height >= 23 || floorArea >= 10000 ? "Needs an environmental report (EIA): offices of 23 m or 10,000 sq m and up." : undefined;
  return rooms >= 80 || floorArea >= 4000 ? `Needs an environmental report (EIA): ${use === "condo" ? "condos" : "hotels"} of 80 ${use === "condo" ? "homes" : "rooms"} or 4,000 sq m and up.` : undefined;
}
