import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { polygonArea, type Point, type Ring } from "../geometry/polygon";
import { boxOf, type Box } from "../site/site";
import { HAZE, SUN, skyDome, skyReflection } from "./sky";

export type Mode = "map" | "3d";
/** Camera angle from straight down, in the 3D view. */
export const TILT = 0.98;

/** Renderer, camera, light and sun shadow. Draws only when something asks it to. */
export class View {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 5, 9000);
  readonly controls: OrbitControls;
  readonly onDraw: (() => void)[] = [];
  /** Told how upright the scene is during a flight: 0 is a flat map, 1 is full height. */
  onUpright: (amount: number) => void = () => {};
  private upright = 1;
  mode: Mode = "3d";
  frames = 0;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly sun = new THREE.DirectionalLight(0xffe9c8, 2.9);
  private readonly ray = new THREE.Raycaster();
  private readonly flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private waiting = false;
  private flight = 0;
  private bearing = -0.55;
  private readonly sky: THREE.Mesh;

  constructor(readonly canvas: HTMLCanvasElement, extent: Box) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sky = skyDome(7000);
    this.scene.add(this.sky);
    this.scene.environment = skyReflection(this.renderer);
    this.scene.environmentIntensity = 0.55;
    this.scene.fog = new THREE.Fog(HAZE, 700, 3600);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    Object.assign(this.sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 50, far: 2400 });
    this.scene.add(new THREE.HemisphereLight(0xd6e6f5, 0xcdbfa6, 0.95), this.sun, this.sun.target);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, minDistance: 60, maxDistance: 3200, zoomToCursor: true, screenSpacePanning: false });
    this.controls.addEventListener("change", () => this.draw());
    this.controls.addEventListener("end", () => this.keepInside(extent));
    this.setMode("3d");
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.resize();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  draw() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      this.waiting = false;
      this.controls.update();
      this.sky.position.copy(this.camera.position);
      // Haze gives depth at street level but would only wash out the view from high up.
      const fog = this.scene.fog as THREE.Fog, distance = this.controls.getDistance();
      fog.near = 500 + distance * 1.4;
      fog.far = 3000 + distance * 3;
      this.renderer.render(this.scene, this.camera);
      this.frames++;
      for (const f of this.onDraw) f();
    });
  }

  /** Shadows are redrawn only when buildings or the plot change. */
  refreshShadows(around?: Ring) {
    if (around) {
      const [w, s, e, n] = boxOf(around);
      // Snap to a coarse step so the shadow edges do not crawl while a corner is dragged.
      this.sun.target.position.set(Math.round((w + e) / 80) * 40, 0, -Math.round((s + n) / 80) * 40);
      this.sun.position.copy(this.sun.target.position).addScaledVector(SUN, 1050);
      this.sun.target.updateMatrixWorld();
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.draw();
  }

  setMode(mode: Mode) {
    this.mode = mode;
    const { ROTATE, PAN, DOLLY } = THREE.MOUSE;
    this.controls.mouseButtons = mode === "map" ? { LEFT: PAN, MIDDLE: DOLLY, RIGHT: PAN } : { LEFT: ROTATE, MIDDLE: DOLLY, RIGHT: PAN };
    this.controls.touches = mode === "map" ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.enableRotate = mode === "3d";
  }

  /** Flies to look at a plot, from above or at an angle. `bearing` picks the side to look from. */
  lookAt(points: Ring, mode: Mode, height = 0, bearing = this.bearing, instant = false) {
    this.setMode(mode);
    this.bearing = bearing;
    const [w, s, e, n] = boxOf(points), target = new THREE.Vector3((w + e) / 2, mode === "3d" ? height * 0.35 : 0, -(s + n) / 2);
    const reach = Math.max(e - w, n - s, Math.sqrt(polygonArea(points)), height * 0.9);
    const distance = Math.max(mode === "map" ? 330 : 300, reach * (mode === "map" ? 3.6 : 4.6)) / Math.min(1, this.camera.aspect * 0.9);
    const end = new THREE.Spherical(distance, mode === "map" ? 0.0001 : TILT, mode === "map" ? 0 : bearing);
    this.fly(target, end, instant);
  }

  /** Turns to the other view without losing the place. */
  turn(mode: Mode) {
    this.setMode(mode);
    const now = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    this.fly(this.controls.target.clone(), new THREE.Spherical(now.radius, mode === "map" ? 0.0001 : TILT, mode === "map" ? 0 : this.bearing), false);
  }

  private fly(target: THREE.Vector3, end: THREE.Spherical, instant: boolean) {
    const fromTarget = this.controls.target.clone(), start = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(fromTarget)), began = performance.now(), id = ++this.flight;
    const calm = instant || matchMedia("(prefers-reduced-motion: reduce)").matches, turn = Math.atan2(Math.sin(end.theta - start.theta), Math.cos(end.theta - start.theta));
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    const wasUpright = this.upright, willBe = this.mode === "map" ? 0 : 1;
    const step = () => {
      if (id !== this.flight) return;
      const t = calm ? 1 : Math.min(1, (performance.now() - began) / 750), k = t * t * (3 - 2 * t);
      this.controls.target.lerpVectors(fromTarget, target, k);
      this.camera.position.setFromSpherical(new THREE.Spherical(start.radius + (end.radius - start.radius) * k, start.phi + (end.phi - start.phi) * k, start.theta + turn * k)).add(this.controls.target);
      if (this.upright !== willBe || t < 1) { this.upright = wasUpright + (willBe - wasUpright) * k; this.onUpright(this.upright); }
      this.draw();
      if (t < 1) requestAnimationFrame(step);
      else this.controls.maxPolarAngle = this.mode === "map" ? 0.0001 : Math.PI / 2 - 0.03;
    };
    step();
  }

  private keepInside([w, s, e, n]: Box) {
    const t = this.controls.target, x = THREE.MathUtils.clamp(t.x, w, e), z = THREE.MathUtils.clamp(t.z, -n, -s);
    if (x === t.x && z === t.z) return;
    this.camera.position.x += x - t.x;
    this.camera.position.z += z - t.z;
    t.set(x, t.y, z);
    this.draw();
  }

  private aim(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return this.ray;
  }
  rayAt(clientX: number, clientY: number) { return this.aim(clientX, clientY); }

  /** The ground position under the pointer, in plan metres. */
  groundAt(clientX: number, clientY: number): Point | undefined {
    const hit = this.aim(clientX, clientY).ray.intersectPlane(this.flat, new THREE.Vector3());
    return hit ? [hit.x, -hit.z] : undefined;
  }

  /** Where a ground position appears on screen, or undefined if it is behind the camera. */
  screenOf([x, y]: Point, height = 0): { x: number; y: number } | undefined {
    const v = new THREE.Vector3(x, height, -y).project(this.camera), { clientWidth: w, clientHeight: h } = this.canvas;
    return v.z > 1 ? undefined : { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
  }

  /** The current picture as an image file. */
  snapshot(): Promise<Blob | null> {
    this.renderer.render(this.scene, this.camera);
    return new Promise((done) => this.canvas.toBlob(done, "image/png"));
  }

  get info() { return this.renderer.info.render; }
}
