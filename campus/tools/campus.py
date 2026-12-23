"""Build campus-data.js from an offline OSM XML extract. Requires Python 3.9+ and Shapely 2.

curl -fL 'https://api.openstreetmap.org/api/0.6/map?bbox=30.6335,36.8855,30.6656,36.9018' -o /tmp/akdeniz.osm
python3 tools/campus.py /tmp/akdeniz.osm
"""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

from shapely import get_parts, line_merge, set_precision
from shapely.geometry import LineString, MultiLineString, Point, Polygon
from shapely.ops import unary_union

# Equirectangular projection with WGS84 radii of curvature at the engineering forecourt.
LAT, LON = 36.896638, 30.6500618
e2 = 0.00669437999014
q = 1 - e2 * math.sin(math.radians(LAT)) ** 2
north = math.radians(6378137 * (1 - e2) / q ** 1.5)
east = math.radians(6378137 * math.cos(math.radians(LAT)) / math.sqrt(q))
WIDTHS = dict(service=5.5, residential=6.5, tertiary=8, tertiary_link=5.5,
              path=1.8, footway=2.4, pedestrian=4, steps=3, track=3.5)
AREA_TYPES = dict(wood="trees", scrub="trees", grassland="grass", grass="grass",
                  park="grass", farmland="grass", orchard="trees", parking="parking",
                  water="water", swimming_pool="water", pitch="pitch", track="track",
                  outdoor_seating="plaza", pedestrian="plaza")

# Turkish labels for mapped features, checked against the campus plan.
# https://yapi.akdeniz.edu.tr/tr/kampus_vaziyet_plani-2270
# https://ubf.akdeniz.edu.tr/tr/iletisim-3581
# https://mimarlik.akdeniz.edu.tr/tr/duyuru/adres_degisikligi-5050
# https://webis.akdeniz.edu.tr/uploads/1083/content/A%C3%9C_K%C4%B0DR_2024_M%C4%B0S%20%C3%A7%C4%B1kt%C4%B1s%C4%B1.pdf#page=29
NAMES = {
    975649274: "Mustafa Sak Mühendislik Fakültesi",
    431245385: "İktisadi ve İdari Bilimler Fakültesi",
    1148056555: "Spor Bilimleri Fakültesi",
    -8838961: "Su Ürünleri Fakültesi",
    431240548: "Uygulamalı Bilimler Fakültesi",
    431240549: "Uygulamalı Bilimler Fakültesi",
    748815725: "Antalya Devlet Konservatuvarı",
    1148058460: "Mimarlık Fakültesi",
    431240544: "Stadyum Tribünü",
    431240535: "Kapalı Yüzme Havuzu",
    405970561: "Teknik Bilimler MYO Endüstriyel Eğitim Laboratuvarları",
    1215087883: "Tarım Alanları",
    872720633: "Ziraat Fakültesi 4. Blok",
    544101850: "Merkez Kütüphane",
    260829535: "TÜBİTAK Ulusal Gözlemevi",
    -9977179: "Eğitim Fakültesi",
    -7773969: "Akdeniz Üniversitesi Hastanesi B Blok",
    869138702: "Atatürk Konferans Salonu",
    719567578: "İlahiyat Fakültesi",
    431240533: "Teknokent Ar-Ge 1",
    431526065: "Yakut",
    5876912887: "Olbia Çarşı",
    3565360731: "Açık Hava Tiyatrosu",
    6754988926: "Akdeniz Uygarlıkları Araştırma Enstitüsü",
    # Matched by laying the footprints over the university plan of April 2025.
    -9223144: "Diş Hekimliği Fakültesi",
    321804044: "Hastane Katlı Otoparkı",
    431526018: "Hastane Teknik Merkezi",
    1458168227: "GSB Olimpik Yüzme Havuzu",
    1148056557: "Çok Amaçlı Spor Salonu",
    431240539: "Kapalı Spor Salonu",
    1159176165: "Akdeniz Restaurant",
    493712813: "Mühendislik Fakültesi Laboratuvarı",
}

# Counted on photographs, absent from OSM.
LEVELS = {493712813: 3}

# Sevgi Yolu is a single line in OSM. Satellite imagery gives its middle and width in metres.
PROMENADE, PROMENADE_LINE, PROMENADE_WIDTH = "1443795651", [(-5.4, 372), (-5.4, 36)], 15.5

# Mapped as buildings in OSM, open ground on satellite imagery.
OPEN = {350787423}

# Buildings missing from OSM, traced from the university plan of April 2025 and aligned with their mapped neighbours.
# https://web.archive.org/web/20260609022645/https://webis.akdeniz.edu.tr/uploads/1021/content/20250428%20Kampu%CC%88s_Vaziyet_Plan%C4%B1.pdf
TRACED = [
    ("plan-32", {"building": "university", "name": "İktisadi ve İdari Bilimler Fakültesi B Blok"},
     [(-103.7, 78.1), (-136.4, 77.9), (-136.7, 84.8), (-141.1, 85.6), (-138, 92.2), (-141.2, 101.1), (-138.5, 165),
      (-129.1, 163.5), (-128.2, 143.6), (-121.6, 144), (-121.3, 152.7), (-105.7, 152.8), (-105.4, 139.9),
      (-99.3, 138.8), (-102.3, 109.5), (-97.6, 107.7), (-97.4, 82.8), (-103, 82.3)]),
    # Sited on the July 2026 plan, outlined on Esri World Imagery (Wayback release of 17 December 2026). Floor counts are estimates.
    ("sat-48", {"building": "university", "name": "Merkezi Araştırma Laboratuvarı", "building:levels": "4"},
     [(260, -82.1), (260, -68.2), (229.9, -67.7), (225.3, -72.5), (225.3, -100.3), (227.2, -102.3),
      (239.8, -102.3), (240.5, -89.4), (247.6, -82.1)]),
    ("sat-39", {"building": "university", "name": "Kök Hücre Araştırma Merkezi", "building:levels": "3"},
     [(212, -87.9), (212, -71.2), (175.6, -72.5), (174.8, -91.6), (178.9, -91.6), (178.9, -105.6),
      (209.2, -105.6), (209.2, -87.9)]),
    ("sat-63", {"building": "university", "name": "Sağlık Hizmetleri MYO", "building:levels": "4"},
     [(-609.4, 876.5), (-609.4, 888.5), (-606.1, 888.5), (-606.1, 906.8), (-609.4, 906.8), (-609.4, 918.4),
      (-629.7, 918.4), (-629.7, 876.5)]),
    ("sat-90", {"building": "hospital", "name": "Plastik Cerrahi Binası", "building:levels": "3"},
     [(78.3, 948.1), (80.4, 974.4), (49.8, 974.4), (49.8, 948.1)]),
    ("sat-92", {"building": "hospital", "name": "Nöroloji Binası", "building:levels": "3"},
     [(5.6, 1251.7), (5.6, 1279), (-24.6, 1279), (-24.6, 1251.7)]),
    ("sat-86", {"building": "university", "name": "Ziraat Kantin", "building:levels": "1"},
     [(359.5, 187.3), (359.5, 207.2), (361.1, 207.2), (360.3, 232.5), (349.5, 232.5), (344.5, 222.9),
      (344.5, 187.3)]),
    ("sat-55", {"building": "yes", "name": "Öğrenci Çadırı", "building:levels": "1"},
     [(-21.3, 334.4), (-23.4, 342.1), (-29, 347.8), (-36.8, 349.9), (-44.5, 347.8), (-50.2, 342.1),
      (-52.3, 334.4), (-50.2, 326.6), (-44.6, 321), (-36.8, 318.9), (-29, 321), (-23.4, 326.6)]),
    ("sat-67", {"building": "university", "name": "Spor Tesisleri İşletme Müdürlüğü", "building:levels": "1"},
     [(-220, 60.9), (-220, 80.9), (-245.3, 80.9), (-245.3, 111.9), (-260.6, 111.9), (-260.6, 60.9)]),
    ("sat-kyk-1", {"building": "dormitory", "building:levels": "5"},
     [(-605.7, 472.3), (-605.7, 509.5), (-658.2, 509.5), (-658.2, 472.3)]),
    ("sat-kyk-2", {"building": "dormitory", "building:levels": "4"},
     [(-607.2, 515.3), (-607.2, 609.8), (-632.9, 609.8), (-632.9, 515.3)]),
    ("sat-kyk-3", {"building": "dormitory", "building:levels": "4"},
     [(-648.7, 515.3), (-648.7, 606), (-673.5, 606), (-673.5, 515.3)]),
    ("sat-konser", {"building": "yes", "building:levels": "1"},
     [(194.7, 396.9), (194.7, 427.9), (183.3, 427.9), (183.3, 396.9)]),
    ("sat-amatem", {"building": "yes", "building:levels": "1"},
     [(368.5, 1241.5), (373.9, 1248), (374.6, 1259.6), (382.8, 1259.6), (389.5, 1269.2), (373.7, 1291.6), (345.1, 1258.2)]),
    ("sat-konservatuvar", {"building": "university", "building:levels": "2"},
     [(-583.3, 1174.7), (-558, 1184.7), (-562.8, 1200), (-589, 1199)]),
]


def tags(obj):
    return {t.get("k"): t.get("v") for t in obj.findall("tag")}


def label(key, t):
    if key in NAMES:
        return NAMES[key]
    return t.get("name:tr") or t.get("name", "")


def project(node):
    return ((float(node.get("lat")) - LAT) * north + 9.5,
            (float(node.get("lon")) - LON) * east + 24)


def flat(coords):
    return [round(value, 1) for point in coords for value in point]


def main(filename):
    source = ET.parse(filename)
    nodes = {n.get("id"): project(n) for n in source.iter("node")}
    ways = {w.get("id"): [nodes[n.get("ref")] for n in w.findall("nd")] for w in source.iter("way")}
    campus = Polygon(ways["228253048"])
    buildings, roads, areas, places = [], [], [], []

    def place(name, loc, kind):
        places.append(dict(name=name, x=round(loc.x, 1), z=round(loc.y, 1), type=kind))

    def feature(key, t, ring):
        if t.get("tower:type") == "minaret":
            return  # The mosque mesh includes its four minarets.
        shape = Polygon(ring)
        if not shape.is_valid:
            shape = shape.buffer(0)
        if not campus.intersects(shape):
            return
        name = label(key, t)
        if key in OPEN:
            t = {"highway": "pedestrian"}
        category = t.get("building")
        kind = t.get("natural") or t.get("landuse") or t.get("leisure") or t.get("amenity") or t.get("highway")
        if not category and kind not in AREA_TYPES:
            return
        if not category:
            shape = shape.intersection(campus)
        for part in get_parts(set_precision(shape, 0.1)):
            if part.geom_type != "Polygon" or part.area < 1:
                continue
            item = dict(id=key, p=flat(part.exterior.coords[:-1]))
            if name and category != "greenhouse":
                item["name"] = name
                place(name, part.representative_point(), t.get("amenity") or category or kind)
            if category:
                item["type"] = category
                if t.get("height"):
                    item["h"] = float(t["height"])
                levels = LEVELS.get(key) or t.get("building:levels")
                if levels:
                    item["levels"] = int(levels)
                buildings.append(item)
            else:
                item["type"] = AREA_TYPES[kind]
                if "sport" in t:
                    item["sport"] = t["sport"]
                areas.append(item)

    for traced in TRACED:
        feature(*traced)
    traced = unary_union([Polygon(ring) for _, _, ring in TRACED]).buffer(3)

    for w in source.iter("way"):
        t = tags(w)
        line = ways[w.get("id")]
        if w.get("id") == PROMENADE:
            line, t["width"] = PROMENADE_LINE, PROMENADE_WIDTH
        if "highway" in t and t.get("area") != "yes":
            kind = t["highway"]
            width = 3.8 if t.get("service") == "parking_aisle" else WIDTHS.get(kind, 4)
            clipped = LineString(line).intersection(campus).difference(traced)
            for part in get_parts(set_precision(clipped, 0.1)):
                if part.geom_type == "LineString" and part.length > 0.2:
                    roads.append(dict(p=flat(part.coords), w=float(t.get("width", width)), type=kind))
        elif t and len(line) >= 4 and line[0] == line[-1]:
            feature(int(w.get("id")), t, line)

    for r in source.iter("relation"):
        t = tags(r)
        if t.get("type") != "multipolygon":
            continue
        edges = [ways[m.get("ref")] for m in r.findall("member")
                 if m.get("role") == "outer" and m.get("ref") in ways]
        for ring in get_parts(line_merge(MultiLineString(edges))):
            if ring.is_closed and len(ring.coords) >= 4:
                feature(-int(r.get("id")), t, ring.coords)

    for node in source.iter("node"):
        if node.get("id") == "12228474901":
            continue  # Architecture is labelled on its footprint.
        t = tags(node)
        if t.get("highway") == "bus_stop":
            kind, title = "bus_stop", t.get("name") or "Otobüs durağı"
        elif t.get("name") and t.get("amenity") != "atm":
            kind = t.get("amenity") or t.get("shop") or "poi"
            title = label(int(node.get("id")), t)
        else:
            continue
        loc = Point(nodes[node.get("id")])
        if campus.covers(loc):
            place(title, loc, kind)

    data = dict(boundary=flat(campus.exterior.coords[:-1]), buildings=buildings,
                roads=roads, areas=areas, places=places)
    output = Path(__file__).resolve().parents[1] / "campus-data.js"
    with output.open("w", encoding="utf-8") as stream:
        stream.write("// © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright\n")
        stream.write("// tools/campus.py · Metres, +x north, +z east. Negative ids denote OSM relations.\n")
        for name, items in data.items():
            value = json.dumps(items, ensure_ascii=False, separators=(",", ":")).replace("},{", "},\n{")
            stream.write(f"export const {name} = {value};\n")


if __name__ == "__main__":
    main(sys.argv[1])
