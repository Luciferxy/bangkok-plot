# What can I build here?

Draw a plot in Bangkok zone R10-4 (Sukhumvit, Asok to Thong Lo). See what the building rules allow, which rule is stopping you, and designs that fit, in 3D among the real buildings.

**Live: https://bangkok-plot.at-christmas.workers.dev**

Three views: **Map** to draw, **Rules** to watch each rule cut the space one step at a time, **Design** to compare buildings.

## Run it

```bash
cd app && npm install && npm run dev
```

Tests: `npm test`. Production build: `npm run build`.

## How it works

1. **Rules** (`app/src/rules`): every number, with its clause and a link to the Thai source.
2. **Allowed space** (`app/src/envelope`): for each floor, start with the plot and cut away what each rule forbids at that height.
3. **Designs** (`app/src/designs/generate.ts`): several building types, each fitted to the allowed space with its parking, planting and fire lane.
4. **Checklist** (`app/src/designs/check.ts`): measures each finished design again from its corners, using none of the engine's cutting code. A design that fails is never shown.
5. **Site** (`tools/site-data/build.py`): prepares the real buildings, roads and canals once. Rebuild with `uv run tools/site-data/build.py`.

There is no server. The plot stays in your browser and in the link you choose to share.

## Limits

- One zone only. Its outline is accurate to about 20 m.
- Most road widths are estimates. They start narrow on purpose, so confirm them.
- Most surrounding heights are satellite estimates, and tall towers can be well off. Trees and cars are invented, for scale.
- Basements, tree preservation and ground conditions are not covered.
- For early decisions only. An architect and the district office must confirm.

Research and sources: [RESEARCH.md](RESEARCH.md).

## Data credits

(c) OpenStreetMap contributors (ODbL), Overture Maps Foundation, Google Open Buildings 2.5D Temporal (CC BY 4.0), Microsoft building footprints (ODbL).
