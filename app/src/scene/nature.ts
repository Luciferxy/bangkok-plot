import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { contains } from "../geometry/plot";
import { distanceToSegment, type Point, type Ring } from "../geometry/polygon";
import { boxOf, type Site } from "../site/site";

/** The same "random" numbers every time, so the trees never jump between visits. */
export function dice(seed: number) {
  let s = seed;
  return (low = 0, high = 1) => { s = (s * 48271) % 2147483647; return low + (high - low) * (s / 2147483647); };
}

function painted(g: THREE.BufferGeometry, colour: number, shade = 0.25) {
  const flat = g.index ? g.toNonIndexed() : g, n = flat.getAttribute("position").count, c = new THREE.Color(colour), values = new Float32Array(n * 3);
  flat.computeBoundingBox();
  const { min, max } = flat.boundingBox!, p = flat.getAttribute("position");
  for (let i = 0; i < n; i++) { const k = 1 - shade + shade * ((p.getY(i) - min.y) / (max.y - min.y || 1)); values.set([c.r * k, c.g * k, c.b * k], i * 3); }
  flat.setAttribute("color", new THREE.BufferAttribute(values, 3));
  flat.deleteAttribute("uv");
  return flat;
}

/** Small models built from simple solids, one unit = one metre. Made here, so there is no licence to track. */
export function shadeTree(): THREE.BufferGeometry {
  const roll = dice(5), blob = (x: number, y: number, z: number, r: number) => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) { const k = 0.9 + 0.2 * Math.abs(Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 9.7)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k); }
    g.translate(x, y, z);
    g.computeVertexNormals();
    return painted(g, 0x6f9350, 0.42);
  };
  return mergeGeometries([painted(new THREE.CylinderGeometry(0.14, 0.24, 3.4, 5).translate(0, 1.7, 0), 0x7a6652), blob(0, 5.2, 0, 2.3), blob(1.5, 4.5, roll(-1, 1), 1.6), blob(-1.3, 4.7, roll(-1, 1), 1.7), blob(0.2, 4.4, -1.5, 1.5)])!;
}

export function palmTree(): THREE.BufferGeometry {
  const parts = [painted(new THREE.CylinderGeometry(0.13, 0.22, 7.4, 5).translate(0, 3.7, 0), 0x94826b)];
  for (let k = 0; k < 9; k++) {
    const g = new THREE.BufferGeometry(), a = (k / 9) * 2 * Math.PI, droop = k % 2 ? 1.5 : 0.7, c = Math.cos(a), s = Math.sin(a), w = 0.36;
    const at = (r: number, y: number, side: number) => [c * r - s * side, 7.4 + y, s * r + c * side];
    const [a0, b0, a1, b1, tip] = [at(0, 0.1, -w / 3), at(0, 0.1, w / 3), at(1.6, 0.55, -w), at(1.6, 0.55, w), at(3.2, -droop, 0)];
    g.setAttribute("position", new THREE.Float32BufferAttribute([a0, a1, b0, b0, a1, b1, a1, tip, b1].flat(), 3));
    g.computeVertexNormals();
    parts.push(painted(g, 0x6b9a4e, 0.3));
  }
  return mergeGeometries(parts)!;
}

function car(): THREE.BufferGeometry {
  return mergeGeometries([painted(new THREE.BoxGeometry(4.3, 0.75, 1.75).translate(0, 0.7, 0), 0xffffff, 0.2), painted(new THREE.BoxGeometry(2.3, 0.6, 1.5).translate(-0.2, 1.35, 0), 0x46525a, 0), painted(new THREE.BoxGeometry(3.5, 0.35, 1.8).translate(0, 0.22, 0), 0x26292b, 0)])!;
}

export interface Planting { at: Point; size: number; palm?: boolean; height?: number }

function farTree(palm: boolean): THREE.BufferGeometry {
  return palm
    ? mergeGeometries([painted(new THREE.CylinderGeometry(0.2, 0.2, 7, 3).translate(0, 3.5, 0), 0x94826b), painted(new THREE.ConeGeometry(2.6, 1.6, 5).translate(0, 7.1, 0), 0x6b9a4e)])!
    : painted(new THREE.IcosahedronGeometry(2.8, 0).scale(1, 0.85, 1).translate(0, 4.6, 0), 0x6f9350, 0.42);
}

const GROVE = 220;
const NEAR = 380;

/** A set of trees, split into groves. Groves far from the view's centre use a much simpler shape. */
export class Trees {
  readonly group = new THREE.Group();
  private static readonly shapes = { near: [shadeTree(), palmTree()], far: [farTree(false), farTree(true)] };
  private static readonly material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  private sets: { mesh: THREE.InstancedMesh; list: Planting[]; palm: number; x: number; y: number }[] = [];
  private hidden = new Set<Planting>();

  plant(list: Planting[]) {
    for (const { mesh } of this.sets) { this.group.remove(mesh); mesh.dispose(); }
    this.sets = [];
    this.hidden.clear();
    const groves = new Map<string, Planting[]>();
    for (const t of list) {
      const key = `${Math.floor(t.at[0] / GROVE)},${Math.floor(t.at[1] / GROVE)},${t.palm ? 1 : 0}`;
      (groves.get(key) ?? groves.set(key, []).get(key)!).push(t);
    }
    const colour = new THREE.Color(), roll = dice(91);
    for (const [key, some] of groves) {
      const [i, j, palm] = key.split(",").map(Number), mesh = new THREE.InstancedMesh(Trees.shapes.near[palm], Trees.material, some.length);
      some.forEach((t, k) => { this.place(mesh, k, t); mesh.setColorAt(k, colour.setHSL(0.24 + roll(-0.03, 0.05), 0.25, roll(0.78, 1))); });
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.sets.push({ mesh, list: some, palm, x: (i + 0.5) * GROVE, y: (j + 0.5) * GROVE });
      this.group.add(mesh);
    }
  }

  /** Picks the detailed or simple shape for each grove. */
  focus(x: number, y: number) {
    for (const s of this.sets) s.mesh.geometry = Trees.shapes[Math.hypot(s.x - x, s.y - y) < NEAR ? "near" : "far"][s.palm];
  }

  private place(mesh: THREE.InstancedMesh, i: number, t: Planting, gone = false) {
    const k = gone ? 0 : t.size * 1.15, turn = (t.at[0] * 3.7 + t.at[1] * 1.9) % 6.28;
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(t.at[0], t.height ?? 0, -t.at[1]), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(k, k * (0.9 + (Math.abs(t.at[0]) % 1) * 0.25), k)));
  }

  /** Removes trees standing on the plot. */
  clear(plot: Ring | undefined) {
    const [w, s, e, n] = plot ? boxOf(plot) : [0, 0, -1, -1];
    for (const { mesh, list, x, y } of this.sets) {
      if (!list.some((t) => this.hidden.has(t)) && (x + GROVE < w || x - GROVE > e || y + GROVE < s || y - GROVE > n)) continue;
      let changed = false;
      list.forEach((t, i) => {
        const gone = t.at[0] > w - 2 && t.at[0] < e + 2 && t.at[1] > s - 2 && t.at[1] < n + 2 && (contains(plot!, t.at) || plot!.some((p, k) => distanceToSegment(t.at, p, plot![(k + 1) % plot!.length]) < 1.5));
        if (gone === this.hidden.has(t)) return;
        gone ? this.hidden.add(t) : this.hidden.delete(t);
        this.place(mesh, i, t, gone);
        changed = true;
      });
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Quick answers to "is there a building or road here?" */
class Ground {
  private readonly cells = new Map<string, { rings: Ring[]; lines: [Point, Point, number][] }>();
  private readonly size = 25;
  constructor(site: Site) {
    const each = (w: number, s: number, e: number, n: number, f: (c: { rings: Ring[]; lines: [Point, Point, number][] }) => void) => {
      for (let i = Math.floor(w / this.size); i <= Math.floor(e / this.size); i++) for (let j = Math.floor(s / this.size); j <= Math.floor(n / this.size); j++) {
        const key = `${i},${j}`;
        if (!this.cells.has(key)) this.cells.set(key, { rings: [], lines: [] });
        f(this.cells.get(key)!);
      }
    };
    for (const b of site.buildings) each(b.box[0] - 2, b.box[1] - 2, b.box[2] + 2, b.box[3] + 2, (c) => c.rings.push(b.outline));
    const line = (points: Ring, width: number) => points.slice(1).forEach((q, i) => { const p = points[i], r = width / 2 + 1; each(Math.min(p[0], q[0]) - r, Math.min(p[1], q[1]) - r, Math.max(p[0], q[0]) + r, Math.max(p[1], q[1]) + r, (c) => c.lines.push([p, q, width / 2])); });
    site.roads.forEach((r) => line(r.line, r.drawWidth));
    site.canals.forEach((c) => line(c.line, c.width));
  }
  free(at: Point, room: number, ignoreRoads = false) {
    const cell = this.cells.get(`${Math.floor(at[0] / this.size)},${Math.floor(at[1] / this.size)}`);
    if (!cell) return true;
    return !cell.rings.some((r) => contains(r, at) || r.some((p, i) => distanceToSegment(at, p, r[(i + 1) % r.length]) < room)) && (ignoreRoads || !cell.lines.some(([p, q, half]) => distanceToSegment(at, p, q) < half + 0.6));
  }
}

const STREET_TREES: Record<string, number> = { primary: 13, secondary: 12, tertiary: 19, residential: 34, unclassified: 30 };

/** Where the neighbourhood's trees go. Invented, to give a sense of scale: no open data maps them. */
export function plantNeighbourhood(site: Site): Planting[] {
  const roll = dice(17), ground = new Ground(site), list: Planting[] = [];
  for (const r of site.roads) {
    const gap = STREET_TREES[r.kind];
    if (!gap || r.bridge) continue;
    let since = roll(0, gap);
    for (let i = 0; i + 1 < r.line.length; i++) {
      const [a, b] = [r.line[i], r.line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      for (; since < l; since += gap * roll(0.7, 1.4)) for (const side of [1, -1]) {
        const off = side * (r.drawWidth / 2 + 1.4), at: Point = [a[0] + ux * since - uy * off, a[1] + uy * since + ux * off];
        if (roll() < 0.8 && ground.free(at, 1.3)) list.push({ at, size: roll(0.6, 1), palm: r.kind === "secondary" && roll() < 0.3 });
      }
      since -= l;
    }
  }
  for (const g of site.green) {
    const [w, s, e, n] = boxOf(g);
    for (let k = Math.min(700, ((e - w) * (n - s)) / 70); k > 0; k--) { const at: Point = [roll(w, e), roll(s, n)]; if (contains(g, at) && ground.free(at, 1.5)) list.push({ at, size: roll(0.8, 1.45), palm: roll() < 0.12 }); }
  }
  const [w, s, e, n] = site.extent;
  for (let k = 0; k < 9000; k++) { const at: Point = [roll(w, e), roll(s, n)]; if (ground.free(at, 2)) list.push({ at, size: roll(0.55, 1.15), palm: roll() < 0.16 }); }
  return list;
}

/** Parked and passing cars, on the left as in Thailand. Scenery only. */
export function traffic(site: Site): THREE.InstancedMesh {
  const roll = dice(23), spots: { at: Point; angle: number }[] = [];
  for (const r of site.roads) {
    const gap = ({ primary: 26, secondary: 30, tertiary: 60, residential: 120 } as Record<string, number>)[r.kind];
    if (!gap || r.bridge) continue;
    const oneWay = r.drawWidth !== r.width;
    let since = roll(0, gap);
    for (let i = 0; i + 1 < r.line.length; i++) {
      const [a, b] = [r.line[i], r.line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (; since < l; since += gap * roll(0.3, 1.8)) {
        const back = !oneWay && roll() < 0.5, lane = oneWay ? (roll() < 0.5 ? 1 : -1) * r.drawWidth * 0.17 : Math.max(1.3, r.drawWidth * 0.18) * (back ? -1 : 1);
        spots.push({ at: [a[0] + Math.cos(angle) * since - Math.sin(angle) * lane, a[1] + Math.sin(angle) * since + Math.cos(angle) * lane], angle: back ? angle + Math.PI : angle });
      }
      since -= l;
    }
  }
  const mesh = new THREE.InstancedMesh(car(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.1 }), spots.length), colours = [0xf4f4f2, 0xf4f4f2, 0xcfd3d5, 0x8c9297, 0x3a3f43, 0xc0392b, 0x2f5d8a, 0xe48ab0, 0xe9c33d].map((c) => new THREE.Color(c));
  spots.forEach(({ at, angle }, i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(angle).setPosition(at[0], 0, -at[1]));
    mesh.setColorAt(i, colours[Math.floor(roll(0, colours.length))]);
  });
  mesh.castShadow = true;
  return mesh;
}
