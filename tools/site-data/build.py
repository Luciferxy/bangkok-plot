# /// script
# requires-python = ">=3.11"
# dependencies = ["pyarrow", "rasterio", "shapely>=2", "pyproj", "numpy"]
# ///
"""Builds app/public/site/site.json: the real buildings, roads and canal in and around zone R10-4.

Run from anywhere:  uv run tools/site-data/build.py
Downloads are kept in tools/site-data/.cache. Delete that folder to fetch fresh data.

Coordinates in the output are tenths of a metre, east and north of the origin (UTM zone 47N).
"""
import json, math, sys, time, urllib.parse, urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pyarrow.fs as pafs
import pyarrow.parquet as pq
import rasterio
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.transform import from_bounds as grid
from rasterio.windows import from_bounds as window
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box, shape
from shapely.ops import linemerge, substring, unary_union

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
CACHE = HERE / ".cache"
CACHE.mkdir(exist_ok=True)

OVERTURE_RELEASE = "2026-12-16.0"
OVERTURE_FILE = "part-00354-a13deefb-4286-523a-8748-1d7a45db641e-c000.zstd.parquet"  # the one that covers Bangkok
GOOGLE = "https://storage.googleapis.com/open-buildings-temporal-data/v1"
MARGIN = 350  # metres of city to keep around the zone
FLOOR = 3.2  # metres per floor when only a floor count is known
GOOGLE_CEILING = 95  # Google's heights flatten out near 99 m, so above this the real height may be more

to_m = Transformer.from_crs(4326, 32647, always_xy=True).transform
to_deg = Transformer.from_crs(32647, 4326, always_xy=True).transform

zone_deg = shape(json.loads((ROOT / "data/r10-4.geojson").read_text())["geometry"])
zone = shapely.transform(zone_deg, lambda c: np.column_stack(to_m(c[:, 0], c[:, 1])))
ORIGIN = (round(zone.centroid.x), round(zone.centroid.y))
area = box(*zone.buffer(MARGIN).bounds)
west, south = to_deg(area.bounds[0], area.bounds[1])
east, north = to_deg(area.bounds[2], area.bounds[3])


def fetch_osm():
    path = CACHE / "osm.json"
    if not path.exists():
        b = f"({south},{west},{north},{east})"
        query = f"""[out:json][timeout:50];(way[highway]{b};way[waterway]{b};way[natural=water]{b};relation[natural=water]{b};
          way[railway~"^(subway|light_rail|rail|platform)$"]{b};node[railway=station]{b};way[public_transport=platform]{b};
          way[leisure~"^(park|garden|pitch)$"]{b};way[landuse~"^(grass|forest)$"]{b};);out geom tags;"""
        request = urllib.request.Request("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": query}).encode(), {"User-Agent": "site-data-script/1.0"})
        path.write_bytes(urllib.request.urlopen(request, timeout=60).read())
    return json.loads(path.read_text())["elements"]


def fetch_buildings():
    path = CACHE / "buildings.parquet"
    if not path.exists():
        s3 = pafs.S3FileSystem(anonymous=True, region="us-west-2", request_timeout=40, connect_timeout=10)
        source = pq.ParquetFile(s3.open_input_file(f"overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=buildings/type=building/{OVERTURE_FILE}"), pre_buffer=True)
        names = [source.metadata.schema.column(i).path for i in range(source.metadata.num_columns)]
        at = {k: names.index(f"bbox.{k}") for k in ("xmin", "xmax", "ymin", "ymax")}
        groups = []
        for g in range(source.metadata.num_row_groups):
            s = {k: source.metadata.row_group(g).column(i).statistics for k, i in at.items()}
            if s["xmin"].min <= east and s["xmax"].max >= west and s["ymin"].min <= north and s["ymax"].max >= south:
                groups.append(g)
        table = source.read_row_groups(groups, columns=["id", "bbox", "height", "num_floors", "is_underground", "names", "sources", "geometry"])
        x0, x1 = table["bbox"].combine_chunks().field("xmin").to_numpy(), table["bbox"].combine_chunks().field("xmax").to_numpy()
        y0, y1 = table["bbox"].combine_chunks().field("ymin").to_numpy(), table["bbox"].combine_chunks().field("ymax").to_numpy()
        pq.write_table(table.filter((x0 <= east) & (x1 >= west) & (y0 <= north) & (y1 >= south)), path)
    return pq.read_table(path).to_pylist()


def fetch_heights():
    """Google's 2023 building heights as a 1 m grid over the area."""
    path = CACHE / "heights.npy"
    x0, y0, x1, y1 = area.bounds
    size = (round(y1 - y0), round(x1 - x0))
    if not path.exists():
        manifest = json.loads(urllib.request.urlopen(f"{GOOGLE}/manifests/31_EPSG_32647_2023_06_30.json", timeout=40).read())
        band = [b["id"] for b in manifest["bands"]].index("building_height") + 1
        result = np.zeros(size, dtype="float32")
        for source in (s for t in manifest["tilesets"] for s in t["sources"]):
            a, d = source["affineTransform"], source["dimensions"]
            left, top = a["translateX"], a["translateY"]
            if left >= x1 or left + d["width"] * a["scaleX"] <= x0 or top <= y0 or top + d["height"] * a["scaleY"] >= y1:
                continue
            url = "/vsicurl/" + manifest["uriPrefix"].replace("gs://", "https://storage.googleapis.com/") + source["uris"][0]
            with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MULTIRANGE="YES", GDAL_NUM_THREADS="4"), rasterio.open(url) as r:
                tile = r.read(band, window=window(x0, y0, x1, y1, r.transform), out_shape=size, boundless=True, fill_value=0)
            result = np.maximum(result, np.nan_to_num(tile))
        np.save(path, result.astype("float32"))
    return np.load(path), grid(*area.bounds, size[1], size[0])


started = time.time()
with ThreadPoolExecutor(3) as pool:
    jobs = [pool.submit(f) for f in (fetch_osm, fetch_buildings, fetch_heights)]
    osm, raw_buildings, (heights, transform) = [j.result() for j in jobs]
print(f"data ready in {time.time() - started:.0f} s")


def local(points):
    return [round((v - o) * 10) for p in points for v, o in zip(p, ORIGIN)]


# ---------- buildings ----------
shapes, details = [], []
for b in raw_buildings:
    if b.get("is_underground"):
        continue
    geometry = shapely.transform(shapely.from_wkb(b["geometry"]), lambda c: np.column_stack(to_m(c[:, 0], c[:, 1])))
    for part in getattr(geometry, "geoms", [geometry]):
        part = part.simplify(0.25).buffer(0)
        if part.geom_type == "Polygon" and part.area >= 8 and part.intersects(area):
            shapes.append(shapely.geometry.polygon.orient(part))
            details.append(b)

labels = rasterize(((s, i + 1) for i, s in enumerate(shapes)), out_shape=heights.shape, transform=transform, dtype="int32")
order = np.argsort(labels, axis=None, kind="stable")
starts = np.searchsorted(labels.ravel()[order], np.arange(1, len(shapes) + 2))
sorted_heights = heights.ravel()[order]

buildings, counts, compared = [], Counter(), []
for i, (s, b) in enumerate(zip(shapes, details)):
    cells = sorted_heights[starts[i] : starts[i + 1]]
    measured = float(np.percentile(cells, 75)) if len(cells) >= 6 else 0
    if b["height"]:
        height, source = b["height"], "tag"
    elif b["num_floors"]:
        height, source = b["num_floors"] * FLOOR, "floors"
    elif measured >= 2.5:
        height, source = measured, "google-min" if measured >= GOOGLE_CEILING else "google"
    else:
        height, source = 6.0, "guess"
    counts[source] += 1
    if source in ("tag", "floors") and measured:
        compared.append((height, measured))
    name = ((b["names"] or {}).get("primary") or "") if b["names"] else ""
    common = dict((b["names"] or {}).get("common") or []) if b["names"] else {}
    buildings.append({"h": round(height, 1), "s": source, "p": local(s.exterior.coords[:-1]), **({"i": [local(r.coords[:-1]) for r in s.interiors if Polygon(r).area > 4]} if s.interiors else {}), **({"n": common.get("en") or name} if name else {})})

# ---------- roads ----------
# Nobody publishes these widths, so each is an estimate for the user to correct. They lean narrow on purpose:
# 10 m unlocks a high-rise, and a guess must never do that on a side street.
CLASS_WIDTH = {"motorway": 25, "trunk": 30, "primary": 30, "secondary": 20, "tertiary": 8, "unclassified": 8, "residential": 6, "living_street": 6, "service": 5}
# Main roads are mapped as two one-way lines. This is how wide to draw each one; "w" stays the whole road.
ONE_WAY_DRAWN = {"motorway": 11, "trunk": 13, "primary": 13, "secondary": 9}
building_tree = shapely.STRtree(shapes)


def room_between_buildings(line):
    """Typical clear gap between the buildings on both sides: the road cannot be wider than this."""
    gaps = []
    for d in np.arange(5, max(6, line.length), 10):
        p, q = line.interpolate(d), line.interpolate(min(d + 1, line.length))
        length = math.hypot(q.x - p.x, q.y - p.y)
        if length < 0.1:
            continue
        nx, ny = -(q.y - p.y) / length, (q.x - p.x) / length
        sides = []
        for sign in (1, -1):
            ray = LineString([p, (p.x + sign * nx * 30, p.y + sign * ny * 30)])
            hits = [p.distance(shapes[k].intersection(ray)) for k in building_tree.query(ray, predicate="intersects")]
            sides.append(min(hits, default=30))
        gaps.append(sum(sides))
    return float(np.percentile(gaps, 25)) if gaps else None


def line_of(element):
    return LineString([to_m(g["lon"], g["lat"]) for g in element["geometry"]])


named = lambda n: [line_of(e) for e in osm if e["type"] == "way" and e["tags"].get("highway") and e["tags"].get("name:en") == n]


def planned_lines():
    """Sois that the 2013 plan widens to 16 m: road 38 (Soi 39) and road 41 (49/11, part of 49, then 49/4)."""
    soi49 = linemerge(unary_union(named("Soi Sukhumvit 49")))
    if soi49.geom_type != "LineString":
        soi49 = max(soi49.geoms, key=lambda g: g.length)
    def junction(name):
        corners = [Point(c) for line in named(name) for c in line.coords]
        return soi49.project(min(corners, key=soi49.distance))
    a, b = junction("Soi Sukhumvit 49/11"), junction("Soi Sukhumvit 49/4")
    middle = substring(soi49, min(a, b), max(a, b))
    print(f"road 41: the Soi 49 stretch is {middle.length:.0f} m (the plan says about 260)")
    return unary_union([*named("Soi Sukhumvit 39"), *named("Soi Sukhumvit 49/11"), *named("Soi Sukhumvit 49/4"), *named("Soi Thong Lo 13"), middle])


planned = planned_lines()
roads, skipped = [], Counter()
for e in osm:
    tags = e.get("tags", {})
    kind = tags.get("highway", "").removesuffix("_link")
    if e["type"] != "way" or not kind or "geometry" not in e:
        continue
    if kind not in CLASS_WIDTH or tags.get("tunnel") == "yes":
        skipped[kind] += 1
        continue
    whole = line_of(e)
    # Split where a planned widening starts or stops, so only the right stretch gets it.
    near = planned.buffer(1.5)
    pieces = [(g, True) for g in getattr(whole.intersection(near), "geoms", [whole.intersection(near)])] + [(g, False) for g in getattr(whole.difference(near), "geoms", [whole.difference(near)])]
    for line, widened in pieces:
        line = line.intersection(area)
        for part in getattr(line, "geoms", [line]):
            if part.geom_type != "LineString" or part.length < (12 if widened else 2):
                continue
            room = room_between_buildings(part)
            try:
                tagged = float(tags["width"])
            except (KeyError, ValueError):
                tagged = None
            width = tagged or CLASS_WIDTH[kind]
            if not tagged and room and room < width and kind not in ("primary", "secondary", "trunk", "motorway"):
                width = max(3, math.floor(room * 2) / 2)
            roads.append({"k": kind, "w": width, "t": "tag" if tagged else "estimate", "p": local(part.simplify(0.3).coords), **({"n": tags.get("name:en") or tags.get("name")} if tags.get("name") else {}), **({"d": ONE_WAY_DRAWN[kind]} if tags.get("oneway") == "yes" and kind in ONE_WAY_DRAWN else {}), **({"f": 16} if widened else {}), **({"b": 1} if tags.get("bridge") not in (None, "no") else {}), **({"room": round(room, 1)} if room else {})})

# ---------- water, rail, green ----------
ways = [e for e in osm if e["type"] == "way" and "geometry" in e]
clip = lambda g: [p for p in getattr(g.intersection(area), "geoms", [g.intersection(area)]) if not p.is_empty]
canals = [{"n": e["tags"].get("name:en") or e["tags"].get("name", ""), "w": float(e["tags"]["width"]) if e["tags"].get("width", "").replace(".", "").isdigit() else (16 if "Saen Saep" in e["tags"].get("name:en", "") else 6), "t": "tag" if e["tags"].get("width") else "estimate", "p": local(p.coords)} for e in ways if e["tags"].get("waterway") in ("canal", "river", "drain", "ditch", "stream") and e["tags"].get("tunnel") in (None, "no") for p in clip(line_of(e)) if p.geom_type == "LineString"]
ring = lambda e: Polygon([to_m(g["lon"], g["lat"]) for g in e["geometry"]]).buffer(0) if len(e["geometry"]) > 3 else Polygon()
areas = lambda test: [local(p.exterior.coords[:-1]) for e in ways if test(e["tags"]) for p in clip(ring(e)) if p.geom_type == "Polygon" and p.area > 20]
rails = [{"k": e["tags"]["railway"], "b": int(e["tags"].get("bridge") not in (None, "no")), "u": int(e["tags"].get("tunnel") not in (None, "no")), "p": local(p.coords)} for e in ways if e["tags"].get("railway") in ("subway", "light_rail", "rail") for p in clip(line_of(e)) if p.geom_type == "LineString"]
platforms = [local(p.exterior.coords[:-1] if p.geom_type == "Polygon" else p.coords) for e in ways if e["tags"].get("railway") == "platform" or (e["tags"].get("public_transport") == "platform" and e["tags"].get("highway") != "bus_stop" and (e["tags"].get("train") == "yes" or e["tags"].get("subway") == "yes" or e["tags"].get("light_rail") == "yes")) for p in clip(ring(e) if e["geometry"][0] == e["geometry"][-1] else line_of(e))]
stations = [{"n": e["tags"].get("name:en") or e["tags"].get("name", ""), "p": local([to_m(e["lon"], e["lat"])])} for e in osm if e["type"] == "node"]

site = {
    "origin": {"epsg": 32647, "east": ORIGIN[0], "north": ORIGIN[1]},
    "unit": 0.1,
    "zone": local(zone.exterior.coords[:-1]),
    "extent": local([area.bounds[:2], area.bounds[2:]]),
    "buildings": buildings,
    "roads": roads,
    "canals": canals,
    "water": areas(lambda t: t.get("natural") == "water"),
    "green": areas(lambda t: t.get("leisure") in ("park", "garden", "pitch") or t.get("landuse") in ("grass", "forest")),
    "rails": rails,
    "platforms": platforms,
    "stations": stations,
    "credits": ["© OpenStreetMap contributors", f"Overture Maps {OVERTURE_RELEASE}", "Google Open Buildings 2.5D Temporal (2023)", "Microsoft building footprints"],
}
out = ROOT / "app/public/site/site.json"
out.write_text(json.dumps(site, ensure_ascii=False, separators=(",", ":")))
print(f"{len(buildings)} buildings, heights from {dict(counts)}")
for low, high in ((0, 12), (12, 30), (30, 70), (70, 400)):
    errors = [abs(h - m) for h, m in compared if low <= h < high]
    if errors:
        print(f"  Google against known heights, {low}-{high} m: {len(errors)} buildings, typical error {np.median(errors):.1f} m")
print(f"{len(roads)} roads, widths from {dict(Counter(r['t'] for r in roads))}, widened {sum('f' in r for r in roads)}; skipped {dict(skipped)}")
print(f"{len(canals)} canals, {len(rails)} rails, {len(platforms)} platforms, {[s['n'] for s in stations]}")
print(f"{out.relative_to(ROOT)}: {out.stat().st_size / 1e6:.1f} MB, {time.time() - started:.0f} s")
