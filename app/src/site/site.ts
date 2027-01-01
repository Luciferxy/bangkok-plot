import type { Point, Ring } from "../geometry/polygon";

export type HeightSource = "tag" | "floors" | "google" | "google-min" | "guess";

export const HEIGHT_SOURCES: Record<HeightSource, { label: string; colour: number }> = {
  tag: { label: "Tagged height", colour: 0x1f7a5c },
  floors: { label: "Floor count × 3.2 m", colour: 0x5aa469 },
  google: { label: "Google satellite estimate, 2023", colour: 0xe0b04a },
  "google-min": { label: "Google estimate, may be taller", colour: 0xd9772b },
  guess: { label: "Unknown, shown as 6 m", colour: 0xb9b6b0 },
};

export interface Building { outline: Ring; holes: Ring[]; height: number; source: HeightSource; name?: string; box: Box }
export interface RoadPiece {
  kind: string; name?: string; line: Ring;
  /** Estimated or tagged width of the whole road. */
  width: number; widthSource: "tag" | "estimate";
  /** Width to draw this line, when a road is mapped as two one-way lines. */
  drawWidth: number;
  plannedWidth?: number; bridge: boolean;
}
export interface Canal { name: string; width: number; widthSource: "tag" | "estimate"; line: Ring }
export interface Rail { raised: boolean; line: Ring }
export interface Station { name: string; at: Point }
export type Box = [west: number, south: number, east: number, north: number];

export interface Site {
  zone: Ring; extent: Box; buildings: Building[]; roads: RoadPiece[]; canals: Canal[]; water: Ring[]; green: Ring[];
  rails: Rail[]; platforms: Ring[]; stations: Station[]; credits: string[];
}

interface RawSite {
  zone: number[]; extent: number[]; credits: string[];
  buildings: { h: number; s: HeightSource; p: number[]; i?: number[][]; n?: string }[];
  roads: { k: string; w: number; d?: number; t: "tag" | "estimate"; p: number[]; n?: string; f?: number; b?: number }[];
  canals: { n: string; w: number; t: "tag" | "estimate"; p: number[] }[];
  water: number[][]; green: number[][]; platforms: number[][];
  rails: { k: string; b: number; u: number; p: number[] }[];
  stations: { n: string; p: number[] }[];
}

const ring = (flat: number[]): Ring => {
  const points: Ring = [];
  for (let i = 0; i < flat.length; i += 2) points.push([flat[i] / 10, flat[i + 1] / 10]);
  return points;
};

export function boxOf(points: Ring): Box {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of points) { w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y); }
  return [w, s, e, n];
}

export function readSite(raw: RawSite): Site {
  return {
    zone: ring(raw.zone),
    extent: raw.extent.map((v) => v / 10) as Box,
    credits: raw.credits,
    buildings: raw.buildings.map((b) => {
      const outline = ring(b.p);
      return { outline, holes: (b.i ?? []).map(ring), height: b.h, source: b.s, name: b.n, box: boxOf(outline) };
    }),
    roads: raw.roads.map((r) => ({ kind: r.k, name: r.n, line: ring(r.p), width: r.w, widthSource: r.t, drawWidth: r.d ?? r.w, plannedWidth: r.f, bridge: !!r.b })),
    canals: raw.canals.map((c) => ({ name: c.n, width: c.w, widthSource: c.t, line: ring(c.p) })),
    water: raw.water.map(ring),
    green: raw.green.map(ring),
    rails: raw.rails.filter((r) => !r.u).map((r) => ({ raised: r.k !== "rail" && !!r.b, line: ring(r.p) })),
    platforms: raw.platforms.map(ring),
    stations: raw.stations.map((s) => ({ name: s.n, at: ring(s.p)[0] })),
  };
}

export async function loadSite(): Promise<Site> {
  const response = await fetch("/site/site.json");
  if (!response.ok) throw new Error(`The map data did not load (${response.status}).`);
  return readSite(await response.json());
}
