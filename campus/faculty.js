import { clamp, pose, luminous } from "./world.js";

// All dimensions in scene metres. The same stair profile drives geometry and movement.
const base = 1.02,
  bottom = -7.45,
  count = 22,
  rise = 0.19,
  tread = 0.4;
const top = bottom - count * tread,
  landing = base + count * rise;
const inner = 17.6,
  outer = 24.1,
  front = -8,
  back = -31.8;
const parapet = 0.34,
  clearance = 0.31,
  canopy = -22.4;
const halfWidth = (t) => 8.45 - 1.93 * t;
const flight = (z) => clamp((bottom - z) / (bottom - top), 0, 1);
export const walls = [
  [-outer, -inner, back, front + 0.8],
  [inner, outer, back, front + 0.8],
  [-inner, inner, back, canopy]
];

export function courtHeight(x, z) {
  if (z > 0 || z < back || Math.abs(x) > outer) return 0;
  if (z <= top && Math.abs(x) <= inner) return landing;
  if (z < bottom && Math.abs(x) < halfWidth(flight(z))) return base + rise * Math.ceil(count * flight(z));
  return x >= -inner && (x <= 10 || z < -5) ? base : 0;
}

export function constrainCourt(px, pz, x, z) {
  if (x < 0 && z >= top && z < 0) {
    // The slab and both seats share one solid footprint. Leave the cross aisles free.
    for (const table of tables) {
      const w = tableLength / 2 + clearance,
        d = seatOffset + seatDepth / 2 + clearance;
      if (Math.abs(x - table.x) >= w || Math.abs(z - table.z) >= d) continue;
      if (Math.abs(px - table.x) >= w) x = table.x + Math.sign(px - table.x) * w;
      else z = table.z + Math.sign(pz - table.z) * d;
    }
  }
  if (z > bottom + 1 || z < back - 1 || Math.abs(x) > outer + 1) return [x, z];
  for (const [left, right, rear, face] of walls) {
    if (x <= left - clearance || x >= right + clearance || z <= rear - clearance || z >= face + clearance)
      continue;
    if (pz >= face + clearance) z = face + clearance;
    else if (pz <= rear - clearance) z = rear - clearance;
    else x = px < left ? left - clearance : right + clearance;
  }
  // Only the stair opening connects the two levels. Both sides of the terrace are walkable.
  if (Math.abs(x) < inner && z > top - clearance && z < bottom + clearance) {
    const width = halfWidth(flight(z));
    if (pz <= top && Math.abs(x) > halfWidth(1) - clearance) {
      z = top - clearance;
    } else if (Math.abs(px) < halfWidth(flight(pz)) && pz < bottom + clearance) {
      x = clamp(x, -width + clearance, width - clearance);
    } else if (pz >= bottom + clearance) {
      if (Math.abs(x) <= width - clearance) return [x, z];
      if (Math.abs(x) < width + parapet + clearance) z = bottom + clearance;
    } else {
      z = Math.max(z, top + 0.78);
      x = Math.sign(px) * Math.max(Math.abs(x), halfWidth(flight(z)) + parapet + clearance);
    }
  }
  return [x, z];
}

// Intersect the camera boom with the building footprint, including the projecting glass.
export function facadeDistance(x, z, dx, dz) {
  let limit = Infinity;
  for (const [left, right, rear, face] of walls) {
    const a = (left - x) / (dx || 1e-8),
      b = (right - x) / (dx || 1e-8);
    const c = (rear - z) / (dz || 1e-8),
      d = (face - z) / (dz || 1e-8);
    const enter = Math.max(Math.min(a, b), Math.min(c, d));
    if (enter > 0 && enter < Math.min(Math.max(a, b), Math.max(c, d))) limit = Math.min(limit, enter);
  }
  return limit;
}

const slope = (halfWidth(0) - halfWidth(1)) / (bottom - top);
// Top of the stairs, their sloping parapets and the terrace. The camera has to stay above it.
export function stairTop(x, z) {
  if (z > bottom + 0.4 || z < canopy || Math.abs(x) > inner) return 0;
  // A rail guards the terrace edge on both sides of the stairs.
  if (Math.abs(x) > halfWidth(1) && Math.abs(z - top) < 0.4) return landing + 0.85;
  if (z <= top) return landing;
  const t = flight(z),
    side = Math.abs(x) - halfWidth(t);
  if (side > parapet + 0.25) return 0;
  if (Math.abs(z - bottom) < 0.4 && side > -0.25) return base + 1.85;
  return base + count * rise * t + (side > -0.25 ? 1.1 : 0);
}
// Raise the boom just enough to pass over everything between the player and the camera.
export function stairTilt(x, z, dx, dz, y, reach, tilt) {
  if (Math.abs(x) > inner + reach || z > bottom + reach + 1 || z < canopy) return tilt;
  for (let s = 0.3; s < reach * Math.cos(tilt) + 0.2; s += 0.1) {
    const height = stairTop(x + dx * s, z + dz * s);
    if (height) tilt = Math.max(tilt, Math.atan2(height + 0.7 - y, Math.max(0.1, s - 0.2)));
  }
  const distance = (top - z) / dz;
  if (distance > 0 && distance < reach && Math.abs(x + dx * distance) < inner)
    return Math.atan2(landing + 1.6 - y, Math.max(0.1, distance - 0.56));
  return -PI / 2;
}

const ivory = 0xe3dfd8,
  wall = 0xc8c7ce,
  stone = 0xcec7b9,
  iron = 0x596273,
  trim = 0x9e6257,
  white = 0xf9f6ef;
const { PI, sin, cos } = Math;

// Stroke paths for the two freestanding roof inscriptions and the canteen lettering.
const glyphs = {
  A: "0010 004a80 2363",
  D: "000a6a88826000",
  E: "8a0a0080 0565",
  F: "8a0a00 0565",
  H: "000a 808a 0585",
  İ: "000a 0d0d",
  K: "000a 8a05 2580",
  L: "0a0080",
  M: "000a458a80",
  N: "000a808a",
  S: "896a2a080725658382602001",
  T: "0a8a 4a40",
  U: "0a022060828a",
  Ü: "0a022060828a 2d2d 6d6d"
};
function letters(m, text, x, y, z, width, h, color) {
  const length = (c) => (c === "İ" ? 4 : c === " " ? 7 : 12);
  const unit = width / Array.from(text).reduce((n, c) => n + length(c), 0);
  x -= width / 2;
  for (const c of text) {
    if (c !== " ")
      for (const stroke of glyphs[c].split(" ")) {
        let u, v;
        for (let i = 0; i < stroke.length; i += 2) {
          const a = x + (parseInt(stroke[i], 16) + 1.5) * unit,
            b = y + (parseInt(stroke[i + 1], 16) * h) / 10;
          if (i) {
            const angle = Math.atan2(b - v, a - u),
              size = h * 0.152;
            m.at(pose((a + u) / 2, (b + v) / 2, z, 0, 0, angle), () =>
              m.box(color, 0, 0, 0, Math.hypot(a - u, b - v) + size * 0.92, size, h * 0.14)
            );
          }
          u = a;
          v = b;
        }
      }
    x += length(c) * unit;
  }
}

function roofSign(m) {
  const z = -15.32;
  for (const x of [-6.42, -3, 0, 3, 6.42]) {
    const h = Math.abs(x) > 4 ? 15.83 : 17.04;
    const support = z - 0.2 - x * x * 0.057;
    m.box(iron, x, (h + 13.8) / 2, support, 0.045, h - 13.8, 0.06);
    m.box(iron, x, 14.96, (support + z) / 2, 0.055, 0.064, z - support);
    m.beam(iron, [x, 13.89, support - 0.88], [x, 15.12, support], 0.033, 0.033, 5);
  }
  m.box(iron, 0, 14.96, z - 0.13, 14.85, 0.048, 0.05);
  m.box(iron, 0, 16.41, z - 0.13, 6.36, 0.044, 0.05);
  letters(m, "MUSTAFA SAK", 0, 16.46, z, 6.7, 0.7, luminous(0x841b30));
  letters(m, "MÜHENDİSLİK FAKÜLTESİ", 0, 15.02, z, 15.85, 0.92, luminous(0x841b30));
}

const tableLength = 2.64,
  seatOffset = 0.93,
  seatDepth = 0.48;
export const tables = [-13.38, -9.8, -6.22, -2.64].flatMap((z) => [-15.72, -10.53].map((x) => ({ x, z })));
const benches = [-10.12, -13.74].flatMap((z) => [
  { x: inner - 0.9, z, yaw: -PI / 2 },
  { x: halfWidth(flight(z)) + 1.16, z, yaw: PI / 2 + Math.atan(slope) }
]);
function alongBench({ x, z, yaw }, offset) {
  return [x + cos(yaw) * offset, z - sin(yaw) * offset];
}

export const seats = [
  ...tables.flatMap((table) =>
    [-1, 1].flatMap((side) =>
      [-0.61, 0.61].map((offset) => ({
        x: table.x + offset,
        z: table.z + side * seatOffset,
        yaw: side < 0 ? 0 : PI,
        table
      }))
    )
  ),
  ...benches.flatMap((bench) =>
    [-0.58, 0.58].map((offset) => {
      const [x, z] = alongBench(bench, offset);
      return { x, z, yaw: bench.yaw };
    })
  )
];

// Table seats are entered from behind. Park benches have a backrest and open to the front.
export function standingPoint(seat) {
  const distance = seat.table ? -0.73 : 0.98;
  return [seat.x + sin(seat.yaw) * distance, seat.z + cos(seat.yaw) * distance];
}

export const courtyardProps = [
  ...[-1, 1].flatMap((d) => [
    [d * 7.8, -6.72, 0.43, 2.45],
    [d * (inner - 0.38), -7.45, 0.28, 2],
    [d * 7.52, top - 0.62, 0.43, landing + 2],
    ...[8.8, 10, 11.2, 12.4, 13.6, 14.8, 16, 17].map((x) => [x * d, top - 0.63, 0.54, landing + 1.1])
  ]),
  ...benches.flatMap((bench) =>
    [-1.08, -0.54, 0, 0.54, 1.08].map((offset) => [...alongBench(bench, offset), 0.39, 2.21])
  )
];

function picnicTable(m, { x, z }) {
  m.at(pose(x, base, z), () => {
    const honey = 0xd9a25a,
      oak = 0xb77637,
      edge = 0xe9b76b;
    // All planks run along the long axis. The small gaps read clearly from above.
    const boards = (y, center, width, n) => {
      const step = width / n;
      for (let i = 0; i < n; i++) {
        const z = center + (i + 0.5 - n / 2) * step;
        m.box([honey, 0xe0a757, 0xd0984e, 0xdca65e][i % 4], 0, y, z, tableLength, 0.083, step - 0.009);
        m.box(edge, 0, y + 0.036, z + step / 2 - 0.006, tableLength, 0.011, 0.008);
      }
    };
    boards(0.96, 0, 1.04, 8);
    for (const side of [-1, 1]) boards(0.495, side * seatOffset, seatDepth, 3);
    for (const side of [-1, 1]) {
      const end = side * 1.01;
      m.box(oak, end, 0.841, 0, 0.117, 0.162, 1.045);
      m.box(0xbe8041, end, 0.378, 0, 0.126, 0.155, 2.29);
      for (const d of [-1, 1]) {
        m.at(pose(end, 0.433, d * 0.57, 0, -d * 0.55), () => m.box(0xc48b47, 0, 0, 0, 0.13, 1.035, 0.145));
        m.at(pose(end + side * 0.064, 0.382, d * 0.6, 0, 0, (-side * PI) / 2), () =>
          m.lathe(
            0x664731,
            0,
            0,
            0,
            [
              [0.026, 0],
              [0.026, 0.012]
            ],
            6
          )
        );
      }
      m.at(pose(side * 0.47, 0.653, 0, 0, 0, side * 1.096), () => m.box(oak, 0, 0, 0, 0.096, 1.04, 0.106));
    }
  });
}

function bench(m, { x, z, yaw }) {
  m.at(pose(x, base, z, yaw), () => {
    const metal = 0x203c41;
    for (let i = 0; i < 5; i++) {
      m.box(i % 2 ? 0x288675 : 0x247464, 0, 0.498, i * 0.135 - 0.27, 2.72, 0.076, 0.119);
      if (i < 4) m.box(i % 2 ? 0x247464 : 0x348571, 0, 0.72 + i * 0.143, -0.32 - i * 0.022, 2.72, 0.118, 0.073);
    }
    for (const d of [-1, 1]) {
      const x = d * 1.14;
      m.box(metal, x, 0.43, 0, 0.09, 0.07, 0.74);
      m.beam(metal, [x, 0.42, -0.31], [x, 1.24, -0.45], 0.047);
      m.box(metal, x, 0.04, 0, 0.15, 0.08, 0.71);
      for (let j = 0; j < 12; j++) {
        const point = (a) => [x, 0.454 + 0.419 * sin(a), 0.358 * cos(a)];
        m.beam(metal, point((j * PI) / 6), point(((j + 1) * PI) / 6), 0.046, 0.046, 6);
      }
    }
  });
}

function cypress(m, x, y, z) {
  m.lathe(
    ivory,
    x,
    y,
    z,
    [
      [0.31, 0],
      [0.43, 0.49],
      [0.46, 0.53],
      [0.46, 0.61],
      [0.39, 0.63]
    ],
    12
  );
  m.lathe(
    0x584237,
    x,
    y + 0.63,
    z,
    [
      [0.39, 0],
      [0.39, 0.01]
    ],
    12
  );
  for (let j = 0; j < 3; j++)
    m.lathe(
      [0x295c45, 0x347744, 0x548a46][j],
      x,
      y + 0.62 + j * 0.37,
      z,
      [
        [0.25 - j * 0.05, 0],
        [0.405 - j * 0.067, 0.19],
        [0.04, 0.99]
      ],
      9
    );
}

function terraceGarden(m, side) {
  const z = top - 0.63;
  cypress(m, side * 7.52, landing, z);
  m.box(ivory, side * 12.84, landing + 0.24, z, 9.26, 0.48, 0.84);
  m.box(0x66574c, side * 12.84, landing + 0.49, z, 9.13, 0.03, 0.72);
  for (let j = 0; j < 21; j++) {
    const x = side * (8.51 + 0.43 * j),
      y = landing + 0.8 + 0.11 * cos(j * 1.6);
    m.ball([0x3d7647, 0x5b9349, 0x42754c][j % 3], x, y, z, 0.5, 0.44 + 0.16 * sin(j * 1.8), 0.5, 7);
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4 + j;
      m.ball(
        j % 6 < 3 ? 0xfff3da : 0xd54884,
        x + 0.31 * sin(a),
        y + 0.34 + 0.11 * cos(a),
        z + 0.37 * cos(a),
        0.109,
        0.113,
        0.12,
        5
      );
    }
  }
}

function staircase(m) {
  const depth = top - canopy + 2.4;
  m.box(0xbcb8b2, 0, (landing + base) / 2, top - depth / 2, inner * 2, landing - base, depth);
  for (let j = 0; j < 7; j++) {
    const z = top - (depth * (j + 0.5)) / 7;
    for (let i = -8; i < 8; i++)
      m.box(
        [0xdad4c9, 0xd7d1c8, 0xdcd7ce][(i + 8 + j * 2) % 3],
        ((i + 0.5) * inner) / 8,
        landing + 0.003,
        z,
        inner / 8 - 0.016,
        0.009,
        depth / 7 - 0.018
      );
  }
  for (let j = 0; j < count; j++) {
    const z = bottom - j * tread,
      y = base + rise * (j + 1),
      w = halfWidth(j / count);
    m.box([0xc9c3b9, 0xcac6c1, 0xd4cfc5][j % 3], 0, (y + base) / 2, z - tread / 2, w * 2, y - base, tread);
    m.box(0xe7e0d3, 0, y - 0.027, z, 2 * w, 0.054, 0.044);
    m.box(0x988f86, 0, y - 0.071, z + 0.002, 2 * w, 0.026, 0.008);
    for (let k = -2; k <= 2; k++)
      m.box(0xb7afa3, k * 2.28 + (j % 2) * 0.67, y + 0.002, z - tread / 2, 0.012, 0.004, tread);
  }
  for (const side of [-1, 1]) {
    const point = (t, d, h) => [
      side * (halfWidth(t) + d),
      base + count * rise * t + h,
      bottom + (top - bottom) * t
    ];
    const end = point(1, parapet / 2, 1.02);
    for (const d of [0, parapet]) {
      m.face(stone, point(0, d, 0), point(0, d, 0.94), point(1, d, 0.94), point(1, d, -count * rise));
    }
    m.face(ivory, point(0, 0, 0.94), point(1, 0, 0.94), point(1, parapet, 0.94), point(0, parapet, 0.94));
    m.face(stone, point(0, 0, 0), point(0, parapet, 0), point(0, parapet, 0.94), point(0, 0, 0.94));
    m.beam(white, point(0, parapet / 2, 0.93), end, 0.105, 0.105, 8);
    m.beam(iron, point(0, 0.04, 1.03), point(1, 0.04, 1.09), 0.036);
    for (let i = 0; i <= 6; i++) m.beam(iron, point(i / 6, 0.04, 0.9), point(i / 6, 0.04, 1.06), 0.026);
    const x = side * (halfWidth(0) + parapet / 2);
    m.box(0xc5bdb0, x, base + 0.62, bottom, 0.61, 1.24, 0.64);
    for (const [dy, size] of [
      [1.21, 0.7],
      [1.29, 0.56],
      [1.38, 0.68]
    ])
      m.box(ivory, x, base + dy, bottom, size, 0.085, size);
    m.lathe(
      0xe9dfc6,
      x,
      base + 1.41,
      bottom,
      [
        [0.16, 0],
        [0.12, 0.11],
        [0.28, 0.27],
        [0.3, 0.36],
        [0.17, 0.4]
      ],
      10
    );
    const start = halfWidth(1) + parapet,
      span = inner - start,
      mid = side * (start + span / 2);
    m.box(wall, mid, landing + 0.29, top, span, 0.58, 0.31);
    for (const y of [landing + 0.8, landing + 1.12]) m.box(iron, mid, y, top, span, 0.04, 0.043);
    for (let i = 0; i <= 8; i++)
      m.box(white, side * (start + (i * span) / 8), landing + 0.85, top, 0.042, 0.6, 0.044);
  }
}

function curtain(m, glass, detail) {
  const n = detail ? 22 : 10,
    angle = 1.13,
    radius = 10.65;
  const arc = (a, d, y) => [(radius + d) * sin(a), y, -15.35 - radius + (radius + d) * cos(a)];
  const band = (i, color, d, y, h) => {
    const a = -angle + (2 * angle * i) / n,
      b = a + (2 * angle) / n;
    m.face(color, arc(a, d, y), arc(a, d, y + h), arc(b, d, y + h), arc(b, d, y));
  };
  for (let i = 0; i < n; i++) {
    const a = -angle + (2 * angle * i) / n,
      b = a + (2 * angle) / n;
    if (glass) {
      band(i, [0x163a42, 0x1c4447, 0x102e38, 0x163b3f][i % 4], 0, 6.79, 5.88);
      continue;
    }
    band(i, i % 2 ? 0xd4d5d5 : 0xd1d3d4, 0.36, 12.57, 1.36);
    band(i, iron, 0.37, 12.54, 0.086);
    band(i, white, 0.37, 13.92, 0.052);
    band(i, ivory, 0.21, 6.41, 0.42);
    m.face(0x858989, arc(a, 0.21, 6.41), arc(b, 0.21, 6.41), arc(b, -2, 6.41), arc(a, -2, 6.41));
    m.face(0xb5b7bb, arc(a, 0.36, 12.57), arc(b, 0.36, 12.57), arc(b, -0.15, 12.57), arc(a, -0.15, 12.57));
    m.face(
      0xb6b8bc,
      arc(a, 0.36, 13.93),
      arc(b, 0.36, 13.93),
      [arc(b, 0.36, 13.93)[0], 13.93, -22.8],
      [arc(a, 0.36, 13.93)[0], 13.93, -22.8]
    );
    if (!detail) continue;
    const steel = 0x20303c;
    m.beam(steel, arc(a, 0.025, 6.78), arc(a, 0.025, 12.61), 0.047, 0.047, 5);
    m.beam(0xabaeb1, arc(a, 0.37, 12.59), arc(a, 0.37, 13.93), 0.012, 0.012, 4);
    for (const y of [7.06, 8.7, 9.66, 10.63, 11.76, 12.5]) {
      const h = y === 9.66 ? 0.11 : 0.047;
      band(i, steel, 0.03, y, h);
    }
  }
  if (glass) return;
  m.box(wall, 0, 7.38, -22.08, 20.8, 13.06, 2.9);
  m.box(0x263d4a, 0, 5.51, -19.08, 20.8, 2.06, 4.4);
  m.box(0x91979a, 0, 6.58, -18.26, 20.8, 0.36, 3.1);
  m.box(0x95969b, 0, 13.24, -21.31, 21, 1.37, 2.8);
  for (const d of [-1, 1]) m.box(0x364452, d * 9.98, 9.64, -20.3, 1.06, 6.2, 3.44);
  if (!detail) return;
  for (const x of [-4.9, -1.72, 1.72, 4.9]) {
    const z = -15.62 - 0.039 * x * x;
    m.lathe(
      0xd9d5d1,
      x,
      4.54,
      z,
      [
        [0.32, 0],
        [0.32, 0.11],
        [0.265, 0.16],
        [0.265, 1.84],
        [0.34, 1.92]
      ],
      14
    );
  }
  for (let i = -5; i <= 5; i++) {
    m.box(0x112731, i * 1.4, 5.48, -16.84, 1.39, 1.89, 0.06);
    m.box(i % 2 ? 0x253f49 : 0x1c353d, i * 1.4, 5.27, -16.8, 1.26, 1.37, 0.042);
    m.box(0x7d929a, i * 1.4, 4.66, -16.77, 1.37, 0.21, 0.07);
    m.box(0x8798a0, i * 1.4 + 0.68, 5.48, -16.77, 0.063, 1.88, 0.08);
    m.box(iron, i * 1.4, 6.05, -16.77, 1.4, 0.05, 0.07);
    if (Math.abs(i) <= 1) m.box(white, i * 1.4 + 0.45, 5.32, -16.69, 0.033, 0.46, 0.08);
  }
}

function windowBay(m, x, y, shade, detail) {
  const paneColor = Math.sin(x * 17 + y * 7) > 0.15 ? luminous : color => color;
  const w = 1.42,
    h = 1.66;
  m.box(trim, x, y, 0.05, w + 0.17, h + 0.16, 0.11);
  m.box(0x84949b, x, y, 0.115, w, h, 0.045);
  if (!detail) {
    // Planar frames keep the exterior elevations inexpensive at a distance.
    const pane = (color, a, b, depth, w, h) =>
      m.face(color, [a - w, b - h, depth], [a + w, b - h, depth], [a + w, b + h, depth], [a - w, b + h, depth]);
    pane(paneColor(0x4a6270), x, y, 0.145, 0.65, 0.75);
    pane(ivory, x, y, 0.158, 0.034, 0.76);
    pane(ivory, x, y + 0.16, 0.16, 0.65, 0.034);
    return;
  }
  m.box(paneColor(0x3e515a), x, y + 0.06, 0.15, w - 0.1, h - 0.15, 0.038);
  m.box(paneColor(0x546974), x, y - 0.3, 0.18, w - 0.15, 0.83, 0.04);
  for (const d of [-1, 1]) {
    m.box(ivory, x + d * 0.652, y, 0.2, 0.055, h - 0.06, 0.072);
    m.box(ivory, x, y + d * 0.76, 0.2, w - 0.06, 0.061, 0.07);
  }
  m.box(white, x, y, 0.21, 0.059, h - 0.12, 0.065);
  m.box(white, x, y + 0.16, 0.21, w - 0.12, 0.058, 0.074);
  m.box(ivory, x, y - 0.86, 0.17, w + 0.27, 0.08, 0.41);
  if (!shade) return;
  m.at(pose(x, y + 1.01, 0.44, 0, 0.1), () => {
    m.box(iron, 0, 0, 0, 2, 0.054, 0.92);
    for (let j = -4; j <= 4; j++) m.box(0xa1a7ad, j * 0.22, 0.04, 0, 0.052, 0.048, 0.94);
  });
}
function elevation(m, x, z, yaw, width, bays, detail, courtyard) {
  m.at(pose(x, 0, z, yaw), () => {
    m.box(0xa7a4a6, 0, 1.26, 0.018, width, 0.5, 0.06);
    for (let i = 0; i < bays; i++) {
      const u = width * ((i + 0.5) / bays - 0.5);
      for (let floor = 0; floor < 4; floor++) {
        if (courtyard && !floor && Math.abs(u) < 2) continue;
        windowBay(m, u, 2.83 + 3.08 * floor, floor === 1 || floor === 2, detail);
      }
      if (detail && i < bays - 1) {
        m.box(0xbcb9bd, u + width / (2 * bays), 7.02, 0.074, 0.41, 12.12, 0.18);
        m.box(0xe4e1de, u + width / (2 * bays) - 0.19, 7.02, 0.17, 0.045, 12.12, 0.032);
      }
    }
    m.box(iron, 0, 13.11, 0.12, width, 0.12, 0.32);
  });
}
function endTower(m, side, detail) {
  const brick = 0xa95f4e;
  const width = outer - inner,
    inset = 2.46,
    bay = (width - inset) / 2;
  // The red stairwell is on the courtyard side of each double window stack.
  const panel = (color, x, y, z, w, h, d) => m.box(color, side * (inner + x), y, front + z, w, h, d);
  panel(ivory, width / 2, 7.56, 0.15, width, 13.16, 0.34);
  panel(brick, inset / 2, 7.58, 0.345, inset - 0.32, 12.76, 0.07);
  panel(0x797376, inset + 0.13, 7.57, 0.34, 0.34, 12.86, 0.05);
  for (let j = 0; j < 4; j++) {
    const y = 2.7 + 3.13 * j;
    panel(ivory, inset / 2, y - 1.49, 0.389, inset - 0.18, 0.22, 0.07);
    if (detail) {
      panel(ivory, 0.68, y + 0.76, 0.4, 0.37, 0.22, 0.055);
      for (let i = -1; i <= 1; i++) panel(iron, 0.68, y + 0.76 + i * 0.047, 0.435, 0.29, 0.021, 0.028);
    }
    for (let k = 0; k < 2; k++) {
      const x = inset + bay * (k + 0.5);
      panel(0xbdbabd, x, y, 0.388, bay - 0.14, 2.97, 0.11);
      panel(white, x, y, 0.485, bay - 0.48, 2.09, 0.12);
      panel(j % 2 === k ? 0x4a6370 : 0x637c85, x, y, 0.553, bay - 0.64, 1.93, 0.05);
      for (let bar = -1; bar <= 1; bar++) {
        panel(white, x + (bar * (bay - 0.64)) / 4, y, 0.593, 0.059, 1.96, 0.045);
        panel(ivory, x, y + bar * 0.48, 0.595, bay - 0.59, 0.059, 0.044);
      }
      panel(ivory, x, y - 1.08, 0.57, bay - 0.34, 0.13, 0.33);
    }
  }
  const center = inset + bay;
  panel(0x726f70, center, 14.65, -0.85, bay * 2, 2.64, 1.88);
  panel(ivory, center, 15.97, -0.46, bay * 2 + 0.17, 0.39, 2.6);
  panel(0xeee8dc, center, 13.48, 0.61, bay * 2, 0.85, 0.27);
  panel(iron, center, 14.1, 0.64, bay * 2, 0.052, 0.06);
  for (let k = 0; k <= 2; k++) {
    const x = inset + k * bay;
    panel(ivory, x, 7.05, 0.55, 0.26, 12.24, 0.48);
    panel(ivory, x, 14.57, -0.46, 0.3, 2.74, 2.51);
    if (k < 2) panel(iron, x + bay / 2, 13.96, 0.64, 0.045, 0.3, 0.05);
  }
}

function wings(m, detail) {
  const mid = (inner + outer) / 2,
    depth = front - back,
    w = outer - inner,
    z = (front + back) / 2;
  for (const side of [-1, 1]) {
    m.box(wall, side * mid, 6.52, z, w, 13.22, depth);
    m.box(0xbab8b7, side * mid, 13.68, z - 0.65, w + 0.62, 1.09, depth - 0.62);
    m.box(ivory, side * mid, 14.24, z - 0.65, w + 0.76, 0.12, depth - 0.53);
    m.box(0x9499a0, side * mid, 14.31, z - 0.65, w - 0.16, 0.055, depth - 1.46);
    elevation(m, side * inner, z, (-side * PI) / 2, depth, 8, detail, true);
    endTower(m, side, detail);
    elevation(m, side * outer, z, (side * PI) / 2, depth, 6, false, false);
  }
  elevation(m, 0, back - 0.04, PI, outer * 2, 12, false, false);
}
function canteen(m) {
  const z = top + 0.18;
  for (const side of [-1, 1]) {
    const x = -7.91 + side * 2.8;
    m.box(0x243b48, x, 2.57, z, 0.88, 3.1, 0.092);
    m.box(ivory, x, 3.12, z + 0.05, 0.88, 0.065, 0.08);
    m.box(ivory, x + side * 0.41, 2.57, z + 0.05, 0.072, 3.1, 0.08);
  }

  m.box(0x223347, -7.91, 2.29, z, 4.69, 2.6, 0.09);
  for (let i = 0; i <= 5; i++) m.box(0xb1c1ca, -10.18 + i * 0.91, 2.17, z + 0.059, 0.072, 2.32, 0.094);
  for (const y of [1.13, 2.79, 3.12]) m.box(ivory, -7.91, y, z + 0.06, 4.54, 0.065, 0.08);
  m.box(0x102d51, -7.91, 3.75, z + 0.065, 4.74, 1, 0.19);
  m.box(0x135494, -7.91, 3.75, z + 0.17, 4.65, 0.89, 0.06);
  letters(m, "MÜHENDİSLİK FAKÜLTESİ", -7.75, 3.79, z + 0.22, 3.81, 0.177, white);
  letters(m, "KANTİNİ", -7.75, 3.46, z + 0.22, 1.7, 0.22, white);
  m.at(pose(-9.89, 3.75, z + 0.21, 0, PI / 2), () => {
    m.lathe(
      0xc8dcdb,
      0,
      0,
      0,
      [
        [0.205, 0],
        [0.205, 0.02]
      ],
      12
    );
    m.lathe(
      0x123665,
      0,
      0.02,
      0,
      [
        [0.17, 0],
        [0.17, 0.01]
      ],
      12
    );
    m.box(white, 0, 0.036, 0, 0.014, 0.01, 0.21);
    for (let j = -2; j <= 2; j++)
      m.beam(white, [0, 0.04, -0.07], [j * 0.059, 0.04, -0.13 + 0.026 * j * j], 0.013, 0.006, 4);
  });
  for (const x of [-8.45, -8.27]) m.box(white, x, 1.91, z + 0.14, 0.035, 0.36, 0.054);
  for (const x of [6.3, 8.63, 10.95]) m.box(0xa5a4a2, x, 2.68, z - 0.08, 2.17, 3.28, 0.05);
}
function plaza(m) {
  const rows = 16,
    depth = -top / rows;
  m.box(stone, -(inner + 9) / 2, 0.44, -2.55, inner - 9, 0.98, 5.1);
  for (let j = 0; j < rows; j++) {
    for (let i = -9; i < 9; i++) {
      const width = j < 5 && i >= 0 ? 10 : inner;
      const x = (width * (i + 0.5)) / 9;
      if (j > 8 && Math.abs(x) < halfWidth(flight(-depth * j)) - 1.2) continue;
      m.box(
        [0xded5ca, 0xd8d2c7, 0xd2c9bd, 0xe1d8ca][(i + 9 + j * 3) % 4],
        x,
        0.976,
        -(j + 0.5) * depth,
        width / 9 - 0.014,
        0.084,
        depth - 0.013
      );
    }
  }
  for (const s of [-1, 1]) {
    m.box(0xa6a097, s < 0 ? -inner + 0.16 : 9.72, 1.024, -2.53, 0.11, 0.008, 5.06);
    cypress(m, s * 7.8, base, -6.72);
    terraceGarden(m, s);
    m.box(0x11654e, s * (inner - 0.38), 1.48, -7.45, 0.55, 0.93, 0.51);
    m.box(0x122e31, s * (inner - 0.38), 1.73, -7.188, 0.38, 0.16, 0.02);
  }
  for (const seat of benches) bench(m, seat);
}

// Model the window modules in local units and align every floor to the stair rise.
const floorScale = rise / 0.16;
function facadeFrame(x, z, sx, sz) {
  const matrix = pose(x, base * (1 - floorScale), z);
  matrix[0] = sx;
  matrix[5] = floorScale;
  matrix[10] = sz;
  return matrix;
}
export function faculty(r) {
  const arcFrame = facadeFrame(0, canopy + 15 * 1.1, inner / 10.4, 1.1);
  const building = (detail) =>
    r.mesh((m) => {
      m.at(facadeFrame(0, 0, 1, 1), () => wings(m, detail));
      m.at(arcFrame, () => {
        curtain(m, false, detail);
        if (detail) roofSign(m);
      });
      if (detail) {
        plaza(m);
        m.at(facadeFrame(0, 0, 1.55, 1), () => canteen(m));
      } else {
        m.box(stone, 0, (landing + base) / 2, (top + canopy) / 2, inner * 2, landing - base, top - canopy);
        const w = halfWidth(0),
          u = halfWidth(1);
        m.face(stone, [-w, base, bottom], [w, base, bottom], [u, landing, top], [-u, landing, top]);
      }
  // The camera always clears the stairs, so they stay solid like the furniture.
  const stairs = r.mesh(staircase);
    });
  const exterior = building(true),
    silhouette = building(false);
  // Table tops stay opaque when the camera fades walls in front of the avatar.
  const furniture = r.mesh((m) => {
    for (const table of tables) picnicTable(m, table);
  });
  const panes = r.mesh((m) => m.at(arcFrame, () => curtain(m, true, true)));
  return (x, z) => {
    if (!r.visible(0, 9, -19, 28)) return;
    const close = Math.hypot(x, z + 19) < 55;
    if (close) stairs();
    (close ? exterior : silhouette)(undefined, 4);
    if (close && r.visible(-13, 1.5, -8, 9)) furniture();
    panes(undefined, 5);
  };
}
