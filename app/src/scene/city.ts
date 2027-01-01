import * as THREE from "three";
import type { Ring } from "../geometry/polygon";
import { gapBetweenRings } from "../app/model";
import { boxOf, HEIGHT_SOURCES, type Building, type Site } from "../site/site";
import { plantNeighbourhood, traffic, Trees } from "./nature";
import { Mesher } from "./shapes";

const TILE = 300;
const CITY = new THREE.Color(0xfbfaf7);

interface Tile { mesh: THREE.Mesh; buildings: number[]; starts: number[] }

/** The real surroundings. Buildings are merged into tiles so the whole city costs about a hundred draw calls. */
export class City {
  readonly group = new THREE.Group();
  /** Everything that stands up. Squashed flat in map view so towers do not hide the land. */
  readonly standing = new THREE.Group();
  private readonly tiles: Tile[] = [];
  private readonly home = new Map<number, { tile: Tile; start: number; count: number; shape: Float32Array }>();
  private cleared = new Set<number>();
  private coloured = false;
  private readonly trees = new Trees();

  constructor(private readonly site: Site) {
    this.trees.plant(plantNeighbourhood(site));
    this.standing.add(this.railway(), this.trees.group, traffic(site));
    this.group.add(...this.ground(), this.standing);
    const grid = new Map<string, number[]>();
    site.buildings.forEach((b, i) => {
      const key = `${Math.floor(b.box[0] / TILE)},${Math.floor(b.box[1] / TILE)}`;
      (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
    });
    const material = cityMaterial();
    for (const list of grid.values()) {
      const m = new Mesher(), starts: number[] = [];
      for (const i of list) {
        const b = site.buildings[i];
        starts.push(m.positions.length / 3);
        m.walls(b.outline, 0, b.height);
        for (const hole of b.holes) m.walls(hole.slice().reverse(), 0, b.height);
        m.cap(b.outline, b.holes, b.height);
      }
      const geometry = m.geometry();
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(m.positions.length), 3));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      const tile = { mesh, buildings: list, starts };
      this.tiles.push(tile);
      list.forEach((i, k) => {
        const start = starts[k], count = (starts[k + 1] ?? m.positions.length / 3) - start;
        this.home.set(i, { tile, start, count, shape: new Float32Array(m.positions.slice(start * 3, (start + count) * 3)) });
      });
      this.standing.add(mesh);
    }
    this.colourBySource(false);
  }

  /** Paints each building by where its height came from, or plain. */
  colourBySource(on: boolean) {
    this.coloured = on;
    const colour = new THREE.Color();
    for (const [i, { tile, start, count }] of this.home) {
      const b = this.site.buildings[i];
      if (on) colour.setHex(HEIGHT_SOURCES[b.source].colour);
      else colour.copy(CITY).multiplyScalar(0.94 + 0.06 * ((i * 7919) % 97) / 97);
      const attribute = tile.mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      for (let v = start; v < start + count; v++) attribute.setXYZ(v, colour.r, colour.g, colour.b);
      attribute.needsUpdate = true;
    }
  }
  get isColoured() { return this.coloured; }

  /** Takes away the buildings standing on the plot and puts back any that no longer do. Returns true if anything changed. */
  clear(plot: Ring | undefined): boolean {
    const now = new Set<number>();
    if (plot) {
      const [w, s, e, n] = boxOf(plot);
      this.site.buildings.forEach((b, i) => {
        if (b.box[0] > e || b.box[2] < w || b.box[1] > n || b.box[3] < s) return;
        // Ignore a wall that only grazes the line: footprints and drawings are both a little off.
        if (gapBetweenRings(shrink(b.outline), plot) === 0) now.add(i);
      });
    }
    const changed = [...now].filter((i) => !this.cleared.has(i)).concat([...this.cleared].filter((i) => !now.has(i)));
    for (const i of changed) {
      const { tile, start, count, shape } = this.home.get(i)!, attribute = tile.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      // Shrink a cleared building to a single point. Sinking it below ground would leave its roof showing through.
      if (now.has(i)) (attribute.array as Float32Array).fill(0, start * 3, (start + count) * 3);
      else (attribute.array as Float32Array).set(shape, start * 3);
      attribute.addUpdateRange(start * 3, count * 3);
      attribute.needsUpdate = true;
    }
    this.cleared = now;
    this.trees.clear(plot);
    return changed.length > 0;
  }
  focus(x: number, y: number) { this.trees.focus(x, y); }
  get clearedCount() { return this.cleared.size; }

  /** The direction to look from with the least standing in front of the plot, as an angle around it. */
  clearestBearing(plot: Ring, tilt: number): number {
    const [w, s, e, n] = boxOf(plot), x = (w + e) / 2, y = (s + n) / 2, slope = Math.tan(Math.PI / 2 - tilt), reach = 260;
    const near = this.site.buildings.filter((b, i) => !this.cleared.has(i) && b.height > 9 && Math.hypot((b.box[0] + b.box[2]) / 2 - x, (b.box[1] + b.box[3]) / 2 - y) < reach);
    let best = -0.55, least = Infinity;
    for (let k = 0; k < 24; k++) {
      const bearing = (k / 24) * 2 * Math.PI, ux = Math.sin(bearing), uy = -Math.cos(bearing);
      let blocked = 0;
      for (const b of near) {
        const bx = (b.box[0] + b.box[2]) / 2 - x, by = (b.box[1] + b.box[3]) / 2 - y, along = bx * ux + by * uy, aside = Math.abs(bx * uy - by * ux);
        // How far the building rises above the line of sight to the ground at the plot's middle.
        if (along > 0 && aside < 45) blocked += Math.max(0, b.height - along * slope) * (1 - aside / 60);
      }
      // Prefer looking north, so the sun is behind the camera's shoulder and street names read the right way up.
      const cost = blocked + 8 * (1 - Math.cos(bearing + 0.55));
      if (cost < least) { least = cost; best = bearing; }
    }
    return best;
  }

  pick(ray: THREE.Raycaster): Building | undefined {
    const hit = ray.intersectObjects(this.tiles.map((t) => t.mesh), false)[0];
    if (!hit?.face) return undefined;
    const tile = this.tiles.find((t) => t.mesh === hit.object)!;
    let low = 0, high = tile.starts.length - 1;
    while (low < high) { const middle = (low + high + 1) >> 1; if (tile.starts[middle] <= hit.face.a) low = middle; else high = middle - 1; }
    return this.site.buildings[tile.buildings[low]];
  }

  /** Ground layers all lie flat, so they are painted in order instead of by depth. That avoids flicker from far away. */
  private ground(): THREE.Object3D[] {
    const { site } = this, layers: THREE.Object3D[] = [];
    const layer = (fill: (m: Mesher) => void, colour: number, order: number, roughness = 1) => {
      const m = new Mesher();
      fill(m);
      const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ color: colour, roughness, depthTest: false, depthWrite: false }));
      mesh.renderOrder = order - 100;
      mesh.receiveShadow = true;
      layers.push(mesh);
    };
    const [w, s, e, n] = site.extent, far = 3000;
    layer((m) => m.cap([[w - far, s - far], [e + far, s - far], [e + far, n + far], [w - far, n + far]], [], 0), 0xe9e9e4, 0);
    layer((m) => m.cap([[w, s], [e, s], [e, n], [w, n]], [], 0), 0xe1ded4, 1);
    layer((m) => m.cap(site.zone, [], 0), 0xe7e0cd, 2);
    layer((m) => site.green.forEach((g) => m.cap(g, [], 0)), 0xa9c486, 3);
    layer((m) => { site.water.forEach((g) => m.cap(g, [], 0)); site.canals.forEach((c) => m.ribbon(c.line, c.width, 0)); }, 0x6ea3ad, 4, 0.25);
    layer((m) => site.roads.forEach((r) => m.ribbon(r.line, r.drawWidth + 2, 0)), 0xd6d2c8, 5);
    layer((m) => site.roads.forEach((r) => m.ribbon(r.line, Math.max(2.5, r.drawWidth * 0.78), 0)), 0x9c9da0, 6);
    layer((m) => this.markings(m), 0xf3f2ec, 7);
    const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(site.zone.map(([x, y]) => new THREE.Vector3(x, 0.2, -y))), new THREE.LineBasicMaterial({ color: 0xa4703a }));
    layers.push(edge);
    return layers;
  }

  private markings(m: Mesher) {
    for (const r of this.site.roads) {
      const oneWay = r.drawWidth !== r.width, lanes = oneWay ? Math.round((r.drawWidth * 0.78) / 3.2) : r.width >= 7.5 ? 2 : 0;
      for (let lane = 1; lane < lanes; lane++) {
        const off = ((lane / lanes) - 0.5) * r.drawWidth * 0.78;
        let since = 0;
        for (let i = 0; i + 1 < r.line.length; i++) {
          const [a, b] = [r.line[i], r.line[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
          for (; since + 3 < l; since += 9) {
            const at = (s: number, t: number): [number, number] => [a[0] + ux * s - uy * (off + t), a[1] + uy * s + ux * (off + t)];
            m.cap([at(since, -0.09), at(since + 3, -0.09), at(since + 3, 0.09), at(since, 0.09)], [], 0);
          }
          since = Math.max(0, since - l);
        }
      }
    }
  }

  private railway(): THREE.Object3D {
    const m = new Mesher(), deck = 12, thick = 1.6;
    for (const { raised, line } of this.site.rails) {
      if (!raised) continue;
      let since = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const [x, y] = line[i], [u, v] = line[i + 1], length = Math.hypot(u - x, v - y) || 1, nx = (-(v - y) / length) * 2.4, ny = ((u - x) / length) * 2.4;
        const slab: Ring = [[x + nx, y + ny], [x - nx, y - ny], [u - nx, v - ny], [u + nx, v + ny]];
        m.walls(slab, deck - thick, deck);
        m.cap(slab, [], deck);
        for (let d = 30 - since; d < length; d += 30) {
          const px = x + ((u - x) * d) / length, py = y + ((v - y) * d) / length;
          m.walls([[px - 0.8, py - 0.8], [px + 0.8, py - 0.8], [px + 0.8, py + 0.8], [px - 0.8, py + 0.8]], 0, deck - thick);
        }
        since = (since + length) % 30;
      }
    }
    for (const p of this.site.platforms) {
      if (p.length < 3 || !this.site.rails.some((r) => r.raised && r.line.some((q) => gapBetweenRings(p, [q, q, q]) < 40))) continue;
      const ring = boxed(p);
      m.walls(ring, deck - 1, deck + 1);
      m.cap(ring, [], deck + 1);
    }
    const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshStandardMaterial({ color: 0xc9cac8, roughness: 0.9, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

const boxed = (ring: Ring): Ring => (ring.reduce((t, [x, y], i) => t + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y, 0) > 0 ? ring : ring.slice().reverse());

function shrink(ring: Ring): Ring {
  const cx = ring.reduce((t, p) => t + p[0], 0) / ring.length, cy = ring.reduce((t, p) => t + p[1], 0) / ring.length;
  return ring.map(([x, y]) => { const d = Math.hypot(x - cx, y - cy) || 1, k = Math.max(0.5, 1 - 1.2 / d); return [cx + (x - cx) * k, cy + (y - cy) * k]; });
}


/** Plain walls with faint floor lines and a little shade near the ground, like a card model. */
function cityMaterial(): THREE.Material {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vUp; varying float vWall;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvUp = position.y; vWall = 1.0 - abs(normal.y);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vUp; varying float vWall;").replace("#include <color_fragment>", `#include <color_fragment>
      float storey = vUp / 3.2, soft = fwidth(storey), line = 1.0 - smoothstep(0.0, soft * 1.5 + 0.05, abs(fract(storey + 0.5) - 0.5));
      diffuseColor.rgb *= 1.0 - vWall * line * 0.2 * (1.0 - smoothstep(0.25, 0.9, soft));
      diffuseColor.rgb *= mix(1.0, 0.8 + 0.2 * smoothstep(0.0, 9.0, vUp), vWall);`);
  };
  return material;
}
