import type { Step } from "../app/steps";
import { clauseText } from "../rules/rules";

const safe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
const PACE = 2300;

/** The strip of rules under the 3D view. Click one, step through, or play them in order. */
export class Walkthrough {
  current = 5;
  private timer = 0;
  private html = "";
  private steps: Step[] = [];

  constructor(private readonly root: HTMLElement, private readonly changed: () => void) {
    root.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      if (b.dataset.step) { this.stop(); this.go(Number(b.dataset.step)); }
      else if (b.dataset.move) { this.stop(); this.go(Math.max(0, Math.min(this.steps.length - 1, this.current + Number(b.dataset.move)))); }
      else if ("play" in b.dataset) this.timer ? (this.stop(), this.draw()) : this.play();
    });
  }

  play() {
    this.stop();
    this.timer = window.setInterval(() => { if (this.current >= this.steps.length - 1) { this.stop(); this.draw(); } else this.go(this.current + 1); }, PACE);
    this.go(0);
  }
  stop() { clearInterval(this.timer); this.timer = 0; }
  go(step: number) { this.current = step; this.changed(); }

  show(steps: Step[]) { this.steps = steps; this.draw(); }

  private draw() {
    const s = this.steps[this.current], focus = (document.activeElement as HTMLElement | null)?.dataset;
    const html = !s ? "" : `
      <div class="told" style="--c:${hex(s.colour)}" aria-live="polite">
        <div><strong>${s.title}</strong><b>${safe(s.value)}</b></div>
        <p>${safe(s.text)}${s.effect ? ` <em>${safe(s.effect)}</em>` : ""}</p>
        <div class="told-foot">${s.source ? `<a href="${s.source.document.url}" target="_blank" rel="noopener">${s.source.document.name}, ${clauseText(s.source)}</a>` : "<span></span>"}
          <span class="moves"><button type="button" data-move="-1" ${this.current === 0 ? "disabled" : ""}>Back</button><button type="button" data-move="1" ${this.current === this.steps.length - 1 ? "disabled" : ""}>Next</button><button type="button" class="play" data-play>${this.timer ? "Stop" : "Play all"}</button></span></div>
      </div>
      <ol>${this.steps.map((x, i) => `<li><button type="button" data-step="${i}" style="--c:${hex(x.colour)}" aria-current="${i === this.current ? "step" : "false"}" class="${i < this.current ? "past" : ""}"><i>${i + 1}</i><span>${x.title}</span></button></li>`).join("")}</ol>`;
    if (html === this.html) return;
    this.html = html;
    this.root.innerHTML = html;
    // Redrawing must not throw a keyboard user back to the top of the page.
    if (focus?.step) this.root.querySelector<HTMLElement>(`[data-step="${this.current}"]`)?.focus();
    else if (focus?.move) this.root.querySelector<HTMLElement>(`[data-move="${focus.move}"]:not(:disabled)`)?.focus();
    else if (focus && "play" in focus) this.root.querySelector<HTMLElement>("[data-play]")?.focus();
  }
}
