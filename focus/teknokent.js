import { pose } from "./world.js";
import { triangles } from "./campus-geometry.js";

// Facade references: https://www.antalyateknokent.com.tr/tr/firmalar
// OSM supplies the footprints. Bay depths and finishes are estimates from the photographs.
const white = 0xf5f4ef,
  trim = 0xe0dfd9,
  navy = 0x184884,
  walnut = 0x5c3934;
const slate = 0x304252,
  glass = [0x41617a, 0x588294, 0x375266, 0x668c9e];
const { atan2, cos, sin, hypot, PI } = Math;

function panel(m, color, x, y, z, w, h) {
  const l = x - w / 2,
    r = x + w / 2,
    t = y + h / 2,
    b = y - h / 2;
  m.face(color, [l, b, z], [r, b, z], [r, t, z], [l, t, z]);
}

// Each edge is a local street elevation, +Z facing away from the building.
function facade(m, a, b, build) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  m.at(pose((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, atan2(-dz, dx)), () => build(hypot(dx, dz)));
}

function shell(m, ring, height, color, front, detail) {
  const mesh = triangles(ring.flat());
  for (let i = 0; i < mesh.length; i += 3) {
    const top = (j) => [ring[mesh[j]][0], height, ring[mesh[j]][1]];
    m.face(0xa7afb4, top(i), top(i + 2), top(i + 1));
  }
  ring.forEach((a, i) =>
    facade(m, a, ring[(i + 1) % ring.length], (width) => {
      panel(m, color, 0, height / 2 - 0.08, 0, width, height + 0.16);
      if (i === front || width < 3) return;
      const floors = Math.floor(height / 3.8);
      for (let j = 0; j < floors; j++) {
        const y = 2.2 + j * 3.8;
        if (!detail) panel(m, glass[j % 4], 0, y, 0.025, width - 1.4, 1.5);
        else {
          const n = Math.ceil(width / 4.8),
            step = width / n;
          for (let k = 0; k < n; k++) {
            const x = (k + 0.5) * step - width / 2;
            panel(m, slate, x, y, 0.025, step * 0.72, 1.7);
            for (let s of [-1, 1]) panel(m, glass[(j + k) % 4], x + s * step * 0.17, y, 0.05, step * 0.32, 1.55);
          }
        }
      }
    })
  );
}

// Flat strokes keep the two-line signs readable without external fonts or a texture atlas.
const glyph = {
  A: "004880 2262",
  N: "00088088",
  T: "0888 4840",
  L: "080080",
  Y: "084488 4440",
  E: "88080080 0464",
  K: "0008 880480",
  O: "022060828668280602",
  R: "000868866404 4480",
  G: "86682806022060828444",
  U: "080220608288",
  Ğ: "86682806022060828444 2b4a6b",
  B: "000868866404 64826000",
  "-": "1474",
  1: "264840",
  2: "06286886840080"
};
function stroke(m, tint, x, y, u, v, z, w) {
  const d = w / (2 * hypot(u - x, v - y)),
    a = (y - v) * d,
    b = (u - x) * d;
  m.face(
    tint,
    [x - a - b, y - b + a, z],
    [u - a + b, v - b - a, z],
    [u + a + b, v + b - a, z],
    [x + a - b, y + b + a, z]
  );
}
function title(m, text, x, y, z, w, h, tint) {
  const step = w / text.length;
  for (const c of text) {
    if (c !== " ")
      for (const path of glyph[c].split(" ")) {
        let u, v;
        for (let i = 0; i < path.length; i += 2) {
          const a = x + ((parseInt(path[i], 16) - 4) * step) / 11;
          const b = y + ((parseInt(path[i + 1], 16) - 4) * h) / 8;
          if (i) stroke(m, tint, u, v, a, b, z, h * 0.13);
          u = a;
          v = b;
        }
      }
    x += step;
  }
}
function sign(m, name, y, z, width, detail, light = false) {
  m.at(pose(0, y, z, 0, 0, 0, width / 6), () => {
    m.box(light ? white : navy, 0, 0, 0, 6, 1.12, 0.14);
    if (!detail) return;
    m.face(white, [-3, -0.56, 0.08], [-2, -0.56, 0.08], [-1.55, 0.56, 0.08], [-3, 0.56, 0.08]);
    stroke(m, navy, -2.62, -0.28, -2.08, 0.39, 0.09, 0.061);
    stroke(m, 0x009aab, -2.3, -0.41, -2.08, 0.39, 0.09, 0.055);
    stroke(m, 0xc14b55, -2.76, 0.16, -2, -0.13, 0.1, 0.063);
    title(m, "ANTALYA TEKNOKENT", -1.35, 0.18, 0.1, 4.15, 0.29, light ? 0xbc4054 : white);
    title(m, name, 0.55 - (name.length - 1) * 0.123, -0.24, 0.1, name.length * 0.246, 0.236, light ? navy : white);
  });
}
function doors(m, w, z, detail, frame, pane) {
  m.box(frame, 0, 1.46, z, w, 2.92, 0.09);
  if (detail) {
    m.box(slate, 0, 0.06, z + 0.33, w + 0.22, 0.1, 0.66);
    m.box(frame, 0, 2.86, z + 0.08, w, 0.17, 0.22);
    m.box(0x1d2630, 0, 2.76, z + 0.13, 0.29, 0.1, 0.12);
  }
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const x = i * w / 4, width = w / 4 - 0.065;
    const d = z + (Math.abs(i) < 1 ? 0.094 : 0.055);
    panel(m, pane, x, 1.45, d, width, 2.6);
    if (!detail) continue;
    panel(m, 0x324453, x, 0.51, d + 0.01, width, 0.61);
    panel(m, frame, x, 2.39, d + 0.018, width, 0.064);
    panel(m, navy, x, 1.4, d + 0.02, width, 0.15);
    panel(m, trim, x, 1.38, d + 0.025, width * 0.54, 0.019);
    m.face(0x798e94, [x-width/2,1.78,d+0.01], [x+width/2,2.16,d+0.01],
      [x+width/2,2.28,d+0.01], [x-width/2,1.9,d+0.01]);
  }
}

// The pointed arch follows the ogee above the Uluğbey doors and curtain wall.
function arch(m, x, y, z, w, h, rise, color, frame, pointed) {
  const profile = pointed
    ? [
        [0, 1],
        [0.14, 0.73],
        [0.28, 0.62],
        [0.62, 0.51],
        [0.79, 0.44],
        [0.92, 0.29],
        [1, 0]
      ]
    : [
        [0, 1],
        [0.38, 0.924],
        [0.707, 0.707],
        [0.924, 0.38],
        [1, 0]
      ];
  panel(m, color, x, y + h / 2, z, w, h);
  for (const s of [-1, 1]) {
    const r = (s * w) / 2;
    panel(m, frame, x + r, y + h / 2, z + 0.023, 0.17, h);
    for (let i = 1; i < profile.length; i++) {
      const [a, b] = profile[i - 1],
        [c, d] = profile[i];
      const l = x + a * r,
        u = x + c * r,
        t = y + h;
      if (d) m.face(color, [l, t, z], [l, t + b * rise, z], [u, t + d * rise, z], [u, t, z]);
      else m.face(color, [l, t, z], [l, t + b * rise, z], [u, t, z]);
      stroke(m, frame, l, t + b * rise, u, t + d * rise, z + 0.025, 0.16);
    }
  }
}

function hedge(m, x, z, length, detail) {
  m.box(0x285842, x, 0.37, z, 1.2, 0.77, length);
  if (detail)
    for (let j = 1; j < length; j += 1.5)
      m.ball(j % 3 === 1 ? 0x527d3c : 0x649548, x, 0.77, z - length / 2 + j, 0.65, 0.45, 0.89, 5);
}

function ulugbey(m, ring, detail) {
  // The outer ends of both wings descend in three terraces.
  const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
  const end = (i, j, f) => mix(ring[i], ring[j], f);
  const core = [
    end(0, 1, (0.62 * 2) / 3),
    ...ring.slice(1, 7),
    end(7, 6, (0.62 * 2) / 3),
    end(8, 9, 2 / 3),
    ring[9],
    ring[10],
    end(11, 10, 2 / 3)
  ];
  shell(m, core, 15.9, white, 9, false);
  for (const side of [-1, 1]) {
    const rear = (f) => (side === 1 ? end(0, 1, f * 0.62) : end(7, 6, f * 0.62));
    const face = (f) => (side === 1 ? end(11, 10, f) : end(8, 9, f));
    for (let i = 0; i < 2; i++) {
      const a = i / 3,
        b = (i + 1) / 3;
      let slab = [rear(a), rear(b), face(b), face(a)];
      if (side === -1) slab = [slab[1], slab[0], slab[3], slab[2]];
      shell(m, slab, 7.9 + i * 4, white, 2, false);
    }
    const a = face(0),
      b = face(1);
    facade(m, side === 1 ? b : a, side === 1 ? a : b, (width) => {
      for (let i = 0; i < 3; i++) {
        const x = (side * (1 - i) * width) / 3,
          h = 7.9 + i * 4;
        m.box(white, x, h / 2, 0.064, width / 3, h, 0.16);
        arch(m, x, 1, 0.165, 3.25, 1.25, 1.56, 0x304658, walnut, false);
        if (detail) {
          panel(m, walnut, x, 2.24, 0.225, 3.24, 0.11);
          panel(m, walnut, x, 1.62, 0.225, 0.105, 1.25);
          m.box(trim, x, 0.5, 0.14, width / 3, 0.98, 0.2);
          m.box(white, x, h, 0.1, width / 3 + 0.04, 0.16, 0.43);
        }
        for (let j = 0; j <= i; j++) {
          const y = 5.9 + j * 3.92;
          panel(m, walnut, x, y, 0.18, 3.13, 2.15);
          for (let k = -1; k <= 1; k++) panel(m, glass[(j + k + 3) % 4], x + k * 0.91, y, 0.21, 0.81, 1.74);
          if (detail) m.box(walnut, x, y - 1.07, 0.23, 3.22, 0.12, 0.34);
        }
        if (detail && i < 2) {
          m.box(white, x, h + 0.48, -0.04, width / 3, 0.93, 0.18);
          m.box(walnut, x, h + 0.97, -0.04, width / 3, 0.066, 0.19);
        }
      }
    });
  }
  facade(m, ring[9], ring[10], () => {
    m.lathe(
      walnut,
      0,
      15.9,
      -7.6,
      [
        [7.3, 0],
        [7.3, 3.6]
      ],
      8
    );
    m.lathe(
      0x763e3b,
      0,
      19.5,
      -7.6,
      [
        [7.9, 0],
        [7.9, 0.27],
        [4, 0.57]
      ],
      8
    );
    if (detail)
      for (let i = 0; i < 8; i++) {
        const a = (PI * (i + 0.5)) / 4;
        m.at(pose(6.8 * sin(a), 17.62, -7.6 + 6.8 * cos(a), a), () => {
          for (let j = -2; j <= 2; j++) panel(m, glass[(i + j + 4) % 4], j * 1.09, 0, 0, 1, 3.23);
        });
      }
    arch(m, 0, 4.8, 0.091, 5.55, 6.9, 2.54, 0x3898be, slate, true);
    panel(m, slate, 0, 8.25, 0.11, 5.55, 6.9);
    for (let j = 0; j < 5; j++)
      for (let i = -2; i <= 2; i++)
        panel(
          m,
          [0x4291b0, 0x4c9bb9, 0x56aac4, 0x4893ad][(i + 3 * j + 2) % 4],
          i * 1.1,
          5.49 + j * 1.38,
          0.13,
          1.065,
          1.34
        );
    for (let i = -2; i <= 2; i++) {
      const h = i === 0 ? 2.46 : Math.abs(i) === 1 ? 1.4 : 0.99;
      panel(m, slate, i * 1.1, 11.7 + h / 2, 0.13, 0.035, h);
    }
    m.box(0xb6a593, 0, 2, 0.24, 6.9, 4.14, 0.44);
    if (detail)
      for (let j = 0; j < 9; j++)
        for (let i = -6; i <= 6; i++) {
          const x = i * 0.502 + (j % 2) * 0.16;
          if (Math.abs(x) < 2.49) continue;
          panel(m, [0xc4b29a, 0xeddfce, 0xdbccba][(i + j + 6) % 3], x, 0.22 + j * 0.435, 0.475, 0.475, 0.41);
        }
    arch(m, 0, 0, 0.5, 4.77, 2.13, 1.95, 0x362d29, walnut, true);
    doors(m, 4.17, 0.55, detail, 0xb6996e, 0x795839);
    sign(m, "AR-GE 2 ULUĞBEY", 4.49, 0.6, 6.95, detail);
    sign(m, "AR-GE 2", 15.04, 0.18, 5.52, detail, true);
    m.box(0xb4b6b6, 0, -0.086, 17.1, 32, 0.095, 27.5);
    for (const s of [-1, 1]) {
      m.box(0x9ea7ae, s * 11.45, -0.064, 21.9, 5, 0.082, 16.2);
      for (let i = 0; i <= 6; i++) m.box(white, s * 11.45, -0.014, 13.8 + i * 2.7, 4.96, 0.013, 0.083);
    }
    for (let i = 0; i < 7; i++) m.box(0xe6d6bd, 0, -0.048 + i * 0.017, 3.94 - i * 0.46, 9.1 - i * 0.35, 0.068, 0.46);
    for (const s of [-1, 1]) {
      hedge(m, s * 4.95, 3.77, 4.3, detail);
      hedge(m, s * 8.03, 7.53, 3.9, detail);
      if (detail) {
        m.lathe(
          0x8f643b,
          s * 11.5,
          0,
          11,
          [
            [0.19, 0],
            [0.12, 3.27]
          ],
          7
        );
        for (let i = 0; i < 12; i++) {
          const a = i * 2.4,
            x = s * 11.5,
            r = 1.68 + 0.396 * sin(i);
          const pt = (u, v, h) => [x + u * cos(a) - v * sin(a), h, 11 + u * sin(a) + v * cos(a)];
          const c = i % 2 ? 0x42804c : 0x709941;
          m.face(c, pt(0, 0, 3.08), pt(0.96, -0.32, 3.95), pt(r, 0, 3 + sin(i)), pt(0.96, 0.32, 3.95));
        }
      }
    }
  });
}

function researchOne(m, ring, detail) {
  shell(m, ring, 11.9, trim, 2, detail);
  facade(m, ring[2], ring[3], (width) => {
    const unit = width / 25;
    if (detail) {
      for (let i = -12; i <= 12; i++) panel(m, 0xa9a9a7, i * unit, 5.95, 0.016, 0.025, 11.9);
      for (let i = 1; i < 12; i++) panel(m, 0xa9a9a7, 0, i, 0.016, width, 0.022);
    }
    for (let floor = 0; floor < 3; floor++) {
      const y = 2.07 + floor * 3.66;
      for (let center of [-9, -4, 0, 4, 9]) {
        if (floor === 0 && center === 0) continue;
        const n = Math.abs(center) === 9 ? 5 : 3;
        panel(m, slate, center * unit, y, 0.04, n * unit, 1.59);
        for (let i = 0; i < n; i++)
          panel(m, glass[(floor + i) % 4], (center + i - (n - 1) / 2) * unit, y, 0.065, unit - 0.057, 1.49);
      }
    }
    doors(m, 4, 0.1, detail, trim, 0x534c44);
    m.box(slate, 0, 3.03, 1.25, 8.9, 0.24, 2.68);
    sign(m, "AR-GE 1", 3.71, 2.46, 6.28, detail);
    m.box(0xb6b7b4, 0, -0.068, 12, 32, 0.1, 16);
    m.box(0xd9c5ac, 0, -0.057, 3.59, 4.9, 0.11, 7.2);
    for (const s of [-1, 1]) {
      if (detail) {
        m.box(slate, s * 11.1, 12.22, 0, 0.13, 0.67, 0.11);
        m.box(0x494e55, s * 11.1, 12.56, 0, 0.55, 0.43, 0.23);
        panel(m, white, s * 11.1, 12.56, 0.13, 0.41, 0.3);
        for (let i = 0; i < 5; i++) {
          const x = s * (3.41 + 1.64 * i);
          m.ball(0x397142, x, 0.36, 2.92, 0.69, 0.52, 0.63, 6);
          for (let j = 0; j < 4; j++)
            m.ball(
              j % 2 ? 0xffb8b6 : 0xd95074,
              x + 0.4 * sin(j * 2),
              0.77,
              2.92 + 0.42 * cos(j * 2),
              0.127,
              0.14,
              0.12,
              4
            );
        }
      }
      // Green sail carports and painted bays leave the axis to the lobby open.
      m.at(pose(s * 9.08, 0, 7.84), () => {
        m.at(pose(0, 3.18, 0, 0, 0, s * 0.123), () => m.box(0x247355, 0, 0, 0, 9.55, 0.12, 5.01));
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            const h = 3.11 + i * s * 0.541;
            m.box(white, 4.35 * i, h / 2, 2.32 * j, 0.1, h, 0.1);
            if (detail) m.beam(white, [i * 4.35, h - 0.78, j * 2.32], [i * 3.47, h, j * 2.32], 0.053, 0.053, 4);
          }
        for (let i = -2; i <= 2; i++) m.box(white, i * 2.39, 0, 0, 0.079, 0.01, 4.91);
      });
    }
  });
}

function researchFour(m, ring, detail) {
  // The anonymous university footprint by the south car park is a tentative match.
  shell(m, ring, 21, slate, 6, detail);
  facade(m, ring[6], ring[7], (w) => {
    m.box(trim, 0, 2.45, 0.24, w, 4.9, 0.5);
    m.box(0x4b4e56, -6.87, 12.15, 1.35, 12.63, 24.3, 2.61);
    m.box(slate, 0, 22, -12, w * 0.75, 2, 20);
    m.box(trim, 0, 23, -12, w * 0.79, 0.23, 20.25);
    for (const y of [5, 9, 17, 21]) m.box(trim, 0, y, 0.47, w + 0.4, 0.38, 2.46);
    for (let i = -23; i <= 23; i++) {
      if (i < 0 && i > -14) continue;
      for (let j = 0; j < 4; j++) panel(m, glass[(i + j + 24) % 4], i, 7 + 4 * j, 0.11, 0.91, 3.73);
      if (detail) m.box(0x8f8782, i - 0.49, 13, 0.84, 0.123, 15.81, 1.29);
    }
    m.box(slate, 3.8, 2.26, 0.53, 9, 4.47, 0.15);
    m.at(pose(3.8, 0, 0), () => doors(m, 5, 0.69, detail, slate, 0x456476));
    m.box(trim, 3.8, 4.49, 2.31, 14.5, 0.2, 4.68);
    for (const s of [-1, 1]) m.box(slate, 3.8 + s * 6.8, 2.2, 4.28, 0.13, 4.5, 0.13);
    if (detail) {
      stroke(m, 0xdcbcb1, -11.68, 20.8, -10.59, 22.42, 2.7, 0.116);
      stroke(m, 0xdcbcb1, -11.05, 20.5, -10.59, 22.42, 2.7, 0.117);
      stroke(m, 0xdcbcb1, -12.11, 21.68, -10.39, 21.04, 2.71, 0.093);
      title(m, "ANTALYA", -9.62, 21.82, 2.69, 6.25, 0.79, 0xdcbcb1);
      title(m, "TEKNOKENT", -9.72, 20.76, 2.69, 6.3, 0.66, 0xdcbcb1);
      title(m, "ANTALYA TEKNOKENT", 0.51, 4.89, 4.61, 7.15, 0.49, 0x815444);
    }
    m.box(0xd7d3c7, 3.8, -0.081, 5.4, 9.85, 0.12, 10.8);
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const x = 3.8 + s * 5.53,
          z = 1.8 + i * 2.35;
        m.lathe(
          0x567a39,
          x,
          0,
          z,
          [
            [0.37, 0],
            [0.52, 0.84],
            [0.23, 2.55],
            [0, 3.2]
          ],
          6
        );
        if (detail) m.ball(0x7eab55, x, 0.52, z + 0.91, 0.39, 0.59, 0.41, 5);
        if (detail && i % 2) {
          m.box(slate, x - s, 0.32, z, 0.19, 0.66, 0.19);
          m.box(0xf5e7cb, x - s, 0.72, z, 0.182, 0.13, 0.182);
        }
      }
  });
}

export function teknokent(m, b, detail) {
  const build =
    b.id === 1061453254 ? ulugbey : b.id === 431240533 ? researchOne : b.id === 1550598368 ? researchFour : null;
  if (!build) return false;
  const ring = [];
  for (let i = 0; i < b.p.length; i += 2) ring.push([b.p[i], b.p[i + 1]]);
  m.at(pose(0, 1.02, 0), () => build(m, ring, detail));
  return true;
}
