import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { polygonArea, type Point, type Ring } from "../geometry/polygon";
import type { Result } from "../app/model";
import { Mesher } from "../scene/shapes";
import type { View } from "../scene/view";

export const SIDE_COLOURS = { road: 0xe2572b, canal: 0x2b7fb8, neighbour: 0x3b3f3d } as const;
const CLOSE = 14;

interface Events {
  /** The outline changed. `remap` says which old side each new side came from. */
  change(points: Ring, remap: (number | undefined)[] | undefined, done: boolean): void;
  drawing(on: boolean, placed: number): void;
}

/** Drawing and dragging the plot. Corners are real buttons, so they work with a keyboard too. */
export class PlotEditor {
  readonly group = new THREE.Group();
  private points: Ring = [];
  private result?: Result;
  private draft?: Ring;
  private cursor?: Point;
  private readonly outline = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ linewidth: 4, vertexColors: true, depthTest: false, toneMapped: false }));
  private readonly fill = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xcdbf9f, roughness: 1, depthTest: false, depthWrite: false }));
  private corners: HTMLButtonElement[] = [];
  private middles: HTMLButtonElement[] = [];
  private lengths: HTMLSpanElement[] = [];
  private readonly mover = button("mover", "Move the whole plot");
  private readonly draftLabel = document.createElement("span");

  constructor(private readonly view: View, private readonly layer: HTMLElement, private readonly events: Events) {
    this.fill.receiveShadow = true;
    this.fill.renderOrder = -90;
    this.outline.renderOrder = 5;
    this.outline.frustumCulled = false;
    this.group.add(this.fill, this.outline);
    this.draftLabel.className = "length draft";
    this.draftLabel.hidden = true;
    this.mover.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3 9 6m3-3 3 3M12 21l-3-3m3 3 3-3M3 12l3-3m-3 3 3 3M21 12l-3-3m3 3-3 3"/></svg>`;
    layer.append(this.mover, this.draftLabel);
    this.mover.addEventListener("pointerdown", (e) => this.dragAll(e));
    this.mover.addEventListener("keydown", (e) => { const d = nudge(e); if (d) this.update(this.points.map(([x, y]) => [x + d[0], y + d[1]])); });
    view.onDraw.push(() => this.place());

    let down: { x: number; y: number } | undefined;
    view.canvas.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
    view.canvas.addEventListener("pointerup", (e) => {
      if (this.draft && down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) this.putCorner(e.clientX, e.clientY);
      down = undefined;
    });
    view.canvas.addEventListener("pointermove", (e) => {
      if (!this.draft) return;
      this.cursor = view.groundAt(e.clientX, e.clientY);
      this.drawDraft();
    });
    addEventListener("keydown", (e) => {
      if (!this.draft || (e.target as HTMLElement).matches?.("input, select")) return;
      if (e.key === "Escape") this.cancel();
      else if (e.key === "Enter") this.finish();
      else if (e.key === "Backspace") { e.preventDefault(); this.draft.pop(); this.drawDraft(); this.events.drawing(true, this.draft.length); }
    });
  }

  get isDrawing() { return !!this.draft; }

  set(points: Ring) {
    this.points = points;
    this.rebuild();
  }

  /** Colours the sides and refreshes lengths after the rules have run. */
  show(result: Result) {
    this.result = result;
    this.paint();
  }

  start() {
    this.draft = [];
    this.cursor = undefined;
    this.layer.classList.add("drawing");
    this.fill.visible = false;
    this.drawDraft();
    this.events.drawing(true, 0);
  }

  cancel() {
    this.stop();
    this.paint();
  }

  finish() {
    const draft = this.draft;
    if (!draft || draft.length < 3) return;
    this.stop();
    this.points = draft;
    this.rebuild();
    this.events.change(draft, undefined, true);
  }

  private stop() {
    this.draft = undefined;
    this.draftLabel.hidden = true;
    this.fill.visible = true;
    this.layer.classList.remove("drawing");
    this.events.drawing(false, 0);
  }

  private putCorner(x: number, y: number) {
    const draft = this.draft!, at = this.view.groundAt(x, y);
    if (!at) return;
    const near = (p: Point) => { const s = this.view.screenOf(p), r = this.view.canvas.getBoundingClientRect(); return !!s && Math.hypot(s.x + r.left - x, s.y + r.top - y) < CLOSE; };
    if (draft.length >= 3 && near(draft[0])) return this.finish();
    // A double click lands twice on one spot: treat it as "done".
    if (draft.length && near(draft[draft.length - 1])) return this.finish();
    draft.push(at);
    this.drawDraft();
    this.events.drawing(true, draft.length);
  }

  private drawDraft() {
    const draft = this.draft!, line = this.cursor ? [...draft, this.cursor] : draft, positions: number[] = [], colours: number[] = [], c = new THREE.Color(SIDE_COLOURS.road);
    const add = (a: Point, b: Point) => { positions.push(a[0], 0.3, -a[1], b[0], 0.3, -b[1]); colours.push(c.r, c.g, c.b, c.r, c.g, c.b); };
    line.forEach((p, i) => { if (i) add(line[i - 1], p); });
    if (line.length > 2) add(line[line.length - 1], line[0]);
    this.lines(positions, colours);
    this.view.draw();
  }

  private lines(positions: number[], colours: number[]) {
    this.outline.visible = positions.length > 0;
    if (!positions.length) return;
    this.outline.geometry.dispose();
    this.outline.geometry = new LineSegmentsGeometry();
    this.outline.geometry.setPositions(positions);
    this.outline.geometry.setColors(colours);
  }

  private paint() {
    if (this.draft) return;
    const positions: number[] = [], colours: number[] = [], colour = new THREE.Color();
    this.points.forEach((p, i) => {
      const q = this.points[(i + 1) % this.points.length];
      colour.setHex(SIDE_COLOURS[this.result?.sides[i]?.edge.kind ?? "neighbour"]);
      positions.push(p[0], 0.3, -p[1], q[0], 0.3, -q[1]);
      colours.push(colour.r, colour.g, colour.b, colour.r, colour.g, colour.b);
      if (this.lengths[i]) this.lengths[i].textContent = `${Math.hypot(q[0] - p[0], q[1] - p[1]).toFixed(1)} m`;
    });
    this.lines(positions, colours);
    const m = new Mesher();
    m.cap(this.points, [], 0);
    this.fill.geometry.dispose();
    this.fill.geometry = m.geometry();
    this.view.draw();
  }

  private rebuild() {
    for (const e of [...this.corners, ...this.middles, ...this.lengths]) e.remove();
    this.corners = this.points.map((_, i) => {
      const b = button("corner", `Corner ${i + 1}. Drag to move, arrow keys to nudge, Delete to remove`);
      b.addEventListener("pointerdown", (e) => { if (e.button === 0) this.drag(e, i); });
      b.addEventListener("dblclick", () => this.remove(i));
      b.addEventListener("contextmenu", (e) => { e.preventDefault(); this.remove(i); });
      b.addEventListener("keydown", (e) => {
        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return this.remove(i); }
        const d = nudge(e);
        if (d) this.update(this.points.map((p, k): Point => (k === i ? [p[0] + d[0], p[1] + d[1]] : p)));
      });
      return b;
    });
    this.middles = this.points.map((_, i) => {
      const b = button("middle", `Add a corner on side ${i + 1}`);
      b.addEventListener("pointerdown", (e) => { if (e.button === 0) { this.insert(i); this.drag(e, i + 1); } });
      b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.insert(i); this.corners[i + 1].focus(); } });
      return b;
    });
    this.lengths = this.points.map(() => Object.assign(document.createElement("span"), { className: "length" }));
    this.layer.append(...this.lengths, ...this.middles, ...this.corners);
    this.paint();
    this.place();
  }

  private update(points: Ring, done = true) {
    this.points = points;
    this.paint();
    this.events.change(points, points.map((_, i) => i), done);
  }

  private insert(i: number) {
    const a = this.points[i], b = this.points[(i + 1) % this.points.length];
    this.points = [...this.points.slice(0, i + 1), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...this.points.slice(i + 1)];
    this.result = undefined;
    this.rebuild();
    this.events.change(this.points, this.points.map((_, k) => (k <= i ? k : k - 1)), true);
  }

  private remove(i: number) {
    const n = this.points.length;
    if (n <= 3) return;
    this.points = this.points.filter((_, k) => k !== i);
    this.result = undefined;
    this.rebuild();
    // The side that now spans the gap is a new line, so let the map guess it again.
    this.events.change(this.points, this.points.map((_, k) => { const old = k < i ? k : k + 1; return old === (i + n - 1) % n ? undefined : old; }), true);
  }

  private track(start: PointerEvent, move: (at: Point) => void) {
    start.preventDefault();
    this.view.controls.enabled = false;
    this.layer.classList.add("dragging");
    let moved = false, latest: PointerEvent | undefined;
    const apply = () => { const at = latest && this.view.groundAt(latest.clientX, latest.clientY); latest = undefined; if (at) move(at); };
    // At most one update per frame, however fast the mouse reports.
    const onMove = (e: PointerEvent) => { if (!latest) requestAnimationFrame(apply); latest = e; moved = true; };
    const onUp = () => {
      removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
      this.view.controls.enabled = true;
      this.layer.classList.remove("dragging");
      if (latest) apply();
      if (moved) this.update(this.points);
    };
    addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onUp);
  }

  private drag(e: PointerEvent, i: number) {
    this.corners[i].focus({ preventScroll: true });
    this.track(e, (at) => this.update(this.points.map((p, k) => (k === i ? at : p)), false));
  }

  private dragAll(e: PointerEvent) {
    const from = this.view.groundAt(e.clientX, e.clientY), before = this.points;
    if (e.button === 0 && from) this.track(e, (at) => this.update(before.map(([x, y]) => [x + at[0] - from[0], y + at[1] - from[1]]), false));
  }

  /** Keeps the buttons and lengths over their places on the ground. */
  private place() {
    const put = (e: HTMLElement, at: Point | undefined) => {
      const s = at && this.view.screenOf(at), { clientWidth: w, clientHeight: h } = this.view.canvas;
      const show = !!s && s.x > -20 && s.y > -20 && s.x < w + 20 && s.y < h + 20;
      e.style.display = show ? "" : "none";
      if (show) e.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -50%)`;
    };
    const n = this.points.length;
    const centre: Point = [this.points.reduce((t, p) => t + p[0], 0) / (n || 1), this.points.reduce((t, p) => t + p[1], 0) / (n || 1)];
    this.points.forEach((p, i) => {
      const q = this.points[(i + 1) % n], middle: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const a = this.view.screenOf(p), b = this.view.screenOf(q), long = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
      put(this.corners[i], p);
      put(this.middles[i], long > 44 ? middle : undefined);
      const out = Math.hypot(middle[0] - centre[0], middle[1] - centre[1]) || 1, s = this.view.screenOf(middle), c = this.view.screenOf(centre);
      put(this.lengths[i], long > 58 ? middle : undefined);
      if (s && c && long > 58 && out) { const d = Math.hypot(s.x - c.x, s.y - c.y) || 1; this.lengths[i].style.transform = `translate(${(s.x + ((s.x - c.x) / d) * 30).toFixed(1)}px, ${(s.y + ((s.y - c.y) / d) * 22).toFixed(1)}px) translate(-50%, -50%)`; }
    });
    put(this.mover, n && this.view.mode === "map" ? centre : undefined);
    if (this.draft) {
      const last = this.draft[this.draft.length - 1];
      this.draftLabel.hidden = !last || !this.cursor;
      if (last && this.cursor) {
        const closed = [...this.draft, this.cursor];
        this.draftLabel.textContent = `${Math.hypot(this.cursor[0] - last[0], this.cursor[1] - last[1]).toFixed(1)} m${closed.length > 2 ? ` · ${Math.round(polygonArea(closed)).toLocaleString("en")} sq m` : ""}`;
        const s = this.view.screenOf(this.cursor);
        if (s) this.draftLabel.style.transform = `translate(${s.x + 16}px, ${s.y + 14}px)`;
      }
    }
  }
}

function button(kind: string, label: string) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = kind;
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
}

function nudge(e: KeyboardEvent): Point | undefined {
  const step = e.shiftKey ? 5 : 0.5, d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] } as Record<string, Point>)[e.key];
  if (d) e.preventDefault();
  return d;
}
