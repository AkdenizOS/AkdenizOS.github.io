"""Build campus-trees.js from the canopy height map by Meta and WRI (CC BY 4.0, satellite images from 2018).

base=https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm
curl -fL "$base/1221012331.tif" -o /tmp/canopy.tif
uv run --with numpy --with pillow --with shapely --with tifffile tools/trees.py /tmp/canopy.tif

Run it again whenever campus-data.js or bus-routes.js changes. Trunks avoid the mapped roads and buildings.
"""
import json
import math
import re
import sys
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image, ImageDraw

from campus import LAT, LON, east, north

ROOT = Path(__file__).resolve().parents[1]
EARTH = 6378137
# The canopy map lies this far from the OSM footprints. The offset minimises canopy over roads and buildings.
SHIFT_X, SHIFT_Z = 5, -4
MIN_HEIGHT, MIN_CROWN = 3, 6
CELL = 64
DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_"


def campus_data():
    source = (ROOT / "campus-data.js").read_text(encoding="utf-8")
    return {name: json.loads(value) for name, value in re.findall(r"export const (\w+) = (.*?);\n", source, re.S)}


def canopy(filename, xs, zs):
    """Read canopy heights at game coordinates, decoding only the tiles that cover the campus."""
    lat = np.radians(LAT + (xs + SHIFT_X - 9.5) / north)
    lon = np.radians(LON + (zs + SHIFT_Z - 24) / east)
    with tifffile.TiffFile(filename) as tif:
        page = tif.pages[0]
        scale = page.tags["ModelPixelScaleTag"].value
        origin = page.tags["ModelTiepointTag"].value
        rows = ((origin[4] - EARTH * np.log(np.tan(np.pi / 4 + lat / 2))) / scale[1]).astype(int)
        cols = ((lon * EARTH - origin[3]) / scale[0]).astype(int)
        size, across = page.tilewidth, math.ceil(page.imagewidth / page.tilewidth)
        heights = np.zeros((len(xs), len(zs)), np.float32)
        for tr in np.unique(rows // size):
            for tc in np.unique(cols // size):
                i = tr * across + tc
                if not page.databytecounts[i]:
                    continue
                tif.filehandle.seek(page.dataoffsets[i])
                tile = np.squeeze(page.decode(tif.filehandle.read(page.databytecounts[i]), int(i))[0])
                r, c = np.nonzero(rows // size == tr)[0], np.nonzero(cols // size == tc)[0]
                heights[np.ix_(r, c)] = tile[np.ix_(rows[r] % size, cols[c] % size)]
    return heights


def main(filename):
    data = campus_data()
    edge = np.array(data["boundary"]).reshape(-1, 2)
    x0, z0 = (np.floor(edge.min(0) / CELL) * CELL).astype(int)
    x1, z1 = (np.ceil(edge.max(0) / CELL) * CELL).astype(int)
    height = canopy(filename, np.arange(x0, x1), np.arange(z0, z1))

    def mask(draw):
        # Two pixels per metre keep narrow paths, sampled back at whole metres.
        image = Image.new("1", (2 * (z1 - z0), 2 * (x1 - x0)))
        draw(ImageDraw.Draw(image))
        return np.array(image)[::2, ::2]

    def points(p):
        return [(2 * (p[i + 1] - z0), 2 * (p[i] - x0)) for i in range(0, len(p), 2)]

    def outline(pen, p, margin):
        """Fill a line of the given half width in metres, with round joints."""
        path, r = points(p), 2 * margin
        pen.line(path, fill=1, width=math.ceil(2 * r))
        for a, b in path:
            pen.ellipse((a - r, b - r, a + r, b + r), fill=1)

    def walls(pen):
        for b in data["buildings"]:
            pen.polygon(points(b["p"]), fill=1)

    def obstacles(pen):
        walls(pen)
        outline(pen, data["boundary"] + data["boundary"][:2], 1)
        for b in data["buildings"]:
            outline(pen, b["p"] + b["p"][:2], 2.1)
        for road in data["roads"]:
            outline(pen, road["p"], road["w"] / 2 + 1)
        # Bus lanes swing wider than the mapped road in some bends.
        for lane in re.findall(r"path: (\[[^\]]*\])", (ROOT / "bus-routes.js").read_text(encoding="utf-8")):
            p = json.loads(lane)
            outline(pen, p + p[:2], 2.4)
        for area in data["areas"]:
            if area["type"] in ("water", "pitch", "track"):
                pen.polygon(points(area["p"]), fill=1)

    campus = mask(lambda pen: pen.polygon(points(data["boundary"]), fill=1))
    blocked = mask(obstacles) | ~campus
    height[mask(walls) | ~campus] = 0

    # Tree tops: highest first, each keeping a distance that grows with its height.
    smooth = np.pad(height, 1)
    smooth = sum(w * smooth[1 + a : smooth.shape[0] - 1 + a, 1 + b : smooth.shape[1] - 1 + b]
                 for a in (-1, 0, 1) for b in (-1, 0, 1) for w in [(2 - abs(a)) * (2 - abs(b)) / 16])
    smooth[height < MIN_HEIGHT] = 0
    free, tops = smooth > 0, []
    rows, cols = np.nonzero(free)
    for k in np.argsort(-smooth[rows, cols], kind="stable"):
        r, c = rows[k], cols[k]
        if not free[r, c]:
            continue
        gap = min(7, 3.5 + 0.25 * smooth[r, c])
        g = math.ceil(gap)
        top, left = max(0, r - g), max(0, c - g)
        near = free[top : r + g + 1, left : c + g + 1]
        a, b = np.ogrid[top : top + near.shape[0], left : left + near.shape[1]]
        near[(a - r) ** 2 + (b - c) ** 2 < gap**2] = False
        tops.append((r, c))

    # Every canopy pixel belongs to the nearest top. Its area gives the crown radius.
    owner, distance = np.full(height.shape, -1), np.full(height.shape, np.inf)
    for i, (r, c) in enumerate(tops):
        top, left = max(0, r - 7), max(0, c - 7)
        a, b = np.ogrid[top : min(height.shape[0], r + 8), left : min(height.shape[1], c + 8)]
        d = (a - r) ** 2 + (b - c) ** 2
        area = np.s_[top : top + d.shape[0], left : left + d.shape[1]]
        closer = (d < distance[area]) & (height[area] >= MIN_HEIGHT)
        distance[area][closer] = d[closer]
        owner[area][closer] = i
    crowns = np.bincount(owner[owner >= 0], minlength=len(tops))

    cells, moved, dropped, taken = {}, 0, 0, np.zeros(height.shape, bool)
    nudges = sorted(((a, b) for a in range(-4, 5) for b in range(-4, 5)), key=lambda p: p[0] ** 2 + p[1] ** 2)
    for (r, c), crown in zip(tops, crowns):
        if crown < MIN_CROWN:
            continue
        for a, b in nudges:
            u, v = r + a, c + b
            if a * a + b * b <= 16 and 0 <= u < blocked.shape[0] and 0 <= v < blocked.shape[1]:
                if not blocked[u, v] and not taken[max(0, u - 1) : u + 2, max(0, v - 1) : v + 2].any():
                    break
        else:
            dropped += 1
            continue
        moved += bool(a or b)
        taken[u, v] = True
        # Whole metres and half metres of height, tenths of a metre of crown radius.
        size = (u % CELL, v % CELL, min(63, round(2 * height[r, c])), min(63, round(10 * math.sqrt(crown / math.pi))))
        key = f"{(u + x0) // CELL},{(v + z0) // CELL}"
        cells[key] = cells.get(key, "") + "".join(DIGITS[n] for n in size)

    with (ROOT / "campus-trees.js").open("w", encoding="utf-8") as stream:
        stream.write("// Canopy height map © Meta and World Resources Institute, CC BY 4.0. Source imagery © Maxar, 2018.\n")
        stream.write("// tools/trees.py · Trees of each 64 m cell: x, z, height × 2 and crown radius × 10 as base 64 digits.\n")
        stream.write(f'export const digits = "{DIGITS}";\n')
        stream.write("export const groves = " + json.dumps(cells, separators=(",", ":")).replace('","', '",\n"') + ";\n")
    counts = [len(v) // 4 for v in cells.values()]
    print(f"{sum(counts)} trees, {moved} trunks moved off roads, {dropped} dropped, at most {max(counts)} per cell")


if __name__ == "__main__":
    main(sys.argv[1])
