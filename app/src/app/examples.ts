import type { Ring } from "../geometry/polygon";

/** Real spots in R10-4 with low buildings on them today. Not plots that are for sale. */
export const EXAMPLES: { name: string; points: Ring }[] = [
  { name: "Main road", points: [[866.9, -1022.5], [889.1, -984.5], [863.1, -965.8], [836, -960.4], [822.8, -973.8], [819.8, -999.6]] },
  { name: "Narrow soi", points: [[-519, 547.4], [-512.6, 580.8], [-536.9, 588.5], [-558.9, 583.5], [-564.9, 571.8], [-560.4, 551.3]] },
  { name: "L-shape", points: [[-40.8, 271.1], [-99.4, 253.6], [-92.5, 230.6], [-68.4, 237.8], [-61.5, 214.8], [-27, 225.1]] },
];
