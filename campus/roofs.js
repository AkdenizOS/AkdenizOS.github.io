import { pose } from "./world.js";
import { triangles, inside } from "./campus-geometry.js";

const { hypot, sin, cos, PI, max } = Math;

// Tones, courtyards and rooftop features were read from aerial views, building by building.
// Sources and estimated dimensions are listed in docs/campus-references.md.
const white = 0xd9d8d3,
  cream = 0xcdc4b3,
  sand = 0xaaa294,
  gravel = 0x8d8d8c,
  dark = 0x656463,
  brown = 0x75564c,
  maroon = 0x91534c,
  terracotta = 0xb9593f,
  metal = 0xb5c0c6,
  olive = 0x868e80,
  glazing = 0x4f8790,
  collector = 0x2c3a4c;

const toneOf = new Map();
for (const [tone, ...ids] of [
  [white, 403185364, 431240549, 1148058463, 350787167, 350787172, 350787175, 1458168227, 543980160, 1215087890,
    1148058458, 1148056559, 1148056560, 1148056561, 1148056562, 432403636, -9223144, 1148058460, 1148056553, 1148056555,
    431526062, 757696944, 757696945, 748815730, -6419296, 872720633, 493716574, 493712865, 431525961, 748818214],
  [cream, 276138735, 686158288, 431525975, 431526063, 432403610, 432403666, 543976474, 543976934, 543977437, 431526018,
    -7773969, 543980841, 350787207, -8838961, 260829535, 431526065, 1427324103, 975649274],
  [sand, 1159176165, 405970561, 748806764, 228251143, 431236610, 431236613, 431236616, 431236619, -9977179, 719567578,
    997760010, 997760011, 894730509, 894730510, 894730511, 894730512, 432403660, 431245422, 432403653, 321804044],
  [gravel, 686158652, 431525968, 431525969, 431525992, 493712813],
  [dark, 869138702, -6465162, 748815728, 431525964],
  [brown, 431245385, 544101850, 432403611, 432403606, 432403602, 432403603, 432403655, 543979463],
  [maroon, 431526061, 431526064, 432403668, 748810827, 748810828, 748810829, 748810830, 432403600],
  [terracotta, 1148056554],
  [metal, 432403605, 432403601, 432403604, 402958403, 432403612, 432403613, 543980471],
  [olive, 431240548, 872720632, 432403652]
])
  for (const id of ids) toneOf.set(id, tone);

// Inner rings. The first three buildings follow OSM, the last is measured from the aerial view.
const courts = new Map([
  [-6419296, [
    [-574.1, -548.4, -572.6, -540.3, -578.6, -539.1, -573.5, -512.9, -552.7, -517, -557.8, -543.2, -563.9, -542, -565.4, -550.1],
    [-592.7, -595.4, -586, -560.7, -579.9, -561.9, -579.2, -558.3, -564.4, -561.3, -565.1, -564.8, -559.1, -566, -565.9, -600.7]
  ]],
  [-6465162, [[-142.6, 512.2, -155.7, 512.1, -155.7, 500.6, -142.6, 500.7]]],
  [-8838961, [[196.2, -176.3, 196.9, -173.7, 206.7, -166.5, 209, -170.2, 213, -171.5, 217.5, -168.1, 226, -179.6, 222.9,
    -181.9, 222, -186.6, 216.4, -191, 215, -189.2, 212.1, -191.4, 209.5, -188, 203.2, -192.9, 195.7, -182.5, 196.2, -180,
    197.1, -180, 198.3, -183.6, 203.8, -184, 207.4, -180, 204.3, -174.1, 199.2, -173.8, 197.4, -176.4]]],
  [748815730, [[-348.6, -601.7, -348.6, -568.9, -365.4, -568.9, -365.4, -601.7]]]
]);
export const courtyards = (b) => courts.get(b.id) || [];

// Each builder draws on the roof deck at y = 0, in campus coordinates.
const patch = (color, ...p) => (m) => surface(m, p, 0.12, color);
const at = (x, z, yaw, build) => (m) => m.at(pose(x, 0, z, yaw), () => build(m));
const block = (color, x, z, w, d, h, yaw = 0) => at(x, z, yaw, (m) => m.box(color, 0, h / 2, 0, w, h, d));
const cone = (color, x, z, r, h, sides, y = 0, yaw = 0) =>
  at(x, z, yaw, (m) => m.lathe(color, 0, y, 0, [[r, 0], [0, h]], sides));
// A half-ellipse extruded along local X.
function vault(color, x, z, length, width, rise, yaw = 0, y = 0) {
  return at(x, z, yaw, (m) => {
    const n = 6, l = length / 2;
    const pt = (i, side) => [side * l, y + rise * sin((i * PI) / n), -cos((i * PI) / n) * width / 2];
    for (let i = 0; i < n; i++) m.face(color, pt(i, -1), pt(i, 1), pt(i + 1, 1), pt(i + 1, -1));
    for (const side of [-1, 1]) m.face(color, ...Array.from({ length: n + 1 }, (_, i) => pt(i, side)));
  });
}
const collectors = (x, z, yaw) =>
  at(x, z, yaw, (m) => {
    for (const u of [-6, -2, 2, 6])
      m.face(collector, [u - 1, 0.25, -5], [u + 1, 1.35, -5], [u + 1, 1.35, 5], [u - 1, 0.25, 5]);
  });

// Ridge along local X, hipped at both ends.
export function pitchedRoof(m, width, depth, rise, color) {
  const w = width / 2,
    d = depth / 2,
    s = max(0, w - d * 0.72);
  const a = [-w, 0, d],
    b = [w, 0, d],
    c = [w, 0, -d],
    e = [-w, 0, -d];
  const l = [-s, rise, 0],
    r = [s, rise, 0];
  m.face(color, a, b, r, l);
  m.face(color, c, e, l, r);
  m.face(color, b, c, r);
  m.face(color, e, a, l);
}

const communicationWing = (x) => [
  block(white, x, -467, 11, 13, 0.9),
  (m) => {
    for (let i = 0; i < 4; i++) m.at(pose(x, 0, -471.5 + 3 * i), () => m.box(dark, 0, 0.96, 0, 8.4, 0.12, 1.7));
  },
  block(glazing, x, -435.4, 8, 3, 0.5),
  block(white, x + 5, -427, 1.8, 3, 0.4),
  block(white, x - 5, -427, 1.8, 3, 0.4)
];
const dormitory = (x, z, panels) => [
  block(cream, x - 4.5, z + 7, 6, 14, 2.4),
  ...(panels ? [patch(metal, x - 23.2, z + 22, x - 1.4, z + 22, x - 1.8, z + 60, x - 23.8, z + 60)] : [])
];
const features = new Map([
  // Mapped corner towers have pyramid roofs. Long rooflights cover the corridors of each wing.
  [975649274, [
    patch(brown, 13, -48.8, 59, -48.8, 59, -46, 63.4, -46, 63.4, -26.6, 59, -26.6, 59, -23.8, 39, -23.8, 39, -0.8, 36.1,
      -0.8, 36.1, 4.1, 24.6, 4.1, 24.6, -32.3, -12.4, -32.3, -12.4, -48.8),
    ...[[0.4, -96.6], [-26.7, 7.4], [26, 4.5], [-65.4, -35.5], [63.9, -36.3]].map(([x, z]) =>
      cone(0xbdbcb8, x, z, 6, 1.5, 4, 0.6)),
    vault(white, 42.4, -36, 23.7, 5.5, 1.5, 0, 0.12),
    vault(white, 29, -15, 23.3, 5.5, 1.5, PI / 2, 0.12),
    vault(gravel, 0, -70, 31, 3, 0.9, PI / 2),
    vault(gravel, -29, -15, 23.3, 3, 0.9, PI / 2),
    vault(gravel, -42, -36, 23.7, 3.6, 0.9)
  ]],
  [686158652, [250, 274].map((x) => block(0x64806f, x, 483, 1.1, 27, 0.3))],
  [869138702, [vault(white, 112.5, 477, 26, 7.5, 1.9, PI / 2), block(dark, 95, 510, 24, 24, 2.2)]],
  [544101850, [patch(maroon, -94.4, 789.7, -39, 788.8, -39, 806.8, -94, 806.4), vault(white, -66, 821, 17, 5.3, 1.6, PI / 2)]],
  [228251143, [
    vault(cream, -255, 588, 18, 6, 1.6),
    patch(white, -274.2, 564.8, -290.4, 564.8, -290.4, 582.1, -305.6, 582.2, -305.6, 605.6, -286.9, 606, -287, 596.4, -274.2, 596.4)
  ]],
  [431525975, [vault(glazing, 233, 677.7, 56, 5, 1.8)]],
  [543980841, [vault(white, -211, 989, 26, 7, 1.7, PI / 2)]],
  [431526062, [
    patch(gravel, 101, 711.6, 124.5, 711.6, 124.5, 736.6, 101, 736.8),
    ...[76, 82, 88, 94].flatMap((x) => [717, 725].map((z) => block(gravel, x, z, 2.2, 2.2, 0.4)))
  ]],
  [543976474, [
    block(glazing, 217.8, 1007, 42, 15, 0.9),
    vault(cream, 251.9, 912, 44, 13, 3, PI / 2),
    vault(cream, 251.9, 993, 60, 13, 3, PI / 2)
  ]],
  // The triangular rooflights are inner rings in OSM.
  [-9223144, [[376.6, 865.7, 366.4, 857.4, 367.5, 876.1], [360.4, 857.4, 362.1, 877.6, 351.3, 868.2]].map((p) =>
    (m) => peak(m, p, 0.2, 1.6, glazing))],
  [543980471, [
    vault(metal, -33.8, 1175, 26.4, 18.6, 3, PI / 2),
    vault(metal, -20.5, 1200.8, 23.6, 17.6, 3, PI / 2),
    vault(metal, -20.7, 1231.4, 35.5, 24.6, 3.4, PI / 2)
  ]],
  [543979463, [cone(white, -71, 1149.9, 4, 1.6, 10)]],
  [748815730, [block(glazing, -387, -580, 11.5, 29, 0.8)]],
  [-9977179, [-383.5, -423].map((x) => (m, p) => {
    // Two blocks share this id, each with its own rooflight.
    if (inside(p, x, -433.5)) block(collector, x, -433.5, 9, 3.3, 0.35)(m);
  })],
  [1148058460, [block(glazing, -684, -447, 11, 11, 0.9, 0.56)]],
  [719567578, [-1, 0, 1].flatMap((i) => [-2.6, 2.6].map((d) =>
    block(gravel, -757 + 3.5 * i - 0.868 * d, -610 + 6.1 * i + 0.497 * d, 2, 2, 0.5, -1.05)))],
  [431236619, [
    block(white, -350, 326, 26, 15, 0.6, 0.19),
    block(white, -346, 345.5, 26, 15, 0.6, 0.19),
    block(white, -403, 350.7, 26, 19, 0.6, 0.19)
  ]],
  [1148056553, [cone(white, -264, 328, 7, 2.6, 4, 0, PI / 4)]],
  [431525968, communicationWing(-151.4)],
  [431525969, communicationWing(-191.6)],
  [431240548, [patch(white, -119.6, -133.9, -94.7, -133.9, -94.6, -119.7, -119.6, -119.3)]],
  [405970561, [patch(brown, 48.8, 66.2, 82.3, 66.2, 82.1, 75.6, 48.8, 75.6), block(gravel, 65, 108.5, 3.2, 63, 0.9)]],
  [350787207, [patch(terracotta, 206, 84, 204.4, 78.4, 197.6, 84.9, 194.1, 83.2, 187.5, 90.4, 188.2, 104.2, 197.5, 111.8, 205.3, 117.8, 206, 112)]],
  [872720633, [block(glazing, 211.8, 40.5, 9, 9, 0.8, PI / 4)]],
  [-8838961, [
    patch(brown, 219, -226, 208, -209.2, 204.6, -199, 201, -195.6, 194, -184, 194, -174.5, 199.3, -159.2, 188.2, -168.4, 185.4,
      -183.2, 194.5, -198.1, 171.4, -214.6, 183.5, -232, 194, -221.5, 206, -234),
    cone(0xc59a92, 201.8, -178.6, 5.4, 2.4, 8, 0.6),
    cone(0xc59a92, 231, -183, 5.6, 2.4, 8, 0.6),
    cone(0xc59a92, 183.5, -176, 5.6, 2.4, 8, 0.6)
  ]],
  [431526065, [
    patch(white, 165, 269.5, 167.9, 286.2, 254, 270, 250.7, 253.3),
    patch(white, 171.6, 306.9, 175, 324.6, 262, 308.1, 258.6, 290.4)
  ]],
  [260829535, [at(368.4, 370, 0, (m) => {
    m.lathe(metal, 0, 0, 0, [[3.4, 0], [3.4, 2.7]], 12);
    m.lathe(white, 0, 2.7, 0, [[4.2, 0], [4.2, 0.4]], 12);
  })]],
  [748810827, dormitory(-814.6, 680.8)],
  [748810828, dormitory(-872, 681.3)],
  [748810829, dormitory(-872.6, 776.5, true)],
  [748810830, dormitory(-815.7, 776.7, true)],
  [432403606, [cone(metal, -600, 828.7, 13, 3, 4, 0.55, PI / 4)]],
  [432403605, [cone(metal, -660.7, 825.7, 13, 3, 4, 0.55, PI / 4)]],
  [1427324103, [
    collectors(-501, 1021.5, -0.18),
    collectors(-502.5, 1044.5, -0.18),
    block(maroon, -502, 1034, 17, 4.6, 2.8, -0.18)
  ]]
]);

// Mapped quadrilaterals roofed by a single shape, without a parapet.
const pitched = new Map([
  ...[[431240534, white], [431240535, 0x9fb4c6], [431240539, white], [431240543, white], [1148056557, metal]].map(
    ([id, color]) => [id, (m, p) => {
      const i = hypot(p[2] - p[0], p[3] - p[1]) > hypot(p[4] - p[2], p[5] - p[3]) ? 0 : 2;
      const corner = (k) => [p[(i + 2 * k) % 8], p[(i + 2 * k + 1) % 8]];
      const [a, b, c, d] = [0, 1, 2, 3].map(corner);
      const rise = hypot(c[0] - b[0], c[1] - b[1]) * 0.12;
      const arch = (from, to) => Array.from({ length: 9 }, (_, k) => {
        const t = (1 - cos((k * PI) / 8)) / 2;
        return [from[0] + (to[0] - from[0]) * t, rise * sin((k * PI) / 8), from[1] + (to[1] - from[1]) * t];
      });
      const near = arch(a, d), far = arch(b, c);
      for (let k = 0; k < 8; k++) m.face(color, near[k], far[k], far[k + 1], near[k + 1]);
      m.face(color, ...near);
      m.face(color, ...far);
    }]),
  ...[432403639, 432403657, 432403646, 432403643, 432403631].map((id) => [id, (m, p) => peak(m, p, 0, 2, terracotta)]),
  [432403663, (m) => m.at(pose(-747.6, 0.1, 696.7), () => pitchedRoof(m, 44, 23, 3, sand))]
]);

function peak(m, p, y, rise, color) {
  const n = p.length / 2;
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) (x += p[i] / n), (z += p[i + 1] / n);
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    m.face(color, [p[i], y, p[i + 1]], [p[j], y, p[j + 1]], [x, y + rise, z]);
  }
}
function surface(m, p, y, color) {
  const ids = triangles(p),
    pt = (i) => [p[2 * i], y, p[2 * i + 1]];
  for (let i = 0; i < ids.length; i += 3) m.face(color, pt(ids[i]), pt(ids[i + 1]), pt(ids[i + 2]));
}

export function signedArea(p) {
  let area = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) area += p[j] * p[i + 1] - p[i] * p[j + 1];
  return area;
}
function oriented(p, sign) {
  if (signedArea(p) * sign > 0) return p;
  const out = [];
  for (let i = p.length - 2; i >= 0; i -= 2) out.push(p[i], p[i + 1]);
  return out;
}
// Ear clipping needs one ring, so a hairline slit joins each courtyard to the outline.
function slit(outer, hole) {
  let best = Infinity, a, b;
  for (let i = 0; i < outer.length; i += 2)
    for (let j = 0; j < hole.length; j += 2) {
      const d = hypot(outer[i] - hole[j], outer[i + 1] - hole[j + 1]);
      if (d < best) (best = d), (a = i), (b = j);
    }
  const dx = ((hole[b + 1] - outer[a + 1]) / best) * 0.02,
    dz = ((outer[a] - hole[b]) / best) * 0.02;
  return [
    ...outer.slice(0, a + 2), ...hole.slice(b), ...hole.slice(0, b),
    hole[b] + dx, hole[b + 1] + dz, outer[a] + dx, outer[a + 1] + dz, ...outer.slice(a + 2)
  ];
}

// Low enough to step over, so a walkable roof can also be left on foot.
const parapet = 0.4;
// The deck sits below the wall tops, so parapets leave surveyed and assumed building heights unchanged.
// Both levels of detail share this roof to keep the silhouette still when they swap.
export function roofDeck(m, b, height, fallback) {
  const cover = pitched.get(b.id);
  if (cover) return m.at(pose(0, height), () => cover(m, b.p));
  const deck = height - parapet;
  const color = toneOf.get(b.id) || fallback;
  const rings = [oriented(b.p, 1), ...courtyards(b).map((p) => oriented(p, -1))];
  surface(m, rings.slice(1).reduce(slit, rings[0]), deck, color);
  for (const p of rings) {
    const n = p.length;
    const inner = [];
    for (let i = 0; i < n; i += 2) {
      const h = (i + n - 2) % n, j = (i + 2) % n;
      const a = hypot(p[i] - p[h], p[i + 1] - p[h + 1]) || 1,
        c = hypot(p[j] - p[i], p[j + 1] - p[i + 1]) || 1;
      const ux = (p[h + 1] - p[i + 1]) / a, uz = (p[i] - p[h]) / a;
      const vx = (p[i + 1] - p[j + 1]) / c, vz = (p[j] - p[i]) / c;
      const k = 0.45 / max(0.4, 1 + ux * vx + uz * vz);
      inner.push([p[i] + (ux + vx) * k, deck, p[i + 1] + (uz + vz) * k]);
    }
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n;
      m.face(0xe9e4d9, [p[i], height, p[i + 1]], [p[j], height, p[j + 1]], inner[j / 2], inner[i / 2]);
    }
  }
  m.at(pose(0, deck), () => features.get(b.id)?.forEach((build) => build(m, b.p)));
}
