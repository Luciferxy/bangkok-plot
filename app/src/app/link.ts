import type { EdgeKind } from "../geometry/plot";
import type { Point } from "../geometry/polygon";
import type { Inputs } from "./model";

/** Packs the plot and every choice into the address, so a link opens exactly the same thing. Nothing is sent anywhere. */
export function toLink({ points, use, bonus, sides, roads }: Inputs): string {
  const q = new URLSearchParams({ p: points.map((c) => c.map((v) => Math.round(v * 10)).join(".")).join("_"), u: use });
  if (bonus) q.set("b", String(Math.round(bonus * 100)));
  if (sides.size) q.set("s", JSON.stringify([...sides]));
  if (roads.size) q.set("r", JSON.stringify([...roads]));
  return `#${q}`;
}

/** Reads a link. Returns nothing if any part of it does not make sense. */
export function fromLink(hash: string): Inputs | undefined {
  try {
    const q = new URLSearchParams(hash.replace(/^#/, "")), points = (q.get("p") ?? "").split("_").map((c) => c.split(".").map((v) => Number(v) / 10) as unknown as Point);
    if (points.length < 3 || points.length > 60 || points.some((c) => c.length !== 2 || c.some((v) => !Number.isFinite(v) || Math.abs(v) > 3000))) return undefined;
    const use = q.get("u"), bonus = [5, 10, 15, 20].includes(Number(q.get("b"))) ? Number(q.get("b")) / 100 : 0, sides = new Map<number, EdgeKind>(), roads: Inputs["roads"] = new Map();
    for (const [i, edge] of JSON.parse(q.get("s") ?? "[]")) if (Number.isInteger(i) && i >= 0 && i < points.length) {
      if (edge?.kind === "neighbour") sides.set(i, { kind: "neighbour" });
      else if (edge?.kind === "canal" && edge.width > 0 && edge.width < 200) sides.set(i, { kind: "canal", width: edge.width });
      else if (edge?.kind === "road" && typeof edge.road === "string") sides.set(i, { kind: "road", road: edge.road.slice(0, 80) });
    }
    for (const [id, road] of JSON.parse(q.get("r") ?? "[]")) if (typeof id === "string" && road) roads.set(id.slice(0, 80), { ...(road.width >= 1 && road.width <= 100 ? { width: Number(road.width) } : {}), ...(typeof road.runsThrough === "boolean" ? { runsThrough: road.runsThrough } : {}) });
    return { points, use: use === "office" || use === "hotel" ? use : "condo", ...(bonus ? { bonus } : {}), sides, roads };
  } catch {
    return undefined;
  }
}
