import * as THREE from "three";
import type { Floor, Solution } from "../envelope/solve";
import { Mesher, pieces } from "./shapes";

const TEAL = 0x0e8f86;

/** The space the rules allow. Bright up to the height needed to use the full floor area, faint above it. */
export class AllowedSpace {
  readonly group = new THREE.Group();
  private readonly solid = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: TEAL, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 }));
  private readonly lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x07534e, transparent: true, opacity: 0.75 }));
  private readonly above = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  private readonly aboveLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: TEAL, transparent: true, opacity: 0.22 }));

  private readonly ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
  private readonly ghostLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 }));

  constructor() {
    this.solid.renderOrder = 2;
    this.ghost.visible = this.ghostLines.visible = false;
    this.group.add(this.ghost, this.ghostLines, this.above, this.aboveLines, this.solid, this.lines);
  }

  show(solution: Solution | undefined) {
    this.ghost.visible = this.ghostLines.visible = false;
    const used = solution?.floors.length ?? 0, all = solution?.space ?? [];
    this.replace(this.solid, this.lines, all.slice(0, used), 1);
    this.replace(this.above, this.aboveLines, all.slice(used), 4);
    this.group.visible = used > 0;
  }

  /** One step of the walkthrough: what is left, and in colour what the rule has just cut away. */
  step(after: Floor[], before: Floor[] | undefined, colour: number) {
    this.ghost.visible = this.ghostLines.visible = !!before;
    if (before) {
      this.ghost.material.color.setHex(colour);
      this.ghostLines.material.color.setHex(colour);
      this.replace(this.ghost, this.ghostLines, before, Math.max(1, Math.round(before.length / 8)));
    }
    this.replace(this.solid, this.lines, after, 1);
    this.replace(this.above, this.aboveLines, [], 1);
    this.group.visible = after.length > 0;
  }

  /** In the design view only a fine outline of the allowed space stays. */
  faint(on: boolean) {
    this.solid.visible = this.above.visible = this.aboveLines.visible = !on;
    this.lines.material.opacity = on ? 0.14 : 0.75;
  }

  private replace(mesh: THREE.Mesh, lines: THREE.LineSegments, floors: Floor[], lineEvery: number) {
    const m = new Mesher(), edges: number[] = [];
    floors.forEach((floor, k) => {
      for (const ring of floor.allowed) {
        m.walls(ring, floor.bottom, floor.top);
        if (k % lineEvery === 0 || k === floors.length - 1) ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; edges.push(x, floor.top, -y, u, floor.top, -v); });
      }
      if (k === floors.length - 1) for (const { outer, holes } of pieces(floor.allowed)) m.cap(outer, holes, floor.top);
    });
    floors[0]?.allowed.forEach((ring) => ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; edges.push(x, floors[0].bottom, -y, u, floors[0].bottom, -v); }));
    mesh.geometry.dispose();
    mesh.geometry = m.geometry();
    lines.geometry.dispose();
    lines.geometry = new THREE.BufferGeometry();
    lines.geometry.setAttribute("position", new THREE.Float32BufferAttribute(edges, 3));
  }
}
