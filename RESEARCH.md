# Bangkok research: rules, zone and site data

Researched 1 January 2027. "Read" means I read the Thai clause itself. Anything else is marked.

## Recommendation

Build for **zone R10 (ย.10), block R10-4**: north of Sukhumvit Road, from near Asok to Thong Lo, up to Khlong Saen Saep.

| Candidate | For | Against |
|---|---|---|
| **R10-4, Phrom Phong to Thong Lo** | Dense condo area. Boundary mostly named streets. Wide main road and narrow sois. No special no-build order listed by name. | Few tagged building heights (2%). |
| R10-2, Ari | Better tagged heights (21% in OSM). | A 2020 Victory Monument order covers parts of Phaya Thai district (not read). Don Mueang's aviation safety zone also names the district. |
| R10-7, south of Sukhumvit | Close to BTS Phrom Phong. | Benchakitti Park order covers the surrounding area. Not read. |
| C3 (พ.3) | Commercial. | Condos over 5,000 sq m need a 16 m road, and over 10,000 sq m a 30 m road, or a station within 500 m. |

## Which law is in force

1. The 2013 plan (B.E. 2556) says it lasts five years (clause 1). The architects' association lists its end date as 15 May 2018.
2. It is still in force. Section 111 of the Town Planning Act 2019 keeps such plans alive until a new plan covers the same area. Read. The association's page says the same of plans unexpired on 9 September 2015.
3. A Bangkok ordinance of 13 March 2026 has a title that sounds like a replacement. It is an amendment under section 111 paragraph 2, changing factory and public-health rules only. Read. **FAR and open space are unchanged.**
4. The fourth revision is not law. Public review ended 9 November 2026, with about 5,000 petitions. Press reports expect it in late 2027. It may change these numbers.

## Rules for R10

| Rule | Value | Source | Status |
|---|---|---|---|
| Floor area ratio | max 8 : 1 | 2013 plan, cl. 17(1) | Read |
| Open space ratio | open space at least 4% of total floor area, and never below the building-law minimum | 2013 plan, cl. 17(2) | Read |
| Permeable planting | at least 50% of the open space | 2013 plan, cl. 17(2) | Read |
| Minimum open space | 30% of plot if residential, 10% if not | BMA 2001, cl. 52; MR 33, cl. 6 | Read |
| Height | any point: at most 2 × its horizontal distance to the far side of the nearest public road | BMA 2001, cl. 49 | Read |
| Front setback, road under 10 m | 6 m from road centre | BMA 2001, cl. 50(1) | Read |
| Front setback, road 10 to 20 m | 1/10 of road width, from road edge | BMA 2001, cl. 50(2) | Read |
| Front setback, road over 20 m | 2 m from road edge | BMA 2001, cl. 50(3) | Read |
| Side and rear, walls with openings | 2 m up to 9 m high, 3 m above | BMA 2001, cl. 54 | Read |
| Clear space all round | 1 m up to 15 m high, 2 m above | BMA 2001, cl. 55 | Read |
| High-rise or extra-large | 6 m from every boundary and road, above and below ground | MR 33, cl. 4 | Read |
| Fire road | 6 m clear road around a high-rise or extra-large building | MR 33, cl. 3 | Read |
| Canal setback | 3 m if the canal is under 10 m wide, 6 m if 10 m or wider | MR 55, cl. 42 | Read |
| Corner plot, two unequal roads | height measured from the wider road; building at most 60 m long on the narrower road | MR 55, cl. 46 | Read |
| Plot between two unequal roads | same, if the roads are at most 60 m apart and the building at most 60 m wide | MR 55, cl. 45 | Read |
| Two buildings on one plot | 4 to 6 m between walls with openings, for buildings under 23 m | MR 55, cl. 48 | Read |
| Smallest flat | 20 sq m | MR 55, cl. 19 | Read |
| Floor to floor | at least 2.60 m for homes and hotel rooms, 3.00 m for offices | MR 55, cl. 22 | Read |
| Planned road widening | setbacks start from the planned road edge | 2013 plan, cl. 36 | Read |
| FAR bonus | up to 20% in total | 2013 plan, cl. 51 to 57 | Read. Leave out of the base case. |
| Parking, condo | 1 per unit of 60 sq m or more, or 1 per 120 sq m in a large building, whichever is more | BMA 2001, cl. 83 to 85 | Read |
| Parking, office | 1 per 60 sq m | BMA 2001, cl. 84(6) | Read |

Use limits in R10: no road-width test for condos. Offices over 10,000 sq m need a 12 m road or a station within 500 m. Hotels over 80 rooms need the same. Station distance is measured from the platform edge (cl. 37).

### The rule that changes everything: road width

A **high-rise** is 23 m or taller, measured from ground to roof deck. An **extra-large building** is 10,000 sq m or more. Either one needs (MR 33, cl. 2):

- at least 12 m of plot frontage on a public road at least **10 m** wide, continuing at that width to another such road
- above 30,000 sq m, a road at least **18 m** wide

On a narrow soi the building must stay under 23 m **and** under 10,000 sq m, whatever the FAR says.

### Worked example, by hand

Plot 40 m wide × 50 m deep = 2,000 sq m. Residential. 3.2 m floors.

| | On an 8 m soi | On a 30 m road |
|---|---|---|
| FAR allows | 16,000 sq m | 16,000 sq m |
| High-rise allowed | No | Yes |
| Largest footprint | 1,400 sq m (30% open space) | 28 × 38 = 1,064 sq m (6 m all round) |
| Floors | 7 (22.4 m) | about 15 to 16 |
| Total floor area | about 9,800 sq m, FAR 4.9 | 16,000 sq m, FAR 8 |
| **What stops you** | **Road width** | **FAR** |

At FAR 8 the open space ratio asks for 32% of the plot, more than the 30% minimum. It takes over above FAR 7.5.

Use these numbers as test cases for the code.

## Site data

| Need | Source | Finding |
|---|---|---|
| Footprints | Overture, release 2026-12-16 | 3,996 buildings in the R10-4 test box, against 2,531 in OpenStreetMap alone. |
| Tagged heights | OpenStreetMap | Only 2% in R10-4. |
| Measured heights | Google Open Buildings 2.5D Temporal, 2023 | Covers the area. |
| Roads | OpenStreetMap | Good lines, but only 3 of 414 had a width. **The user must confirm road width.** |
| Zone boundary | 2013 plan annex, block list | Block R10-4 is described street by street. |
| City zoning map server | cpudgiapp.bangkok.go.th | Behind a bot check. Not used. |

Google heights compared with known heights, across R10-4 and 350 m around it (levels counted as 3.2 m):

| Known height | Buildings | Typical error |
|---|---|---|
| Under 12 m | 150 | 2.4 m |
| 12 to 30 m | 207 | 5.8 m |
| 30 to 70 m | 60 | 14 m |
| Over 70 m | 156 | 29 m, nearly always too low. Google's values stop near 99 m. |

This replaces an earlier, smaller sample that looked better for mid-size buildings. I checked for misalignment and for a better way to read the grid. Neither was the cause. The error is in the data, or in the floor counts.

So: use a tagged height first, then levels, then Google. Label which one each building uses. GlobalBuildingAtlas is non-commercial, so avoid it.

## Calls I made

- **Parking counts towards FAR.** No clause says so directly. Clause 54 exempts only extra public parking, which implies ordinary parking counts. This is the cautious reading.
- **Height is a sloping plane, not a flat cap.** Clause 49 says "from any point".
- **Zone edge:** draw it from the annex text, and warn the user near the edges.

- **Corner plots use Regulation 55.** The Bangkok ordinance says nothing on corners, so I apply the national rule.
- **Planned widening:** setbacks use the planned edge. The 10 m test for high-rises uses today's width, because the wider road does not exist yet. Assume widening is equal on both sides.

## Planned roads inside R10-4

Both are existing sois to be widened to **16 m** in total (2013 plan, project roads annex):

- **Road ข 38:** Soi Sukhumvit 39, full length.
- **Road ข 41:** Soi 49/11, then Soi 49, then Soi 49/4 to Thong Lo. The last part is called Soi Thong Lo 13 in OpenStreetMap.

## Zone outline

[data/r10-4.geojson](data/r10-4.geojson) is built from OpenStreetMap lines using the legal description. Area about 2.86 sq km. Six test points fall on the correct side, and the shape matches the official map by eye. It follows street centre lines, so treat the edges as accurate to about 20 m.

## Checks outside the envelope

- **Environmental report (EIA):** needed for a condo with 80 units or more, or 4,000 sq m or more. Same numbers for hotel rooms. Offices: 23 m tall or 10,000 sq m. Read in the association's summary of the 2023 notice and its 2025 amendment, not in the notices themselves.
- **Aviation:** the Don Mueang and Suvarnabhumi safety zones list their districts. Watthana, where R10-4 sits, is in neither. Read.

## Still open

1. The no-build list was checked by title only, not by reading each order.
2. The building ordinance text comes from the architects' association. Their page lists no amendments to it. The city's own copy refused access.
3. Real road widths. They need a site survey or the land office. The tool asks the user.
4. Whether a soi keeps its width all the way to the next road. The high-rise rule needs this. The tool asks the user.

## Sources

- [2013 plan, Royal Gazette text](https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf)
- [2013 plan, zone block list](https://download.asa.or.th/03media/04law/cpa/mr56-bma-blocks&roads.pdf)
- [2013 plan, land-use map](https://download.asa.or.th/03media/04law/cpa/mr56-bma-landuse.pdf)
- [2026 amending ordinance](https://download.asa.or.th/03media/04law/cpa/bb69-bma.pdf)
- [Town Planning Act 2019](https://download.asa.or.th/03media/04law/cpa/cpa62.pdf)
- [Bangkok Building Control Ordinance 2001](https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf)
- [Ministerial Regulation 33, as amended](https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf)
- [Ministerial Regulation 55, as amended](https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68(bm).pdf)
- [2013 plan, project roads](https://download.asa.or.th/03media/04law/cpa/mr56-bma-projectroads.pdf)
- [EIA project types, summary](https://download.asa.or.th/03media/04law/fubr/b5_eqma66-68t.pdf)
- Aviation safety zones: [Don Mueang](https://download.asa.or.th/03media/04law/ava/ma40-bkk.pdf), [Suvarnabhumi](https://download.asa.or.th/03media/04law/ava/ma51-smp.pdf)
- [Association list of plans and end dates](https://asa.or.th/mr-cp/)
- [Bangkok no-build orders](https://asa.or.th/bb-zonings/) and [national no-build orders](https://asa.or.th/mr-zonings/)
- [Fourth revision status, The Nation](https://www.nationthailand.com/business/property/40073336)
- [Google Open Buildings Temporal](https://sites.research.google/gr/open-buildings/temporal)
- [Overture Maps catalogue](https://stac.overturemaps.org/catalog.json)
