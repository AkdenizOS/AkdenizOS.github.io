import { areas, boundary, buildings, places, roads } from "./campus-data.js";
import { digits, groves as canopy } from "./campus-trees.js";
import { bounds, edge, inside, rayHit, triangles } from "./campus-geometry.js";
import { gates } from "./gates.js";
import { onSquare, plantedTrees, promenadePaving, streetlights, twinLamp, walks } from "./promenade.js";
import { teknokent } from "./teknokent.js";
import { olbia, channel, olbiaModel, storefronts, marketHeight, marketEntry, inMarket, cafeBlocked } from "./olbia.js";
import { buildingModel, plazaProps, plazaDetails, palm, lamps } from "./campus-models.js";
import { Mesh, TAU, pose, luminous } from "./world.js";
import { faculty, constrainCourt, courtHeight, facadeDistance, courtyardProps } from "./faculty.js";
const { abs, hypot, cos, sin, atan2, PI } = Math;

export const courtyardRoutes = [
  { x: 1.64, z: 4.2, length: 3.5, radius: 0.53, speed: 1.08 },
  { x: -5.3, z: -5.2, length: 8, radius: 0.69, speed: 1.22 },
  { x: 7.45, z: -4.7, length: 11, radius: 0.77, speed: 1.31 },
  { x: 4.5, z: -18, length: 24, radius: 0.86, speed: 1.43 },
  { x: -2.45, z: -18, length: 25, radius: 0.68, speed: 1.28 }
];

export function studentGreeting({ room, x, z }) {
  const tips = ["M ile kampüs haritasını açabilirsin.", "Koşmak için Shift tuşunu basılı tut."];
  if (room) {
    tips.push("M ile derslikleri görebilirsin.", "Derslikte bir sıraya oturup çalışabilirsin.");
  } else {
    tips.push("V ile araç seçebilir, E ile inebilirsin.", "Gölete uğradın mı? Kıyısında balık tutabilirsin.", "Olbia’da kafelere uğramayı unutma.");
    if (hypot(x, z) < 35) tips.push("Merdivenlerden çıkıp E ile fakülteye girebilirsin.", "Kantinde masalarda dört kişilik yer var.");
  }
  return "Selam! " + tips[Math.floor(Math.random() * tips.length)];
}
const props = [...courtyardProps, ...plazaProps];
// The hand-modelled entrance has a wider café. Keep the surveyed rear and side wings.
const engineering = buildings.find((b) => b.id === 975649274);
const wings = [
  [...engineering.p.slice(0, 48), -24.1, 9.9, -24.1, -31.8, 24.1, -31.8, 24.1, 9, ...engineering.p.slice(84)]
];
export const blocks = [
  ...buildings.filter((b) => b !== engineering),
  ...wings.map((p) => ({ id: engineering.id, p, h: 16, kind: "faculty" }))
].map((b) => ({ ...b, ...bounds(b.p), h: b.h || (b.levels ? b.levels * 3.55 : undefined) }));
const ponds = areas.filter((a) => a.type === "water");
export const lake = ponds.find((a) => a.id === 425188376);
const gate = [
  [-1.95, 1.95, -0.5, 1.6],
  [-6.22, -5.28, -0.5, 0.5],
  [5.28, 6.22, -0.5, 0.5]
].map(([a, b, c, d]) => {
  const p = [
    [a, c],
    [a, d],
    [b, d],
    [b, c]
  ].flatMap(([x, z]) => [168.9 + x * cos(-1.384) + z * sin(-1.384), 296.7 - x * sin(-1.384) + z * cos(-1.384)]);
  return { p, ...bounds(p) };
});
const features = [
  ...blocks,
  ...gate,
  ...gates.flatMap(g => g.supports.map(b => ({...b,...bounds(b.p)}))),
  ...olbia.map((b) => ({ ...b, ...bounds(b.p) })),
  ...ponds.map((o) => ({ ...o, ...bounds(o.p) }))
];
const cell = 64,
  key = (i, j) => i * 2048 + j,
  index = new Map();
function cache(obj, grid = index) {
  const { left, right, front, back } = bounds(obj.p);
  for (let i = Math.floor((left - 14) / cell); i <= Math.floor((right + 14) / cell); i++)
    for (let j = Math.floor((back - 14) / cell); j <= Math.floor((front + 14) / cell); j++) {
      const k = key(i, j);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(obj);
    }
}
features.forEach((o) => cache(o));
const nearby = (x, z) => index.get(key(Math.floor(x / cell), Math.floor(z / cell))) || [];
export function ground(x, z) {
  return courtHeight(x, z) || marketHeight(x, z);
}
export function slide(x, z, dx, dz, feet = 0) {
  const px = x,
    pz = z;
  x += dx;
  z += dz;
  const aloft = feet - ground(px, pz) > 2;
  if (aloft) {
    const top = overEntrance(x, z) ? Infinity : deck(x, z, feet);
    if (top) return top < Infinity ? [x, z] : [px, pz];
  }
  if (abs(x) < 26 && abs(z) < 34) {
    for (const [a, b, r] of props) {
      const d = hypot(x - a, z - b);
      if (d && d < r + 0.32) {
        x = a + ((x - a) * (r + 0.32)) / d;
        z = b + ((z - b) * (r + 0.32)) / d;
      }
    }
    [x, z] = constrainCourt(px, pz, x, z);
  }
  for (const b of nearby(x, z)) {
    if (x < b.left - 0.34 || x > b.right + 0.34 || z < b.back - 0.34 || z > b.front + 0.34) continue;
    const e = edge(b.p, x, z);
    if (inside(b.p, x, z) || !e.d) return [px, pz];
    if (e.d < 0.32) {
      x += e.dx * (0.32 / e.d - 1);
      z += e.dz * (0.32 / e.d - 1);
    }
  }
  if (!inside(boundary, x, z) || treeAt(x, z, 0.32) || (inMarket(x, z) && cafeBlocked(x, z, 0.32)))
    return [px, pz];
  // The step off a roof may have been pushed against another building.
  if (aloft && deck(x, z, feet) === Infinity) return [px, pz];
  return [x, z];
}
export function cameraGap(x, z, dx, dz, feet = 0) {
  let gap = facadeDistance(x, z, dx, dz);
  for (const b of nearby(x, z))
    if (b.type !== "water" && !(feet > lowestRoof && roofOf(b)?.level <= feet + stepUp))
      gap = Math.min(gap, rayHit(b.p, x, z, dx, dz));
  return gap;
}
const footGate = gates.find(g => g.walkOnly);
export function canDrive(x, z, yaw, vehicle) {
  const reach = [0, 0.36, 0.69, 1.04][vehicle],
    r = [0, 0.37, 0.45, 0.97][vehicle];
  for (const offset of [-reach, 0, reach]) {
    const u = x + offset * sin(yaw),
      v = z + offset * cos(yaw);
    if (
      !clear(u, v, r) ||
      hypot(u - footGate.x, v - footGate.z) < 2.3 + r ||
      treeAt(u, v, r) ||
      (abs(u) < 24.1 + r && v < -6 + r && v > -32 - r) ||
      (u < -8 && u > -18 && v < r && v > -16) ||
      (inMarket(u, v) && (marketHeight(u, v) > 1.05 || cafeBlocked(u, v, r)))
    )
      return false;
    if (abs(u) < 26 && abs(v) < 27 && props.some(([a, b, d]) => hypot(u - a, v - b) < d + r)) return false;
  }
  return true;
}
// Measure rooftops from the drawn models. Most footprints carry no surveyed height.
const rooftops = new Map();
function rooftop(b) {
  if (b.type === "water") return 0;
  if (!blocks.includes(b)) return 15;
  if (!rooftops.has(b)) {
    const m = new Mesh();
    if (!teknokent(m, b, false)) buildingModel(m, b, false);
    let top = 0;
    for (let i = 0; i < m.count; i++) top = Math.max(top, m.vertices[7 * i + 1]);
    rooftops.set(b, top);
  }
  return rooftops.get(b);
}
// Below this height no roof can be underfoot, so walking on the ground never measures one.
const lowestRoof = 3, stepUp = 0.45;
const overEntrance = (x, z) => abs(x) < 24.1 && z > -31.8 && z < -4;
const roofs = new Map();
// A roof is walkable when one horizontal level covers the whole footprint. Anything above it is an obstacle.
function roofOf(b) {
  if (!roofs.has(b)) roofs.set(b, measureRoof(b));
  return roofs.get(b);
}
function measureRoof(b) {
  if (!blocks.includes(b) || b.type === "mosque" || b.type === "greenhouse" || b.id === 431240544) return;
  const m = new Mesh();
  if (!teknokent(m, b, true)) buildingModel(m, b, true);
  const v = m.vertices, levels = new Map();
  const corner = (i) => 7 * m.indices[i];
  let footprint = 0;
  for (let i = 0, j = b.p.length - 2; i < b.p.length; j = i, i += 2)
    footprint += (b.p[j] * b.p[i + 1] - b.p[i] * b.p[j + 1]) / 2;
  for (let i = 0; i < m.indices.length; i += 3) {
    const [p, q, s] = [corner(i), corner(i + 1), corner(i + 2)];
    if (abs(v[p + 4]) < 0.999 || v[p + 1] < lowestRoof) continue;
    const y = Math.round(v[p + 1] * 100) / 100;
    const area = abs((v[q] - v[p]) * (v[s + 2] - v[p + 2]) - (v[s] - v[p]) * (v[q + 2] - v[p + 2])) / 2;
    levels.set(y, (levels.get(y) || 0) + area);
  }
  const [level, area] = [...levels].reduce((a, c) => (c[1] > a[1] ? c : a), [0, 0]);
  if (area < abs(footprint) * 0.97) return;
  const parts = [];
  for (let i = 0; i < m.indices.length; i += 3) {
    const at = [corner(i), corner(i + 1), corner(i + 2)];
    const top = Math.max(...at.map((k) => v[k + 1]));
    if (top <= level + stepUp) continue;
    const p = at.flatMap((k) => [v[k], v[k + 2]]);
    const { left, right, back, front } = bounds(p);
    if (right > b.left && left < b.right && front > b.back && back < b.front)
      parts.push({ p, top, left, right, back, front });
  }
  return { level, parts };
}
// Highest surface of a walkable roof within r of a point.
function crest(roof, x, z, r) {
  let top = roof.level;
  for (const o of roof.parts) {
    if (o.top <= top || x < o.left - r || x > o.right + r || z < o.back - r || z > o.front + r) continue;
    if (inside(o.p, x, z) || (r && edge(o.p, x, z).d < r)) top = o.top;
  }
  return top;
}
// Height of the roof under someone whose feet are at the given height. Zero is open ground,
// Infinity means a wall, a taller part or a roof that cannot be walked on.
// The reach stays just inside the 0.32 m that slide keeps from walls.
export function deck(x, z, feet, r = 0.3) {
  let top = 0;
  if (feet < lowestRoof) return top;
  for (const b of nearby(x, z)) {
    if (b.type === "water" || x < b.left - r || x > b.right + r || z < b.back - r || z > b.front + r) continue;
    const over = inside(b.p, x, z);
    if (!over && edge(b.p, x, z).d >= r) continue;
    const roof = roofOf(b);
    if (!roof || crest(roof, x, z, r) > feet + stepUp) return Infinity;
    if (over) top = Math.max(top, crest(roof, x, z, 0));
  }
  return top;
}
export function footing(x, z, feet) {
  const top = deck(x, z, feet);
  return top && top < Infinity ? top : ground(x, z);
}
// Given the height of the feet, walkable roofs below them no longer count as something to clear.
export function skyline(x, z, r, feet = 0) {
  // The hand-modelled entrance block has no footprint of its own.
  let top = abs(x) < 25 + r && z < -4 + r && z > -33 - r ? 20 : 0;
  if (gates.some((g) => hypot(g.x - x, g.z - z) < 16 + r)) top = Math.max(top, 14);
  for (const b of nearby(x, z)) {
    if (x < b.left - r || x > b.right + r || z < b.back - r || z > b.front + r) continue;
    if (!inside(b.p, x, z) && edge(b.p, x, z).d >= r) continue;
    const roof = feet > lowestRoof && roofOf(b);
    const height = roof ? crest(roof, x, z, r) : rooftop(b);
    // The millimetre absorbs rounding for someone standing exactly on the roof.
    if (!roof || height > feet + 0.001) top = Math.max(top, height);
  }
  return top;
}
export const offCampus = (x, z) => !inside(boundary, x, z);
export function byPond(x, z) {
  return hypot(x + 537, z - 963) < 65 && edge(lake.p, x, z).d < 4;
}

function clear(x, z, r) {
  return inside(boundary, x, z) && !nearby(x, z).some((b) => inside(b.p, x, z) || edge(b.p, x, z).d < r);
}
// Approach long façades from the outside, leaving space for the camera and pedestrians.
function forecourt(b) {
  const edges = [];
  const p = b.p;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j],
      dz = p[i + 1] - p[j + 1];
    const length = hypot(dx, dz);
    if (length < 5) continue;
    edges.push({
      side: j,
      x: (p[i] + p[j]) / 2,
      z: (p[i + 1] + p[j + 1]) / 2,
      nx: -dz / length,
      nz: dx / length,
      length
    });
  }
  edges.sort((a, b) => b.length - a.length);
  for (const gap of b.type === "mosque" ? [64, 46, 31, 19] : [19, 12, 7])
    for (const { x, z, nx, nz, side } of edges) {
      const sign = inside(p, x + nx, z + nz) ? -1 : 1;
      const a = sign * nx,
        c = sign * nz;
      const u = x + a * gap,
        v = z + c * gap;
      if (clear(u, v, 4) && clear(u + 6 * a, v + 6 * c, 1.5) && cameraGap(u, v, -a, -c) >= gap - 0.1) {
        b.entry = side;
        return { x: u, z: v, angle: atan2(a, c), gap };
      }
    }
}
function arrival(x, z, offset = 3) {
  const building = nearby(x, z).find((b) => b.type !== "water" && inside(b.p, x, z));
  if (building) {
    const spot = forecourt(building);
    if (spot) return spot;
  }
  for (let d = offset; d < 160; d += 3) {
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24,
        u = x + d * sin(a),
        v = z + d * cos(a);
      if (clear(u, v, 1.8) && clear(u + 4 * sin(a), v + 4 * cos(a), 1)) return { x: u, z: v, angle: a };
    }
  }
}
function shore() {
  const x = -537,
    z = 962;
  const { dx, dz, d } = edge(lake.p, x, z);
  return { x: x - dx * (1 + 2.1 / d), z: z - dz * (1 + 2.1 / d), angle: atan2(-dx, -dz) };
}
export function castDirection(x, z) {
  const { dx, dz } = edge(lake.p, x, z);
  return atan2(-dx, -dz);
}
const special = new Map([
  ["Olbia Çarşı", marketEntry],
  ["İletişim Fakültesi", { x: -171.4, z: -400, angle: 0, gap: 29 }],
  ["CEYPARK", { x: -553, z: -715, angle: 0, gap: 38 }],
  ["Yakut", { x: 160, z: 298.5, angle: -1.384 }],
  ["Teknokent Ar-Ge 1", { x: 415, z: -420, angle: PI / 2 }],
  ["UluğBey", { x: 405, z: -333.75, angle: PI / 2 }],
  ["Teknokent Ar-Ge 4", { x: 345, z: -524, angle: -PI / 2 }],
  ["Mustafa Sak Mühendislik Fakültesi", { x: 0, z: 12, angle: 0 }],
  ["Mühendislik Fakültesi Laboratuvarı", { x: 134, z: -6.4, angle: PI / 2, gap: 9.2 }],
  ["Üniversite Göleti", shore()]
]);
const priority = [
  "Mühendislik Fakültesi",
  "Olbia",
  "Yakut",
  "Teknokent Ar-Ge 1",
  "UluğBey",
  "Teknokent Ar-Ge 4",
  "Kapısı",
  "Merkez Kütüphane",
  "Yemekhane",
  "Göleti",
  "Stadyumu",
  "Rektörlük",
  "Hastanesi",
  "Camii",
  "Botanik"
];
function rank(name) {
  const n = priority.findIndex((s) => name.includes(s));
  return n < 0 ? 99 : n;
}
const seen = new Set();
const arge = blocks.find((b) => b.id === 1550598368);
export const stops = [...places, ...gates, { name: "Teknokent Ar-Ge 4", x: arge.x, z: arge.z }]
  .filter((p) => p.name && p.type !== "bus_stop")
  .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "tr"))
  .flatMap((p) => {
    const name = p.name.replace(/^Akdeniz Üniversitesi /, "");
    if (seen.has(name)) return [];
    seen.add(name);
    const spot = p.spot || special.get(name) || arrival(p.x, p.z, 10);
    const label =
      {
        "Teknokent Ar-Ge 4": "Teknokent Ar-Ge 4 · Yaklaşık konum",
        Yakut: "Yakut Çarşısı",
        "Olbia Çarşı": "Olbia Çarşısı",
        UluğBey: "Teknokent Ar-Ge 2 · Uluğbey",
        Stadyumu: "Üniversite Stadyumu",
        Camii: "Üniversite Camii",
        Hastanesi: "Üniversite Hastanesi"
      }[name] || name;
    return spot ? [{ ...p, name: label, spot }] : [];
  });
export function nearestStop(x, z) {
  let best,
    d = Infinity;
  for (const p of stops) {
    const dist = Math.min(hypot(p.spot.x - x, p.spot.z - z), hypot(p.x - x, p.z - z));
    if (dist < d) {
      best = p;
      d = dist;
    }
  }
  return [best, d];
}

const surfaces = {
  trees: [0x7faa58, 0.945],
  grass: [0x99c566, 0.95],
  parking: [0xaaa7a0, 0.967],
  plaza: [0xe0ccb2, 0.971],
  track: [0xbf6449, 0.975],
  pitch: [0x439566, 0.98],
  water: [0x439bae, 0.985]
};
export function footway(b) {
  return ["footway", "pedestrian", "steps", "path"].includes(b.type);
}
function polygon(m, p, c, y) {
  const ids = triangles(p),
    pt = (i) => [p[i * 2], y, p[2 * i + 1]];
  for (let i = 0; i < ids.length; i += 3) m.face(c, pt(ids[i]), pt(ids[i + 1]), pt(ids[i + 2]));
}
function strip(m, x, z, u, v, w, c, y) {
  const l = hypot(x - u, z - v);
  if (!l) return;
  const a = ((v - z) * w) / (2 * l),
    b = ((x - u) * w) / (2 * l);
  m.face(c, [x + a, y, z + b], [u + a, y, v + b], [u - a, y, v - b], [x - a, y, z - b]);
}
const redCourts = new Set([425183405, 425183471]);
function field(m, { id, p, sport }) {
  if (p.length !== 8) return;
  const pt = (u, v) => [
    p[0] + (p[2] - p[0]) * u + (p[6] - p[0]) * v,
    p[1] + (p[3] - p[1]) * u + (p[7] - p[1]) * v
  ];
  const line = (a, b) => strip(m, ...a, ...b, 0.155, 0xfaf2df, sport === "tennis" ? 1.015 : 0.992);
  const long = hypot(p[2] - p[0], p[3] - p[1]) > hypot(p[6] - p[0], p[7] - p[1]);
  const q = (a, b) => (long ? pt(a, b) : pt(b, a));
  if (sport === "tennis") {
    // The four courts beside the outdoor pool form two pairs in the aerial view.
    const blue = id === 425183402 || id === 425183459;
    const red = redCourts.has(id);
    const corner = (a, b) => {
      const [x, z] = q(a, b);
      return [x, 0.986, z];
    };
    if (blue || red) {
      m.face(blue ? 0x396fb5 : 0x669574, corner(0.18, 0.2), corner(0.82, 0.2), corner(0.82, 0.8), corner(0.18, 0.8));
    }
    for (const v of [0.2, 0.275, 0.725, 0.8]) line(q(0.18, v), q(0.82, v));
    for (const u of [0.18, 0.82]) line(q(u, 0.2), q(u, 0.8));
    for (const u of [0.33, 0.67]) line(q(u, 0.275), q(u, 0.725));
    line(q(0.33, 0.5), q(0.67, 0.5));
    line(q(0.5, 0.15), q(0.5, 0.85));
    return;
  }
  for (const v of [0.035, 0.965]) {
    line(pt(0.035, v), pt(0.965, v));
    line(pt(v, 0.035), pt(v, 0.965));
  }
  line(q(0.5, 0.035), q(0.5, 0.965));
  if (sport === "soccer") {
    for (let i = 0; i < 24; i++) {
      const ring = (t) => q(0.5 + 0.087 * cos(t), 0.5 + 0.13 * sin(t));
      line(ring((i * TAU) / 24), ring(((i + 1) * TAU) / 24));
    }
    for (const end of [0.035, 0.965]) {
      const a = end < 0.5 ? 0.18 : 0.82;
      line(q(a, 0.23), q(a, 0.77));
      for (const v of [0.23, 0.77]) line(q(a, v), q(end, v));
      const pole = (v) => {
        const [x, z] = q(end, v);
        m.box(0xffffff, x, 2.2, z, 0.13, 2.44, 0.13);
        return [x, 3.42, z];
      };
      m.beam(0xffffff, pole(0.445), pole(0.555), 0.08);
    }
  }
}
function terrain(m) {
  for (const a of areas)
    if (a.type !== "water") {
      if (redCourts.has(a.id)) polygon(m, a.p, 0xa95050, 0.98);
      else polygon(m, a.p, ...surfaces[a.type]);
      if (a.type === "pitch") field(m, a);
    }
  m.face(0x9dc76e, [-1800, 0.94, -1800], [-1800, 0.94, 1800], [1800, 0.94, 1800], [1800, 0.94, -1800]);
}

const canal = channel.flat();
// Check the whole walking loop once, including room for the turns and shoulders.
function openWalk({ x, z, angle, length, radius }) {
  const margin = radius + 0.65;
  for (let i = 0; i <= length; i++) {
    const u = x + i * sin(angle), v = z + i * cos(angle);
    if (hypot(u, v) < 44 || !clear(u, v, margin) || edge(boundary, u, v).d < margin || treeAt(u, v, margin) ||
        (inMarket(u, v) && (cafeBlocked(u, v, margin) || edge(canal, u, v, true).d < 2.6 + margin))) return false;
    const local = flora.get(key(Math.floor(u / cell), Math.floor(v / cell)));
    if (local?.some(b => b.w && !footway(b) && edge(b.p, u, v, true).d < b.w / 2 + margin)) return false;
  }
  return true;
}

export function walkingRoutes(random = Math.random) {
  const sites = stops.map(({ spot }) => ({ ...spot, count: 1 + Math.floor(random() * 3) }));
  function addPath(p, offset = 0) {
    for (let i = 2; i < p.length; i += 2) {
      const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1];
      const span = hypot(dx, dz);
      if (span < 17 || random() > 0.55) continue;
      sites.push({ x: p[i] - dx / 2, z: p[i + 1] - dz / 2, angle: atan2(dx, dz), span, offset, count: 1 });
    }
  }
  for (const road of roads) if (footway(road)) addPath(road.p);
  for (const side of [-1, 1]) addPath(canal, side * 4.6);
  walks.forEach((p) => addPath(p));

  function routesAt(site) {
    const routes = [];
    for (let i = 0; i < site.count; i++) {
      for (let attempt = 0; attempt < (site.span ? 1 : 8); attempt++) {
        const angle = site.span ? site.angle : site.angle + PI / 2 + (random() - 0.5) * PI;
        const length = Math.floor(Math.min(site.span ? site.span - 3 : 20, 8 + random() * 15));
        const offset = site.span ? site.offset : (i % 2 ? -1 : 1) * (3 + i * 3 + random() * 4);
        const route = {
          x: site.x - sin(angle) * length / 2 + cos(angle) * offset,
          z: site.z - cos(angle) * length / 2 - sin(angle) * offset,
          angle, length, radius: 0.55, speed: 1.08 + random() * 0.61
        };
        if (!openWalk(route)) continue;
        routes.push(route);
        break;
      }
    }
    return routes;
  }
  // Avoid generating trees and testing collisions for areas the player hasn't visited.
  return (x, z) => {
    const nearbyRoutes = [];
    for (const site of sites) {
      if ((site.x - x) ** 2 + (site.z - z) ** 2 > 72 ** 2) continue;
      site.routes ??= routesAt(site);
      nearbyRoutes.push(...site.routes);
    }
    return nearbyRoutes;
  };
}

// Group by segment, since a single campus road can extend over a kilometre.
function roadGrid() {
  const grid = new Map(), size = cell * 3;
  for (const road of roads) {
    const { p, w } = road;
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i - 2], z = p[i - 1], u = p[i], v = p[i + 1];
      const a = Math.floor((x + u) / (2 * size)), b = Math.floor((z + v) / (2 * size));
      const id = key(a, b);
      let tile = grid.get(id);
      if (!tile) {
        tile = { x: (a + 0.5) * size, z: (b + 0.5) * size, r: 0, segments: [] };
        grid.set(id, tile);
      }
      tile.r = Math.max(tile.r, Math.max(hypot(x - tile.x, z - tile.z), hypot(u - tile.x, v - tile.z)) + w / 2 + 1);
      tile.segments.push({ p, w, i, foot: footway(road) });
    }
  }
  return [...grid.values()];
}
function roadSurface(m, segments) {
  for (const { p, w, i, foot } of segments) {
    const x = p[i - 2], z = p[i - 1], u = p[i], v = p[i + 1];
    const len = hypot(u - x, v - z);
    // Fill the outer bend where the two road strips diverge.
    if (i > 2 || (p[0] === p.at(-2) && p[1] === p.at(-1))) {
      const dx = x - p.at(i === 2 ? -4 : i - 4),
        dz = z - p.at(i === 2 ? -3 : i - 3),
        prev = hypot(dx, dz);
      if (prev && len) {
        const side = dx * (v - z) - dz * (u - x) > 0 ? 1 : -1;
        function joint(r, c, y) {
          m.face(
            c,
            [x, y, z],
            [x + (side * r * dz) / prev, y, z - (side * r * dx) / prev],
            [x + (side * r * (v - z)) / len, y, z - (side * r * (u - x)) / len]
          );
        }
        if (!foot) joint(w / 2 + 0.8, 0xdad4bc, 0.994);
        joint(w / 2, foot ? 0xe2cfb3 : 0x737984, foot ? 0.998 : 1.005);
      }
    }
    if (!foot) strip(m, x, z, u, v, w + 1.6, 0xdad4bc, 0.994);
    strip(m, x, z, u, v, w, foot ? 0xe2cfb3 : 0x737984, foot ? 0.998 : 1.005);
    if (!foot && w >= 6)
      for (let d = 0; d + 2 < len; d += 6) {
        const pt = (t) => [x + ((u - x) * t) / len, z + ((v - z) * t) / len];
        strip(m, ...pt(d), ...pt(d + 2), 0.12, 0xf0eadd, 1.012);
      }
  }
}
function busStop(m, x, z) {
  m.box(0xeeeae2, x, 3.55, z, 3.8, 0.2, 1.5);
  m.box(0x76a7ae, x, 2.24, z - 0.56, 3.35, 2.35, 0.05);
  for (const dx of [-1.7, 1.7]) m.box(0x304b58, x + dx, 2.22, z - 0.53, 0.12, 2.48, 0.12);
  m.box(0xc78b50, x, 1.46, z - 0.21, 2.8, 0.11, 0.45);
  m.box(0x315885, x, 3.55, z + 0.76, 3.8, 0.16, 0.03);
  for (const dx of [-1.12, 1.12]) m.box(0x525860, x + dx, 1.2, z - 0.21, 0.1, 0.48, 0.34);
}
const flora = new Map();
for (const b of [...roads, ...areas]) cache(b, flora);
const groves = new Map();
function treeAt(x, z, r) {
  const reach = r + 0.22;
  for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++)
    for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++)
      if (trees(i, j).some((t) => hypot(t.x - x, t.z - z) < reach)) return true;
  return false;
}
// The rows where docs/campus-references.md shows tall palms: both verges and the median east of the law
// faculty roundabout, the median alone west of it. Lower trees between them are broadleaf.
function palmRow(x, z, h) {
  if (h < 6.5) return false;
  if (z > 490 && z < 1105) return x > -457 && x < -424;
  if (z < 440 && z > -365) {
    const middle = -440 + (z - 440) * 0.193;
    return abs(x - middle) < 5;
  }
  return false;
}
function trees(i, j) {
  const id = key(i, j);
  if (groves.has(id)) return groves.get(id);
  const items = [];
  // Use the same tree records for the Ceypark planting ring and trunk collisions.
  if (i === Math.floor(-553 / cell) && j === Math.floor(-721 / cell)) {
    for (let k = 0; k < 10; k++) {
      const a = k * TAU / 10;
      items.push({ x: -553 + 14 * cos(a), z: -721 + 14 * sin(a), h: 5.6 + k % 3, w: 0.34 * (5.6 + k % 3), style: k % 2 ? 0.97 : 0.67 });
    }
  }
  items.push(...plantedTrees.filter((t) => Math.floor(t.x / cell) === i && Math.floor(t.z / cell) === j));
  const planted = canopy[`${i},${j}`] || "";
  for (let k = 0; k < planted.length; k += 4) {
    const [u, v, height, crown] = [0, 1, 2, 3].map((n) => digits.indexOf(planted[k + n]));
    const x = i * cell + u,
      z = j * cell + v,
      h = height / 2,
      w = crown / 10;
    if (
      (abs(x + 553) < 19 && abs(z + 721) < 19) ||
      gates.some(g => abs(g.x-x)<20 && abs(g.z-z)<20) ||
      inMarket(x, z) ||
      onSquare(x, z) ||
      (x > 388 && x < 422 && z > -448 && z < -297) ||
      (x > 350 && x < 361 && z > -555 && z < -500) ||
      (x > 155 && x < 340 && z > 242 && z < 323)
    )
      continue;
    if ((abs(x) < 25 && z < 23 && z > -34) || !clear(x, z, 1.6)) continue;
    if (
      stops.some(({ spot }) => {
        const dx = x - spot.x,
          dz = z - spot.z;
        if (abs(dx) > 75 || abs(dz) > 75) return false;
        const a = sin(spot.angle),
          b = cos(spot.angle),
          along = -a * dx - b * dz;
        const clearance = spot.gap >= 12 ? 5 + w : 4;
        return along >= -8 && along < (spot.gap || 6) && abs(dx * b - dz * a) < clearance;
      })
    )
      continue;
    // The canopy map has no species. Tall narrow crowns read as conifers, the rest as broadleaf trees.
    const shade = ((u * 37 + v * 61) % 97) / 97;
    items.push({ x, z, h, w, style: palmRow(x, z, h) ? 0.97 : w < h * 0.42 ? 0.32 * shade : 0.33 + 0.57 * shade });
  }
  groves.set(id, items);
  return items;
}
function vegetation(m, i, j, close, fixtures) {
  if (fixtures) for (const item of fixtures) item.build(m, item.x, item.z);
  for (const { x, z, h, w: crown, style } of trees(i, j)) {
    if (style > 0.91) {
      if (close) m.at(pose(x, 0.78, z, h), () => palm(m, h, 14));
      else distantPalm(m, x, z, h);
      continue;
    }
    const pine = style < 0.32,
      w = crown / 1.2,
      y = 0.94;
    m.lathe(
      0x735039,
      x,
      y,
      z,
      [
        [0.24, 0],
        [0.13, h * 0.55]
      ],
      5
    );
    const c = treeColor(style);
    if (pine) {
      m.lathe(
        c,
        x,
        y,
        z,
        [
          [0, h * 0.21],
          [w * 1.2, h * 0.31],
          [w * 0.63, h * 0.49],
          [w * 0.94, h * 0.50],
          [0, h]
        ],
        7
      );
      if (close)
        m.lathe(
          0x55904e,
          x,
          y,
          z,
          [
            [0, h * 0.44],
            [w * 0.79, h * 0.52],
            [0, h * 1.1]
          ],
          7
        );
    } else {
      m.lathe(
        c,
        x,
        y,
        z,
        [
          [0, h * 0.35],
          [w, h * 0.54],
          [w * 0.78, h * 0.84],
          [0, h]
        ],
        7
      );
      if (close)
        for (const d of [-1, 1]) {
          m.beam(0x674b36, [x, y + h * 0.3, z], [x + w * 0.68 * d, y + h * 0.58, z + w * 0.31], 0.12, 0.07, 5);
          m.ball(
            d > 0 ? c : 0x609842,
            x + d * w * 0.71,
            y + h * 0.62,
            z + w * 0.38,
            w * 0.71,
            w * 0.7,
            w * 0.66,
            6
          );
        }
    }
  }
}
// Beyond the reach of single leaves a palm is a bare trunk under a drooping crown.
function distantPalm(m, x, z, h) {
  m.lathe(0x89674c, x, 0.94, z, [[0.3, 0], [0.18, h - 0.4]], 4);
  m.lathe(0x4a8436, x, 0.94, z, [[2.5, h - 1.5], [1.5, h - 0.1], [0, h + 0.5]], 7);
}
const treeColor = (style) => (style < 0.16 ? 0x396c51 : style < 0.5 ? 0x438652 : style < 0.78 ? 0x65a44f : 0x81ac48);
// One mesh per square holds everything far from the player.
const square = 2 * cell;
const squareOf = (x, z) => key(Math.floor(x / square), Math.floor(z / square));
const districts = new Map();
for (const b of blocks) {
  const id = squareOf(b.x, b.z);
  if (!districts.has(id)) districts.set(id, []);
  districts.get(id).push(b);
}
function distant(m, i, j) {
  for (const b of districts.get(key(i, j)) || []) teknokent(m, b, false) || buildingModel(m, b, false);
  for (const u of [2 * i, 2 * i + 1])
    for (const v of [2 * j, 2 * j + 1])
      for (const { x, z, h, w, style } of trees(u, v)) {
        if (style > 0.91) {
          distantPalm(m, x, z, h);
          continue;
        }
        m.lathe(0x735039, x, 0.94, z, [[0.24, 0], [0, h * 0.55]], 3);
        const crown = style < 0.32
          ? [[0, h * 0.21], [w, h * 0.31], [0, h]]
          : [[0, h * 0.35], [w * 0.83, h * 0.54], [w * 0.65, h * 0.84], [0, h]];
        m.lathe(treeColor(style), x, 0.94, z, crown, 5);
      }
}
function approaches(m) {
  for (const { spot } of stops) {
    if (!spot.gap || spot === marketEntry || gates.some(g => g.spot === spot)) continue;
    const { x, z, angle, gap } = spot;
    const a = x - gap * sin(angle),
      b = z - gap * cos(angle);
    strip(m, a, b, x, z, 4.8, 0xe5d2ae, 0.989);
    strip(m, a, b, a + 3 * sin(angle), b + 3 * cos(angle), 9, 0xe5d2ae, 0.989);
  }
}
function lamp(m, x, z) {
  m.lathe(
    0x425767,
    x,
    1,
    z,
    [
      [0.18, 0],
      [0.08, 0.7],
      [0.065, 5.8]
    ],
    5
  );
  m.lathe(
    luminous(0xffebb5),
    x,
    6.8,
    z,
    [
      [0.12, 0],
      [0.37, 0.46]
    ],
    6
  );
  m.lathe(
    0x385169,
    x,
    7.26,
    z,
    [
      [0.46, 0],
      [0.08, 0.12]
    ],
    6
  );
}

const promenadeLamp = twinLamp(luminous(0xffebb5));

// Keep street furniture in the same 64 m cells as the trees to share visibility and mesh lifetime.
function streetGrid() {
  const grid = new Map();
  function add(x, z, build) {
    const id = key(Math.floor(x / cell), Math.floor(z / cell));
    if (!grid.has(id)) grid.set(id, []);
    grid.get(id).push({ x, z, build });
  }
  for (const p of places) if (p.type === "bus_stop") add(p.x, p.z, busStop);
  for (const [x, z] of streetlights) add(x, z, promenadeLamp);
  for (const { p, w, type } of roads)
    if (w >= 6 && !footway({ type }))
      for (let i = 2; i < p.length; i += 2) {
        const dx = p[i] - p[i - 2],
          dz = p[i + 1] - p[i - 1],
          l = hypot(dx, dz);
        for (let d = 16; d < l; d += 34) {
          const x = p[i - 2] + (d * dx + dz * (w / 2 + 0.56)) / l,
            z = p[i - 1] + (d * dz - dx * (w / 2 + 0.56)) / l;
          if ((abs(x) < 26 && abs(z) < 34) || gates.some(g => hypot(g.x - x, g.z - z) < 28)) continue;
          add(x, z, lamp);
        }
      }
  return grid;
}
export function campus(r) {
  const facultyDraw = faculty(r),
    plaza = r.mesh(plazaDetails);
  const street = streetGrid();
  let litX = Infinity, litZ = Infinity;
  function nearbyLights(x, z) {
    if (hypot(x - litX, z - litZ) < 3) return;
    litX = x;
    litZ = z;
    const nearby = lamps.slice();
    const u = Math.floor(x / cell), v = Math.floor(z / cell);
    for (let i = u - 1; i <= u + 1; i++)
      for (let j = v - 1; j <= v + 1; j++)
        for (const item of street.get(key(i, j)) || [])
          if (item.build === lamp || item.build === promenadeLamp) nearby.push([item.x, item.z]);
    const distance = ([a, b]) => (a - x) ** 2 + (b - z) ** 2;
    nearby.sort((a, b) => distance(a) - distance(b));
    for (let i = 0; i < 4; i++) r.lamps.set(nearby[i], i * 2);
  }
  const pavement = roadGrid();
  const land = r.mesh((m) => {
    terrain(m);
    approaches(m);
    promenadePaving(m);
  });
  const water = r.mesh((m) => {
    ponds.forEach((o) => polygon(m, o.p, ...surfaces.water));
  });
  const horizon = new Map();
  const cache = new Map();
  // Only retain recently visible tiles. Creation is spread across frames while travelling.
  let frame = 0,
    budget;
  function draw(id, fn, kind, optional = false) {
    let item = cache.get(id);
    if (!item) {
      if (optional && performance.now() > budget) return false;
      item = { mesh: r.mesh(fn) };
      cache.set(id, item);
    }
    item.frame = frame;
    item.mesh(undefined, kind, kind === 4);
    return true;
  }
  function outdoor({ x, z, jump = 0 }, lighting) {
    if (lighting && !r.lightweight()) nearbyLights(x, z);
    frame++;
    budget = performance.now() + 3;
    const light = r.lightweight();
    facultyDraw(x, z);
    for (const g of gates) if (r.visible(g.x, 5, g.z, 65)) draw(g, g.model, 4);
    if (r.visible(-350, 4, 810, 159)) {
      const close = hypot(x + 350, z - 810) < 183;
      draw(close ? "bazaar" : "roofs", (m) => olbiaModel(m, close), close ? 4 : 0);
      if (close) {
        for (const row of storefronts)
          if (r.visible(row.x, 3, row.z, row.r + 4) && hypot(x - row.x, z - row.z) < (light ? 55 : 105) + row.r)
            draw(row, row.build, 4, true);
      }
    }
    if (r.visible(0, 4, 10, 27)) plaza(undefined, 4);
    // From the air, squares beyond the detailed surroundings use their merged mesh.
    const far = new Set();
    if (r.reach() > 240) {
      const squares = [];
      const span = Math.ceil(r.reach() / square),
        a = Math.floor(x / square),
        b = Math.floor(z / square);
      for (let i = a - span; i <= a + span; i++)
        for (let j = b - span; j <= b + span; j++) {
          const u = (i + 0.5) * square,
            v = (j + 0.5) * square,
            d = hypot(u - x, v - z);
          if (d < 220) continue;
          far.add(key(i, j));
          if (r.visible(u, 8, v, 110)) squares.push({ i, j, d });
        }
      squares.sort((a, b) => a.d - b.d);
      for (const { i, j } of squares) {
        const id = key(i, j);
        if (!horizon.has(id)) {
          if (performance.now() > budget) continue;
          horizon.set(id, r.mesh((m) => distant(m, i, j)));
        }
        horizon.get(id)(undefined, 0, false);
      }
    }
    for (const b of blocks) {
      if (far.has(squareOf(b.x, b.z))) continue;
      if (!r.visible(b.x, 9, b.z, b.r + 12)) continue;
      const close = hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.back - z, z - b.front), jump) < (light ? 44 : 67);
      if (!close || !draw(b, (m) => teknokent(m, b, true) || buildingModel(m, b, true), 4, true))
        draw(b.p, (m) => teknokent(m, b, false) || buildingModel(m, b, false), 0);
    }
    const u = Math.floor(x / cell),
      v = Math.floor(z / cell);
    for (let i = u - 4; i <= u + 4; i++)
      for (let j = v - 4; j <= v + 4; j++) {
        const a = (i + 0.5) * cell,
          b = (j + 0.5) * cell;
        if (far.has(squareOf(a, b)) || !r.visible(a, 5, b, 46)) continue;
        const close = hypot(a - x, b - z, jump) < (light ? 48 : 101);
        const id = key(i, j);
        draw(2 * id + Number(close), (m) => vegetation(m, i, j, close, street.get(id)), close ? 4 : 0, true);
      }
    for (const tile of pavement)
      if (r.visible(tile.x, 1, tile.z, tile.r)) draw(tile, m => roadSurface(m, tile.segments), 0);
    water(undefined, 1);
    land(undefined, 0, false);
    if (frame % 30 === 0)
      for (const [id, item] of cache)
        if (frame - item.frame > 90 || (cache.size > 165 && item.frame < frame - 2)) {
          item.mesh.dispose();
          cache.delete(id);
        }
  }
  return { outdoor };
}
