import * as THREE from "three";
import type { Design, DesignFloor } from "../designs/design";
import { bestRectangle } from "../geometry/rectangle";
import { cutAway, inset, regionArea, signedArea, type Point, type Region, type Ring } from "../geometry/polygon";
import type { BuildingUse } from "../rules/rules";
import { boxOf } from "../site/site";
import { contains } from "../geometry/plot";
import { dice, Trees, type Planting } from "./nature";
import { pieces } from "./shapes";

const SLAB = 0.32;
const RAIL = 1.1;

/** Triangles for one material. `uv` carries metres along the wall and metres up, for window patterns. */
class Skin {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly t: number[] = [];

  wall([ax, ay]: Point, [bx, by]: Point, low: number, high: number, along = 0) {
    const l = Math.hypot(bx - ax, by - ay);
    if (l < 0.02) return;
    const nx = (by - ay) / l, ny = -(bx - ax) / l;
    for (const [x, y, h, u] of [[ax, ay, low, 0], [bx, by, low, l], [bx, by, high, l], [ax, ay, low, 0], [bx, by, high, l], [ax, ay, high, 0]]) { this.p.push(x, h, -y); this.n.push(nx, 0, -ny); this.t.push(along + u, h); }
  }
  walls(region: Region, low: number, high: number) {
    for (const ring of region) { let along = 0; ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; this.wall(a, b, low, high, along); along += Math.hypot(b[0] - a[0], b[1] - a[1]); }); }
  }
  cap(flat: Flat, height: number, up = true) {
    for (let i = 0; i < flat.length; i += 3) for (const [x, y] of up ? [flat[i], flat[i + 1], flat[i + 2]] : [flat[i], flat[i + 2], flat[i + 1]]) { this.p.push(x, height, -y); this.n.push(0, up ? 1 : -1, 0); this.t.push(x, y); }
  }
  box(ring: Ring, low: number, high: number) { this.walls([ring], low, high); this.cap(flatten([ring]), high); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.t, 2));
    return g;
  }
}

type Flat = Point[];
/** A shape cut into triangles, anticlockwise. */
function flatten(region: Region): Flat {
  const out: Flat = [];
  for (const { outer, holes } of pieces(region)) {
    const ring = outer.map(([x, y]) => new THREE.Vector2(x, y)), inner = holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y))), all = [...ring, ...inner.flat()];
    for (const f of THREE.ShapeUtils.triangulateShape(ring, inner)) {
      const [a, b, c] = f.map((i): Point => [all[i].x, all[i].y]);
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0 ? out.push(a, b, c) : out.push(a, c, b);
    }
  }
  return out;
}

const post = ([x, y]: Point, r: number): Ring => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];

/** Evenly spaced places along the walls, with the direction that points into the building. */
function* stations(region: Region, gap: number): Generator<{ at: Point; inward: Point }> {
  for (const ring of region) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < gap * 0.6) continue;
    const count = Math.max(1, Math.round(l / gap));
    for (let k = 0; k <= count; k++) { if (k === count && count > 1) continue; const t = k / count; yield { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], inward: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] }; }
  }
}

const PARTS = ["glass", "white", "bronze", "screen", "rail", "green", "deck", "water", "roof"] as const;
type Part = (typeof PARTS)[number];

/** Turns a design into a building: slabs, glass, balconies, terraces and planting. */
export class Building {
  readonly group = new THREE.Group();
  private readonly meshes: Record<Part, THREE.Mesh>;
  private readonly lawn: THREE.Mesh;
  private readonly trees = new Trees();

  constructor() {
    const solid = (colour: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color: colour, roughness, metalness });
    const materials: Record<Part, THREE.Material> = {
      glass: glassMaterial(), white: solid(0xf6f3ec, 0.7), bronze: solid(0x9a7450, 0.45, 0.35), screen: screenMaterial(),
      rail: new THREE.MeshStandardMaterial({ color: 0xcfe3e6, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }),
      green: solid(0x86a95c, 1), deck: solid(0xcbb391, 0.85), water: solid(0x4fb3c6, 0.06, 0.1), roof: solid(0xdedbd2, 0.95),
    };
    this.meshes = Object.fromEntries(PARTS.map((k) => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), materials[k]);
      mesh.castShadow = k !== "rail" && k !== "water";
      mesh.receiveShadow = true;
      if (k === "rail") mesh.renderOrder = 3;
      return [k, mesh];
    })) as Record<Part, THREE.Mesh>;
    this.lawn = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x94b569, roughness: 1, depthTest: false, depthWrite: false }));
    this.lawn.receiveShadow = true;
    this.lawn.renderOrder = -89;
    this.group.add(this.lawn, ...Object.values(this.meshes), this.trees.group);
  }

  show(design: Design | undefined, use: BuildingUse) {
    this.group.visible = !!design;
    if (!design) return;
    const skins = Object.fromEntries(PARTS.map((k) => [k, new Skin()])) as unknown as Record<Part, Skin>, planted: Planting[] = [], roll = dice(41);
    const shapes = new Map<Region, { glass: Region; flat: Flat; rail: Region; glassFlat: Flat }>(), balcony = use === "office" ? 0.15 : 1.35;
    const shapeOf = (f: DesignFloor) => {
      let s = shapes.get(f.outline);
      if (!s) {
        const pulled = inset(f.outline, balcony), glass = pulled.length && regionArea(pulled) > 0.6 * regionArea(f.outline) ? pulled : inset(f.outline, 0.15);
        shapes.set(f.outline, (s = { glass, flat: flatten(f.outline), rail: inset(f.outline, 0.06), glassFlat: [] }));
      }
      return s;
    };

    design.floors.forEach((f, i) => {
      const { glass, flat, rail } = shapeOf(f), next = design.floors[i + 1], top = f.top;
      // Each floor's slab edge, and its underside, which you see when looking up.
      skins.white.walls(f.outline, f.bottom + (f.kind === "ground" ? 0 : 0), f.bottom + SLAB);
      skins.white.cap(flat, f.bottom + SLAB);
      if (f.bottom > 0) skins.white.cap(flat, f.bottom, false);
      if (f.kind === "ground") {
        const lobby = inset(f.outline, 1.8).length ? inset(f.outline, 1.8) : f.outline;
        skins.glass.walls(lobby, SLAB, top);
        for (const { at, inward } of stations(f.outline, 7)) skins.bronze.walls([post([at[0] + inward[0] * 0.55, at[1] + inward[1] * 0.55], 0.32)], 0, top);
      } else if (f.kind === "parking") {
        skins.screen.walls(inset(f.outline, 0.12), f.bottom + SLAB, top);
      } else {
        skins.glass.walls(glass, f.bottom + SLAB, top);
        if (use !== "office") {
          skins.rail.walls(rail, f.bottom + SLAB, f.bottom + SLAB + RAIL);
          // Dividing walls between balconies, in a bronze tone to catch the light.
          for (const { at, inward } of stations(f.outline, 7.2)) {
            const s: Point = [-inward[1] * 0.11, inward[0] * 0.11], e: Point = [at[0] + inward[0] * balcony, at[1] + inward[1] * balcony], b: Point = [at[0] + inward[0] * 0.15, at[1] + inward[1] * 0.15];
            const fin: Ring = [[b[0] - s[0], b[1] - s[1]], [b[0] + s[0], b[1] + s[1]], [e[0] + s[0], e[1] + s[1]], [e[0] - s[0], e[1] - s[1]]];
            skins.bronze.walls([signedArea(fin) > 0 ? fin : fin.slice().reverse()], f.bottom + SLAB, top);
          }
        } else for (const { at, inward } of stations(f.outline, 3)) skins.white.walls([post([at[0] + inward[0] * 0.05, at[1] + inward[1] * 0.05], 0.09)], f.bottom + SLAB, top);
      }

      // Whatever the next floor leaves uncovered is a roof: a terrace with planting where there is room.
      const shrinks = !next || regionArea(next.outline) < regionArea(f.outline) - 1;
      if (!shrinks) return;
      const edge = next ? cutAway(f.outline, inset(next.outline.filter((r) => signedArea(r) > 0), -0.02)) : f.outline;
      const court = next ? f.outline.length < next.outline.length ? next.outline.filter((r) => signedArea(r) < 0).map((r) => r.slice().reverse()) : [] : [];
      skins.white.walls(f.outline, top, top + RAIL);
      skins.white.walls(inset(f.outline, 0.22).map((r) => r.slice().reverse()), top + 0.1, top + RAIL);
      const open = [...edge, ...court];
      skins.deck.cap(flatten(next ? f.outline : f.outline), top + 0.06);
      const beds = inset(open, next ? 1.1 : 1.6).filter((r) => Math.abs(signedArea(r)) > 9);
      if (beds.length) {
        const pool = regionArea(beds) > 170 && use !== "office" ? bestRectangle(beds, [5], 16, 9) : undefined;
        const lawn = pool ? cutAway(beds, inset([pool], -1.6)) : beds;
        const roof = !next && design.plant ? cutAway(lawn, inset(design.plant.outline, -1)) : lawn;
        skins.green.walls(roof, top + 0.06, top + 0.5);
        skins.green.cap(flatten(roof), top + 0.5);
        if (pool) { skins.white.box(inset([pool], -0.5)[0], top + 0.06, top + 0.42); skins.water.cap(flatten([pool]), top + 0.46); }
        scatter(roof, 30, 1.1, roll, (at) => planted.push({ at, size: roll(0.38, 0.62), height: top + 0.5, palm: roll() < 0.3 }));
      }
    });

    if (design.plant) {
      const low = design.height;
      skins.screen.walls(design.plant.outline, low, design.plant.top);
      skins.roof.cap(flatten(design.plant.outline), design.plant.top);
    }

    for (const k of PARTS) { this.meshes[k].geometry.dispose(); this.meshes[k].geometry = skins[k].geometry(); }
    const lawn = new Skin();
    lawn.cap(flatten(design.planting), 0);
    this.lawn.geometry.dispose();
    this.lawn.geometry = lawn.geometry();
    scatter(inset(design.planting, 0.9), 22, 1, roll, (at) => planted.push({ at, size: roll(0.65, 1.1), palm: roll() < 0.2 }));
    this.trees.plant(planted);
  }
}

/** Drops things at random inside a shape, about one for every `each` square metres. */
function scatter(region: Region, each: number, apart: number, roll: (a?: number, b?: number) => number, put: (at: Point) => void) {
  for (const { outer, holes } of pieces(region)) {
    const [w, s, e, n] = boxOf(outer), placed: Point[] = [];
    for (let k = Math.min(160, (((e - w) * (n - s)) / each) * 1.6); k > 0; k--) {
      const at: Point = [roll(w, e), roll(s, n)];
      if (!contains(outer, at) || holes.some((h) => contains(h, at)) || placed.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < apart * 3)) continue;
      placed.push(at);
      put(at);
    }
  }
}

/** Glass with frames and a different room behind each pane, so a wall never looks like one flat mirror. */
function glassMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.55, envMapIntensity: 1.5 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWin;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWin = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vWin; float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 pane = vec2(vWin.x / 1.8, vWin.y / 3.2); vec2 cell = floor(pane); float room = hash(vec2(floor(pane.x / 2.0), cell.y));
        vec3 tint = mix(vec3(0.16, 0.25, 0.29), vec3(0.30, 0.42, 0.45), room);
        tint = mix(tint, vec3(0.78, 0.74, 0.66), step(0.8, room) * 0.55);
        float w = fwidth(pane.x), frame = (1.0 - smoothstep(0.028, 0.028 + w * 1.5, abs(fract(pane.x + 0.5) - 0.5))) * (1.0 - smoothstep(0.3, 0.9, w));
        diffuseColor.rgb = mix(tint, vec3(0.13, 0.13, 0.13), frame);`)
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.1, frame); roughnessFactor = mix(roughnessFactor, 0.6, frame);");
  };
  return material;
}

/** Upright slats that hide parked cars and let air through. */
function screenMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: 0xb08d67, roughness: 0.6, metalness: 0.15 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWin;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWin = uv;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vWin;").replace("#include <color_fragment>", `#include <color_fragment>
      float slat = vWin.x / 0.42, w = fwidth(slat), gap = smoothstep(0.52 - w, 0.52 + w, fract(slat)) * (1.0 - smoothstep(0.4, 1.0, w));
      diffuseColor.rgb *= mix(1.0, 0.28, gap); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.68, smoothstep(0.4, 1.0, w));`);
  };
  return material;
}
