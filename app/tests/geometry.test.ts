import { expect, test } from "vitest";
import { polygonArea } from "../src/geometry/polygon";

test("rectangle area", () => {
  expect(polygonArea([[0, 0], [12, 0], [12, 18], [0, 18]])).toBe(216);
});

test("winding does not matter, and an L-shape is handled", () => {
  const l: [number, number][] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
  expect(polygonArea(l)).toBe(12);
  expect(polygonArea([...l].reverse())).toBe(12);
});
