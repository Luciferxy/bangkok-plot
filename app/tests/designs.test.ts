import { describe, expect, test } from "vitest";
import text from "../public/site/site.json?raw";
import { EXAMPLES } from "../src/app/examples";
import { Model } from "../src/app/model";
import { checkDesign } from "../src/designs/check";
import type { Design } from "../src/designs/design";
import { generate } from "../src/designs/generate";
import { solve, type Project } from "../src/envelope/solve";
import type { EdgeKind, Road } from "../src/geometry/plot";
import type { Point, Region, Ring } from "../src/geometry/polygon";
import { BONUS_STEPS } from "../src/rules/rules";
import { readSite } from "../src/site/site";

const N: EdgeKind = { kind: "neighbour" }, F: EdgeKind = { kind: "road", road: "front" };
const road = (width: number, more: Partial<Road> = {}): Road => ({ id: "front", width, runsThrough: true, ...more });
const box = (w: number, d: number): Ring => [[0, 0], [w, 0], [w, d], [0, d]];
const plain = (w: number, d: number, r: Road, more: Partial<Project> = {}): Project => ({ plot: { points: box(w, d), edges: [F, N, N, N] }, roads: [r], use: "condo", ...more });
const run = (p: Project) => generate(p, solve(p));
const failed = (p: Project, d: Design) => checkDesign(p, d).filter((c) => !c.pass).map((c) => c.id);

describe("the real examples", () => {
  const model = new Model(readSite(JSON.parse(text)));
  test.each(EXAMPLES.map((e) => [e.name, e] as const))("%s gives two or more passing designs for every use", (_, e) => {
    for (const use of ["condo", "office", "hotel"] as const) {
      const r = model.evaluate({ points: e.points, use, sides: new Map(), roads: new Map() }), options = model.design(r);
      expect(options.length, use).toBeGreaterThanOrEqual(2);
      for (const o of options) expect(o.checks.length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe("the checker catches illegal buildings", () => {
  const p = plain(40, 60, road(30)), good = run(p).options[0].design;
  const each = (d: Design, f: (r: Region, i: number) => Region): Design => ({ ...d, floors: d.floors.map((x, i) => ({ ...x, outline: f(x.outline, i) })) });
  const move = (r: Region, dx: number, dy: number): Region => r.map((ring) => ring.map(([x, y]): Point => [x + dx, y + dy]));
  const storeys = (d: Design, more: number): Design => { const last = d.floors[d.floors.length - 1], h = last.top - last.bottom; return { ...d, floors: [...d.floors, ...Array.from({ length: more }, (_, k) => ({ ...last, bottom: last.top + k * h, top: last.top + (k + 1) * h }))], height: last.top + more * h }; };

  test("the unchanged design passes", () => expect(failed(p, good)).toEqual([]));
  test("half a metre too close to a neighbour", () => {
    const left = Math.min(...good.floors[0].outline.flat().map((q) => q[0]));
    expect(failed(p, each(good, (r) => move(r, 5.5 - left, 0)))).toContain("neighbour");
  });
  test("half a metre too close to the road", () => {
    const front = Math.min(...good.floors[0].outline.flat().map((q) => q[1]));
    expect(failed(p, each(good, (r) => move(r, 0, 5.5 - front)))).toContain("road");
  });
  test("too much floor area", () => expect(failed(p, storeys(good, 6))).toContain("far"));
  test("too tall for the road", () => expect(failed(p, storeys(good, 40))).toContain("slope"));
  test("an upper floor hanging out over open land", () => expect(failed(p, each(good, (r, i) => (i === 8 ? move(r, 4, 0) : r)))).toContain("open"));
  test("no planting", () => expect(failed(p, { ...good, planting: [] })).toContain("permeable"));
  test("planting drawn on the fire lane", () => expect(failed(p, { ...good, planting: [box(40, 60)] })).toContain("permeable"));
  test("claiming parking it has no room for", () => expect(failed(p, { ...good, carSpaces: good.carSpaces + 50 })).toContain("cars"));
  test("too few spaces", () => expect(failed(p, { ...good, carSpaces: 3 })).toContain("cars"));
  test("the same building on a narrow soi", () => {
    const soi = { ...p, roads: [road(8)] }, f = failed(soi, good);
    expect(f).toContain("bigRoad");
    expect(f).toContain("access");
  });
  test("a large building behind a 10 m wide neck", () => {
    // 30 m of frontage, but the land narrows to 10 m before it opens up again.
    const neck: Project = { ...p, plot: { points: [[0, 0], [30, 0], [30, 8], [20, 8], [20, 14], [60, 14], [60, 80], [0, 80], [0, 14], [10, 14], [10, 8], [0, 8]], edges: [F, ...Array(11).fill(N)] } };
    const d: Design = { ...good, floors: good.floors.map((f) => ({ ...f, outline: [[[12, 30], [48, 30], [48, 60], [12, 60]]] as Region })) };
    expect(failed(neck, d)).toContain("access");
  });
  test("a building far back with nothing open in front", () => {
    const deep = plain(30, 90, road(8)), d: Design = { ...good, size: "small", floors: [0, 1, 2, 3].map((k) => ({ kind: k ? "rooms" as const : "ground" as const, bottom: k * 3.2, top: (k + 1) * 3.2, area: 0, outline: [[[3, 30], [27, 30], [27, 60], [3, 60]]] as Region })) };
    expect(failed(deep, d)).not.toContain("front"); // 30 m clear in front
    const shut: Project = { ...deep, plot: { points: [[0, 0], [10, 0], [10, 25], [30, 25], [30, 90], [0, 90]], edges: [F, N, N, N, N, N] } };
    // Open land behind counts too, so fill that in: now only a 7 m gap is open.
    const long = { ...d, floors: d.floors.map((f) => ({ ...f, outline: [[[3, 30], [27, 30], [27, 86], [3, 86]]] as Region })) };
    expect(failed(shut, long)).toContain("front");
  });
});

describe("rules about use and bonus", () => {
  const big = (use: Project["use"], r: Road, more: Partial<Project> = {}) => plain(50, 60, r, { use, ...more });
  test("a hotel on a narrow soi stops at 80 rooms, unless a station is close", () => {
    const soi = run(big("hotel", road(9))).options, near = run(big("hotel", road(9), { nearStation: true })).options;
    expect(soi.length).toBeGreaterThanOrEqual(2);
    for (const o of soi) expect(o.design.rooms).toBeLessThanOrEqual(80);
    expect(Math.max(...near.map((o) => o.design.rooms))).toBeGreaterThan(80);
    expect(Math.max(...run(big("hotel", road(12))).options.map((o) => o.design.rooms))).toBeGreaterThan(80);
  });
  test("the checker refuses a hotel that is too big for its road", () => {
    const p = big("hotel", road(9), { nearStation: true }), d = run(p).options[0].design;
    expect(d.rooms).toBeGreaterThan(80);
    expect(failed(p, d)).toEqual([]);
    expect(failed({ ...p, nearStation: false }, d)).toContain("hotel");
  });
  test("a 20% bonus lifts the ceiling by exactly 20%, and never more", () => {
    const at = (bonus: number) => solve(big("condo", road(40), { bonus })).far;
    expect(at(0)).toBeCloseTo(8, 6);
    expect(at(0.2)).toBeCloseTo(9.6, 6);
    expect(at(5)).toBeCloseTo(9.6, 6);
    const p = big("condo", road(40), { bonus: 0.2 }), d = run(p).options.find((o) => o.design.floorArea > 8.1 * 3000)!.design;
    expect(failed({ ...p, bonus: 0 }, d)).toContain("far");
  });
  test("a bigger bonus never makes the ceiling or the largest design smaller", () => {
    const largest = (p: Project) => Math.max(0, ...run(p).options.map((o) => o.design.floorArea)), model = new Model(readSite(JSON.parse(text)));
    const plots: [string, Project][] = EXAMPLES.flatMap((e) => (["condo", "office", "hotel"] as const).map((use): [string, Project] => [`${e.name} ${use}`, model.evaluate({ points: e.points, use, sides: new Map(), roads: new Map() }).project!]));
    for (const use of ["condo", "office", "hotel"] as const) for (const [w, d] of [[20, 35], [30, 40], [40, 60], [55, 45], [80, 70]]) for (const width of [8, 11, 20, 40]) plots.push([`${w} x ${d}, ${width} m road, ${use}`, plain(w, d, road(width), { use })]);
    let helped = 0;
    for (const [name, p] of plots) {
      let ceiling = 0, design = 0;
      for (const bonus of BONUS_STEPS) {
        const now = { ...p, bonus }, top = solve(now).floorArea, best = largest(now);
        expect(top, `${name}, ceiling at ${bonus}`).toBeGreaterThanOrEqual(ceiling - 0.01);
        expect(best, `${name}, design at ${bonus}`).toBeGreaterThanOrEqual(design - 0.01);
        if (bonus && best > design + 1) helped++;
        ceiling = top; design = best;
      }
    }
    expect(helped).toBeGreaterThan(20);
  }, 20000);
  test("homes under 20 sq m are refused", () => { const p = big("condo", road(30)), d = run(p).options[0].design; expect(failed(p, { ...d, smallestHome: 18 })).toContain("home"); });
});

test("random plots: designs never beat the rules, and the generator rarely needs the checker to save it", () => {
  let seed = 31, two = 0, one = 0, none = 0, rejected = 0, offered = 0, slowest = 0, time = 0, runs = 0;
  const reasons: Record<string, number> = {};
  const random = (low = 0, high = 1) => { seed = (seed * 48271) % 2147483647; return low + (high - low) * (seed / 2147483647); };
  for (let i = 0; i < 90; i++) {
    const n = 3 + Math.floor(random(0, 8)), size = random(22, 75), points = Array.from({ length: n }, (_, k): Point => { const a = ((k + random(0.1, 0.9)) / n) * 2 * Math.PI, r = size * random(0.55, 1); return [r * Math.cos(a), r * Math.sin(a)]; });
    const width = random(4, 40), p: Project = { plot: { points, edges: points.map((_, k) => (k === 0 ? F : random() < 0.1 ? { kind: "canal", width: random(5, 18) } : N)) }, roads: [road(width, { plannedWidth: random() < 0.25 ? width + 6 : undefined, runsThrough: random() < 0.8 })], use: (["condo", "office", "hotel"] as const)[i % 3] };
    const s = solve(p);
    if (s.floorArea < 1500) continue;
    const began = performance.now(), { options, dropped } = generate(p, s), took = performance.now() - began;
    slowest = Math.max(slowest, took); time += took; runs++;
    options.length >= 2 ? two++ : options.length ? one++ : none++;
    offered += options.length; rejected += dropped.length;
    for (const o of dropped) for (const c of o.checks) if (!c.pass) reasons[c.id] = (reasons[c.id] ?? 0) + 1;
    for (const { design: d } of options) {
      expect(d.floors.reduce((t, f) => t + f.area, 0)).toBeCloseTo(d.floorArea, 4);
      expect(d.floorArea / s.plotArea).toBeLessThanOrEqual(8.0001);
      d.floors.forEach((f, k) => expect(f.bottom).toBeCloseTo(k ? d.floors[k - 1].top : 0, 9));
      if (d.size === "small") expect(d.height).toBeLessThan(23);
    }
  }
  console.log({ runs, two, one, none, offered, rejected, reasons, average: +(time / runs).toFixed(1), slowest: +slowest.toFixed(1) });
  expect(two / runs).toBeGreaterThan(0.6);
}, 20000);
