import { pose, clamp, TAU, luminous } from "./world.js";
import { bounds, triangles } from "./campus-geometry.js";
import { roofDeck, courtyards, pitchedRoof, signedArea } from "./roofs.js";

const { cos, sin, PI, hypot, round, atan2 } = Math;
const base = 1.02;
const stone = 0xdcc8a5,
  limestone = 0xe9dfc8,
  ivory = 0xf1ece1,
  white = 0xfefaf3;
const roof = 0x989a9c,
  brick = 0xaf5e49,
  red = 0xbc2737,
  blue = 0x15568a;
const wood = 0x865034,
  timber = 0xab7249,
  slate = 0x354959;
const glass = [0x456576, luminous(0x3c5565), 0x507184, 0x345766, luminous(0x5c8086)];

function panel(m, color, x, y, z, w, h) {
  const l = x - w / 2,
    r = x + w / 2,
    t = y + h / 2,
    b = y - h / 2;
  m.face(color, [l, b, z], [r, b, z], [r, t, z], [l, t, z]);
}

function crescent(m, x, y, z, r) {
  const disk = (color, a, b, d, size) => {
    const row = [];
    for (let i = 0; i < 20; i++) row.push([a + size * cos((i * TAU) / 20), b + size * sin((i * TAU) / 20), d]);
    m.face(color, ...row);
  };
  disk(white, x, y, z, r);
  disk(red, x + r * 0.28, y, z + 0.012, r * 0.8);
  for (let i = 0; i < 5; i++) {
    const pt = (j, k) => [x + r * (1.03 + k * cos((j * TAU) / 10)), y + r * k * sin((j * TAU) / 10), z + 0.025];
    m.face(white, pt(2 * i - 1, 0.17), pt(2 * i, 0.42), pt(2 * i + 1, 0.17));
    m.face(white, pt(2 * i + 1, 0.17), pt(2 * i + 3, 0.17), [x + 1.03 * r, y, z + 0.025]);
  }
}

function entry(m, kind, w, h) {
  const canopy = Math.min(w - 0.48, kind === "faculty" ? 6.2 : 8.2);
  const accent = kind === "hospital" ? red : kind === "library" ? 0xca8533 : blue;
  const y = Math.min(3.18, h - 0.42);
  panel(m, slate, 0, y / 2, 0.096, canopy - 0.5, y);
  for (const d of [-1, 1]) {
    panel(m, 0x3e7181, d * 0.63, y * 0.45, 0.12, 1.19, y * 0.86);
    m.box(white, d * 0.14, 1.09, 0.15, 0.04, 0.51, 0.067);
    m.box(ivory, d * (canopy / 2 - 0.44), y / 2, 1.76, 0.34, y, 0.35);
  }
  m.box(ivory, 0, y, 0.99, canopy, 0.29, 2.31);
  panel(m, accent, 0, y, 2.16, canopy - 0.04, 0.18);
  for (const side of [-1, 1]) {
    const x = side * (canopy / 2 + 0.07);
    m.lathe(
      limestone,
      x,
      0,
      2.58,
      [
        [0.37, 0],
        [0.46, 0.64]
      ],
      8
    );
    m.lathe(
      0x4a8557,
      x,
      0.64,
      2.58,
      [
        [0.24, 0],
        [0.45, 0.51],
        [0.26, 1.32],
        [0, 2.06]
      ],
      8
    );
  }

  if (kind === "hospital") {
    m.box(red, 0, y + 0.51, 2.04, 1.31, 1.21, 0.25);
    crescent(m, -0.12, y + 0.52, 2.18, 0.42);
  }
  if (kind === "library") {
    panel(m, blue, 0, y + 0.71, 0.12, 2.36, 1.21);
    for (const d of [-1, 1])
      m.face(
        ivory,
        [0, y + 0.29, 0.145],
        [d * 0.78, y + 0.43, 0.145],
        [d * 0.78, y + 1.1, 0.145],
        [0, y + 0.94, 0.145]
      );
  }
}

// Facade details follow the close views in docs/campus-references.md.
// Each finish applies to the mapped building, not to unrelated university blocks.
const facultyFinishes = {
  "Fen Fakültesi": [ivory, 0x43838a, 4],
  "Ziraat Fakültesi": [limestone, ivory, 3],
  "Hukuk Fakültesi": [0xbb7559, ivory, 3],
  "Spor Bilimleri Fakültesi": [0xe1e0da, 0xa03940, 3],
  "Turizm Fakültesi": [0xe7b55a, slate, 4],
  "İlahiyat Fakültesi": [limestone, 0x388b88, 4],
  "Güzel Sanatlar Fakültesi": [white, 0xb6c2c6, 4],
  "Eğitim Fakültesi": [ivory, 0x50849b, 4],
  "Tıp Fakültesi": [ivory, white, 4],
  "Hemşirelik Fakültesi": [stone, white, 4],
  "Edebiyat Fakültesi": [ivory, slate, 4],
  "İktisadi ve İdari Bilimler Fakültesi": [limestone, stone, 4],
  "Mimarlık Fakültesi": [0xe7d3ab, ivory, 3],
  "Su Ürünleri Fakültesi": [ivory, white, 3]
};

function facultyEntry(m, name, w, h, high) {
  const law = name === "Hukuk Fakültesi",
    tourism = name === "Turizm Fakültesi",
    theology = name === "İlahiyat Fakültesi",
    economics = name === "İktisadi ve İdari Bilimler Fakültesi",
    medicine = name === "Tıp Fakültesi";
  const width = Math.min(w - 1, medicine ? 7 : economics ? 16 : 11);
  const top = high ? h - 0.28 : 4.64;
  const frame = law ? 0x854331 : theology ? 0x188d91 : tourism ? slate : ivory;
  m.box(frame, 0, top / 2, 0.105, width, top, 0.21);
  m.box(frame, 0, (top + 3.2) / 2, 0.61, width, top - 3.2, 0.86);
  m.box(slate, 0, 3.19, 0.74, width - 0.38, 0.09, 1.24);
  const glassTop = law ? 3.6 : top - 0.28;
  panel(m, 0x305563, 0, (glassTop + 3.2) / 2, 1.05, width - 0.88, glassTop - 3.2);
  for (let j = 0; j < 6; j++) {
    const span = (width - 0.88) / 6;
    const x = (j - 2.5) * span;
    panel(m, j === 2 || j === 3 ? 0x264352 : glass[j % 3], x, 1.57, 0.227, span - 0.08, 3.04);
    panel(m, ivory, x, 2.46, 0.244, span, 0.062);
    panel(m, white, x, 0.14, 0.244, span - 0.12, 0.11);
    panel(m, ivory, x - span / 2, (glassTop + 3.2) / 2, 1.09, 0.08, glassTop - 3.2);
    if (j === 2 || j === 3) panel(m, white, Math.sign(x) * 0.16, 1.27, 0.26, 0.05, 0.68);
  }
  for (let y = 3.15; y < glassTop; y += 1.8) panel(m, ivory, 0, y, 1.1, width - 0.8, 0.08);
  if (name === "Ziraat Fakültesi") {
    m.box(limestone, 0, 4.88, 1.22, width + 0.64, 0.54, 2.64);
    for (const side of [-1, 1]) m.box(ivory, side * (width / 2 - 0.16), 2.32, 0.17, 0.76, 4.64, 0.34);
  }
  if (medicine) {
    m.box(white, 0, 3.26, 1.46, width, 0.14, 2.6);
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) m.box(ivory, side * 3.32, 3.53, 0.63 + i * 0.54, 0.13, 0.54, 0.1);
  }
  if (law) {
    for (let i = -8; i <= 8; i++) panel(m, 0x673728, i * 0.6, (top + 3.65) / 2, 1.06, 0.042, top - 3.65);
  } else if (theology) {
    m.box(limestone, 0, 9.5, 1.15, 8, 7.2, 0.3);
    for (let j = -5; j <= 5; j++)
      for (let i = -5; i <= 5; i++)
        m.at(pose(i * 0.67, 9.5 + j * 0.61, 1.32, 0, 0, PI / 4), () => panel(m, slate, 0, 0, 0, 0.34, 0.34));
  } else if (tourism) {
    const tile = [0x2e7085, 0x5e9eaa, 0xb36c45, 0xd0a45b, 0x467873];
    for (let i = 0; i < 24; i++) {
      const x = width * ((i + 0.5) / 24 - 0.5);
      panel(m, tile[i % 5], x, 3.83, 1.14, width / 24, 1.15);
      panel(m, tile[(i + 2) % 5], x, 3.47, 1.15, width / 24, 0.42 + 0.27 * sin(i * 0.8));
    }
  }
  if (name === "Spor Bilimleri Fakültesi") {
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const x = side * (8 + j * 1.15);
        m.box(ivory, x, 0.52, 0.19, 1.08, 0.8, 0.34);
        for (let i = -2; i <= 2; i++) panel(m, slate, x, 0.52 + i * 0.1, 0.37, 0.72, 0.05);
      }
  }
  if (economics) {
    const r = width / 2;
    for (let j = -6; j < 6; j++) {
      const a = (j + 0.5) * PI / 24;
      m.at(pose(r * sin(a), 4.42, r * (cos(a) - 0.68), a), () =>
        m.box(stone, 0, 0, -0.73, r * PI / 24 + 0.02, 1.85, 1.5)
      );
    }
    sign(m, "İİBF", 4.48, 2.65, 2.8, 0.74, slate);
    return;
  }
  const label = name.toLocaleUpperCase("tr");
  const y = tourism ? 5.1 : law ? 4.98 : 3.94;
  if (!law) m.box(name === "Fen Fakültesi" ? blue : ivory, 0, y, 1.19, width, 1.28, 0.32);
  if (name !== "Mimarlık Fakültesi") sign(m, label, y, 1.39, Math.min(width * 0.9, label.length * 0.6), 0.62, law || name === "Fen Fakültesi" ? ivory : tourism ? slate : red);
}

// The two rounded wings and the recessed central link are separate OSM rings.
function communication(m, w, h, detail, link) {
  const split = h * 0.54;
  panel(m, 0x30515c, 0, h / 2, 0, w, h);
  if (!link) panel(m, 0x823940, 0, (split + h) / 2, 0.02, w, h - split);
  for (const y of [split, h - 0.2]) panel(m, white, 0, y, 0.05, w, 0.4);
  if (!detail) return;
  const n = Math.max(3, round(w / 0.88));
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5 - n / 2) * w / n;
    panel(m, glass[i % 3], x, (split + h) / 2, 0.06, w / n - 0.25, h - split - 0.42);
    if (!link) m.box(i % 4 === 1 ? 0xb74e40 : 0x962338, x - w / n * 0.4, (split + h) / 2, 0.17, 0.14, h - split - 0.4, 0.3);
    panel(m, ivory, x, split / 2, 0.06, 0.065, split);
  }
  m.box(ivory, 0, split, 0.21, w + 0.09, 0.48, 0.75);
  const columns = link ? 2 : Math.max(1, round(w / 5));
  for (let i = 0; i < columns; i++)
    m.lathe(white, (i + 0.5 - columns / 2) * w / columns, 0, 0.22, [[0.31, 0], [0.31, split]], 8);
  if (link && w < 15) {
    for (const side of [-1, 1]) {
      panel(m, slate, side * 1.23, 1.66, 0.1, 2.42, 3.32);
      panel(m, glass[2], side * 1.23, 1.66, 0.13, 2.26, 3.18);
      panel(m, ivory, side * 0.18, 1.35, 0.16, 0.08, 0.92);
    }
    m.box(ivory, 0, 4.1, 0.65, w, 1.48, 1.42);
    sign(m, "İLETİŞİM FAKÜLTESİ", 4.1, 1.38, 11, 0.71, red);
  }
}

// White wings with an overhanging top floor on both sides of a recessed red entrance facing the street.
// The numbers are edges of the mapped ring.
const laboratory = { id: 493712813, wings: [24, 32], blank: [22, 34], entrance: 28, side: 18 };
function laboratoryWall(m, i, w, h, detail) {
  const wall = 0xf1efe9, brickRed = 0xa3402c, floor = h / 3;
  const wing = laboratory.wings.includes(i), side = i === laboratory.side;
  const window = (x, y, z, width = 1.9) => {
    panel(m, white, x, y, z, width + 0.16, 1.56);
    panel(m, glass[1], x, y, z + 0.01, width, 1.4);
    if (detail) panel(m, white, x, y, z + 0.02, 0.08, 1.4);
  };
  panel(m, wall, 0, h / 2, 0, w, h);
  if (i === laboratory.entrance) {
    for (let j = 0; j < 3; j++) {
      const y = j * floor;
      panel(m, glass[j], 0, y + 1.5, 0.03, 5.4, 2.4);
      m.box(brickRed, 0, y + floor - 0.35, j ? 1 : 1.9, w, 0.8, j ? 2 : 3.8);
      for (const x of j ? [-1.9, 1.9] : [-2.2, 2.2]) m.box(brickRed, x, y + floor / 2 - 0.3, j ? 1.6 : 3.2, 0.36, floor - 0.6, 0.36);
      if (j < 2 && detail) m.box(white, 0, y + floor + 0.5, j ? 1.94 : 3.7, w, 0.06, 0.06);
    }
    if (!detail) return;
    for (const x of [-0.6, 0.6]) {
      panel(m, white, x, 1.2, 0.05, 1.16, 2.4);
      panel(m, glass[0], x, 1.25, 0.06, 0.96, 2.1);
    }
    return;
  }
  if (wing) {
    m.box(wall, 0, h - floor / 2, 0.3, w, floor, 0.6);
    for (let j = 0; j < 3; j++) for (const x of [-1, 0, 1]) window(x * w * 0.32, (j + 0.55) * floor, j === 2 ? 0.61 : 0.02);
    if (detail) for (const x of [-0.16, 0.16]) m.box(wall, x * w, floor, 0.12, 0.4, 2 * floor, 0.24);
    return;
  }
  if (side) {
    for (const j of [1, 2]) for (const x of [-0.3, 2.3]) window(x, (j + 0.55) * floor, 0.02, 1.6);
    window(2.3, 1.75, 0.02, 1.6);
    m.box(white, -0.2, 2.75, 0.5, 2.6, 0.1, 1);
    panel(m, white, -0.7, 1.25, 0.03, 1.8, 2.5);
    for (const x of [-1.12, -0.28]) panel(m, glass[0], x, 1.25, 0.04, 0.72, 2.2);
    panel(m, 0xc4252b, 0.65, 1.3, 0.04, 0.8, 2.6);
    return;
  }
  const bays = w < 5 || laboratory.blank.includes(i) ? 0 : Math.max(1, round(w / 4));
  for (let j = 0; j < 3; j++) for (let k = 0; k < bays; k++) window(((k + 0.5) / bays - 0.5) * w, (j + 0.55) * floor, 0.02);
}
// Two marble blocks stand on the lawn at the street corner.
function marbles(m) {
  for (const [x, z, yaw] of [[126.5, 18, 0.5], [129.5, 16.4, -0.3]])
    m.at(pose(x, base, z, yaw), () => {
      m.box(0xd9d8d2, 0, 0.3, 0, 1.3, 0.6, 1.1);
      m.at(pose(0, 1.25, 0, 0.6, 0.5, 0.6), () => m.box(0xe6e7e2, 0, 0, 0, 1.1, 1.1, 1));
    });
}

function ceypark(m, w, h, detail, courtyard, entrance) {
  panel(m, courtyard ? slate : ivory, 0, h / 2, 0, w, h);
  panel(m, stone, 0, h - 0.21, 0.04, w, 0.42);
  if (!courtyard || !detail) return;
  const bays = Math.max(1, round(w / 3));
  for (let i = 0; i < bays; i++) {
    const x = w * ((i + 0.5) / bays - 0.5);
    const door = i % 3 === 1;
    panel(m, door ? 0x263944 : glass[i % 3], x, 1.72, 0.03, w / bays - 0.16, 3.22);
    panel(m, ivory, x, 2.53, 0.06, w / bays - 0.16, 0.06);
    panel(m, door ? ivory : slate, x, 1.26, 0.08, 0.07, 2.52);
    if (door) {
      for (const side of [-1, 1]) panel(m, ivory, x + side * 0.19, 1.22, 0.1, 0.05, 0.6);
    } else {
      panel(m, 0x956443, x, 0.33, 0.11, w / bays - 0.12, 0.66);
    }
    m.box(slate, x, 3.74, 1.94, 0.12, 0.23, 4);
    m.box(0xddd8c9, x, 3.77, 1.94, w / bays - 0.13, 0.07, 3.88);
  }
  m.box(slate, 0, 3.68, 3.91, w + 0.4, 0.27, 0.17);
  if (entrance) {
    m.box(ivory, 0, 4.38, 3.87, 8, 1.2, 0.2);
    sign(m, "CEYPARK", 4.38, 4.01, 6, 0.75, slate);
  }
}

function courtyardPaving(m) {
  const point = (i, r) => [-553 + r * cos(i * TAU / 40), 1.018, -721 + r * sin(i * TAU / 40)];
  const rings = [[4, 10, stone], [10, 11, slate], [11, 19, 0xc4b8a2]];
  for (let i = 0; i < 40; i++) {
    for (const [r, outer, color] of rings) {
      m.face(i % 5 === 0 ? ivory : color, point(i, r), point(i + 1, r), point(i + 1, outer), point(i, outer));
    }
  }
}

function facade(m, { name, kind, w, h, floors, detail, primary, shade, fill, trim }) {
  panel(m, fill, 0, h / 2, 0, w, h);
  if (w < 1.2 || h < 2.3) return;
  const floor = h / floors;
  const architecture = name === "Mimarlık Fakültesi";
  const studio = name === "Güzel Sanatlar Fakültesi";
  const high = primary && name && /Hukuk|İlahiyat|Turizm|Eğitim|Hemşirelik|Edebiyat|Güzel Sanatlar/.test(name);
  if (kind === "hospital" && w > 12) {
    for (const d of [-1, 1]) panel(m, 0xb0403b, d * (w / 2 - 0.87), h / 2, 0.126, 1.06, h);
    if (detail && floors > 3)
      for (let i = 1; i < floors; i++) m.box(ivory, 0, i * floor + 0.11, 0.34, w - 0.1, 0.29, 0.94);
  }
  const shopping = kind === "yakut";
  const ribbon = shopping || kind === "hospital" || kind === "rectorate" || kind === "dining";
  const labs = kind === "faculty";
  const gym = kind === "sports";
  const spacing = architecture ? 2.34 : studio ? 2.68 : labs ? 3.1 : shopping ? 3.7 : 3.38;
  const bays = Math.max(1, round(w / spacing));
  const span = (w - 0.46) / bays;
  if (detail) {
    panel(m, stone, 0, 0.26, 0.016, w, 0.52);
    if (w > 4) m.box(ivory, 0, h - 0.18, 0.08, w, 0.38, 0.36);
  }
  for (let j = 0; j < floors; j++) {
    const y = floor * (j + (gym ? 0.79 : 0.55));
    const size = Math.min(floor * (shopping ? 0.71 : 0.54), shopping ? 2.84 : 2.06);
    if (!detail || ribbon) panel(m, glass[j % 3], 0, y, 0.042, w - 0.59, ribbon ? size : size * 0.75);
    if (!detail) continue;
    if (w > 3 && (kind === "hospital" || kind === "library" || kind === "rectorate"))
      panel(m, trim, 0, y - size / 2 - 0.14, 0.039, w, 0.235);
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5 - bays / 2) * span;
      const pane = ribbon ? span - 0.17 : span * (studio || architecture ? 0.47 : 0.61);
      if (pane < 0.46) continue;
      if (primary && name && (j === 0 || high) && Math.abs(x) + pane / 2 < 5.4) continue;
      if (architecture && primary && j === floors - 1 && Math.abs(x) > 4 && Math.abs(x) < 16) {
        m.box(stone, x, y, 0.41, span, size + 1.08, 0.86);
        panel(m, ivory, x, y, 0.86, pane + 0.34, size + 0.32);
        panel(m, glass[0], x, y, 0.87, pane, size);
        panel(m, ivory, x, y + 0.59, 0.88, pane, 0.08);
        m.box(ivory, x, y - size / 2 - 0.72, 0.33, 0.27, 0.42, 0.59);
        continue;
      }
      if (ribbon) panel(m, ivory, x - span / 2, y, 0.066, 0.11, size);
      else panel(m, trim, x, y, 0.034, pane + 0.235, size + 0.226);
      panel(m, glass[(i + 2 * j) % 5], x, y, 0.061, pane, size);
      if (!ribbon || shopping) {
        panel(m, white, x, y + 0.18, 0.078, pane, 0.057);
        panel(m, ivory, x, y, 0.081, 0.072, size);
      }
      if (labs && !name && j > 0 && j < floors - 1)
        m.face(
          0x989fa4,
          [x - pane * 0.61, y + size / 2 + 0.16, 0],
          [x + pane * 0.61, y + size / 2 + 0.16, 0],
          [x + pane * 0.61, y + size / 2 + 0.07, 0.69],
          [x - pane * 0.61, y + size / 2 + 0.07, 0.69]
        );
    }
  }
  if (!detail) return;
  if (w > 7) {
    for (const d of [-1, 1]) panel(m, labs ? ivory : trim, d * (w / 2 - 0.23), h * 0.49, 0.104, 0.43, h * 0.98);
    if (primary && (architecture || studio)) {
      const label = name.toLocaleUpperCase("tr");
      m.box(ivory, 0, h + 0.42, 0.03, 17, 1.03, 0.36);
      sign(m, label, h + 0.42, 0.24, 15, 0.77, red);
    }
    if (shade) shopfront(m, w);
    else if (primary && h > 3.35 && !shopping) {
      if (name) return facultyEntry(m, name, w, h, high);
      entry(m, kind, w, h);
      landmark(m, kind, w, h);
    }
  }
}

function style(b) {
  const name = b.name || "";
  if (b.id === 431240544) return "stadium";
  if (b.kind && b.kind !== "school") return b.kind;
  if (/Hastane/.test(name) || b.type === "hospital") return "hospital";
  if (/Yakut/i.test(name)) return "yakut";
  if (/Rektörlük/.test(name)) return "rectorate";
  if (/Kütüphane/.test(name)) return "library";
  if (/Yemekhane/.test(name)) return "dining";
  if (/Spor Salonu|Yüzme Havuzu/.test(name)) return "sports";
  if (/Yur(t|d)/.test(name) || b.type === "dormitory") return "dorm";
  if (b.kind === "school" || b.type === "university" || /Fakülte/.test(name)) return "faculty";
  return b.type;
}

const styles = {
  // wall, trim, assumed floor count where survey height data is absent
  faculty: [0xd2cfc9, brick, 4],
  library: [0xf2e7c4, white, 3],
  hospital: [white, 0xd98561, 5],
  dining: [ivory, 0xbec6bf, 2],
  rectorate: [ivory, 0xa2a6a7, 3],
  dorm: [0xf2dabb, 0xb56946, 5],
  sports: [0xf7f0dc, 0x43738c, 1],
  yakut: [white, wood, 2],
  hotel: [limestone, white, 4],
  industrial: [0xbec1c4, slate, 1],
  commercial: [ivory, blue, 3]
};
export function buildingModel(m, b, detail) {
  const { p } = b,
    kind = style(b);
  if (kind === "stadium") return stands(m, b, detail);
  if (kind === "mosque") return mosque(m, b, detail);
  if (kind === "greenhouse") return greenhouse(m, b, detail);
  let signed = 0,
    longest = 0,
    entrance = -1;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    signed += p[i] * p[j + 1] - p[i + 1] * p[j];
    const d = hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
    if (d > longest) {
      longest = d;
      entrance = i;
    }
  }
  const facultyName = b.name?.replace(/ (?:[AB]|[1-4]\.) Blok$/, "");
  const finish = facultyFinishes[facultyName];
  const market = b.name === "CEYPARK";
  const [fill, trim, levels] = finish || styles[kind] || [stone, ivory, Math.abs(signed) < 510 ? 1 : 2];
  const fixedHeight = market ? 5.2 : kind === "sports" ? 10.5 : kind === "industrial" ? 6.2 : 0;
  const h = b.h || fixedHeight || (b.levels || levels) * 3.63;
  const floors = kind === "sports" || kind === "industrial" ? 1 : clamp(b.levels || round(h / 3.63), 1, 14);
  roofDeck(m, b, base + h, kind === "industrial" ? 0xb5c0c6 : 0xaaa59c);
  for (const q of courtyards(b)) {
    // Courtyard walls face the opening, the reverse of an outer wall.
    const flip = signedArea(q) > 0 ? 0 : PI;
    for (let i = 0; i < q.length; i += 2) {
      const j = (i + 2) % q.length,
        dx = q[j] - q[i],
        dz = q[j + 1] - q[i + 1];
      m.at(pose(q[i] + dx / 2, base, q[i + 1] + dz / 2, atan2(-dz, dx) + flip), () =>
        facade(m, { kind, w: hypot(dx, dz), h, floors, detail, fill, trim })
      );
    }
  }
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length,
      dx = p[j] - p[i],
      dz = p[j + 1] - p[i + 1],
      w = hypot(dx, dz);
    if (w === 0) continue;
    const primary = i === (b.entry ?? entrance);
    // Yakut's courtyard has two long arcades, one on each side of the U.
    const shade = kind === "yakut" && w > 80 && w < 96;
    // Local +Z faces the street regardless of the source ring winding.
    m.at(pose(p[i] + dx / 2, base, p[i + 1] + dz / 2, atan2(-dz, dx) + (signed > 0 ? PI : 0)), () => {
      if (market) {
        // The concave chain of the surveyed ring faces the circular court.
        return ceypark(m, w, h, detail, i >= 38 && i <= 56, i === 46);
      }
      if (b.id === 431525968 || b.id === 431525969 || b.id === 431525992)
        return communication(m, w, h, detail, b.id === 431525992);
      if (b.id === laboratory.id) return laboratoryWall(m, i, w, h, detail);
      facade(m, { name: finish && facultyName, kind, w, h, floors, detail, primary, shade, fill, trim });
    });
  }
  if (market) courtyardPaving(m);
  if (b.id === laboratory.id && detail) marbles(m);
  if (kind === "yakut") yakut(m, detail);
  if (kind === "rectorate") rectorTower(m, h, detail);
}

function greenhouse(m, b, detail) {
  const { p } = b;
  let edge = 0,
    length = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length,
      d = hypot(p[j] - p[i], p[j + 1] - p[i + 1]);
    if (d > length) {
      length = d;
      edge = i;
    }
  }
  const j = (edge + 2) % p.length;
  const yaw = atan2(p[edge + 1] - p[j + 1], p[j] - p[edge]);
  const dx = cos(yaw),
    dz = -sin(yaw);
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i] * dx + p[i + 1] * dz,
      z = -p[i] * dz + p[i + 1] * dx;
    x0 = Math.min(x, x0);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const w = x1 - x0,
    d = z1 - z0;
  const x = (x1 + x0) / 2,
    z = (z1 + z0) / 2;
  m.at(pose(x * dx - z * dz, base, x * dz + z * dx, yaw), () => {
    m.box(0xa1cbc5, 0, 1.48, 0, w, 2.96, d);
    const n = Math.ceil(d / 6);
    for (let i = 0; i < n; i++)
      m.at(pose(0, 2.96, ((i + 0.5) * d) / n - d / 2), () => pitchedRoof(m, w, d / n, 1.26, 0xd2e5e6));
    if (!detail) return;
    for (let i = -w / 2 + 0.11; i < w / 2; i += 3.4) m.box(ivory, i, 1.52, 0, 0.086, 3.04, d + 0.13);
    for (const s of [-1, 1]) m.box(white, 0, 2.88, (s * d) / 2, w, 0.15, 0.19);
  });
}

// U-shaped mapped stands, open to the south. The track and grass are separate polygons.
// The aerial view shows light canopies over both stands and the north curve.
function stands(m, b, detail) {
  const canopyTone = 0xc9ced0;
  const p = b.p,
    top = triangles(p);
  const at = (i, y) => [p[2 * i], base + y, p[2 * i + 1]];
  for (let i = 0; i < top.length; i += 3) m.face(slate, at(top[i], 3), at(top[i + 1], 3), at(top[i + 2], 3));
  for (let i = 0; i < p.length / 2; i++) {
    const j = (i + 1) % (p.length / 2);
    m.face(ivory, at(i, 0), at(i, 3), at(j, 3), at(j, 0));
  }
  for (const side of [-1, 1]) {
    const west = side < 0;
    const z = west ? -315.6 : -199,
      n = west ? 16 : 12;
    const rows = detail ? n : 4;
    for (let j = 0; j < rows; j++) {
      const y = 3 + ((j + 0.5) * n * 0.52) / rows;
      const d = (side * (j + 0.5) * n * 1.1) / rows;
      const colors = [blue, red, white, blue];
      m.box(colors[Math.floor((4 * j) / rows)], -313, base + y, z + d, 105, (0.53 * n) / rows, (1.1 * n) / rows);
      if (detail)
        for (let i = 0; i <= 6; i++) m.box(ivory, -364 + i * 17, base + y + 0.29, z + d, 1.23, 0.085, 1.15);
    }
    const span = n * 1.1;
    m.box(0xd6d6d1, -313, base + 3 + n * 0.26, z + side * span, 105, n * 0.52, 0.54);
    if (!west) {
      m.box(canopyTone, -313, base + 13.5, z + 10, 109, 0.7, 24);
      for (let i = 0; i <= 6; i++) m.box(white, -364 + i * 17, base + 6.7, z + 19, 0.54, 13.4, 0.62);
    }
    if (west) {
      m.box(canopyTone, -313, base + 16, z - 10, 109, 0.86, 24);
      m.box(blue, -313, base + 15.6, z + 2.01, 109, 0.81, 0.13);
      for (let i = 0; i <= 6; i++) m.box(white, -364 + i * 17, base + 8, z - 19, 0.54, 16, 0.62);
    }
    for (const x of [-357, -268]) {
      m.lathe(
        slate,
        x,
        base,
        z + side * (span + 1),
        [
          [0.58, 0],
          [0.32, 29]
        ],
        8
      );
      m.box(roof, x, base + 29, z + side * (span + 1), 5, 2.8, 0.64);
      m.box(0xfff3d0, x, base + 29, z + side * (span + 0.64), 4.75, 2.52, 0.08);
    }
  }
  const n = detail ? 24 : 12;
  for (let i = 0; i < n; i++) {
    const a = -1.18 + (2.36 * (i + 0.5)) / n;
    m.at(pose(-287 + 74 * cos(a), base + 3, -260 + 74 * sin(a), PI / 2 - a), () => {
      for (let j = 0; j < 4; j++)
        m.box([blue, white, red, blue][j], 0, j * 1.04 + 0.52, j * 2.7 - 4, 189 / n, 1.04, 2.72);
      m.box(canopyTone, 0, 9, -2.7, 189 / n, 0.5, 13.5);
      if (detail && i % 4 === 0) m.box(white, 0, 4.5, 3.6, 0.4, 9, 0.4);
    });
  }
}

function mosque(m, b, detail) {
  const { x: ax, z: az } = bounds(b.p);
  function arches(count, spacing, height) {
    const w = spacing * 0.31;
    for (let i = -count; i <= count; i++) {
      const x = i * spacing;
      panel(m, slate, x, 1 + height / 2, 0.032, w * 2, height);
      m.face(slate, [x - w, 1 + height, 0.032], [x + w, 1 + height, 0.032], [x, 1 + height + w, 0.032]);
      if (detail) {
        panel(m, ivory, x, 1 + height / 2, 0.071, 0.087, height + 0.35);
        panel(m, ivory, x, height * 0.72, 0.071, 2 * w, 0.091);
      }
    }
  }
  m.at(pose(ax, base, az, 0.487), () => {
    const dome = 0x62788a,
      metal = 0xd29d44;
    m.box(limestone, 0, 4.7, 0, 96, 9.4, 50.5);
    m.box(stone, -22, 13.3, 0, 50, 8.3, 49);
    m.at(pose(-48, 0, 0, -PI / 2), () => arches(5, 4, 5.97));
    for (let j = 0; j < 4; j++) {
      const yaw = (j * PI) / 2;
      m.at(pose(-22 + sin(yaw) * 25, 9.4, cos(yaw) * 24.5, yaw), () => {
        arches(5, 3.63, 4.7);
        m.box(ivory, 0, 7.95, 0, 50.58, 0.31, 1.14);
      });
    }
    m.lathe(
      ivory,
      -22,
      17.45,
      0,
      [
        [22, 0],
        [22, 3.2],
        [19, 4.6],
        [19, 7.1]
      ],
      16
    );
    m.lathe(
      dome,
      -22,
      24.5,
      0,
      [
        [18, 0],
        [16.7, 6.9],
        [12.7, 12.7],
        [6.9, 16.7],
        [0, 18]
      ],
      24
    );
    m.lathe(
      metal,
      -22,
      42.3,
      0,
      [
        [0.36, 0],
        [0.19, 7]
      ],
      7
    );
    for (const side of [-1, 1]) {
      for (const x of [-44, 0]) {
        const z = side * 22;
        const n = detail ? 12 : 7;
        m.lathe(
          white,
          x,
          0,
          z,
          [
            [2.6, 0],
            [2.6, 15],
            [1.65, 19],
            [1.13, 71]
          ],
          n
        );
        for (const y of [46, 54, 62])
          m.lathe(
            stone,
            x,
            y,
            z,
            [
              [1.28, 0],
              [2.37, 1.42],
              [2.37, 2.43]
            ],
            n
          );
        m.lathe(
          dome,
          x,
          71,
          z,
          [
            [1.5, 0],
            [0.21, 14]
          ],
          n
        );
        m.lathe(
          metal,
          x,
          85,
          z,
          [
            [0.22, 0],
            [0, 1.5]
          ],
          7
        );
        m.lathe(
          dome,
          x === 0 ? -7 : -37,
          17.45,
          side * 15,
          [
            [5.1, 0],
            [4.3, 2.7],
            [0, 5.2]
          ],
          10
        );
      }
      m.box(ivory, 24, 9.45, side * 21, 48, 0.48, 8.3);
      if (detail)
        for (let x = 4; x <= 44; x += 8)
          m.lathe(
            dome,
            x,
            9.65,
            side * 21,
            [
              [3.8, 0],
              [2.91, 2],
              [0, 3.9]
            ],
            10
          );
      m.at(pose(0, 0, side * 25.25, side === 1 ? 0 : PI), () => {
        arches(11, 4, 5.97);
        m.box(ivory, 0, 9.38, 0, 96.6, 0.38, 0.89);
      });
    }
    m.at(pose(48, 0, 0, PI / 2), () => {
      panel(m, stone, 0, 6.45, 0.12, 11, 12.9);
      panel(m, wood, 0, 4.75, 0.16, 7.26, 9.5);
      m.face(wood, [-3.63, 9.5, 0.16], [3.63, 9.5, 0.16], [0, 12, 0.16]);
      m.box(ivory, 0, 13.05, 0.31, 11.5, 0.42, 1.26);
      for (const d of [-1, 1])
        for (let i = 0; i < 5; i++) panel(m, slate, d * (7.74 + 3.81 * i), 4.8, 0.032, 2.27, 5.65);
    });
  });
}

// Keep the approach between the front steps and the roundabout open.
export const lamps = [
  [-9.2, 2.8],
  [9.4, 2.8],
  [-15, 13.6],
  [14.6, 12.7]
];
const benches = [
  [-12.1, 7.55, -0.15],
  [12.2, 7.65, 0.19],
  [18.9, 4.8, 0.19],
  [-18.9, 4.6, -0.14]
];
const bikes = [
  [16.7, 2.23, 0.23, 0x137e88],
  [18.92, 1.57, -0.44, 0xc64e35],
  [-18, 7.8, 0.31, 0xca9030]
];
const beds = [
  [-12.46, 3.63, 3.1],
  [12.72, 3.63, 3.17],
  [-19.62, 12.2, 2.57],
  [20.62, 11.79, 2.58]
];
export const plazaProps = [
  ...lamps.map(([x, z]) => [x, z, 0.18]),
  ...beds,
  ...[...benches, ...bikes].flatMap(([x, z, yaw]) =>
    [-0.78, 0, 0.78].map((u) => [x + u * cos(yaw), z - u * sin(yaw), 0.37])
  ),
  [17.4, 11.7, 1.05]
];

export function plazaDetails(m) {
  m.at(pose(0, base, 0), () => {
    paving(m);
    lamps.forEach(([x, z]) => m.at(pose(x, 0, z), () => lamp(m)));
    benches.forEach(([x, z, yaw]) => m.at(pose(x, 0, z, yaw), () => bench(m)));
    bikes.forEach(([x, z, yaw, color]) => m.at(pose(x, 0, z, yaw), () => bicycle(m, color)));
    beds.forEach(([x, z, r], i) => m.at(pose(x, 0, z), () => garden(m, r, i)));
    m.at(pose(17.4, 0, 11.7, -0.95), () => monument(m));
  });
}

function paving(m) {
  const sand = 0xcfc6b9;
  const curb = [
    [-24, 16.4],
    [-15, 16.4],
    [-12.5, 13.9],
    [-9, 11.65],
    [-4, 10.36],
    [1, 10.98],
    [6, 13.25],
    [11, 17.2],
    [24, 17.2]
  ];
  for (let i = 1; i < curb.length; i++) {
    const [x, z] = curb[i - 1],
      [u, v] = curb[i];
    m.face(sand, [x, 0, 0], [u, 0, 0], [u, 0, v], [x, 0, z]);
    m.face(limestone, [x, 0.01, z], [u, 0.01, v], [u, 0.01, v - 0.31], [x, 0.01, z - 0.31]);
  }
  for (const s of [-1, 1]) {
    m.box(limestone, s * 17, -0.02, 9.17, 14, 0.06, 1.74);
    m.box(limestone, s * 20, -0.02, 3.4, 8, 0.06, 6.8);
  }
  // The fan paving is drawn as narrow inlays rather than separate cobblestones.
  const r = 1.29;
  for (let j = 0; j < 7; j++) {
    for (let i = -5; i < 5; i++) {
      const x = (2 * i + 1 + (j % 2)) * r,
        z = 0.19 + j * r;
      const at = (k, d) => [x + (r - d) * cos((k * PI) / 10), 0.009, z + (r - d) * sin((k * PI) / 10)];
      for (let k = 0; k < 10; k++) m.face(0xb2aa9f, at(k, 0), at(k + 1, 0), at(k + 1, 0.074), at(k, 0.074));
    }
  }
}

const iron = 0x214c43;
function bench(m) {
  for (let i = 0; i < 5; i++) m.box(i % 2 ? 0x255c50 : 0x30695a, 0, 0.47, (i - 2) * 0.1, 2.15, 0.078, 0.088);
  for (const s of [-1, 1]) {
    m.box(iron, s * 0.95, 0.062, 0, 0.16, 0.124, 0.53);
    m.box(iron, s * 0.95, 0.421, 0, 0.12, 0.073, 0.49);
    const at = (j) => [s * 0.95, 0.375 + 0.326 * cos((j * TAU) / 10), 0.301 * sin((j * TAU) / 10)];
    for (let j = 0; j < 10; j++) m.beam(iron, at(j), at(j + 1), 0.037, 0.037, 4);
  }
}

function lamp(m) {
  const metal = 0x52626b;
  m.lathe(
    metal,
    0,
    0,
    0,
    [
      [0.206, 0],
      [0.095, 0.58],
      [0.068, 3.54],
      [0.19, 3.84]
    ],
    7
  );
  m.lathe(
    luminous(0xffebc6),
    0,
    3.84,
    0,
    [
      [0.19, 0],
      [0.32, 0.48]
    ],
    8
  );
  m.lathe(
    metal,
    0,
    4.32,
    0,
    [
      [0.47, 0],
      [0.49, 0.059],
      [0.11, 0.151]
    ],
    10
  );
  for (let i = 0; i < 3; i++) {
    const c = cos((i * TAU) / 3),
      s = sin((i * TAU) / 3);
    m.beam(metal, [c * 0.1, 3.58, s * 0.1], [c * 0.376, 4.32, s * 0.376], 0.019, 0.019, 4);
  }
}

function bicycle(m, color) {
  const rubber = 0x252f39;
  const tube = (a, b, c = color, r = 0.033) => m.beam(c, a, b, r, r, 4);
  const mid = [-0.08, 0.35, 0],
    saddle = [-0.25, 0.89, 0],
    bars = [0.39, 0.89, 0];
  for (const s of [-1, 1]) {
    const hub = [s * 0.61, 0.35, 0];
    // A flat rim with spoke strips keeps the two wheels light at street scale.
    const at = (i, r) => [hub[0] + r * cos((i * PI) / 8), hub[1] + r * sin((i * PI) / 8), 0];
    for (let i = 0; i < 16; i++) {
      m.face(rubber, at(i, 0.35), at(i + 1, 0.35), at(i + 1, 0.301), at(i, 0.301));
      if (i % 2 === 0) m.face(0x9ea6a8, hub, at(i, 0.301), at(i + 0.13, 0.301));
    }
    tube(hub, s < 0 ? saddle : bars);
    if (s < 0) tube(hub, mid);
  }
  tube(saddle, mid);
  tube(mid, bars);
  tube(saddle, bars);
  tube(saddle, [-0.28, 0.98, 0], slate);
  tube(bars, [0.36, 1.08, 0], slate);
  tube([0.36, 1.08, -0.29], [0.36, 1.08, 0.29], rubber, 0.024);
  m.box(rubber, -0.29, 1, 0, 0.3, 0.08, 0.16);
  m.beam(rubber, [-0.08, 0.35, -0.061], [-0.08, 0.35, 0.061], 0.113, 0.113, 8);
  tube([-0.12, 0.35, 0], [-0.14, 0, 0.22], slate, 0.015);
}

export function palm(m, h, leaves) {
  m.lathe(
    0x89674c,
    0,
    0.16,
    0,
    [
      [0.36, 0],
      [0.23, 0.46],
      [0.18, h - 0.83],
      [0.32, h - 0.24]
    ],
    9
  );
  for (let j = 0; j < leaves; j++) {
    const a = j * 2.4,
      lift = j / leaves,
      len = 2.99 - lift * 1.49;
    const at = (t, k) => [
      len * t * cos(a) + k * sin(a),
      h - 0.23 + t * (lift * 2.53 - 1.03) + sin(t * PI) * 0.99,
      len * t * sin(a) - k * cos(a)
    ];
    const green = [0x387645, 0x749d43, 0x4a8436][j % 3];
    for (let n = 0; n < 5; n++) {
      const t = n / 5;
      for (const s of [-1, 1]) {
        const d = 0.28 * s * sin(PI * (t + 0.1));
        m.face(green, at(t, 0), at(t + 0.2, 0), at(t + 0.23, d * 0.69), at(t + 0.09, d));
      }
    }
  }
}

function garden(m, r, i) {
  m.lathe(
    0xcbbda7,
    0,
    0,
    0,
    [
      [r, 0],
      [r, 0.142],
      [r - 0.14, 0.161]
    ],
    18
  );
  m.lathe(
    0x7f9f4c,
    0,
    0.15,
    0,
    [
      [r - 0.16, 0],
      [r - 0.16, 0.02]
    ],
    18
  );
  for (let j = 0; j < 12; j++) {
    const a = (j * TAU) / 12,
      x = (r - 0.79) * cos(a),
      z = (r - 0.79) * sin(a),
      h = 0.32 + 0.15 * sin(9 * j + i);
    m.ball([0x486b39, 0x678a41, 0x547942][j % 3], x, 0.22 + h * 0.47, z, 0.68, h + 0.05, 0.67, 6);
    for (let k = 0; k < 6; k++) {
      const b = k * 2.4 + j,
        d = 0.18 + 0.21 * (k % 2);
      const u = x + d * cos(b),
        v = z + d * sin(b),
        y = 0.258 + h * (k % 2 ? 1.24 : 1.46);
      const flower = [0xff6681, 0xffb175, ivory][(j + i) % 3];
      m.face(flower, [u - 0.095, y, v], [u, y + 0.094, v + 0.079], [u + 0.09, y, v], [u, y + 0.064, v - 0.078]);
      m.face(flower, [u - 0.083, y, v - 0.083], [u, y + 0.122, v], [u + 0.076, y, v + 0.076]);
    }
  }
  for (let j = 0; j < 5; j++) {
    const a = (j * TAU) / 5 + i,
      x = (r - 1.48) * cos(a),
      z = (r - 1.48) * sin(a);
    for (let k = 0; k < 12; k++) {
      const b = k * 2.4,
        len = 0.78 - 0.04 * k,
        u = len * cos(b),
        v = len * sin(b);
      const l = [x + u * 0.48 + v * 0.12, 0.54, z + v * 0.48 - u * 0.12],
        d = [x + u * 0.48 - v * 0.12, 0.54, z + v * 0.48 + u * 0.12];
      m.face(0x518449, [x, 0.19, z], l, d);
      m.face(0x8dbd4d, l, d, [x + u, 0.59 + 0.052 * k, z + v]);
    }
  }
  if (i === 1 || i === 2) {
    const h = i === 1 ? 5.2 : 6.15;
    palm(m, h, 27);
    for (let j = 0; j < 16; j++) {
      const a = j * 2.4, radius = 0.53 + 0.18 * sin(j);
      const x = radius * cos(a), z = radius * sin(a), y = 0.75 + 0.31 * cos(j * 3.7);
      m.ball(0x387344, x, y, z, 0.44, 0.38, 0.39, 5);
      for (let k = 0; k < 6; k++) {
        const u = x + 0.37 * cos(k), v = z + 0.37 * sin(k);
        m.ball(k % 2 ? 0xda236f : 0xf45193, u, y + 0.18 + 0.11 * sin(k * 3), v, 0.125, 0.12, 0.15, 4);
      }
    }
  } else {
    m.lathe(
      wood,
      0,
      0.16,
      0,
      [
        [0.32, 0],
        [0.16, 4.5]
      ],
      7
    );
    const greens = [0x366335, 0x446f39, 0x57833d, 0x69963a, 0x90a844];
    for (let j = 0; j < 9; j++) {
      const a = 2.4 * j,
        d = 2 - j * 0.21,
        x = d * cos(a),
        z = d * sin(a),
        y = 3.78 + j * 0.311;
      m.beam(0x705438, [0, y - 2, 0], [x, y, z], 0.128, 0.068, 5);
      m.ball(greens[j % 3], x, y, z, 1.58, 1.13, 1.5, 6);
      // Stagger the leaf clusters over the crown, with lighter tips on top.
      for (let k = 0; k < 10; k++) {
        const b = k * 2.4 + a, lift = (k - 4) / 6;
        const reach = 1.32 * Math.sqrt(1 - lift * lift);
        const green = greens[Math.floor(k / 4) + (k + j) % 3];
        const u = x + reach * cos(b), v = z + reach * sin(b);
        m.at(pose(u, y + lift, v, b, lift, a), () => {
          m.ball(green, 0, 0, 0, 0.72, 0.54, 0.71, 4);
          for (let n = 0; n < 5; n++) {
            const c = n * 2.4, dx = cos(c), dz = sin(c), h = n * 0.14 - 0.28;
            m.face(greens[(k + n) % 5], [dx * 0.5, h, dz * 0.5],
              [dx * 0.76, h + 0.03, dz * 0.76], [dx * 0.62 - 0.15 * dz, h + 0.14, dz * 0.62 + 0.15 * dx]);
          }
        });
      }
    }
  }
}

function monument(m) {
  m.box(stone, 0, 0.103, 0, 2.04, 0.206, 2.04);
  for (const s of [-1, 1]) {
    const profile = [
      [0.2, 0.91],
      [0.71, 0.44],
      [1.22, 0.23],
      [1.65, 0.21],
      [3.9, 0.21]
    ];
    for (let i = 1; i < profile.length; i++) {
      const [y, z] = profile[i - 1],
        [h, d] = profile[i];
      m.at(pose(0, (y + h) / 2, (s * (z + d)) / 2, 0, s * atan2(d - z, h - y)), () =>
        m.box(limestone, 0, 0, 0, 1.51, hypot(h - y, d - z) + 0.043, 0.27)
      );
    }
  }
  m.at(pose(0, 3.03, 0.32, 0, PI / 2), () => {
    m.lathe(
      stone,
      0,
      0,
      0,
      [
        [0.51, 0],
        [0.51, 0.11]
      ],
      20
    );
    m.lathe(
      blue,
      0,
      0.11,
      0,
      [
        [0.456, 0],
        [0.456, 0.04]
      ],
      20
    );
  });
  m.beam(ivory, [-0.24, 2.82, 0.49], [0.099, 3.34, 0.49], 0.025);
  m.beam(ivory, [0.099, 3.34, 0.49], [0.19, 2.78, 0.49], 0.025);
  m.beam(ivory, [-0.22, 3.01, 0.49], [0.29, 3.01, 0.49], 0.025);
  for (let i = 0; i < 9; i++) {
    const a = (TAU * i) / 9;
    panel(m, 0xe8c77a, 0.394 * sin(a), 3.03 + 0.394 * cos(a), 0.484, 0.031, 0.031);
  }
}

// Stroke letters remain readable around the arch without loading a web font.
const strokes = {
  A: "044084 2262",
  B: "040060817202 62736404",
  C: "8060200103246483",
  Ç: "8060200103246483 4455",
  D: "04005081835404",
  E: "80000484 0272",
  F: "800004 0272",
  G: "80602001032464838252",
  Ğ: "81612112242464838252 204160",
  H: "0004 8084 0282",
  I: "4044",
  İ: "4144 4040",
  K: "0004 0380 3284",
  L: "000484",
  M: "0400428084",
  N: "04008480",
  O: "206081836424030120",
  Ö: "216182836424030221 2020 6060",
  P: "040060817202",
  R: "040060817202 4284",
  S: "802001220262836404",
  Ş: "802001220262836404 4455",
  T: "0080 4044",
  U: "000324648380",
  Ü: "010324648381 2020 6060",
  V: "004480",
  Y: "004280 4244",
  Z: "00800484"
};
export function sign(m, text, y, z, width, height, tint, curve = 0) {
  const pitch = width / text.length;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === " ") continue;
    const x = (i + 0.5 - text.length / 2) * pitch,
      a = curve ? x / curve : 0;
    m.at(pose(curve ? sin(a) * curve : x, y + curve * (cos(a) - 1), z, 0, 0, -a), () => {
      for (const line of strokes[text[i]].split(" ")) {
        for (let j = 2; j < line.length; j += 2) {
          const u = (line[j - 2] - 4) * pitch * 0.084,
            v = (2 - line[j - 1]) * height * 0.25;
          const dx = (line[j] - line[j - 2]) * pitch * 0.084,
            dy = (line[j - 1] - line[j + 1]) * height * 0.25;
          m.at(pose(u + dx / 2, v + dy / 2, 0, 0, 0, atan2(dy, dx)), () =>
            panel(m, tint, 0, 0, 0, hypot(dx, dy) + height * 0.113, height * 0.162)
          );
        }
      }
    });
  }
}

function shopfront(m, w) {
  const count = 12,
    span = w / count;
  for (let j = 0; j < count; j++) {
    const x = (j + 0.5) * span - w / 2;
    const color = [0x95322c, 0x2f5b55, 0x374259, 0x9b6745][j % 4];
    m.box(wood, x, 3.77, 1.87, span - 0.12, 0.18, 3.73);
    if (j % 3 !== 1) {
      m.at(pose(x, 3.47, 4.13, 0, 0.34), () => m.box(0x993538, 0, 0, 0, span - 0.13, 0.09, 1.62));
      panel(m, 0x812731, x, 3.08, 4.91, span - 0.13, 0.26);
    }
    m.box(0xdfccb0, x, 3.86, 1.87, span - 0.25, 0.13, 3.59);
    m.box(color, x, 4.45, 0.22, span - 0.36, 0.82, 0.42);
    for (const d of [-1, 1]) {
      m.box(wood, x + d * (span / 2 - 0.15), 1.86, 3.52, 0.14, 3.74, 0.14);
      if (j % 3 !== 1) {
        m.box(timber, x + d * 1.95, 0.71, 2.06, 0.92, 0.13, 0.86);
        m.box(iron, x + d * 1.95, 0.35, 2.06, 0.16, 0.7, 0.16);
      }
    }
    m.at(pose(x, 0, 0), () => {
      sign(m, ["KAFE", "KİTAP", "PASTA", "MARKET", "BÜFE", "YEMEK"][j % 6], 4.45, 0.455, 2.55, 0.36, white);
      m.box(wood, 0, 1.39, 0.146, 2.23, 2.78, 0.1);
      for (const s of [-1, 1]) {
        panel(m, s > 0 ? slate : 0x325364, s * 0.54, 1.25, 0.21, 0.97, 2.26);
        panel(m, color, s * 0.54, 0.86, 0.22, 0.97, 0.11);
        m.box(ivory, s * 0.145, 1.23, 0.28, 0.047, 0.51, 0.08);
      }
      panel(m, glass[1], 0, 2.59, 0.21, 2.05, 0.21);
      m.box(slate, 0, 0.014, 0.61, 2.26, 0.033, 0.88);
    });
  }
}

function yakut(m, detail) {
  m.at(pose(168.9, base, 296.7, -1.384), () => {
    m.box(0xd8bfa1, 0, -0.033, -44, 18.96, 0.073, 103);
    for (const side of [-1, 1]) {
      const x = side * 3.77;
      if (detail) for (const z of [-18, -54]) m.at(pose(side * 2.38, -0.12, z, side), () => palm(m, 4.67, 11));
      m.box(0x479ead, x, 0.034, -48, 1.26, 0.068, 82);
      for (const d of [-1, 1]) m.box(limestone, x + d * 0.65, 0.109, -48, 0.135, 0.22, 82);
      for (let i = 0; i < 4; i++) {
        m.box(0x81ac54, side * 2.44, 0.025, -19 - i * 18, 1.1, 0.043, 13.8);
        if (detail) m.ball(0x4d8548, side * 2.38, 0.27, -18 - i * 18, 0.59, 0.52, 0.61, 6);
      }
      for (let i = 0; i < 6; i++) {
        const z = -14 - i * 13;
        m.lathe(
          iron,
          side * 4.61,
          0,
          z,
          [
            [0.094, 0],
            [0.056, 2.45]
          ],
          5
        );
        m.ball(0xfff5d9, side * 4.61, 2.55, z, 0.23, 0.23, 0.23, 6);
      }
      if (detail) for (let i = 0; i < 4; i++) m.box(timber, side * 3.71, 0.18, -11 - i * 19, 2.12, 0.14, 2.64);
    }
    m.box(stone, 0, 1.34, 0, 3.74, 2.68, 0.5);
    m.box(limestone, 0, 2.74, 0, 3.8, 0.18, 0.76);
    m.box(0x945e49, 0, 0.24, 0.87, 3.74, 0.48, 1.31);
    m.box(0x4e9fba, 0, 0.496, 0.87, 3.55, 0.06, 1.14);
    for (const s of [-1, 1]) {
      for (const x of [1.95, 5.75]) {
        m.box(limestone, s * x, 2.27, 0, 0.89, 4.54, 0.91);
        for (const y of [0.16, 2.71, 4.42]) m.box(ivory, s * x, y, 0, 1.08, 0.2, 1.08);
        if (detail) {
          for (let i = 1; i <= 5; i++) panel(m, 0xb9aa8c, s * x, 0.27 + i * 0.43, 0.463, 0.89, 0.027);
          m.at(pose(s * x, 3.51, 0.45, 0, PI / 2), () =>
            m.lathe(
              stone,
              0,
              0,
              0,
              [
                [0.29, 0],
                [0.29, 0.072]
              ],
              10
            )
          );
        }
      }
      for (const d of [-1, 1]) {
        const a = s * 3.85,
          b = a + d * 1.47;
        for (const z of [-0.45, 0.45]) m.face(limestone, [a, 4.05, z], [b, 2.77, z], [b, 4.43, z], [a, 4.43, z]);
        m.face(stone, [a, 4.05, -0.45], [a, 4.05, 0.45], [b, 2.77, 0.45], [b, 2.77, -0.45]);
      }
      m.box(ivory, s * 3.85, 4.56, 0, 5.13, 0.24, 1.17);
      m.ball(ivory, s * 1.78, 0.72, 1.53, 0.233, 0.233, 0.233, 7);
    }
    if (detail) {
      for (const r of [3.8, 4.04, 4.28]) {
        const at = (a) => [r * sin(a), 1.94 + r * cos(a), 0];
        for (let i = -8; i < 8; i++) m.beam(ivory, at(i * 0.105), at((i + 1) * 0.105), 0.035, 0.035, 4);
      }
      for (let j = 0; j < 7; j++)
        for (let i = -8; i < 8; i++)
          m.at(pose(i + 0.5, 0.012, j + 0.5, 0, -PI / 2), () =>
            panel(m, (j + i) % 2 ? 0xb2786b : 0xe9dfce, 0, 0, 0, 0.965, 0.965)
          );
      sign(m, "YAKUT ÇARŞI", 6.08, 0.139, 6.28, 0.59, 0x88253a, 4.07);
    }
  });
}

function rectorTower(m, h, detail) {
  m.at(pose(-79.7, base + h, 688.55, 0.014), () => {
    m.box(limestone, 0, 8.4, 0, 22.2, 17.8, 12.1);
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        panel(m, slate, 0, 1.68 + j * 3.19, s * 6.09, 20.2, 1.36);
        if (detail)
          for (let i = -7; i <= 7; i++) panel(m, 0xa3b1b4, i * 1.35, 1.68 + j * 3.19, s * 6.12, 0.061, 1.36);
        m.box(ivory, s * 11.1, 1.07 + j * 3.19, 0, 1.23, 0.47, 10.31);
      }
    }
    m.at(pose(-11.1, 0, 0, -PI / 2), () => {
      for (let j = 0; j < 5; j++) panel(m, slate, 0, 1.77 + j * 3.19, 0.022, 10.56, 1.08);
      panel(m, red, 0, 7.36, 0.673, 5.62, 8.42);
      crescent(m, -0.48, 7.92, 0.721, 1.48);
    });
    m.box(ivory, 0, 17.28, 0, 22.6, 0.42, 12.68);
  });
}

function landmark(m, kind, w, h) {
  const names = {
    library: "KÜTÜPHANE",
    dining: "MERKEZİ YEMEKHANE",
    rectorate: "REKTÖRLÜK",
    hospital: "AKDENİZ ÜNİVERSİTESİ HASTANESİ"
  };
  const name = names[kind];
  if (!name) return;
  if (kind === "rectorate")
    for (const side of [-1, 1]) m.at(pose(side * 7, -0.16, 5.2, side), () => palm(m, 7.65, 13));
  if (kind === "hospital") {
    const width = Math.min(w * 0.81, 27);
    m.box(ivory, 0, h + 0.61, 0.15, width + 1, 1.28, 0.44);
    sign(m, name, h + 0.61, 0.391, width, 0.73, red);
    return;
  }
  if (kind === "dining") {
    m.box(white, 0, h, 0.22, w, 0.97, 0.56);
    sign(m, name, h, 0.52, Math.min(12, w * 0.8), 0.57, slate);
    for (const s of [-1, 1]) {
      m.box(brick, s * (w / 2 - 0.71), h / 2, 0.29, 1.08, h, 0.77);
      for (let i = 0; i < 9; i++)
        m.box(0xc4825a, s * (w / 2 - 1.38 - i * 0.3), 0.131 * (i + 1), 0.78, 0.321, 0.262 * (i + 1), 1.37);
    }
    return;
  }
  const library = kind === "library";
  const width = Math.min(w - 0.4, library ? 13 : 10);
  m.box(library ? ivory : wood, 0, 3.77, 2.08, width, 1.01, 0.56);
  sign(m, name, 3.77, 2.39, width * 0.62, 0.64, library ? blue : white);
  if (library) {
    m.box(white, 6.72, (h + 4.28) / 2, 0.31, 0.18, h - 4.28, 0.48);
    m.box(ivory, 0, 4.18, 1.1, 13.54, 0.21, 2.47);
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * 2.69;
      panel(m, glass[j], x, (h + 4.28) / 2, 0.21, 2.58, h - 4.28);
      m.box(white, x - 1.31, (h + 4.28) / 2, 0.31, 0.18, h - 4.28, 0.48);
    }
  }
}
