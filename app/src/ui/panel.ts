import { mostFloorArea, STATION_LIMIT, type Inputs, type Result, type Side } from "../app/model";
import { needsEnvironmentalReport, rulesFor } from "../app/rulebook";
import { farLimit } from "../envelope/solve";
import { ROOMS } from "../designs/design";
import type { LimitId, Solution } from "../envelope/solve";
import { BONUS_STEPS, clauseText, FAR_MAX, HOTEL_ROAD, HOTEL_ROOMS, SOURCES, type BuildingUse, type RuleSource } from "../rules/rules";

export interface PanelEvents {
  use(use: BuildingUse): void;
  side(index: number, kind: "road" | "canal" | "neighbour" | "auto"): void;
  roadWidth(id: string, width: number): void;
  runsThrough(id: string, yes: boolean): void;
  draw(): void;
  example(index: number): void;
  bonus(share: number): void;
  /** Show one rule in the walkthrough. */
  step(index: number): void;
  choose(index: number): void;
}

const LIMITS: Record<LimitId, { name: string; why(s: Solution): string; source: RuleSource }> = {
  far: { name: "Floor area ratio", why: () => "You have used all the floor area this zone allows.", source: SOURCES.far },
  openSpace: { name: "Open space", why: () => "The building cannot cover more ground.", source: SOURCES.openMinimum },
  heightSlope: { name: "Height slope from the road", why: () => "Upper floors are cut back, because height is limited to twice the distance to the far side of the road.", source: SOURCES.heightSlope },
  setbacks: { name: "Setbacks", why: () => "The strips kept clear along the sides use up the plot.", source: SOURCES.neighbour },
  roadWidth: { name: "Road width", why: (s) => `${s.bigBlockedBy[0] ?? "The road is too narrow for a larger building."} So the building must stay under 23 m and under 10,000 sq m.`, source: SOURCES.bigRoad },
  officeRoad: { name: "Road for a large office", why: () => "An office over 10,000 sq m needs a 12 m road, or a station within 500 m.", source: SOURCES.officeRoad },
};

const whole = (n: number) => Math.round(n).toLocaleString("en");
/** Rounds down, so an area that is just under a limit never reads as if it reached it. */
const atMost = (n: number) => Math.floor(n + 1e-6).toLocaleString("en");
const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/**
 * What the list of sides is made of. It is rebuilt only when this changes. Anything that typing a width can change
 * must stay out of it: a rebuilt box puts the cursor back at the start, so "12" would come out as "21".
 */
export const sideList = (sides: Side[]) => JSON.stringify(sides.map((s) => [s.edge.kind, s.label, s.chosen, s.road?.id]));
/** Thai land is sold in rai, ngan and square wah: 1 rai = 4 ngan = 400 sq wah = 1,600 sq m. */
const thaiArea = (m2: number) => { const wah = Math.round(m2 / 4); return `${Math.floor(wah / 400)}-${Math.floor((wah % 400) / 100)}-${wah % 100} rai`; };
const link = (s: RuleSource) => `<a href="${s.document.url}" target="_blank" rel="noopener">${s.document.name}, ${clauseText(s)}</a>`;

export class Panel {
  private readonly part: Record<"results" | "checks" | "rules" | "sides", HTMLElement>;
  private shape = "";
  private written = new WeakMap<HTMLElement, string>();

  constructor(private readonly root: HTMLElement, private readonly cards: HTMLElement, private readonly events: PanelEvents, examples: string[]) {
    root.innerHTML = `
      <header><h1>What can I build here?</h1><p>Zone R10-4, Sukhumvit, Bangkok</p></header>
      <section class="start">
        <button type="button" class="primary" data-draw>Draw my plot</button>
        <div class="examples" role="group" aria-label="Example plots">${examples.map((e, i) => `<button type="button" data-example="${i}">${e}</button>`).join("")}</div>
      </section>
      <section>
        <h2>Building type</h2>
        <div class="choice" role="radiogroup" aria-label="Building type">${(["condo", "office", "hotel"] as const).map((u) => `<label><input type="radio" name="use" value="${u}"><span>${u[0].toUpperCase() + u.slice(1)}</span></label>`).join("")}</div>
        <label class="bonus">Floor area bonus <select data-bonus>${BONUS_STEPS.map((b) => Math.round(b * 100)).map((b) => `<option value="${b}">${b ? `+${b}%` : "None"}</option>`).join("")}</select></label>
      </section>
      <section class="results" aria-live="polite"></section>
      <details class="fold" open><summary>Sides of the plot</summary><div class="sides"></div></details>
      <details class="fold checks"><summary>Checklist for this design</summary><div></div></details>
      <details class="fold rules"><summary>Rules that apply here</summary><div></div></details>
      <footer>For early decisions only. An architect and the district office must confirm before you commit money.</footer>`;
    const find = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.part = { results: find(".results"), sides: find(".sides"), checks: find(".checks > div"), rules: find(".rules > div") };
    find("[data-draw]").addEventListener("click", () => events.draw());
    root.querySelectorAll<HTMLButtonElement>("[data-example]").forEach((b) => b.addEventListener("click", () => events.example(Number(b.dataset.example))));
    find("[data-bonus]").addEventListener("change", (e) => events.bonus(Number((e.target as HTMLSelectElement).value) / 100));
    root.querySelectorAll<HTMLInputElement>("[name=use]").forEach((r) => r.addEventListener("change", () => events.use(r.value as BuildingUse)));
    this.part.sides.addEventListener("change", (e) => this.sideChanged(e.target as HTMLInputElement | HTMLSelectElement));
    this.part.sides.addEventListener("input", (e) => { const t = e.target as HTMLInputElement; if (t.dataset.width) this.sideChanged(t); });
    this.part.rules.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-show]");
      if (b) events.step(Number(b.dataset.show));
    });
    cards.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-card]"); if (b) events.choose(Number(b.dataset.card)); });
  }

  /** Writes only when something changed, so nothing flickers or loses focus while dragging. */
  private write(where: HTMLElement, html: string) {
    if (this.written.get(where) === html) return;
    this.written.set(where, html);
    where.innerHTML = html;
  }

  openRules() { (this.root.querySelector(".rules") as HTMLDetailsElement).open = true; }

  drawing(on: boolean) {
    this.root.classList.toggle("is-drawing", on);
    this.root.querySelector("[data-draw]")!.textContent = on ? "Cancel drawing" : "Draw my plot";
  }

  show(r: Result, { use, bonus = 0 }: Inputs, chosen: number) {
    this.root.querySelector<HTMLSelectElement>("[data-bonus]")!.value = String(Math.round(bonus * 100));
    this.root.querySelector<HTMLInputElement>(`[name=use][value=${use}]`)!.checked = true;
    const option = r.options[chosen];
    this.write(this.part.results, (r.solution ? this.answer(r, r.solution) : `<div class="problem"><strong>No answer yet</strong><p>${safe(r.problem ?? "")}</p></div>`) + r.warnings.map((w) => `<p class="warning">${safe(w)}</p>`).join(""));
    this.write(this.part.rules, rulesFor(r, use, option).map((g) => `<h3>${g.title}</h3>` + g.rows.map((rule) => `<div class="rule"><div><b>${safe(rule.title)}</b><span>${safe(rule.value)}</span></div>
      ${rule.now ? `<div class="now ${rule.now.pass ? "yes" : "no"}"><span>This design</span><span>${safe(rule.now.text)}</span></div>` : ""}${rule.note ? `<p>${safe(rule.note)}</p>` : ""}
      <div class="rule-foot">${rule.source ? link(rule.source) : "<span></span>"}${rule.step !== undefined ? `<button type="button" data-show="${rule.step}">Show</button>` : ""}</div></div>`).join("")).join("") || "<p>Nothing to show until the plot has an answer.</p>");
    this.showSides(r.sides);

    const words = ROOMS[use];
    this.write(this.cards, r.options.map(({ design: d, checks }, i) => `
      <button type="button" class="card" data-card="${i}" role="radio" aria-checked="${i === chosen}">
        <strong>${d.name}</strong><span class="idea">${d.idea}</span>
        <span class="big">${atMost(d.floorArea)} sq m</span>
        <span class="facts"><span><b>${d.floors.length}</b> floors</span><span><b>${whole(d.height)}</b> m high</span><span><b>${whole(d.rooms)}</b> ${words.many}</span><span><b>${d.carSpaces}</b> cars</span><span><b>${Math.round(d.daylight * 100)}%</b> near a window</span></span>
        <span class="pass">Passes all ${checks.length} checks</span>
      </button>`).join("") || (r.solution ? `<p class="none">${safe(r.designed ? this.noDesign(r.solution) : "Working out the designs…")}</p>` : ""));
    this.cards.classList.toggle("empty", !r.solution);

    if (!option) return this.write(this.part.checks, "<p>No design to check yet.</p>");
    const d = option.design, report = needsEnvironmentalReport(use, d.rooms, d.floorArea, d.height);
    this.write(this.part.checks, `<p class="which">${d.name}. Measured from the finished shape, separately from the tool that drew it.</p>
      <ul>${option.checks.map((c) => `<li class="${c.pass ? "yes" : "no"}"><span class="mark">${c.pass ? "Pass" : "Fail"}</span><div><b>${safe(c.title)}</b><span>${safe(c.got)}</span><small>Needs ${safe(c.need)}. ${link(c.source)}</small></div></li>`).join("")}</ul>
      ${report ? `<p class="note">${report}</p>` : ""}<p class="note">Room and car counts are planning estimates: ${words.size} sq m per ${words.one} on average, 30 sq m of floor per car.</p>`);
  }

  private noDesign(s: Solution) {
    return s.floorArea < 800 ? "The allowed space is too small for a practical building with its parking." : "The rules leave space here, but no practical building fits it with parking, planting and a front open to the road.";
  }

  private answer(r: Result, s: Solution): string {
    const first = s.limits[0], limit = first && LIMITS[first.rule], hotel = r.hotelLimit, cap = r.project ? farLimit(r.project) : 8, most = mostFloorArea(r), ratio = most / r.area, best = Math.max(0, ...r.options.map((o) => o.design.floorArea));
    return `
      <div class="headline"><strong>${atMost(most)}</strong> <span>sq m, the legal ceiling</span></div>
      <div class="bar" role="img" aria-label="Floor area ratio ${ratio.toFixed(1)} of ${cap.toFixed(1)}"><i style="width:${Math.min(100, (ratio / cap) * 100).toFixed(1)}%"></i></div>
      <p class="bar-note"><span>Ratio ${ratio.toFixed(1)}</span><span>Limit ${Number(cap.toFixed(1))}</span></p>
      ${best ? `<p class="best"><b>${atMost(best)} sq m</b> in the largest design below.${hotel ? ` A hotel here may have at most ${HOTEL_ROOMS} rooms.` : best < most * 0.97 ? " The rest is lost to planted ground, the fire lane, parking and floors too small to use." : ""}${r.project?.bonus && best <= FAR_MAX * r.area ? " This design does not use the bonus." : ""}</p>` : ""}
      ${hotel ? `<div class="limit"><h3>What stops you</h3><strong>Hotel size</strong><p>${safe(hotel.reason)} A hotel of more than ${HOTEL_ROOMS} rooms needs a road of ${HOTEL_ROAD} m, or a station within 500 m.</p><p>Without this rule: <b>${whole(hotel.rooms)} rooms in ${atMost(hotel.floorArea)} sq m</b></p>${link(SOURCES.hotelRoad)}</div>` : limit ? `<div class="limit"><h3>What stops you</h3><strong>${limit.name}</strong><p>${safe(limit.why(s))}</p>${first.rule !== "far" ? `<p>Without this rule: <b>+${whole(first.gain)} sq m</b></p>` : ""}${link(limit.source)}</div>` : ""}
      <dl>
        <div><dt>Plot</dt><dd>${whole(r.area)} sq m <small>${thaiArea(r.area)}</small></dd></div>
        <div><dt>Largest footprint</dt><dd>${atMost(s.footprint)} sq m</dd></div>
        ${r.station ? `<div><dt>Nearest station</dt><dd>${safe(r.station.name)} <small>${whole(r.station.distance)} m${r.station.distance <= STATION_LIMIT ? ", within 500 m" : ""}</small></dd></div>` : ""}
      </dl>`;
  }

  private showSides(sides: Side[]) {
    const box = this.part.sides;
    const shape = sideList(sides);
    if (shape !== this.shape) {
      const active = document.activeElement as HTMLElement | null, focus = box.contains(active) ? active!.getAttribute("data-key") : null;
      this.shape = shape;
      const seen = new Set<string>();
      box.innerHTML = sides.map((s, i) => {
        const road = s.road && !seen.has(s.road.id) ? s.road : undefined;
        if (road) seen.add(road.id);
        return `<div class="side ${s.edge.kind}">
          <div class="side-top"><i></i><span class="name">${safe(s.label)}</span><span class="metres" data-length="${i}"></span>
          <select data-side="${i}" data-key="side${i}" aria-label="What side ${i + 1} faces"><option value="auto" ${s.chosen ? "" : "selected"}>From map</option>${(["road", "canal", "neighbour"] as const).map((k) => `<option value="${k}" ${s.chosen && s.edge.kind === k ? "selected" : ""}>${k[0].toUpperCase() + k.slice(1)}</option>`).join("")}</select></div>
          ${road ? `<div class="road-facts"><label>Road width <input type="number" min="1" max="100" step="0.5" inputmode="decimal" value="${road.width}" data-width="${safe(road.id)}" data-key="width${safe(road.id)}"> m</label><span data-status="${safe(road.id)}"></span>
            <label class="through"><input type="checkbox" data-through="${safe(road.id)}" data-key="through${safe(road.id)}"> Stays 10 m or wider to the next wide road</label></div>` : ""}
        </div>`;
      }).join("");
      if (focus) box.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus();
    }
    sides.forEach((s, i) => { box.querySelector(`[data-length="${i}"]`)!.textContent = `${s.length.toFixed(1)} m`; });
    // Keep every road's facts true in place, except the box being typed in.
    for (const s of sides) {
      if (!s.road) continue;
      const { id, width, runsThrough } = s.road, find = <T extends HTMLElement>(what: string) => box.querySelector<T>(`[data-${what}="${CSS.escape(id)}"]`)!;
      const input = find<HTMLInputElement>("width"), status = find("status"), through = find<HTMLInputElement>("through");
      if (input !== document.activeElement) input.value = String(width);
      status.className = s.widthConfirmed ? "ok" : "estimate";
      status.textContent = s.widthConfirmed ? "Confirmed" : "Estimate, please check";
      through.checked = runsThrough;
      through.parentElement!.hidden = width < 10;
    }
  }

  private sideChanged(e: HTMLInputElement | HTMLSelectElement) {
    if (e.dataset.side) this.events.side(Number(e.dataset.side), e.value as "road");
    else if (e.dataset.through) this.events.runsThrough(e.dataset.through, (e as HTMLInputElement).checked);
    else if (e.dataset.width) { const width = Number(e.value); if (width >= 1 && width <= 100) this.events.roadWidth(e.dataset.width, width); }
  }
}
