# Domain primer: from plot to building

Prepared 31 December 2026, before the assignment was started. The real brief is unknown. This covers the likely ground: Indian real estate, with Bengaluru as the example.

## The words you need

| Term | Meaning |
|---|---|
| Plot / site area | The land, in square metres or square feet. 1 sq m = 10.764 sq ft. |
| Setback | The strip that must stay open between the plot edge and the building. |
| FAR (also FSI) | Total counted floor area ÷ plot area. FAR 1.75 on 200 sq m allows 350 sq m across all floors. |
| Ground coverage | Share of the plot the building's footprint covers. |
| Stilt floor | An open ground level used for parking. |
| Massing | The plain block shape of a building, before rooms or detail. |
| Carpet area | Usable floor inside a flat. The legal (RERA) definition includes internal partition walls and leaves out external walls, balconies and shafts. From general knowledge; read section 2(k) of the RERA Act before relying on it. |
| Built-up area | Carpet area plus walls and balconies. |
| Super built-up area | Built-up area plus a share of lobbies, stairs and amenities. |
| Loading | The gap between super built-up and carpet area. Published ranges disagree, from about 15% to 60%. |
| Unit mix | How many 1, 2 and 3 BHK flats a building has. |
| IFC / BIM | IFC is the open file format for building models that know what a wall or door is. BIM is that way of working. |
| DXF / DWG | CAD drawing files. DXF is readable by open tools; DWG usually needs converting first. |

## Bengaluru setbacks

**Checked against the official gazette** of 5 January 2026 (UDD 235 MNJ 2025(E), Table 8). These apply to buildings up to 12 m tall, not counting a stilt floor. On plots up to 250 sq m they apply up to 15 m including the stilt.

| Site area (sq m) | Front | Rear | Sides |
|---|---|---|---|
| Up to 60 | 0.75 m | none | 0.60 m on any one side |
| Above 60, up to 150 | 0.90 m | 0.70 m | 0.70 m on any one side |
| Above 150, up to 250 | 1.0 m | 0.80 m | 0.80 m each side |
| Above 250, up to 4,000 | 12% of depth | 8% of depth | 8% of width each side |
| Above 4,000 | 5.0 m | 5.0 m | 5.0 m |

The scanned gazette is hard to read in the first three rows. "None" for the rear in row 1 comes from the Studio Matrx guide.

The same gazette also says:
- Plots up to 250 sq m: maximum height 12 m, not counting the stilt floor.
- Road narrower than 9 m, residential (main) zone: maximum height 15 m including the stilt.
- Plots up to 4,000 sq m: the zone chapter's coverage percentages no longer apply.
- Apartments need a road at least 9 m wide. Above 200 and below 360 sq m, at most 6 flats.

Taller buildings use Table 9, where setbacks rise with height.

## Bengaluru FAR, residential (main) zone

**Not checked against an official text.** From the Studio Matrx guide. The FAR is the lower of what the plot size and the road width allow.

| Plot (sq m) | FAR | Road width needed |
|---|---|---|
| Up to 360 | 1.75 | up to 12 m |
| Above 360, up to 1,000 | 2.25 | above 12 m |
| Above 1,000, up to 2,000 | 2.50 | above 18 m |
| Above 2,000, up to 4,000 | 3.00 | above 24 m |
| Above 4,000, up to 20,000 | 3.25 | above 30 m |

Several blogs say FAR is 1.75 everywhere, which conflicts with this. Parking, stairs and lift shafts are reported as not counting towards FAR.

The setback rules were amended again on 17 October 2026 (UDD 338 MNJ 2026(E)). I have not read that text.

## Worked example

40 × 60 ft plot = 12.19 × 18.29 m = 223 sq m.
- Setbacks: 1.0 m front, 0.8 m rear, 0.8 m each side.
- Largest footprint: 10.59 × 16.49 m = 174.6 sq m.
- FAR 1.75 allows 390.2 sq m, so about 2.2 full floors. **FAR runs out before height does.** A useful tool shows which rule is the one stopping you.

## Where these tools usually go wrong

- Real plots are not rectangles. Insetting an uneven polygon by a different distance per edge is the hard part.
- Which edge is the road? Corner plots have more than one front.
- Feet and metres get mixed. Pick metres inside, convert only on screen.
- Reading a drawing: a wrong scale makes everything wrong. Ask the user to confirm one known length.
- A vision model can invent a wall. Show the original drawing beside the result and let people correct it.
- A confident number with no source. Show the rule and where it came from.

## What already exists

- [Zoneity](https://zoneity.app/blog/gba-zoning-amendment-2026): says it draws the building that fits a plot, with floors, height and gaps.
- [Setback Visualizer](https://www.studiomatrx.org/for-designers/setback-visualizer): flat setback diagrams for Indian cities.
- [Tutelia](https://discourse.threejs.org/t/tutelia-from-a-2d-floor-plan-to-a-3d-house-you-can-walk-through-in-the-browser/95545.md) and [openPlan3D](https://github.com/laanlabs/openPlan3D): floor plan to 3D in the browser.
- [BRIXX by Tagbin](https://yourstory.com/2026/08/tagbin-brixx-ai-building-design-bim-platform): text to building designs.

A plain "enter a plot, get a box" tool is not new. Being right, explaining itself and handling odd inputs is where to stand out.

## Building blocks (versions on 31 December 2026)

| Need | Use |
|---|---|
| 3D in the browser | `three` 0.188.0 |
| Read or write IFC | `web-ifc` 0.0.81; viewer parts in `@thatopen/components` 3.6.1. Avoid `web-ifc-three`, which is deprecated. |
| Floor plan recognition | CubiCasa5k is the common open dataset and model. Check its licence before using it. |

## Sources

- [Official gazette, 5 January 2026](https://archive.org/details/in.gazette.karnataka_eo.2026-01-05.9676)
- [Studio Matrx Bengaluru guide](https://www.studiomatrx.org/guides/architect-compliance-map-bengaluru-india)
- [Housing.com on RERA carpet area](https://housing.com/news/carpet-area-definition-changes-rera/)
- [Lawyers' summary of the January amendment](https://corporate.cyrilamarchandblogs.com/2026/02/amendment-to-zonal-regulations-under-revised-master-plan-2015-streamlining-setback-requirements-and-parking-provisions-in-bengaluru/) (found, not read)
