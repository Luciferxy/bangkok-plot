import type { Mesh } from "three";
import { describe, expect, test } from "vitest";
import text from "../public/site/site.json?raw";
import { EXAMPLES } from "../src/app/examples";
import { fromLink, toLink } from "../src/app/link";
import { Model, mostFloorArea, type Inputs } from "../src/app/model";
import { rulesFor } from "../src/app/rulebook";
import { stepsFor } from "../src/app/steps";
import { generate } from "../src/designs/generate";
import { solve, spaceWithout, type Project } from "../src/envelope/solve";
import { contains, type EdgeKind, type Road } from "../src/geometry/plot";
import type { Point, Ring } from "../src/geometry/polygon";
import { Building } from "../src/scene/building";
import { boxOf, readSite } from "../src/site/site";

const site = readSite(JSON.parse(text)), model = new Model(site), building = new Building();
const N: EdgeKind = { kind: "neighbour" }, F: EdgeKind = { kind: "road", road: "front" };
const road = (width: number, more: Partial<Road> = {}): Road => ({ id: "front", width, runsThrough: true, ...more });
const facing = (points: Ring, edges: EdgeKind[], roads: Road[], use: Project["use"] = "condo"): Project => ({ plot: { points, edges }, roads, use });

/** Solves, designs and builds the 3D model, and fails on anything that is not a real number. */
function everything(p: Project) {
  const s = solve(p), g = generate(p, s);
  expect(Number.isFinite(s.floorArea)).toBe(true);
  for (const o of g.options) {
    expect(o.checks.filter((c) => !c.pass)).toEqual([]);
    for (const c of o.checks) expect(`${c.need} ${c.got}`).not.toMatch(/NaN|Infinity|undefined/);
    building.show(o.design, p.use);
    building.group.traverse((x) => { const a = (x as Mesh).geometry?.getAttribute("position"); if (a) for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) throw new Error(`bad number in the 3D model of ${o.design.name}`); });
  }
  return { s, ...g };
}

describe("awkward shapes", () => {
  const spike = (n: number): Ring => Array.from({ length: n }, (_, i): Point => { const a = (i / n) * 2 * Math.PI, r = i % 2 ? 26 : 48; return [r * Math.cos(a), r * Math.sin(a)]; });
  const cases: [string, Ring, number[]][] = [
    ["triangle", [[0, 0], [60, 0], [20, 55]], [0]],
    ["L-shape", [[0, 0], [60, 0], [60, 25], [25, 25], [25, 60], [0, 60]], [0]],
    ["U-shape", [[0, 0], [70, 0], [70, 60], [48, 60], [48, 22], [22, 22], [22, 60], [0, 60]], [0]],
    ["very thin", [[0, 0], [120, 0], [120, 14], [0, 14]], [0]],
    ["needle-sharp corner", [[0, 0], [90, 0], [88, 6], [0, 50]], [0]],
    ["24-point star", spike(24), [0, 1]],
    ["flag lot", [[0, 0], [13, 0], [13, 30], [50, 30], [50, 80], [0, 80]], [0]],
    ["straight-line corners", [[0, 0], [20, 0], [40, 0], [40, 25], [40, 50], [20, 50], [0, 50], [0, 25]], [0, 1]],
    ["nearly repeated corner", [[0, 0], [40, 0], [40.001, 0.001], [40, 50], [0, 50]], [0]],
  ];
  test.each(cases)("%s", (_, points, front) => {
    for (const width of [6, 12, 30]) for (const use of ["condo", "office"] as const) everything(facing(points, points.map((_, i) => (front.includes(i) ? F : N)), [road(width)], use));
  });
  test("tiny and enormous", () => {
    expect(everything(facing([[0, 0], [7, 0], [7, 7], [0, 7]], [F, N, N, N], [road(6)])).options).toEqual([]);
    const big = everything(facing([[0, 0], [300, 0], [300, 260], [0, 260]], [F, N, N, N], [road(40)]));
    expect(big.s.far).toBeLessThanOrEqual(8 + 1e-9);
  });
  test("roads on two sides, all sides, and a canal behind", () => {
    const box: Ring = [[0, 0], [45, 0], [45, 55], [0, 55]], side: EdgeKind = { kind: "road", road: "side" };
    everything(facing(box, [F, side, N, N], [road(20), road(6, { id: "side" })]));
    everything(facing(box, [F, N, side, N], [road(20), road(8, { id: "side" })]));
    everything(facing(box, [F, F, F, F], [road(12)]));
    everything(facing(box, [F, N, { kind: "canal", width: 16 }, N], [road(8)]));
  });
});

describe("exactly on a legal line", () => {
  const at = (width: number, w: number, d: number, use: Project["use"] = "condo") => everything(facing([[0, 0], [w, 0], [w, d], [0, d]], [F, N, N, N], [road(width)], use));
  test("road of 10 m and frontage of 12 m qualify; a hair less does not", () => {
    expect(at(10, 12, 60).s.bigAllowed).toBe(true);
    expect(at(9.999, 12, 60).s.bigAllowed).toBe(false);
    expect(at(10, 11.999, 60).s.bigAllowed).toBe(false);
  });
  test("no small building ever reaches 23 m or 10,000 sq m", () => {
    for (const [w, d] of [[40, 50], [60, 60], [90, 90], [45, 52]]) for (const { design: x } of at(8, w, d).options) { expect(x.height).toBeLessThan(23); expect(x.floorArea).toBeLessThan(10000); }
  });
});

test("hundreds of plots in the real zone, all the way to 3D", () => {
  let seed = 77, built = 0, answers = 0, slowest = 0, total = 0;
  const few: string[] = [], random = (low = 0, high = 1) => { seed = (seed * 48271) % 2147483647; return low + (high - low) * (seed / 2147483647); };
  const [w, s, e, n] = boxOf(site.zone), fronts = site.roads.filter((r) => r.kind !== "service" && r.line.length > 1);
  for (let i = 0; i < 1300; i++) {
    // Start from a real road so that most plots have a frontage.
    const r = fronts[Math.floor(random(0, fronts.length))], k = Math.floor(random(0, r.line.length - 1)), a = r.line[k], b = r.line[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 15 || !contains(site.zone, a) || a[0] < w || a[0] > e || a[1] < s || a[1] > n) continue;
    const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, side = random() < 0.5 ? 1 : -1, off = r.width / 2 + random(0, 3), f = random(14, 70), d = random(18, 90);
    const local = (x: number, y: number): Point => [a[0] + ux * x - uy * side * (off + y), a[1] + uy * x + ux * side * (off + y)];
    const points = [local(0, 0), local(f, random(-1, 1)), local(f + random(-8, 12), d * random(0.4, 0.7)), local(f * random(0.7, 1.1), d), local(random(-6, 8), d * random(0.8, 1.1))];
    const use = (["condo", "office", "hotel"] as const)[i % 3], inputs: Inputs = { points, use, sides: new Map(), roads: new Map() };
    const began = performance.now(), result = model.evaluate(inputs), options = model.design(result), took = performance.now() - began;
    slowest = Math.max(slowest, took); total += took;
    expect(result.solution || result.problem).toBeTruthy();
    if (!result.solution) continue;
    answers++;
    for (const row of rulesFor(result, use, options[0]).flatMap((g) => g.rows)) expect(`${row.title} ${row.value} ${row.note ?? ""} ${row.now?.text ?? ""}`).not.toMatch(/NaN|Infinity|undefined/);
    const steps = stepsFor(result, use, options[0]);
    expect(steps).toHaveLength(7);
    for (const s of steps) { expect(`${s.value} ${s.text} ${s.effect}`).not.toMatch(/NaN|Infinity|undefined/); expect(s.after.length).toBeGreaterThan(0); }
    expect(steps[5].after.reduce((t, f) => t + f.allowedArea, 0)).toBeGreaterThan(result.solution.floorArea * 0.97);
    expect(mostFloorArea(result)).toBeLessThanOrEqual(8 * result.area + 0.01);
    for (const rule of ["setbacks", "heightSlope"] as const) expect(spaceWithout(result.project!, [rule], result.solution).length).toBeGreaterThan(0);
    if (result.solution.floorArea > 2500 && options.length < 2) few.push(`${use} ${Math.round(result.area)} sq m, ceiling ${Math.round(result.solution.floorArea)}: ${options.length}`);
    for (const o of options) { everything({ ...result.project! }); void o; break; }
    built += options.length;
  }
  console.log({ answers, built, few: few.length, sample: few.slice(0, 6), average: +(total / answers).toFixed(1), slowest: +slowest.toFixed(1) });
  expect(built).toBeGreaterThan(500);
  expect(answers).toBeGreaterThan(200);
  expect(few.length).toBeLessThan(answers * 0.02);
}, 30000);

describe("links", () => {
  test("open exactly what was shared", () => {
    for (const { points } of EXAMPLES) {
      const inputs: Inputs = { points, use: "hotel", bonus: 0.15, sides: new Map([[1, { kind: "canal", width: 9 }]]), roads: new Map([["Soi Sukhumvit 31", { width: 12, runsThrough: true }]]) };
      expect(fromLink(toLink(inputs))).toEqual(inputs);
    }
  });
  test("damaged or hostile links are ignored, not obeyed", () => {
    for (const bad of ["", "#", "#p=", "#p=1.2_3.4", "#p=a.b_c.d_e.f", "#p=1.1_2.2_NaN.3", `#p=${"1.1_".repeat(500)}1.1`, "#p=99999999.1_1.1_2.2", "#p=0.0_9.0_9.9&s={", "#p=0.0_9.0_9.9&r=[[1]]&s=5"]) { const r = fromLink(bad); if (r) expect(r.points.length).toBeGreaterThanOrEqual(3); }
    expect(fromLink("#p=0.0_400.0_400.500&s=[[0,{\"kind\":\"canal\",\"width\":-5}],[99,{\"kind\":\"neighbour\"}]]&r=[[\"x\",{\"width\":1e9}]]")).toMatchObject({ sides: new Map(), roads: new Map([["x", {}]]) });
  });
});
