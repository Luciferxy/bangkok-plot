import { describe, expect, test } from "vitest";
import text from "../public/site/site.json?raw";
import { EXAMPLES } from "../src/app/examples";
import { Model, type Inputs } from "../src/app/model";
import { rulesFor } from "../src/app/rulebook";
import { readSite } from "../src/site/site";
import { sideList } from "../src/ui/panel";

const model = new Model(readSite(JSON.parse(text)));
const answer = (name: string, more: Partial<Inputs> = {}) => { const r = model.evaluate({ points: EXAMPLES.find((e) => e.name === name)!.points, use: "condo", sides: new Map(), roads: new Map(), ...more }); model.design(r); return r; };
const SOI = "Narrow soi", roadOf = (name: string) => answer(name).sides.find((s) => s.road)!.road!.id;

test("typing a road width never rebuilds the box being typed in", () => {
  const id = roadOf(SOI), before = sideList(answer(SOI).sides);
  for (const width of [1, 12, 9.5, 10, 30]) {
    const r = answer(SOI, { roads: new Map([[id, { width }]]) });
    expect(r.sides.find((s) => s.road)).toMatchObject({ widthConfirmed: true, road: { width } });
    expect(sideList(r.sides), `${width} m`).toBe(before);
  }
  expect(sideList(answer(SOI, { sides: new Map([[1, { kind: "canal", width: 10 }]]) }).sides)).not.toBe(before);
});

describe("why a hotel stops growing", () => {
  const at = (width: number, runsThrough = true) => answer(SOI, { use: "hotel", roads: new Map([[roadOf(SOI), { width, runsThrough }]]) });
  const row = (r: ReturnType<typeof at>) => rulesFor(r, "hotel", r.options[0]).flatMap((g) => g.rows).find((x) => x.title === "Larger hotel")!;
  test("the 80-room rule is named, with what it costs", () => {
    const r = answer(SOI, { use: "hotel" }), best = Math.max(...r.options.map((o) => o.design.floorArea));
    expect(r.hotelLimit!.reason).toBe("No road here is 12 m wide.");
    expect(r.hotelLimit!.rooms).toBeGreaterThan(80);
    expect(r.hotelLimit!.floorArea).toBeGreaterThan(best);
    expect(row(r).note).toContain("No road here is 12 m wide.");
  });
  test("also on an 11 m road, where a large building is allowed but a large hotel is not", () => {
    const r = at(11);
    expect(r.solution!.bigAllowed).toBe(true);
    expect(r.hotelLimit!.reason).toBe("No road here is 12 m wide.");
  });
  test("a wide road that narrows further on gets its own reason", () => expect(at(14, false).hotelLimit!.reason).toContain("does not stay"));
  test("not blamed where it does not apply", () => {
    expect(at(12).hotelLimit).toBeUndefined();
    expect(row(at(12)).value).toBe("Over 80 rooms allowed");
    expect(answer("Main road", { use: "hotel" }).hotelLimit).toBeUndefined();
    for (const use of ["condo", "office"] as const) expect(answer(SOI, { use }).hotelLimit).toBeUndefined();
  });
});
