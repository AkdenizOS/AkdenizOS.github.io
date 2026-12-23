import { sign } from "./campus-models.js";
import { bounds } from "./campus-geometry.js";
import { pose, TAU } from "./world.js";
const { cos, sin, hypot, atan2, PI } = Math;
// Control points from the Olbia Social Centre site plan, aligned to the mapped footpath and theatre.
const world = ([u, v]) => [-350 + (322 - v) * 0.5, 806 + (u - 440) * 0.5];
const arc = (x, y, r, start, end, n) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((start + ((end - start) * i) / n) * PI) / 180;
    return [x + r * cos(a), y + r * sin(a)];
  });
const limestone = 0xd6be96,
  ivory = 0xf0e3cf,
  wood = 0x87513a,
  tile = 0xcb754b;
export const olbia = [];
export const storefronts = [];
function row(points, side, kind = "shop", width = 8) {
  const start = olbia.length;
  const pts = points.map(world);
  const back = pts.map(([x, z], i) => {
    const a = pts[Math.max(i - 1, 0)],
      b = pts[Math.min(i + 1, pts.length - 1)];
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      l = hypot(dx, dz);
    return [x - (side * width * dz) / l, z + (side * width * dx) / l];
  });
  for (let i = 1; i < pts.length; i++) {
    olbia.push({ p: [...pts[i - 1], ...pts[i], ...back[i], ...back[i - 1]], kind, side });
  }
  if (kind !== "shop") return;
  for (let i = start; i < olbia.length; i += 3) {
    const shops = olbia.slice(i, i + 3);
    storefronts.push({
      ...bounds(shops.flatMap(b => b.p)),
      build(m) {
        shops.forEach((b, j) => storefront(m, b, w => shop(m, w, i + j)));
      }
    });
  }
}
row(
  [
    [273, 123],
    [315, 173],
    [333, 222],
    [382, 267],
    [399, 274],
    ...arc(445, 284, 34, 208, 392, 13),
    [483, 354],
    [534, 387],
    [586, 419],
    [650, 445]
  ],
  -1
);
row(
  [
    [255, 144],
    [292, 187],
    [309, 230],
    [351, 273],
    [400, 320],
    [425, 343],
    ...arc(468, 380, 41, 204, 52, 11),
    [514, 404],
    [565, 437],
    [641, 464]
  ],
  1
);
row(arc(600, 341, 22, 156, 260, 14), -1, "stage", 12);
row(arc(445, 284, 11, 165, 410, 12), -1, "steps", 12);
const tower = world([440, 306]);
olbia.push({ kind: "clock", p: [-1, -1, 1, -1, 1, 1, -1, 1].map((n, i) => tower[i % 2] + n * 1.72) });
export const channel = [
  [272, 137],
  [311, 184],
  [322, 225],
  [357, 260],
  [397, 293],
  [438, 324],
  [468, 351],
  [500, 374],
  [544, 407],
  [578, 427],
  [642, 454]
].map(world);
const plaza = world([468, 380]);
export const marketEntry = { x: -363, z: 812, angle: -1.06, gap: 19 };
const tables = Array.from({ length: 6 }, (_, i) => {
  const a = PI * (0.47 + 0.21 * i);
  return { a, x: plaza[0] + 12 * sin(a), z: plaza[1] + 12 * cos(a) };
});
export const cafeSeats = tables.flatMap((table) =>
  [-1, 1].map((d) => ({
    x: table.x + d * cos(table.a),
    z: table.z - d * sin(table.a),
    table,
    yaw: table.a - (d * PI) / 2
  }))
);
export function cafeBlocked(x, z, r) {
  return (
    tables.some((t) => hypot(x - t.x, z - t.z) < r + 0.63) ||
    cafeSeats.some((t) => hypot(x - t.x, z - t.z) < r + 0.26)
  );
}
export function inMarket(x, z) {
  return (x < -298 && x > -427 && Math.abs(x + z - 456) < 44) || hypot(x + 360, z - 883) < 39;
}
function paving(m) {
  for (let i = 1; i < channel.length; i++) {
    const [x, z] = channel[i - 1],
      [u, v] = channel[i],
      l = hypot(u - x, v - z);
    m.at(pose((u + x) / 2, 0, (v + z) / 2, atan2(u - x, v - z)), () => {
      m.box(0xd6c6ab, 0, 0.989, 0, 13, 0.052, l + 1.3);
      m.box(0x70b5b4, 0, 1.012, 0, 2.48, 0.022, l + 0.25);
      for (let side of [-1, 1]) {
        m.box(ivory, side * 1.3, 1.019, 0, 0.18, 0.089, l + 0.12);
        for (let j = 0; j < l - 1; j += 2.4) m.box(0xc3ac8b, side * 3.6, 1.016, j - l / 2, 4.4, 0.002, 0.025);
      }
      if (i % 3 === 0) m.box(wood, 0, 1.061, 0, 3, 0.09, 1.8);
    });
  }
  m.at(pose(plaza[0], 1.015, plaza[1]), () => {
    m.lathe(
      0xd1bb9d,
      0,
      0,
      0,
      [
        [20, 0],
        [20, 0.006]
      ],
      36
    );
    for (let i = 0; i < 6; i++)
      m.lathe(
        ivory,
        0,
        i * 0.095 + 0.012,
        0,
        [
          [7.4 - i * 1.18, 0],
          [7.4 - i * 1.18, 0.096]
        ],
        36
      );
    for (let i = 0; i < 6; i++) {
      const { a } = tables[i];
      m.at(pose(12 * sin(a), 0, 12 * cos(a), a), () => {
        m.lathe(
          wood,
          0,
          0,
          0,
          [
            [0.065, 0],
            [0.065, 3]
          ],
          7
        );
        m.lathe(
          i === 5 ? 0xba4940 : 0xfff5dc,
          0,
          2.6,
          0,
          [
            [2, 0],
            [0.04, 0.66]
          ],
          10
        );
        m.lathe(
          0x97704c,
          0,
          0.73,
          0,
          [
            [0.65, 0],
            [0.65, 0.082]
          ],
          10
        );
        m.lathe(
          ivory,
          0.28,
          0.82,
          0.19,
          [
            [0.069, 0],
            [0.092, 0.18]
          ],
          8
        );
        m.box(0x187773, -0.25, 0.85, -0.15, 0.34, 0.07, 0.24);
        for (const s of [-1, 1]) {
          m.box(wood, s, 0.25, 0, 0.5, 0.5, 0.52);
          m.box(0xdda768, s, 0.53, 0, 0.54, 0.08, 0.55);
        }
      });
    }
  });
}
export function marketHeight(x, z) {
  const d = hypot(x - plaza[0], z - plaza[1]);
  if (d < 7.4) return 1.027 + 0.095 * Math.min(6, Math.ceil((7.4 - d) / 1.18));
  return 1.02;
}
function clock(m) {
  m.at(pose(tower[0], 1.02, tower[1]), () => {
    m.box(limestone, 0, 6, 0, 3.42, 12, 3.42);
    for (let i = 0; i < 4; i++)
      m.at(pose(0, 0, 0, (i * PI) / 2), () => {
        for (let j = 0; j < 28; j++)
          for (let k = 0; k < 4; k++)
            m.box(
              [0xcab187, 0xe1c699, 0xd2b487, 0xbca280][(j * 3 + k * 7 + i) % 4],
              (k - 1.5) * 0.85,
              0.21 + j * 0.425,
              1.712,
              0.837,
              0.41,
              0.055
            );
        m.box(0x4d3e35, 0.6, 8.4, 1.76, 0.62, 2.95, 0.09);
        m.box(0x60493b, -0.25, 1.52, 1.76, 1.45, 3.04, 0.09);
        sign(m, "OLBİA", 4.42, 1.822, 2.85, 0.68, 0x35261d);
        m.at(pose(0, 12, 1.47, 0, PI / 2), () => {
          m.lathe(
            0x4f433a,
            0,
            0,
            0,
            [
              [1.48, 0],
              [1.48, 0.36]
            ],
            24
          );
          m.lathe(
            ivory,
            0,
            0.36,
            0,
            [
              [1.27, 0],
              [1.27, 0.05]
            ],
            24
          );
          for (let j = 0; j < 12; j++)
            m.at(pose(0, 0, 0, (j * TAU) / 12), () => m.box(wood, 0, 0.43, 1.09, 0.07, 0.045, 0.2));
          m.beam(0x342e31, [0, 0.47, 0], [-0.54, 0.47, -0.32], 0.06);
          m.beam(0x342e31, [0, 0.47, 0], [0.5, 0.47, -0.83], 0.044);
        });
      });
  });
}
function shop(m, w, i) {
  const n = Math.max(1, Math.round(w / 3.65));
  for (let j = 0; j < n; j++) {
    const gap = w / n,
      x = (j + 0.5) * gap - w / 2;
    const accent = [0x336359, 0xb34e37, 0x365173, 0x975437][(i + j) % 4];
    m.box(accent, x, 2.74, 0, gap * 0.76, 0.43, 0.2);
    if (j === 0 && i % 2 === 0)
      m.at(pose(x, 0, 0), () =>
        sign(
          m,
          ["KAFE", "KİTAP", "BÜFE", "KAHVE", "TERZİ", "PASTA"][(i / 2) % 6],
          2.74,
          0.11,
          gap * 0.52,
          0.235,
          ivory
        )
      );
    const pier = x - gap * 0.45;
    m.box(ivory, pier, 0.004, 1.52, 0.26, 0.014, 2.87);
    for (let k = 0; k < 8; k++)
      m.box(k % 2 ? 0xc8ae84 : 0xae936f, x - gap * 0.425, 0.19 + 0.39 * k, 0.07, gap * 0.133, 0.37, 0.17);
    m.box(0x385861, x, 1.31, 0, gap * 0.72, 2.56, 0.16);
    const door = gap * 0.15;
    m.box(wood, x - door, 1.04, 0.1, gap * 0.31, 2.08, 0.073);
    m.box(0x243e49, x - door, 1.23, 0.14, gap * 0.26, 1.54, 0.028);
    m.box(0xedba68, x - 0.124, 1.05, 0.205, 0.045, 0.32, 0.09);
    m.box(wood, x + door, 0.37, 0.1, gap * 0.32, 0.12, 0.17);
    m.box(wood, x, 1.31, 0.105, 0.09, 2.63, 0.09);
    m.box(wood, x, 2.11, 0.11, gap * 0.76, 0.12, 0.1);
    for (const z of [0.27, 2.9]) {
      m.box(0xb9ad9a, pier, 0.63, z, 0.4, 1.26, 0.4);
      m.box(ivory, pier, 1.99, z, 0.36, 1.46, 0.36);
      m.box(0xd4c8b6, pier, 2.86, z, 0.42, 0.36, 0.42);
      const front = z === 0.27 ? z + 0.216 : z - 0.216;
      m.face(
        0x625b52,
        [pier - 0.09, 2.77, front],
        [pier + 0.09, 2.77, front],
        [pier + 0.09, 2.95, front],
        [pier - 0.09, 2.95, front]
      );
    }
    m.box(0x807269, x, 3.1, 2.9, gap + 0.19, 0.2, 0.19);
    for (let k = 0; k < 6; k++) m.box(0xa09384, x + gap * (k / 6 - 0.42), 3.25, 1.63, 0.12, 0.17, 3.53);
    if ((i + j) % 3 === 0) {
      for (let k = 0; k < 6; k++) {
        const h = k * 0.48 + 0.56,
          spread = k * 0.39;
        m.ball(k % 2 ? 0x57794a : 0x6a9244, pier, h, 3.1, 0.33, 0.41, 0.31, 5);
        m.ball(k % 2 ? 0xb04496 : 0x893e88, pier + spread, 3.05 + 0.22 * sin(k), 2.77, 0.36, 0.32, 0.44, 5);
      }
      m.ball(0x628342, x - 0.46, 3.37, 2.98, 1.37, 0.38, 0.59, 6);
    }
  }
}
function shrubs(m) {
  for (let i = 1; i < channel.length - 1; i++) {
    const [x, z] = channel[i],
      [u, v] = channel[i + 1];
    const l = hypot(u - x, v - z);
    m.at(pose(x, 1.02, z, atan2(u - x, v - z)), () => {
      for (const side of [-1, 1]) {
        const d = side * 1.99;
        m.box(0x779543, d, 0.037, l * 0.25, 1.13, 0.12, l * 0.4);
        for (let k = 1; k <= 7; k++) {
          const t = l * (0.05 + 0.047 * k);
          m.ball(k % 2 ? 0x4a843d : 0x638f40, d, 0.33, t, 0.55, 0.32, 0.57, 5);
          m.ball(i % 2 ? 0xf6b737 : 0xe25167, d + 0.17 * cos(k), 0.61, t, 0.148, 0.14, 0.142, 5);
        }
        if (side === 1 && i % 2 === 0) {
          m.lathe(
            wood,
            d,
            0,
            l * 0.36,
            [
              [0.16, 0],
              [0.1, 2.48]
            ],
            6
          );
          m.ball(0x659349, d, 3.1, l * 0.36, 1.39, 1.55, 1.27, 7);
          m.ball(0x85aa47, d + 0.66, 3.5, l * 0.36, 1.1, 1.27, 1, 7);
        }
      }
    });
  }
}
function storefront(m, b, build) {
  const [x, z, u, v] = b.p;
  const angle = atan2(z - v, u - x) + (b.side > 0 ? PI : 0);
  m.at(pose((x + u) / 2, 1.02, (z + v) / 2, angle), () => build(hypot(u - x, v - z)));
}
export function olbiaModel(m, detail) {
  if (detail) shrubs(m);
  paving(m);
  clock(m);
  for (const b of olbia) {
    if (b.kind === "clock") continue;
    const [x, z, u, v, h, k, a, c] = b.p;
    if (b.kind === "shop") {
      const top = [
        [x, 4.79, z],
        [u, 4.79, v],
        [h, 4.79, k],
        [a, 4.79, c]
      ];
      for (let j = 0; j < 4; j++) {
        const p = top[j],
          q = top[(j + 1) % 4];
        m.face(limestone, p, q, [q[0], 1, q[2]], [p[0], 1, p[2]]);
      }
      m.face(tile, ...top);
      storefront(m, b, w => m.box(tile, 0, 3.76, 0, w + 0.18, 0.23, 0.98));
    } else {
      const count = b.kind === "steps" ? 7 : 12;
      const pt = (t, y, side) =>
        side ? [u + (h - u) * t, y, v + (k - v) * t] : [x + (a - x) * t, y, z + (c - z) * t];
      for (let j = 0; j < count; j++) {
        const y = 1.02 + j * 0.33,
          t = j / count,
          q = (j + 1) / count;
        m.face(0xb39a7c, pt(t, y, 0), pt(t, y, 1), pt(t, y + 0.33, 1), pt(t, y + 0.33, 0));
        m.face(ivory, pt(t, y + 0.33, 0), pt(t, y + 0.33, 1), pt(q, y + 0.33, 1), pt(q, y + 0.33, 0));
      }
      m.face(limestone, pt(1, 1, 0), pt(1, 1, 1), pt(1, 1.02 + count * 0.33, 1), pt(1, 1.02 + count * 0.33, 0));
    }
  }
}
