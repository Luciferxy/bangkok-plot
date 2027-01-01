import { signedArea, type Point, type Region, type Ring } from "./polygon";

/** Is the point inside the shape, counting holes as outside? */
function within(region: Region, x: number, y: number) {
  let odd = false;
  for (const ring of region) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > y !== d > y && x < a + ((y - b) * (c - a)) / (d - b)) odd = !odd;
  }
  return odd;
}

/** The directions of the longest sides, which is how buildings usually line up. */
function directions(region: Region): number[] {
  const weights = new Map<number, number>();
  for (const ring of region) ring.forEach(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length], l = Math.hypot(u - x, v - y), degrees = Math.round(((Math.atan2(v - y, u - x) * 180) / Math.PI + 720) % 90) % 90;
    weights.set(degrees, (weights.get(degrees) ?? 0) + l);
  });
  return [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([d]) => (d * Math.PI) / 180);
}

/** The largest rectangle inside a shape that is one of the given depths and no longer than `longest`. */
export function bestRectangle(region: Region, depths: number[], longest = Infinity, shortest = 12): Ring | undefined {
  let best: { area: number; angle: number; x0: number; x1: number; y0: number; depth: number } | undefined;
  for (const base of directions(region)) for (const angle of [base, base + Math.PI / 2]) {
    const c = Math.cos(angle), s = Math.sin(angle), turned = region.map((r) => r.map(([x, y]): Point => [x * c + y * s, y * c - x * s]));
    const ys = turned.flat().map((p) => p[1]), low = Math.min(...ys), high = Math.max(...ys);
    for (const depth of depths) {
      const room = high - low - depth;
      if (room < 0 || (best && depth * longest <= best.area)) continue;
      const steps = Math.min(16, Math.ceil(room / 1.5));
      for (let k = 0; k <= steps; k++) {
        const y0 = low + (steps ? (room * k) / steps : 0), y1 = y0 + depth, blocked: [number, number][] = [];
        for (const ring of turned) for (let i = 0; i < ring.length; i++) {
          let [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
          if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
          if (by <= y0 + 1e-6 || ay >= y1 - 1e-6) continue;
          const at = (y: number) => (by - ay < 1e-9 ? ax : ax + ((bx - ax) * (y - ay)) / (by - ay)), p = at(Math.max(ay, y0)), q = by - ay < 1e-9 ? bx : at(Math.min(by, y1));
          blocked.push([Math.min(p, q), Math.max(p, q)]);
        }
        blocked.sort((a, b) => a[0] - b[0]);
        let edge = -Infinity;
        for (const [from, to] of blocked) {
          if (from - edge >= shortest && Number.isFinite(edge) && within(turned, (from + edge) / 2, (y0 + y1) / 2)) {
            const width = Math.min(longest, from - edge), middle = (from + edge) / 2;
            if (!best || width * depth > best.area) best = { area: width * depth, angle, x0: middle - width / 2, x1: middle + width / 2, y0, depth };
          }
          edge = Math.max(edge, to);
        }
      }
    }
  }
  if (!best) return undefined;
  const c = Math.cos(best.angle), s = Math.sin(best.angle), { x0, x1, y0, depth } = best;
  const ring = [[x0, y0], [x1, y0], [x1, y0 + depth], [x0, y0 + depth]].map(([x, y]): Point => [x * c - y * s, x * s + y * c]);
  return signedArea(ring) > 0 ? ring : ring.reverse();
}

/** Shortens a rectangle about its middle, along its longer side. */
export function shorten(ring: Ring, share: number): Ring {
  const long = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) >= Math.hypot(ring[2][0] - ring[1][0], ring[2][1] - ring[1][1]) ? 0 : 1, cut = (1 - share) / 2, result = ring.slice();
  const mix = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut];
  for (const [i, j] of long ? [[1, 2], [2, 1], [3, 0], [0, 3]] : [[0, 1], [1, 0], [2, 3], [3, 2]]) result[i] = mix(ring[i], ring[j]);
  return result;
}
