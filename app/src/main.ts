import { EXAMPLES } from "./app/examples";
import { fromLink, toLink } from "./app/link";
import { Model, type Inputs, type Result } from "./app/model";
import { BUILDING_STEP, stepsFor } from "./app/steps";
import type { Ring } from "./geometry/polygon";
import { Building } from "./scene/building";
import { City } from "./scene/city";
import { streetNames } from "./scene/labels";
import { AllowedSpace } from "./scene/space";
import { TILT, View } from "./scene/view";
import { HEIGHT_SOURCES, loadSite, type HeightSource } from "./site/site";
import { PlotEditor } from "./ui/editor";
import { Panel } from "./ui/panel";
import { Walkthrough } from "./ui/walkthrough";

/** Map: flat, for drawing. Rules: the allowed space. Design: the building. */
type Look = "map" | "rules" | "design";

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const message = $("#message");
/** If designs take longer than this, they wait for a pause in the dragging. */
const LIVE_DESIGN_MS = 22;

async function start() {
  const site = await loadSite();
  const view = new View($<HTMLCanvasElement>("#view"), site.extent), city = new City(site), space = new AllowedSpace(), building = new Building(), model = new Model(site);
  const inputs: Inputs = fromLink(location.hash) ?? { points: EXAMPLES[0].points, use: "condo", sides: new Map(), roads: new Map() };
  let result: Result, look: Look = "design", chosen = 0, chosenId = "", designMs = 0, later = 0, lastMs = 0;

  /** In the Rules view the 3D shape follows the chosen step. Elsewhere it is the full allowed space. */
  const showSpace = () => {
    if (look !== "rules") return space.show(result.solution);
    const steps = stepsFor(result, inputs.use, result.options[chosen]), step = steps[walk.current];
    walk.show(steps);
    if (step) space.step(step.after, step.before, step.colour);
    else space.show(undefined);
  };
  const showDesigns = (quick = false) => {
    const began = performance.now();
    model.design(result, quick);
    // Stay on the same kind of design while the plot changes, if it still exists.
    chosen = Math.max(0, result.options.findIndex((o) => o.design.id === chosenId));
    building.show(result.options[chosen]?.design, inputs.use);
    if (quick) designMs = designMs * 0.6 + (performance.now() - began) * 0.4;
    applyLook();
  };
  const refresh = (done = true) => {
    const began = performance.now();
    result = model.evaluate(inputs);
    editor.show(result);
    clearTimeout(later);
    if (done || designMs < LIVE_DESIGN_MS) showDesigns(!done);
    else { applyLook(); later = window.setTimeout(() => { showDesigns(true); panel.show(result, inputs, chosen); view.refreshShadows(); }, 90); }
    panel.show(result, inputs, chosen);
    city.clear(inputs.points);
    view.refreshShadows(done ? inputs.points : undefined);
    lastMs = performance.now() - began;
    if (done) history.replaceState(null, "", toLink(inputs));
  };

  const applyLook = () => {
    const drawing = editor.isDrawing, answer = !!result?.solution;
    if (result) showSpace();
    space.group.visible = answer && !drawing;
    space.faint((look !== "rules" || walk.current === BUILDING_STEP) && !!result?.options.length);
    building.group.visible = (look !== "rules" || walk.current === BUILDING_STEP) && !drawing && !!result?.options.length;
    document.body.dataset.look = look;
    document.querySelectorAll<HTMLButtonElement>("[data-look]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.look === look)));
    view.draw();
  };
  const setLook = (next: Look, turn = true) => {
    const was = look;
    look = next;
    if (next === "rules") panel.openRules(); else walk.stop();
    if (turn && (was === "map") !== (next === "map")) view.turn(next === "map" ? "map" : "3d");
    applyLook();
    view.refreshShadows();
  };
  const height = () => Math.max(result.options[chosen]?.design.height ?? 0, result.solution?.height ?? 0);
  const frame = (instant = false) => view.lookAt(inputs.points, look === "map" ? "map" : "3d", height(), look === "map" ? undefined : city.clearestBearing(inputs.points, TILT), instant);
  const open = (points: Ring, instant = false) => {
    inputs.points = points;
    if (!instant) { inputs.sides.clear(); inputs.roads.clear(); }
    editor.set(points);
    if (look === "map") look = "design";
    refresh();
    frame(instant);
  };

  const walk = new Walkthrough($("#steps"), () => { applyLook(); view.refreshShadows(); });
  let before: Look = "design";
  const editor = new PlotEditor(view, $("#overlay"), {
    change(points, remap, done) {
      inputs.points = points;
      if (!remap) { inputs.sides.clear(); inputs.roads.clear(); look = before === "map" ? "design" : before; }
      else inputs.sides = new Map(remap.flatMap((old, now) => (old !== undefined && inputs.sides.has(old) ? [[now, inputs.sides.get(old)!] as const] : [])));
      refresh(done);
      if (!remap) frame();
    },
    drawing(on, placed) {
      panel.drawing(on);
      document.body.classList.toggle("is-drawing", on);
      $("#hint").hidden = !on;
      if (on) $("#hint").textContent = placed === 0 ? "Click the first corner of your plot. Drag to move the map." : placed < 3 ? "Click the next corner. Backspace undoes, Esc cancels." : "Keep going, or click the first corner to finish.";
      city.clear(on ? undefined : inputs.points);
      applyLook();
    },
  });
  const panel = new Panel($("#panel"), $("#designs"), {
    use(use) { inputs.use = use; refresh(); },
    bonus(share) { inputs.bonus = share; refresh(); },
    step(i) { walk.stop(); walk.current = i; setLook("rules"); },
    side(index, kind) {
      if (kind === "auto") inputs.sides.delete(index);
      else inputs.sides.set(index, kind === "road" ? { kind, road: `side-${index}` } : kind === "canal" ? { kind, width: 10 } : { kind });
      refresh();
    },
    roadWidth(id, width) { inputs.roads.set(id, { ...inputs.roads.get(id), width }); refresh(); },
    runsThrough(id, yes) { inputs.roads.set(id, { ...inputs.roads.get(id), runsThrough: yes }); refresh(); },
    draw() {
      if (editor.isDrawing) { editor.cancel(); return setLook(before); }
      before = look;
      setLook("map");
      editor.start();
    },
    example(i) { if (editor.isDrawing) editor.cancel(); open(EXAMPLES[i].points); },
    choose(i) {
      chosen = i;
      chosenId = result.options[i].design.id;
      building.show(result.options[i].design, inputs.use);
      panel.show(result, inputs, chosen);
      if (look !== "design") setLook("design"); else { applyLook(); view.refreshShadows(); }
    },
  }, EXAMPLES.map((e) => e.name));

  let focus = [Infinity, Infinity];
  view.onDraw.push(() => {
    const { x, z } = view.controls.target;
    if (Math.hypot(x - focus[0], z - focus[1]) > 40) { focus = [x, z]; city.focus(x, -z); }
  });
  view.onUpright = (amount) => {
    for (const group of [city.standing, space.group, building.group]) group.scale.y = Math.max(0.004, amount);
    view.refreshShadows();
  };
  view.scene.add(city.group, streetNames(site), space.group, building.group, editor.group);
  document.querySelectorAll<HTMLButtonElement>("[data-look]").forEach((b) => b.addEventListener("click", () => { if (editor.isDrawing) editor.cancel(); setLook(b.dataset.look as Look); }));
  $("#frame").addEventListener("click", () => frame());

  const say = (text: string) => { const note = $("#note"); note.textContent = text; note.hidden = false; clearTimeout(Number(note.dataset.timer)); note.dataset.timer = String(setTimeout(() => (note.hidden = true), 2600)); };
  $("#share").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); say("Link copied. It opens this exact plot."); } catch { say("Copy the address from your browser's address bar. It opens this exact plot."); }
  });
  $("#save").addEventListener("click", async () => {
    const image = await view.snapshot();
    if (!image) return say("The picture could not be saved.");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(image), download: "bangkok-plot.png" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });

  const counts = site.buildings.reduce((t, b) => ({ ...t, [b.source]: t[b.source] + 1 }), { tag: 0, floors: 0, google: 0, "google-min": 0, guess: 0 } as Record<HeightSource, number>);
  $("#legend").innerHTML = `<h2>Where each height comes from</h2><ul>${Object.entries(HEIGHT_SOURCES).map(([id, s]) => `<li><i style="background:#${s.colour.toString(16).padStart(6, "0")}"></i>${s.label}<span>${counts[id as HeightSource].toLocaleString("en")}</span></li>`).join("")}</ul><p>Point at a building to see its height. Trees and cars are only for scale.</p>`;
  $("#sources").addEventListener("click", () => {
    city.colourBySource(!city.isColoured);
    $("#sources").setAttribute("aria-pressed", String(city.isColoured));
    $("#legend").hidden = !city.isColoured;
    view.draw();
  });

  const tip = $("#tip");
  let pointing = 0;
  view.canvas.addEventListener("pointermove", (e) => {
    clearTimeout(pointing);
    tip.hidden = true;
    if (e.buttons || editor.isDrawing || e.pointerType === "touch") return;
    pointing = window.setTimeout(() => {
      const b = city.pick(view.rayAt(e.clientX, e.clientY));
      if (!b) return;
      tip.replaceChildren(Object.assign(document.createElement("strong"), { textContent: b.name ?? "Building" }), `${b.source === "google-min" ? "At least " : b.source === "tag" ? "" : "About "}${b.height.toFixed(0)} m`, Object.assign(document.createElement("small"), { textContent: HEIGHT_SOURCES[b.source].label }));
      tip.style.transform = `translate(${Math.min(e.clientX + 14, innerWidth - 250)}px, ${Math.min(e.clientY + 14, innerHeight - 80)}px)`;
      tip.hidden = false;
    }, 90);
  });
  view.canvas.addEventListener("pointerleave", () => { clearTimeout(pointing); tip.hidden = true; });
  $("#credits").textContent = `Map data: ${site.credits.join(" · ")}`;
  addEventListener("hashchange", () => {
    const linked = fromLink(location.hash);
    if (!linked || toLink(linked) === toLink(inputs)) return;
    Object.assign(inputs, { bonus: 0 }, linked);
    open(linked.points, true);
  });

  open(inputs.points, true);
  message.hidden = true;
  if (import.meta.env.DEV) Object.assign(window, { lab: { view, city, model, inputs, space, building, editor, panel, refresh, get result() { return result; }, get lastMs() { return lastMs; }, get designMs() { return designMs; } } });
}

start().catch((error: Error) => {
  console.error(error);
  message.hidden = false;
  message.innerHTML = "<strong>The map could not start.</strong><p></p>";
  message.querySelector("p")!.textContent = /webgl/i.test(error.message) ? "This browser has 3D graphics switched off. Turn on hardware acceleration, or try another browser." : error.message;
});
