import type { Region } from "../geometry/polygon";

export type FloorKind = "ground" | "parking" | "rooms";

export interface DesignFloor { kind: FloorKind; bottom: number; top: number; outline: Region; area: number }

export interface Design {
  id: "most" | "slim" | "court" | "garden" | "low";
  name: string;
  idea: string;
  size: "small" | "big";
  floors: DesignFloor[];
  /** To the roof deck. */
  height: number;
  /** Lift and plant room on the roof. */
  plant?: { outline: Region; top: number };
  planting: Region;
  floorArea: number;
  footprint: number;
  rooms: number;
  /** Homes of 60 sq m or more, which each need a parking space. */
  largeRooms: number;
  roomArea: number;
  /** Inside area of the smallest home planned. */
  smallestHome: number;
  carsNeeded: number;
  carSpaces: number;
  /** Share of the living or working floors within 9 m of an outside wall. */
  daylight: number;
}

/** Solid edge or railing around every roof. It counts towards the height slope. */
export const PARAPET = 1.1;
/** Floor area one car takes, including its share of ramps and aisles. A usual planning figure, not a legal one. */
export const AREA_PER_CAR = 30;
export const DAYLIGHT_DEPTH = 9;

/** Our planning assumptions. They drive the room and car counts, not the legal limits. */
export const ROOMS = {
  condo: { one: "home", many: "homes", efficiency: 0.8, size: 47, large: 0.4 }, // 60% at 35 sq m, 40% at 65 sq m
  office: { one: "work place", many: "work places", efficiency: 0.82, size: 10, large: 0 },
  hotel: { one: "room", many: "rooms", efficiency: 0.68, size: 30, large: 0 },
} as const;
