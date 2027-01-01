// Every number the engine uses, with the clause it comes from. Lengths in metres, areas in square metres.

export type BuildingUse = "condo" | "office" | "hotel";

const PLAN_2013 = { name: "Bangkok comprehensive plan 2013", url: "https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf" };
const BMA_2001 = { name: "Bangkok Building Control Ordinance 2001", url: "https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf" };
const MR_33 = { name: "Ministerial Regulation 33", url: "https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf" };
const MR_55 = { name: "Ministerial Regulation 55", url: "https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68(bm).pdf" };

export interface RuleSource {
  title: string;
  says: string;
  clause: string;
  document: { name: string; url: string };
  /** Set when the text leaves room for doubt and we had to choose a reading. */
  ourReading?: string;
}

export const SOURCES = {
  far: { title: "Floor area ratio", says: "Total floor area at most 8 times the plot", clause: "17(1)", document: PLAN_2013, ourReading: "Parking floors count towards floor area." },
  openRatio: { title: "Open space ratio", says: "Open space at least 4% of total floor area", clause: "17(2)", document: PLAN_2013 },
  openMinimum: { title: "Minimum open space", says: "30% of the plot for homes, 10% for other uses", clause: "52", document: BMA_2001, ourReading: "Hotels are held to 30%, because the ordinance counts temporary living as residential." },
  permeable: { title: "Planted, permeable ground", says: "At least half of the open space", clause: "17(2)", document: PLAN_2013 },
  heightSlope: { title: "Height slope from the road", says: "No point higher than twice its distance to the far side of the road", clause: "49", document: BMA_2001 },
  corner: { title: "Two unequal roads", says: "Height may be measured from the wider road if the building is at most 60 m long", clause: "45 and 46", document: MR_55, ourReading: "The Bangkok ordinance is silent on this, so the national rule applies." },
  roadSetback: { title: "Setback from the road", says: "Under 10 m wide: 6 m from the centre. 10 to 20 m: a tenth of the width. Over 20 m: 2 m", clause: "50", document: BMA_2001 },
  plannedRoad: { title: "Planned road widening", says: "Setbacks start from the planned road edge", clause: "36", document: PLAN_2013, ourReading: "Widening is assumed equal on both sides." },
  neighbour: { title: "Distance to neighbours", says: "2 m for buildings up to 9 m high, 3 m above", clause: "50", document: MR_55, ourReading: "All outside walls are assumed to have windows or balconies." },
  clearSpace: { title: "Clear space all round", says: "1 m for buildings up to 15 m high, 2 m above", clause: "55", document: BMA_2001 },
  canal: { title: "Setback from a canal", says: "3 m if it is under 10 m wide, otherwise 6 m", clause: "42", document: MR_55 },
  bigSetback: { title: "High-rise or extra-large setback", says: "6 m from every boundary and road", clause: "3 and 4", document: MR_33 },
  bigRoad: { title: "Road needed for a large building", says: "23 m tall or 10,000 sq m needs 12 m of frontage on a road at least 10 m wide. Above 30,000 sq m, 18 m wide", clause: "2", document: MR_33 },
  officeRoad: { title: "Road needed for a large office", says: "Above 10,000 sq m needs a 12 m road, or a station within 500 m", clause: "17(10)", document: PLAN_2013 },
  hotelRoad: { title: "Road needed for a larger hotel", says: "More than 80 rooms needs a 12 m road, or a station within 500 m", clause: "17(8)", document: PLAN_2013 },
  bonus: { title: "Floor area bonus", says: "Up to 20% more floor area for storing rainwater, a certified green building, or low-cost homes", clause: "51 to 57", document: PLAN_2013 },
  fireLane: { title: "Fire lane", says: "A clear road 6 m wide all round a high-rise or extra-large building", clause: "3", document: MR_33 },
  homeSize: { title: "Smallest home", says: "At least 20 sq m inside each home", clause: "19", document: MR_55 },
  access: { title: "Fire engine access", says: "The land from the road to a large building must be at least 12 m wide and clear", clause: "2", document: MR_33 },
  front: { title: "Front of the building", says: "An eighth of the outside wall faces a road within 20 m, or there is 12 m of open space in front (6 m up to 3 floors)", clause: "52(6) and 53", document: BMA_2001 },
  parking: { title: "Parking", says: "Homes of 60 sq m or more: 1 each. Offices: 1 per 60 sq m. Hotels: by room count. Any large building: at least 1 per 120 sq m", clause: "83 to 85", document: BMA_2001, ourReading: "We allow 30 sq m of floor area per car, ramps included." },
  storey: { title: "Floor to floor height", says: "At least 2.6 m for homes and hotel rooms, 3.0 m for offices", clause: "22", document: MR_55 },
} satisfies Record<string, RuleSource>;

/** "clause 17(1)" or "clauses 3 and 4". */
export const clauseText = (s: RuleSource) => `${/ and | to /.test(s.clause) ? "clauses" : "clause"} ${s.clause}`;

export const FAR_MAX = 8;
export const OPEN_SPACE_RATIO = 0.04;
export const openSpaceMinimum = (use: BuildingUse) => (use === "office" ? 0.1 : 0.3);

/** At this height a building is a high-rise; at this floor area it is extra-large. Both are "from", not "above". */
export const BIG_HEIGHT = 23;
export const BIG_AREA = 10_000;
export const BIG_SETBACK = 6;
export const BIG_FRONTAGE = 12;
export const BIG_ROAD = 10;
export const HUGE_AREA = 30_000;
export const HUGE_ROAD = 18;

export const OFFICE_AREA = 10_000;
export const HOTEL_ROOMS = 80;
export const HOTEL_ROAD = 12;
/** All bonuses together may add this much. */
export const BONUS_MAX = 0.2;
/** The bonuses offered in the menu. */
export const BONUS_STEPS = [0, 0.05, 0.1, 0.15, 0.2];
/** Rainwater storage that earns 5% more floor area: 1 cubic metre for every 50 sq m of plot. More storage earns more, in proportion. */
export const rainwaterFor = (bonus: number, plotArea: number) => (plotArea / 50) * (bonus / 0.05);
export const OFFICE_ROAD = 12;
export const TWO_ROAD_LIMIT = 60;

/** Our default floor heights. The legal minimum is 2.6 m for homes and hotel rooms, 3.0 m for offices (MR 55, clause 22). */
export const FLOOR_HEIGHT: Record<BuildingUse, number> = { condo: 3.2, office: 3.8, hotel: 3.2 };

/** Setback measured from the road edge, for a road of this width. */
export function roadSetback(roadWidth: number): number {
  if (roadWidth < 10) return 6 - roadWidth / 2;
  if (roadWidth <= 20) return roadWidth / 10;
  return 2;
}

export const neighbourSetback = (buildingHeight: number) => (buildingHeight <= 9 ? 2 : 3);
export const clearSpace = (buildingHeight: number) => (buildingHeight <= 15 ? 1 : 2);
export const canalSetback = (canalWidth: number) => (canalWidth < 10 ? 3 : 6);
