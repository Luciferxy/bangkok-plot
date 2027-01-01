import { describe, expect, test } from "vitest";
import { solve, type Project } from "../src/envelope/solve";
import type { EdgeKind, Road } from "../src/geometry/plot";
import type { Ring } from "../src/geometry/polygon";

const N: EdgeKind = { kind: "neighbour" };
const onRoad = (road = "front"): EdgeKind => ({ kind: "road", road });
const road = (width: number, more: Partial<Road> = {}): Road => ({ id: "front", width, runsThrough: true, ...more });
/** 40 m along the road (the south side), 50 m deep. */
const box = (w = 40, d = 50): Ring => [[0, 0], [w, 0], [w, d], [0, d]];
const project = (r: Road, more: Partial<Project> = {}): Project => ({ plot: { points: box(), edges: [onRoad(), N, N, N] }, roads: [r], use: "condo", ...more });

describe("worked by hand in RESEARCH.md", () => {
  test("8 m soi: 7 floors, 9,800 sq m, stopped by road width", () => {
    const s = solve(project(road(8)));
    expect(s.size).toBe("small");
    expect(s.floors).toHaveLength(7);
    expect(s.height).toBeCloseTo(22.4, 6);
    expect(s.footprint).toBeCloseTo(1400, 3);
    expect(s.floorArea).toBeCloseTo(9800, 2);
    expect(s.floors[6].allowedArea).toBeCloseTo((40 - 6) * (50 - 3 - 3.2), 1);
    expect(s.limits[0].rule).toBe("roadWidth");
    expect(s.bigBlockedBy[0]).toMatch(/10 m wide/);
  });
  test("30 m road: full 16,000 sq m, stopped by floor area ratio", () => {
    const s = solve(project(road(30)));
    expect(s.size).toBe("big");
    expect(s.footprint).toBeCloseTo(28 * 38, 2);
    expect(s.floors).toHaveLength(16);
    expect(s.floorArea).toBeCloseTo(16000, 2);
    expect(s.limits[0].rule).toBe("far");
  });
});

describe("thresholds", () => {
  test("at full floor area, the open space ratio asks for 32% of the plot", () => {
    const s = solve({ ...project(road(40)), plot: { points: box(200, 200), edges: [onRoad(), N, N, N] } });
    expect(s.far).toBeCloseTo(8, 6);
    expect(s.openSpaceRequired).toBeCloseTo(0.32 * 40000, 1);
    expect(s.footprint).toBeCloseTo(0.68 * 40000, 1);
  });
  test("a large building needs exactly 10 m of road", () => {
    expect(solve(project(road(9.99))).bigAllowed).toBe(false);
    expect(solve(project(road(10))).bigAllowed).toBe(true);
  });
  test("and exactly 12 m of frontage", () => {
    const at = (w: number) => solve({ ...project(road(30)), plot: { points: box(w, 60), edges: [onRoad(), N, N, N] } }).bigAllowed;
    expect(at(11.99)).toBe(false);
    expect(at(12)).toBe(true);
  });
  test("and a road that stays wide", () => {
    const s = solve(project(road(30, { runsThrough: false })));
    expect(s.bigAllowed).toBe(false);
    expect(s.bigBlockedBy[0]).toMatch(/does not stay/);
  });
  test("a small building stays under 23 m and under 10,000 sq m", () => {
    const s = solve({ ...project(road(8)), plot: { points: box(80, 80), edges: [onRoad(), N, N, N] } });
    expect(s.height).toBeLessThan(23);
    expect(s.floorArea).toBeLessThan(10000);
    expect(solve(project(road(8), { floorHeight: 23 / 7 })).height).toBeLessThan(23);
  });
  test("above 30,000 sq m needs an 18 m road", () => {
    const at = (w: number) => solve({ ...project(road(w)), plot: { points: box(80, 80), edges: [onRoad(), N, N, N] } }).floorArea;
    expect(at(17.9)).toBeCloseTo(30000, 2);
    expect(at(18)).toBeGreaterThan(30000);
  });
  test("a large office needs a 12 m road or a station", () => {
    expect(solve(project(road(11), { use: "office" })).floorArea).toBeLessThanOrEqual(10000);
    expect(solve(project(road(11), { use: "office", nearStation: true })).floorArea).toBeGreaterThan(10000);
    expect(solve(project(road(12), { use: "office" })).floorArea).toBeGreaterThan(10000);
  });
  test("road setback at 10 and 20 m", () => {
    const front = (w: number) => Math.min(...solve(project(road(w, { runsThrough: false }), { floorHeight: 4 })).floors[0].allowed[0].map((p) => p[1]));
    expect(front(5)).toBeCloseTo(3.5, 3);
    expect(front(9)).toBeCloseTo(2, 3); // 6 - 4.5 = 1.5, but 2 m must be clear all round
    expect(front(20)).toBeCloseTo(2, 3);
    expect(front(24)).toBeCloseTo(2, 3);
  });
});

describe("site conditions", () => {
  test("drawing direction and start corner do not matter", () => {
    const a = solve(project(road(8)));
    const b = solve({ ...project(road(8)), plot: { points: box().reverse(), edges: [N, N, onRoad(), N] } });
    const c = solve({ ...project(road(8)), plot: { points: [[40, 50], [0, 50], [0, 0], [40, 0]], edges: [N, N, onRoad(), N] } });
    for (const s of [b, c]) {
      expect(s.floorArea).toBeCloseTo(a.floorArea, 3);
      // The total can match by luck with the road on the wrong side, so check where the floor sits too.
      expect(Math.min(...s.floors[0].allowed[0].map((p) => p[1]))).toBeCloseTo(2, 3);
      expect(s.floors[6].allowedArea).toBeCloseTo(34 * 43.8, 1);
    }
  });
  test("splitting a side in two changes nothing", () => {
    const s = solve({ ...project(road(30)), plot: { points: [[0, 0], [5, 0], [40, 0], [40, 50], [0, 50]], edges: [onRoad(), onRoad(), N, N, N] } });
    expect(s.bigAllowed).toBe(true);
    expect(s.floorArea).toBeCloseTo(16000, 2);
  });
  test("planned widening moves the setback but does not unlock a large building", () => {
    const s = solve(project(road(8, { plannedWidth: 16 })));
    expect(s.bigAllowed).toBe(false);
    expect(Math.min(...s.floors[0].allowed[0].map((p) => p[1]))).toBeCloseTo(4 + 2, 3);
  });
  test("canal setback is 3 m, or 6 m from 10 m wide", () => {
    const back = (width: number) => 50 - Math.max(...solve({ ...project(road(8)), plot: { points: box(), edges: [onRoad(), N, { kind: "canal", width }, N] } }).floors[0].allowed[0].map((p) => p[1]));
    expect(back(9.9)).toBeCloseTo(3, 3);
    expect(back(10)).toBeCloseTo(6, 3);
  });
  test("a corner plot may use the wider road, up to 60 m", () => {
    const corner = (depth: number) => solve({ plot: { points: box(40, depth), edges: [onRoad("wide"), onRoad("soi"), N, N] }, roads: [road(30, { id: "wide" }), road(6, { id: "soi" })], use: "condo" });
    const slopeBites = (depth: number) => { const f = corner(depth).floors; return f[f.length - 1].allowedArea < f[0].allowedArea - 1; };
    expect(slopeBites(60)).toBe(false);
    expect(slopeBites(61)).toBe(true);
  });
  test("land behind a neighbour is still measured from the road", () => {
    // A 14 m wide access strip opening into a wide plot only 3 m back from a narrow road.
    const points: Ring = [[0, 0], [14, 0], [14, 3], [60, 3], [60, 25], [0, 25]];
    const s = solve({ plot: { points, edges: [onRoad(), N, N, N, N, N] }, roads: [road(4)], use: "condo" });
    // Shallow enough to reach all seven floors, otherwise the slope never matters and this proves nothing.
    expect(s.floors).toHaveLength(7);
    const top = s.floors[6];
    const farFromStrip = top.allowed.flat().filter(([x]) => x > 40);
    expect(farFromStrip.length).toBeGreaterThan(0);
    for (const [, y] of farFromStrip) expect(2 * (y + 4)).toBeGreaterThanOrEqual(top.top - 0.01);
  });
});

describe("refusals", () => {
  const refuse = (points: Ring, edges: EdgeKind[]) => () => solve({ plot: { points, edges }, roads: [road(8)], use: "condo" });
  test("crossing outline", () => expect(refuse([[0, 0], [40, 40], [40, 0], [0, 40]], [onRoad(), N, N, N])).toThrow(/crosses itself/));
  test("no road", () => expect(refuse(box(), [N, N, N, N])).toThrow(/public road/));
  test("two corners", () => expect(refuse([[0, 0], [9, 0]], [onRoad(), N])).toThrow(/three corners/));
  test("nothing fits on a sliver, without crashing", () => expect(refuse([[0, 0], [30, 0], [30, 3], [0, 3]], [onRoad(), N, N, N])().floorArea).toBe(0));
});

describe("random plots", () => {
  let seed = 7;
  const random = (low = 0, high = 1) => { seed = (seed * 48271) % 2147483647; return low + (high - low) * (seed / 2147483647); };
  const far = (px: number, py: number, a: number[], b: number[]) => {
    const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = Math.min(1, Math.max(0, ((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / l));
    return Math.sqrt((a[0] + t * (b[0] - a[0]) - px) ** 2 + (a[1] + t * (b[1] - a[1]) - py) ** 2);
  };
  const inside = (rings: number[][][], x: number, y: number) => {
    let odd = false;
    for (const r of rings) for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; if (y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1)) odd = !odd; }
    return odd;
  };

  test("no floor breaks a distance, none loses legal space, and areas add up", () => {
    let big = 0, small = 0, empty = 0, spots = 0, left = 0;
    for (let run = 0; run < 400; run++) {
      const n = 3 + Math.floor(random(0, 18)), size = random(8, 70), turn = random(0, 6);
      const points = Array.from({ length: n }, (_, i): [number, number] => { const a = turn + ((i + random(0.1, 0.9)) / n) * 2 * Math.PI, r = size * random(0.35, 1); return [r * Math.cos(a), r * Math.sin(a)]; });
      const width = random(3, 40), planned = random() < 0.3 ? width + random(0, 10) : undefined;
      const edges = points.map((_, i): EdgeKind => (i === 0 ? onRoad() : random() < 0.1 ? { kind: "canal", width: random(4, 20) } : N));
      const s = solve({ plot: { points, edges }, roads: [road(width, { plannedWidth: planned })], use: run % 3 ? "condo" : "office" });
      const label = `plot ${run}`;
      s.size === "big" ? big++ : small++;
      if (!s.floors.length) empty++;

      expect(s.floors.reduce((t, f) => t + f.usedArea, 0), label).toBeCloseTo(s.floorArea, 4);
      expect(s.far, label).toBeLessThanOrEqual(8 + 1e-9);
      expect(s.openSpace, label).toBeGreaterThanOrEqual(s.openSpaceRequired - 1e-4);
      if (s.size === "small") { expect(s.height, label).toBeLessThan(23); expect(s.floorArea, label).toBeLessThan(10000); }

      const w = Math.max(width, planned ?? 0), extra = (w - width) / 2;
      // Small buildings: the setbacks used must suit the height actually reached.
      const clear = s.height > 15 ? 2 : 1, side = s.height > 9 ? 3 : 2;
      const front = extra + (s.size === "big" ? 6 : Math.max(clear, w < 10 ? 6 - w / 2 : w <= 20 ? w / 10 : 2));
      s.floors.forEach((floor, k) => {
        const needs = (x: number, y: number) => Math.min(...points.map((p, i) => {
          const e = edges[i], d = far(x, y, p, points[(i + 1) % n]);
          if (e.kind === "road") return Math.min(d - front, d - (floor.top / 2 - width - extra));
          return d - (s.size === "big" ? 6 : e.kind === "canal" ? Math.max(clear, e.width < 10 ? 3 : 6) : side);
        }));
        for (const [x, y] of floor.allowed.flat()) expect(needs(x, y), `${label} floor ${k} at ${x},${y}`).toBeGreaterThan(-0.002);
        if (k) expect(floor.allowedArea, label).toBeLessThanOrEqual(s.floors[k - 1].allowedArea + 0.01);
        for (let q = 0; q < 12; q++) {
          const x = random(-size, size), y = random(-size, size);
          if (!inside([points], x, y)) { expect(inside(floor.allowed, x, y), label).toBe(false); continue; }
          spots++;
          if (inside(floor.allowed, x, y)) expect(needs(x, y), label).toBeGreaterThan(-0.002);
          else {
            // Left out: some rule must explain it. Measure the road as an endless line, and allow 1% for rounded corners.
            const [p0, p1] = points, line = Math.abs((p1[0] - p0[0]) * (p0[1] - y) - (p0[0] - x) * (p1[1] - p0[1])) / Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
            const roadNeeds = Math.max(front, floor.top / 2 - width - extra);
            const slack = 0.01 * Math.max(6, roadNeeds) + 0.01;
            expect(Math.min(needs(x, y), line - roadNeeds), `${label} floor ${k} lost ${x},${y}`).toBeLessThan(slack);
            left++;
          }
        }
      });
    }
    // Guard against a test that passes because it looked at nothing.
    expect(Math.min(big, small)).toBeGreaterThan(40);
    expect(empty).toBeLessThan(150);
    expect(left).toBeGreaterThan(1000);
    expect(spots - left).toBeGreaterThan(1000);
  });
});
