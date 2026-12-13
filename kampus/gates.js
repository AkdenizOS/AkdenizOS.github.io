import { pose, TAU } from "./world.js";
import { palm, sign } from "./campus-models.js";
const { sin, cos, PI } = Math;

// Local +Z points into the campus. The two lanes straddle the central pier.
function entrance(name, x, z, angle, gap, design) {
  const point = (u, v) => [x + u * cos(angle) + v * sin(angle), z - u * sin(angle) + v * cos(angle)];
  const [a, b] = point(design === pedestrian ? 0 : -6.85, gap);
  const supports = [];
  function pier(u, width, depth) {
    const l = u - width / 2,
      r = u + width / 2,
      d = depth / 2;
    supports.push({ p: [...point(l, -d), ...point(r, -d), ...point(r, d), ...point(l, d)] });
  }
  if (design !== pedestrian) pier(0, design === west ? 4.4 : 3.7, 4.6);
  for (const s of [-1, 1]) {
    if (design === west) {
      pier(12.66 * s, 1.32, 3);
      pier(16.34 * s, 1.32, 3);
    } else if (design === pedestrian) {
      pier(s * 2.42, 1.55, 2.6);
      pier(s * 4.34, 2.28, 0.1);
    }
    else pier(s * 12, 0.52, 2.6);
  }
  return {
    name,
    x,
    z,
    supports,
    angle,
    walkOnly: design === pedestrian,
    spot: { x: a, z: b, angle: angle + (design === pedestrian ? 0 : Math.atan2(-2.2, gap)), gap },
    model: (m) =>
      m.at(pose(x, 1.02, z, angle), () => {
        if (design !== pedestrian) road(m);
        design(m);
        const foot = design === pedestrian;
        for (const s of [-1, 1]) {
          const edge = foot ? 4 : design === west ? 18 : 14;
          for (let j = 0; j < 3; j++) {
            const u = (edge + 1.3 + 0.48 * j) * s,
              v = -5 - j * 9;
            m.at(pose(u, -0.19, v), () => palm(m, 5.2 + 0.7 * j, 11));
            for (let k = 0; k < 5; k++)
              m.ball(
                k % 2 ? 0x397348 : 0x659b4d,
                u + s * (1.5 + k * 0.94),
                0.52,
                v + (k % 3),
                1.8,
                0.9 + k * 0.2,
                1.55,
                6
              );
          }
          for (let j = 0; j < 8; j++) {
            const u = s * (edge + 3 + j * 5),
              v = -34 - ((j * 7) % 13);
            m.beam(0x856242, [u, -0.15, v], [u, 5, v], 0.31, 0.23, 5);
            m.ball(j % 2 ? 0x447950 : 0x659b4d, u, 5.4 + (j % 3), v, 4.6, 3 + (j % 4), 4.3, 7);
          }
        }
      })
  };
}

export const gates = [
  entrance("Doğu Kapısı · Meltem", -441.8, 1203, PI, 20, east),
  entrance("Batı Kapısı · Uncalı", -692.8, -862, 0.194, 23, west),
  entrance("Güney Kapısı · Toros", -813.8, -312.6, 1.86, 19, south),
  entrance("Kuzey Kapısı · Teknokent", 485.9, -281, -1.55, 19, north),
  entrance("Kuzey 2 · Yaya Kapısı (yaklaşık)", 386, 601.2, -1.5, 9, pedestrian)
];

const stone = 0xe6cfaa,
  cream = 0xf8ead0,
  trim = 0xc7a983,
  steel = 0x283e50,
  blue = 0x174277,
  glass = 0x355360;

function road(m) {
  m.box(cream, 0, 0.055, 0, 4.38, 0.19, 7.9);
  for (const s of [-1, 1]) {
    m.box(0x548647, 0, 0.15, s * 3, 4.1, 0.08, 1.55);
    for (let i = -2; i <= 2; i++) m.ball(i % 2 ? 0x56873c : 0x769f43, i * 0.74, 0.38, s * 3, 0.48, 0.4, 0.5, 6);
    m.box(0x737984, s * 6.93, -0.03, 0, 9.2, 0.07, 9.8);
    for (const dx of [2.52, 11.35]) m.box(cream, dx * s, 0.01, 0, 0.12, 0.018, 9.8);
    for (let k = -2; k <= 2; k++) m.box(cream, s * 6.94, 0.012, 2 * k, 0.12, 0.018, 1);
    for (const end of [-1, 1]) {
      m.box(0xe86a29, s * 2.3, 0.42, end * 2.75, 0.17, 0.84, 0.17);
      for (const y of [0.48, 0.68]) m.box(cream, s * 2.3, y, end * 2.75, 0.18, 0.08, 0.18);
    }
  }
}

function emblem(m, y, z, r) {
  const disc = (c, d, size) => m.beam(c, [0, y, z + d], [0, y, z + d + 0.06], r * size, r * size, 24);
  disc(trim, 0, 1.11);
  disc(blue, 0.061, 1);
  const v = (x, h) => [x * r, y + h * r, z + 0.14];
  for (const [a, b] of [
    [
      [-0.56, -0.43],
      [0.35, 0.48]
    ],
    [
      [0.35, 0.48],
      [0.35, -0.42]
    ],
    [
      [-0.36, -0.21],
      [0.46, -0.21]
    ]
  ])
    m.beam(0xff9736, v(...a), v(...b), r * 0.073);
  for (let i = 0; i < 22; i++) {
    const a = (TAU * i) / 22;
    m.ball(cream, ...v(sin(a) * 0.84, cos(a) * 0.84), r * 0.035, r * 0.05, 0.01, 4);
  }
}

function booth(m, w, h, c) {
  m.box(c, 0, h / 2, 0, w, h, 4.45);
  m.box(glass, 0, 1.62, 0, w + 0.035, 1.24, 4.5);
  m.box(steel, 0, 2.29, 0, w + 0.19, 0.13, 4.65);
  for (const s of [-1, 1]) {
    for (const k of [-1, 0, 1]) m.box(steel, (s * w) / 2, 1.62, 2.22 * k, 0.08, 1.3, 0.09);
    for (const k of [-1, 1]) m.box(steel, (w * k) / 6, 1.62, 2.25 * s, 0.06, 1.3, 0.06);
  }
}

function bothSides(m, draw) {
  for (const a of [0, PI]) m.at(pose(0, 0, 0, a), draw);
}

function east(m) {
  booth(m, 3.62, 6.7, stone);
  bothSides(m, () => {
    emblem(m, 5.86, 2.26, 0.88);
    for (const s of [-1, 1]) {
      m.face(stone, [0, 6.68, 2.225], [s * 1.81, 6.68, 2.225], [s * 1.37, 7.72, 2.225], [0, 8.93, 2.225]);
      for (let i = 0; i < 3; i++) m.box(trim, s * (0.25 + 0.52 * i), 3.53, 2.24, 0.032, 2.38, 0.028);
    }
  });
  // Each rib rises from the pointed centre and sweeps out into a cantilever.
  for (const s of [-1, 1]) {
    const profile = [
      [0, 9.04],
      [1.6, 9.21],
      [2.6, 9.13],
      [4.4, 8.48],
      [6, 7.91],
      [8, 7.54],
      [10.6, 7.4],
      [13.4, 7.56],
      [15.5, 7.82]
    ];
    const at = (i, d) => [s * profile[i][0], profile[i][1], d];
    for (let i = 1; i < profile.length; i++) {
      m.face(0x70919e, at(i - 1, -3), at(i, -3), at(i, 3), at(i - 1, 3));
      for (const d of [-3, -1, 1, 3]) m.beam(steel, at(i - 1, d), at(i, d), 0.14, 0.14, 6);
      m.beam(steel, at(i, -3), at(i, 3), 0.085);
    }
    for (const d of [-2.39, 2.39]) {
      const rib = [
        [0, 9.04],
        [1.37, 7.78],
        [1.91, 6.58],
        [1.91, 0]
      ];
      const brace = [
        [1.91, 4.46],
        [2.27, 5.65],
        [3.12, 6.55],
        [4.45, 7.14],
        [7.85, 7.45]
      ];
      for (const pts of [rib, brace])
        for (let i = 1; i < pts.length; i++) {
          const pt = (k) => [s * pts[k][0], pts[k][1], d];
          m.beam(steel, pt(i - 1), pt(i), 0.19, 0.19, 6);
        }
    }
    for (const d of [-1.19, 1.19]) {
      m.box(steel, s * 12, 1.33, d, 0.42, 2.66, 0.22);
      m.beam(steel, [s * 12, 2.66, d], [s * 11.52, 3.1, d], 0.17);
    }
    m.box(steel, s * 10.7, 3.1, 0, 2.09, 0.18, 2.82);
  }
}

function west(m) {
  booth(m, 4.35, 10.2, stone);
  m.box(cream, 0, 10.21, 0, 4.56, 0.19, 4.62);
  for (const s of [-1, 1]) {
    m.box(stone, 8.6 * s, 8.18, 0, 13, 3.08, 2.65);
    for (const h of [8.96, 9.24, 9.59]) m.box(cream, 8.65 * s, h, 0, 13.1, 0.1, 2.82);
    for (const d of [-1, 1]) m.box(stone, 14.5 * s + 1.84 * d, 5, 0, 1.32, 10, 3);
    m.box(stone, 14.5 * s, 8.28, 0, 2.4, 3.44, 3);
    m.box(cream, 14.5 * s, 10.03, 0, 5.15, 0.17, 3.2);
    for (const d of [-1, 1]) {
      m.box(stone, 14.5 * s + 0.97 * d, 6.27, 0, 0.45, 0.63, 3);
      m.box(stone, 14.5 * s + 0.63 * d, 6.48, 0, 0.25, 0.21, 3);
    }
  }
  bothSides(m, () => {
    emblem(m, 8.13, 2.24, 1.14);
    for (const s of [-1, 1]) {
      m.at(pose(s * 7.1, 0, 0), () =>
        sign(m, s < 0 ? "AKDENİZ" : "ÜNİVERSİTESİ", 7.76, 1.39, s < 0 ? 6.4 : 9.05, 0.89, 0x45596b)
      );
      for (const d of [0, 0.18]) {
        const pt = (t) => [s * (1.72 - d) * (1 - t * t), 2.4 + (2.42 - d) * t, 2.256];
        for (let i = 0; i < 6; i++) m.beam(d ? cream : trim, pt(i / 6), pt((i + 1) / 6), 0.067);
      }
      for (let n = -1; n <= 1; n++) {
        const x = 14.5 * s + 0.76 * n;
        for (const d of [-1, 1]) {
          m.beam(trim, [x, 8.01, 1.53], [x + d * 0.57, 8.57, 1.53], 0.06);
          m.beam(trim, [x, 9.13, 1.53], [x + d * 0.57, 8.57, 1.53], 0.06);
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      m.beam(trim, [0, 3.46, 2.25], [sin(a) * 0.46, 3.46 + cos(a) * 0.46, 2.25], 0.063);
    }
  });
}

function canopy(m, title, roof) {
  booth(m, 3.65, 5.67, cream);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) m.box(steel, s * 12, 2.81, d * 1.11, 0.42, 5.62, 0.34);
    m.box(steel, s * 12, 5.42, 0, 0.58, 0.3, 5.8);
  }
  m.box(roof, 0, 5.93, 0, 26, 0.79, 6.4);
  m.box(cream, 0, 6.36, 0, 26.18, 0.12, 6.54);
  bothSides(m, () => {
    emblem(m, 3.85, 2.23, 0.85);
    sign(m, title, 5.92, 3.22, title.length * 0.64, 0.48, cream);
  });
}
function south(m) {
  canopy(m, "TOROS KAPISI", steel);
  for (const s of [-1, 1]) {
    m.box(0xbc7047, s * 6.88, 6.53, 0, 12.44, 0.23, 6.8);
    for (let i = 0; i < 10; i++) m.box(0xc68158, s * 6.88, 6.67 + i * 0.091, 0, 12.44, 0.12, 6.5 - i * 0.65);
  }
}
function north(m) {
  canopy(m, "ANTALYA TEKNOKENT", blue);
  for (const s of [-1, 1]) {
    m.box(0x30958b, s * 10, 5.83, 0, 5.8, 0.3, 6.47);
    for (const d of [-1, 1]) m.beam(steel, [12 * s, 3.58, d], [9.9 * s, 5.56, d], 0.12);
  }
}
function pedestrian(m) {
  m.box(0xe2cfb3, 0, -0.05, 0, 6.7, 0.085, 7);
  for (const s of [-1, 1]) {
    m.box(cream, s * 2.39, 0.27, 2.1, 1.62, 0.57, 1.1);
    m.ball(0x669544, s * 2.39, 0.7, 2.1, 0.74, 0.56, 0.52, 7);
    for (let i = 0; i < 7; i++) m.box(steel, s * (3.24 + i * 0.37), 0.75, 0, 0.066, 1.5, 0.06);
    m.box(steel, 4.34 * s, 1.48, 0, 2.28, 0.1, 0.1);
  }
  for (const s of [-1, 1]) {
    m.box(stone, 2.42 * s, 1.65, 0, 1.55, 3.3, 2.6);
    m.box(glass, 2.42 * s, 1.6, 0, 1.58, 1.31, 2.64);
    m.box(steel, 2.42 * s, 0.53, 0, 1.58, 1.06, 2.64);
  }
  m.box(blue, 0, 3.43, 0, 7.3, 0.63, 3.33);
  m.box(cream, 0, 3.81, 0, 7.5, 0.15, 3.45);
  bothSides(m, () => sign(m, "KUZEY YAYA KAPISI", 3.44, 1.69, 5, 0.33, cream));
}
