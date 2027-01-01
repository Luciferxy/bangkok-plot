import * as THREE from "three";
import type { Point, Region, Ring } from "../geometry/polygon";
import { signedArea } from "../geometry/polygon";

/** Collects triangles. Plan x/y are east/north; the scene is y-up, so north is -z. */
export class Mesher {
  readonly positions: number[] = [];
  readonly normals: number[] = [];

  private push(x: number, y: number, h: number, nx: number, ny: number, nh: number) {
    this.positions.push(x, h, -y);
    this.normals.push(nx, nh, -ny);
  }

  wall([ax, ay]: Point, [bx, by]: Point, bottom: number, top: number) {
    const length = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / length, ny = -(bx - ax) / length;
    for (const [x, y, h] of [[ax, ay, bottom], [bx, by, bottom], [bx, by, top], [ax, ay, bottom], [bx, by, top], [ax, ay, top]]) this.push(x, y, h, nx, ny, 0);
  }

  /** Walls around a ring. Outer rings must run anticlockwise and holes clockwise to face outward. */
  walls(ring: Ring, bottom: number, top: number) {
    ring.forEach((p, i) => this.wall(p, ring[(i + 1) % ring.length], bottom, top));
  }

  cap(outer: Ring, holes: Ring[], height: number) {
    const contour = outer.map(([x, y]) => new THREE.Vector2(x, y)), inner = holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = [...contour, ...inner.flat()];
    for (const face of THREE.ShapeUtils.triangulateShape(contour, inner)) {
      const [a, b, c] = face.map((i) => all[i]);
      const up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
      for (const p of up ? [a, b, c] : [a, c, b]) this.push(p.x, p.y, height, 0, 0, 1);
    }
  }

  /** A flat band along a line, with round joints. */
  ribbon(line: Ring, width: number, height: number) {
    const r = width / 2, flat = (...points: Point[]) => points.forEach(([x, y]) => this.push(x, y, height, 0, 0, 1));
    line.forEach(([x, y], i) => {
      const steps = width > 7 ? 12 : 8;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * 2 * Math.PI, b = ((k + 1) / steps) * 2 * Math.PI;
        flat([x, y], [x + r * Math.cos(a), y + r * Math.sin(a)], [x + r * Math.cos(b), y + r * Math.sin(b)]);
      }
      if (i + 1 === line.length) return;
      const [u, v] = line[i + 1], length = Math.hypot(u - x, v - y) || 1, nx = (-(v - y) / length) * r, ny = ((u - x) / length) * r;
      flat([x - nx, y - ny], [u - nx, v - ny], [u + nx, v + ny]);
      flat([x - nx, y - ny], [u + nx, v + ny], [x + nx, y + ny]);
    });
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    return g;
  }
}

/** Pairs each outer ring with the holes inside it. */
export function pieces(region: Region): { outer: Ring; holes: Ring[] }[] {
  const outers = region.filter((r) => signedArea(r) > 0).map((outer) => ({ outer, holes: [] as Ring[] }));
  for (const hole of region.filter((r) => signedArea(r) < 0)) {
    const home = outers.length === 1 ? outers[0] : outers.find(({ outer }) => inside(outer, hole[0]));
    home?.holes.push(hole);
  }
  return outers;
}

function inside(ring: Ring, [x, y]: Point) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
}
