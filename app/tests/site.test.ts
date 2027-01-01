import { describe, expect, test } from "vitest";
import { EXAMPLES } from "../src/app/examples";
import { Model, type Inputs } from "../src/app/model";
import { contains, type EdgeKind } from "../src/geometry/plot";
import { distanceToSegment, polygonArea, type Point, type Ring } from "../src/geometry/polygon";
import text from "../public/site/site.json?raw";
import { boxOf, HEIGHT_SOURCES, readSite } from "../src/site/site";

const site = readSite(JSON.parse(text));
const model = new Model(site);
const ask = (points: Ring, more: Partial<Inputs> = {}) => model.evaluate({ points, use: "condo", sides: new Map(), roads: new Map(), ...more });
const road = (name: string) => site.roads.filter((r) => r.name === name);
/** A plot beside a named road: `along` metres of frontage, `deep` metres back, on the given side. */
function beside(line: Ring, offset: number, along: number, deep: number, side: 1 | -1): Ring {
  let i = 0;
  for (let k = 0; k + 1 < line.length; k++) if (Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]) > Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])) i = k;
  const [a, b] = [line[i], line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, m = l / 2;
  const at = (s: number, t: number): Point => [a[0] + ux * (m + s) - uy * side * (offset + t), a[1] + uy * (m + s) + ux * side * (offset + t)];
  return [at(-along / 2, 0), at(along / 2, 0), at(along / 2, deep), at(-along / 2, deep)];
}

describe("site data", () => {
  test("every building has a shape, a believable height and a labelled source", () => {
    expect(site.buildings.length).toBeGreaterThan(10000);
    for (const b of site.buildings) {
      expect(b.outline.length).toBeGreaterThanOrEqual(3);
      expect(polygonArea(b.outline)).toBeGreaterThan(5);
      expect(b.height).toBeGreaterThan(0);
      expect(b.height).toBeLessThan(320);
      expect(HEIGHT_SOURCES[b.source]).toBeDefined();
    }
  });
  test("estimated widths never unlock a tower on a side street", () => {
    for (const r of site.roads) if (r.widthSource === "estimate" && !["motorway", "trunk", "primary", "secondary"].includes(r.kind)) expect(r.width, r.name).toBeLessThan(10);
  });
  test("the two planned widenings are on the right sois", () => {
    expect([...new Set(site.roads.filter((r) => r.plannedWidth).map((r) => r.name))].sort()).toEqual(["Soi Sukhumvit 39", "Soi Sukhumvit 49", "Soi Sukhumvit 49/11", "Soi Sukhumvit 49/4", "Soi Thong Lo 13"]);
    const lengthOf = (rs: typeof site.roads) => rs.reduce((t, r) => t + r.line.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - r.line[i - 1][0], p[1] - r.line[i - 1][1]) : 0), 0), 0);
    const widened = lengthOf(road("Soi Sukhumvit 49").filter((r) => r.plannedWidth));
    expect(widened).toBeGreaterThan(230); // the plan says about 260 m
    expect(widened).toBeLessThan(290);
  });
});

describe("what each side faces", () => {
  test("the examples work and face what their names say", () => {
    for (const { points } of EXAMPLES) {
      const r = ask(points);
      expect(r.problem).toBeUndefined();
      expect(r.solution!.floorArea).toBeGreaterThan(3000);
      expect(r.warnings.filter((w) => /zone|covers/.test(w))).toEqual([]);
    }
    expect(ask(EXAMPLES[0].points).sides[0].label).toBe("Soi Sukhumvit 55");
    expect(ask(EXAMPLES[1].points).sides.map((s) => s.label)).toContain("Soi Sukhumvit 31");
    expect(ask(EXAMPLES[2].points).sides.map((s) => s.label)).toContain("Soi Sukhumvit 39");
  });
  test("only the side along the road faces it, drawn either way round", () => {
    const line = road("Soi Sukhumvit 39")[0].line;
    const plot = beside(line, 4.5, 30, 25, 1);
    for (const points of [plot, plot.slice().reverse()]) expect(ask(points).sides.filter((s) => s.label === "Soi Sukhumvit 39")).toHaveLength(1);
  });
  test("a plot on the boundary road is not called doubtful, but one by an unmarked edge is", () => {
    expect(ask(EXAMPLES[0].points).warnings.join()).not.toMatch(/zone edge/);
    const far = ask(EXAMPLES[1].points.map(([x, y]): Point => [x + 4000, y]));
    expect(far.warnings.join()).toMatch(/outside zone/);
    expect(far.problem).toMatch(/public road/);
  });
  test("the user's word beats the map", () => {
    const { points } = EXAMPLES[1], sides = new Map<number, EdgeKind>([[0, { kind: "neighbour" }]]), first = ask(points).sides.findIndex((s) => s.edge.kind === "road");
    expect(ask(points, { sides: new Map([[first, { kind: "neighbour" }]]) }).problem).toMatch(/public road/);
    expect(ask(points, { sides }).sides[0].chosen).toBe(true);
    const before = ask(points), id = before.sides[first].road!.id;
    const after = ask(points, { roads: new Map([[id, { width: 12, runsThrough: true }]]) });
    expect(before.solution!.size).toBe("small");
    expect(after.solution!.size).toBe("big");
    expect(after.solution!.floorArea).toBeCloseTo(8 * after.area, 1);
  });
  test("drawing over a road is pointed out", () => {
    const line = road("Soi Sukhumvit 39")[0].line;
    expect(ask(beside(line, -15, 30, 30, 1)).warnings.join()).toMatch(/covers part of .*Soi Sukhumvit 39/);
  });
  test("Soi 39 warns about widening", () => expect(ask(EXAMPLES[2].points).warnings.join()).toMatch(/widened to 16 m/));
});

test("plots dropped anywhere in the zone always give an answer or a reason", () => {
  let seed = 11, answers = 0, reasons = 0, slowest = 0;
  const random = (low: number, high: number) => { seed = (seed * 48271) % 2147483647; return low + (high - low) * (seed / 2147483647); };
  const [w, s, e, n] = boxOf(site.zone);
  for (let i = 0; i < 400; i++) {
    const x = random(w, e), y = random(s, n);
    if (!contains(site.zone, [x, y])) continue;
    const corners = 3 + Math.floor(random(0, 8)), size = random(10, 60), points = Array.from({ length: corners }, (_, k): Point => { const a = ((k + random(0, 0.8)) / corners) * 2 * Math.PI, r = size * random(0.4, 1); return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
    const began = performance.now(), r = ask(points, { use: (["condo", "office", "hotel"] as const)[i % 3] });
    slowest = Math.max(slowest, performance.now() - began);
    if (!r.solution) { reasons++; expect(r.problem!.length).toBeGreaterThan(10); continue; }
    answers++;
    expect(r.solution.far).toBeLessThanOrEqual(8 + 1e-9);
    for (const floor of r.solution.space) for (const p of floor.allowed.flat()) expect(contains(points, p) || points.some((c, k) => distanceToSegment(p, c, points[(k + 1) % corners]) < 0.01)).toBe(true);
  }
  expect(answers).toBeGreaterThan(40);
  expect(reasons).toBeGreaterThan(20);
  expect(slowest).toBeLessThan(150);
});
