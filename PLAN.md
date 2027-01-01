# Build plan

Deadline: **Sunday 3 January 2027, 9:14 am IST**. Rules and sources are in [RESEARCH.md](RESEARCH.md).

## What we are building

One web page for zone R10-4. The user draws a plot on a map of the real area and picks the road and building type. The page shows the allowed space in 3D, what limits it, and designs that fit. Everything updates as they drag.

**The idea that sets it apart:** it always says *which rule is stopping you*. On a narrow soi that is usually road width, not floor area ratio.

## Main decisions

| Decision | Choice | Why |
|---|---|---|
| Map and 3D | One Three.js scene. Top view for drawing, tilt for 3D. | One set of coordinates, so the plot and building cannot drift apart. No outside map service to fail. |
| Site data | Prepared once, shipped with the app | Fast, and works when map servers are down. |
| Backend | None | Nothing needs one. |
| Units | Metres inside. Show square wah and rai beside sq m. | Thai developers think in wah and rai. |
| Starting state | A ready-made irregular plot with a result showing | The first screen is never empty. |
| AI in the tool | None | The answers must be exact and repeatable. |

## How the allowed space is worked out

1. **Label each plot edge:** road, canal or neighbour. Guess from the map, and let the user change it.
2. **Work out both cases.** The setbacks depend on the building's size, and the size depends on the setbacks. So solve it twice:
   - **Low:** under 23 m and under 10,000 sq m.
   - **High:** only if the road and frontage qualify.
3. **Slice by floor.** For each floor, take the plot and remove a strip along every edge. The strip's width depends on that edge's rule and the height of that floor.
4. **Apply the height slope.** Remove anything too close to the road for its height.
5. **Apply the totals:** open space, then floor area ratio.
6. **Name the limit:** report the rule that removed the last possible floor area.

Removing strips, instead of shrinking the outline, is what keeps L-shapes and sharp corners correct.

## Designs

Three generators, so at least two fit on most plots:

1. **Maximum area:** follows the allowed space floor by floor.
2. **Slim tower or bar:** a regular rectangle, easier to build and sell.
3. **Courtyard or stepped:** gives up area for light and open space.

Each shows floors, floor area, units, parking, open space and a checklist. **The checklist measures the finished shape itself.** It does not trust the generator.

If nothing fits, say so and name the rule.

## How it will look

Plain extruded blocks would look like a prototype. The building must be generated, because it changes as you drag, but it does not have to be plain.

| Layer | Treatment |
|---|---|
| **The design** | Most detail: glass, floor slabs, balconies, a taller ground floor, roof garden and plant room. Built by code from each floor's outline, so it still updates live. |
| **The real city** | Quiet on purpose: soft off-white buildings with faint floor lines, so the design stands out. Same approach as an architect's site model. |
| **Ready-made models** | Trees, cars and street lamps. Placed in large numbers as repeated copies, which is cheap to draw. |
| **Ground** | Road surfaces with lane lines and pavements, the canal as water, planted open space, the raised BTS line. |
| **Light** | Low sun with soft shadows, darkened corners, sky reflections in the glass, slight distance haze. |
| **Allowed space** | Thin glowing outline and faint fill. Each rule has its own colour when you point at it. |

Two views: **Rules** (clear, diagram-like) and **Presentation** (full materials, for showing a client).

Check every model's licence before using it, and list it in the repo.

## Files

| Part | Job |
|---|---|
| `app/` | The starter, renamed. Done. |
| `app/src/rules/` | Every number with its clause and source link |
| `app/src/geometry/` | Strips, slices, areas |
| `app/src/designs/` | Generators and the separate checker |
| `app/src/scene/` | Site, allowed space, buildings, drawing |
| `app/src/ui/` | Inputs, results, checklist |
| `tools/site-data/` | Scripts that prepare the map data |

## Order of work

These are cut-off times, not estimates.

| # | Step | Done when | Cut-off (IST) |
|---|---|---|---|
| 1 ✓ | Rules and geometry | Both hand-worked examples pass as tests | Fri 1 Jan, evening |
| 2 ✓ | Site data | Buildings and roads of R10-4 load, each height labelled by source | Fri 1 Jan, evening |
| 3 | Draw and see it live | Draw any plot and the allowed space updates ✓. First public link: waiting for approval. | Fri 1 Jan, night |
| 4 ✓ | Look: light, materials, trees, roads | A screenshot you would show a client | Sat 2 Jan, morning |
| 5 ✓ | Designs and checklist | Two or more designs pass the separate checker | Sat 2 Jan, midday |
| 6 ✓ | Try to break it | The list below passes | Sat 2 Jan, evening |
| 7 ✓ | Final polish | Runs smoothly on a normal laptop | Sat 2 Jan, night |
| 8 | **Your write-up and transcripts** | Doc open to anyone with the link | Sat 2 Jan, night |
| 9 | Submit | Receipt saved | **Sun 3 Jan, 1 am**, leaving 8 hours spare |

## Ways we will try to break it

- Triangle, L-shape, very thin plot, sharp corner, 20 or more points
- Lines that cross each other: refuse, and say why
- Tiny plot where nothing fits, and a very large one
- Corner plot, plot between two roads, plot by the canal, plot with no road
- Road at exactly 10 m and 20 m, frontage at exactly 12 m
- Height at exactly 23 m, area at exactly 10,000 sq m
- Plot on Soi 39 or Soi 49, where widening applies
- Plot across or outside the zone edge: warn clearly
- Hundreds of random plots: no design may fail the separate checker, and floor areas must add up

Speed targets: update within 50 ms while dragging, and 60 frames a second.

## If time runs short, drop in this order

1. Third design
2. Hotel as a building type, keeping condo and office
3. FAR bonus switch
4. Cars and street lamps

Never drop: any plot shape, real surroundings, live updates, the separate checker, or the building's materials and light.

## What only you can do

- Write the one-pager and the transcript note. Keep notes as we go.
- Pick your best past project, and gather your résumé, LinkedIn and GitHub links.
- Approve the public repo and the public link before each goes live.
