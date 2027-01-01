import * as THREE from "three";
import type { Ring } from "../geometry/polygon";
import type { Site } from "../site/site";

const MAJOR = new Set(["primary", "secondary"]);
const lengthOf = (line: Ring) => line.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);

/** Street names lying flat on the road, like a printed map. */
export function streetNames(site: Site): THREE.Group {
  const group = new THREE.Group(), placed: { name: string; x: number; y: number }[] = [];
  const roads = site.roads.filter((r) => r.name && r.kind !== "service").map((r) => ({ r, length: lengthOf(r.line) })).sort((a, b) => b.length - a.length);
  const canals = site.canals.filter((c) => c.name.startsWith("Khlong")).map((c) => ({ name: c.name, line: c.line, length: lengthOf(c.line), major: true, colour: "#3c6873" }));
  const all = [...canals, ...roads.map(({ r, length }) => ({ name: r.name!, line: r.line, length, major: MAJOR.has(r.kind), colour: "#4b4a46" }))];
  for (const { name, line, length, major, colour } of all) {
    const text = name.replace(/^Soi Sukhumvit (?=\d)/, "Sukhumvit ").replace(/^Sukhumvit 55$/, "Thong Lo (Sukhumvit 55)");
    const size = major ? 7 : 5, width = text.length * size * 0.56;
    if (length < width * 0.8 || placed.length > 140) continue;
    let left = length / 2, i = 0;
    while (i + 2 < line.length && left > Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1])) left -= Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i++][1]);
    const [a, b] = [line[i], line[i + 1]], step = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = a[0] + ((b[0] - a[0]) * left) / step, y = a[1] + ((b[1] - a[1]) * left) / step;
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < (p.name === name ? 420 : 32))) continue;
    placed.push({ name, x, y });
    let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (Math.cos(angle) < -0.01) angle += Math.PI;
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d")!, font = "600 44px system-ui, sans-serif";
    context.font = font;
    canvas.width = Math.ceil(context.measureText(text).width) + 16;
    canvas.height = 60;
    context.font = font;
    context.textBaseline = "middle";
    context.lineWidth = 8;
    context.strokeStyle = "rgba(255,255,255,.75)";
    context.strokeText(text, 8, 31);
    context.fillStyle = colour;
    context.fillText(text, 8, 31);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry((canvas.width / 60) * size * 1.3, size * 1.3), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false }));
    mesh.rotation.set(-Math.PI / 2, 0, angle);
    mesh.position.set(x, 0.3, -y);
    mesh.renderOrder = 1;
    group.add(mesh);
  }
  return group;
}
