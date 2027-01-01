import type { Option } from "../designs/generate";
import { farLimit, hotelBlockedBy } from "../envelope/solve";
import { BONUS_MAX, clearSpace, canalSetback, neighbourSetback, openSpaceMinimum, rainwaterFor, roadSetback, SOURCES, type BuildingUse, type RuleSource } from "../rules/rules";
import { STATION_LIMIT, type Result } from "./model";

export interface RuleRow {
  title: string;
  /** What the rule asks for on this plot. */
  value: string;
  /** What the chosen design does, taken from the separate checker. */
  now?: { text: string; pass: boolean };
  note?: string;
  source?: RuleSource;
  /** The step of the walkthrough that shows this rule. */
  step?: number;
}
export interface RuleGroup { title: string; rows: RuleRow[] }

const n = (v: number) => Math.round(v).toLocaleString("en"), m = (v: number) => `${Number(v.toFixed(2))} m`;

/** Every rule in RESEARCH.md that applies to this plot, with live numbers. */
export function rulesFor(r: Result, use: BuildingUse, option?: Option): RuleGroup[] {
  const s = r.solution, p = r.project;
  if (!s || !p) return [];
  const big = s.size === "big", share = openSpaceMinimum(use), roads = r.roads.filter((road) => r.sides.some((side) => side.road?.id === road.id)), far = farLimit(p), design = option?.design;
  const now = (...ids: string[]) => { const c = option?.checks.find((x) => ids.some((id) => x.id.startsWith(id))); return c && { text: c.got, pass: c.pass }; };
  const width = (road: { width: number; plannedWidth?: number }) => Math.max(road.width, road.plannedWidth ?? 0), near = !!r.station && r.station.distance <= STATION_LIMIT;
  const wideRoad = (w: number) => roads.some((road) => road.width >= w && road.runsThrough);

  const shape: RuleRow[] = [
    { title: "High-rise or over 10,000 sq m", value: s.bigAllowed ? "Allowed here" : "Not allowed here", source: SOURCES.bigRoad, note: s.bigBlockedBy[0] ?? "Needs 12 m of frontage on a road at least 10 m wide. Above 30,000 sq m, 18 m wide.", now: now("bigRoad", "small"), step: 1 },
    ...roads.map((road): RuleRow => { const w = width(road), extra = (w - road.width) / 2; return { title: `Setback from ${road.name ?? "the road"}`, value: m(extra + (big ? 6 : Math.max(clearSpace(s.height), roadSetback(w)))), source: big ? SOURCES.bigSetback : SOURCES.roadSetback, note: extra ? `Includes ${m(extra)} for the planned widening to ${m(w)}.` : undefined, now: roads.length === 1 && !extra ? now("road") : undefined, step: 2 }; }),
    ...(r.sides.some((side) => side.edge.kind === "neighbour") ? [{ title: "Distance to neighbours", value: m(big ? 6 : Math.max(clearSpace(s.height), neighbourSetback(s.height))), source: big ? SOURCES.bigSetback : SOURCES.neighbour, note: big ? undefined : SOURCES.neighbour.ourReading, now: now("neighbour"), step: 2 }] : []),
    ...[...new Set(r.sides.flatMap((side) => (side.edge.kind === "canal" ? [side.edge.width] : [])))].map((w): RuleRow => ({ title: "Setback from the canal", value: m(big ? 6 : Math.max(clearSpace(s.height), canalSetback(w))), source: big ? SOURCES.bigSetback : SOURCES.canal, now: now("canal"), step: 2 })),
    ...(big ? [] : [{ title: "Clear space all round", value: m(clearSpace(s.height)), source: SOURCES.clearSpace, step: 2 }]),
    { title: "Height slope", value: roads.map((road) => `2 × (distance + ${m(width(road))})`).join(" and "), source: SOURCES.heightSlope, note: "Distance runs from the road edge to each point of the building.", now: now("slope"), step: 3 },
    ...(roads.length > 1 ? [{ title: "Two unequal roads", value: "The wider road may set the height", source: SOURCES.corner, note: `${SOURCES.corner.says}. ${SOURCES.corner.ourReading ?? ""}`, step: 3 }] : []),
    { title: "Open space", value: `${n(s.openSpaceRequired)} sq m`, source: 0.04 * s.floorArea > share * r.area ? SOURCES.openRatio : SOURCES.openMinimum, note: `${share * 100}% of the plot, or 4% of the floor area if that is more.`, now: now("open"), step: 4 },
    { title: "Planted ground", value: `${n(s.openSpaceRequired / 2)} sq m`, source: SOURCES.permeable, now: now("permeable"), step: 4 },
    { title: "Floor area ratio", value: `${Number(far.toFixed(1))} : 1, so ${n(far * r.area)} sq m`, source: SOURCES.far, note: SOURCES.far.ourReading, now: now("far"), step: 5 },
    { title: "Floor area bonus", value: p.bonus ? `+${Math.round(p.bonus * 100)}%` : `None. Up to +${BONUS_MAX * 100}% is possible`, source: SOURCES.bonus, note: p.bonus ? `For example, store ${n(rainwaterFor(p.bonus, r.area))} cubic metres of rainwater, or certify a green building.` : "Choose one under Building type to see its effect.", step: 5 },
  ];
  const inside: RuleRow[] = [
    { title: "Parking", value: design ? `${design.carsNeeded} spaces` : "By room count", source: SOURCES.parking, note: SOURCES.parking.says + ".", now: now("cars"), step: 6 },
    { title: "Front of the building", value: "Faces a road, or open space in front", source: SOURCES.front, now: now("front"), step: 6 },
    ...(big ? [{ title: "Fire lane", value: "6 m all round", source: SOURCES.fireLane, note: "No planting is counted inside it.", step: 6 }, { title: "Fire engine access", value: "Clear strip 12 m wide", source: SOURCES.access, now: now("access"), step: 6 }] : []),
    { title: "Floor to floor height", value: `At least ${use === "office" ? "3.0" : "2.6"} m`, source: SOURCES.storey, now: now("storey"), step: 6 },
    ...(use === "condo" ? [{ title: "Smallest home", value: "At least 20 sq m", source: SOURCES.homeSize, now: now("home"), step: 6 }] : []),
    ...(use === "hotel" ? [{ title: "Larger hotel", value: near || wideRoad(12) ? "Over 80 rooms allowed" : "80 rooms at most", source: SOURCES.hotelRoad, note: [hotelBlockedBy(p), SOURCES.hotelRoad.says + "."].filter(Boolean).join(" "), now: design && { text: `${n(design.rooms)} rooms`, pass: now("hotel")?.pass ?? true }, step: 6 }] : []),
    ...(use === "office" ? [{ title: "Larger office", value: near || wideRoad(12) ? "Over 10,000 sq m allowed" : "10,000 sq m at most", source: SOURCES.officeRoad, now: now("office"), step: 6 }] : []),
  ];
  const report = design && needsEnvironmentalReport(use, design.rooms, design.floorArea, design.height), widened = roads.filter((road) => width(road) > road.width);
  const around: RuleRow[] = [
    { title: "Which law applies", value: "2013 plan, still in force", note: "A new city plan is expected in late 2027 and may change these numbers." },
    { title: "Station within 500 m", value: r.station ? `${near ? "Yes" : "No"}: ${r.station.name}, ${n(r.station.distance)} m` : "None found", note: "Measured from the platform edge." },
    { title: "Planned road widening", value: widened.length ? widened.map((road) => `${road.name} to ${m(width(road))}`).join(", ") : "None on this plot", source: SOURCES.plannedRoad },
    { title: "Environmental report (EIA)", value: design ? (report ? "Needed" : "Not needed at this size") : "Depends on the design", note: report },
    { title: "Airport safety zones", value: "Not inside one", note: "Neither airport's list names this district." },
  ];
  return [{ title: "Rules that shape the building", rows: shape }, { title: "Inside and around it", rows: inside }, { title: "Also checked", rows: around }];
}

/** Whether a project this size needs an environmental report. From the architects' association's summary of the notices. */
export function needsEnvironmentalReport(use: BuildingUse, rooms: number, floorArea: number, height: number): string | undefined {
  if (use === "office") return height >= 23 || floorArea >= 10000 ? "Needs an environmental report (EIA): offices of 23 m or 10,000 sq m and up." : undefined;
  return rooms >= 80 || floorArea >= 4000 ? `Needs an environmental report (EIA): ${use === "condo" ? "condos" : "hotels"} of 80 ${use === "condo" ? "homes" : "rooms"} or 4,000 sq m and up.` : undefined;
}
