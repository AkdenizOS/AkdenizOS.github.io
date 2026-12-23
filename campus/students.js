import { plainLook, wearerKey, wearing } from "./appearance.js";
import { sign } from "./campus-models.js";
import { chassis, controls, rigs } from "./vehicles.js";
import { clamp, cross, multiply, pose, unit } from "./world.js";
export const colors = [0xe93736, 0x008d94, 0xffb017, 0x6055d4, 0x49a64a, 0xc94b95, 0x2674e5, 0xf86b2f,
  0x0fbaa2, 0xad65e3, 0x8bab1d, 0xcb335d, 0x328fcb, 0xbc6d30, 0x354991, 0xe385ac,
  0x45795e, 0x9764a4, 0xd39a46, 0x61778e];

const { PI, abs, cos, sin, acos, atan2, hypot } = Math;
const ink = 0x172239,
  canvas = 0xfff5df,
  brass = 0xf8b24e;
const skinTones = [0xe2a072, 0xf3b982, 0xaf6446, 0xe69b69, 0x945338, 0xffc699, 0xd68853, 0xc5875f];
const hairTones = [0x412a2d, 0x532f23, 0x272231, 0x22212c, 0x251929, 0x9e4727, 0x392128, 0x2f2128];
// NPCs share a fixed set of [body type, clothing colour] pairs.
export const npcOutfits = [
  [8, 0xe58c2d], [9, 0x16826e], [10, 0xcc4b63],
  [11, 0x20212c], [12, 0xf3e5cb], [13, 0x262934],
  [2, 0x6879bd], [5, 0x34979a], [6, 0x9f4f35]
];
const heights = [1.8, 1.73, 1.76, 1.81, 1.78, 1.72, 1.82, 1.75, 1.79, 1.83, 1.74, 1.78, 1.82, 1.73];

const mix = (a, b, f) => a + (b - a) * f;
const tone = (color, by) =>
  [16, 8, 0].reduce((out, s) => out | (clamp(Math.round(((color >> s) & 255) * by), 0, 255) << s), 0);
// Trims stay readable on both pale and near-black cloth.
const trim = (color) => (((color >> 16) & 255) + ((color >> 8) & 255) + (color & 255) < 200 ? tone(color, 1.7) : tone(color, 0.78));

// Sections run from bottom to top as [height, half width, half depth, z, colour of the band above].
// Softness 1 is an ellipse. Lower values square off the outline.
function loft(m, color, sections, sides = 8, x = 0, soft = 1) {
  let last, shade = color;
  for (const [y, w, d, z = 0, next] of sections) {
    const ring = [];
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) * 2 * PI) / sides, s = sin(a), c = cos(a);
      ring.push([x + w * Math.sign(s) * abs(s) ** soft, y, z + d * Math.sign(c) * abs(c) ** soft]);
    }
    if (last) for (let i = 0, j = sides - 1; i < sides; j = i++) m.face(shade, last[j], last[i], ring[i], ring[j]);
    shade = next ?? shade;
    if (!last) m.face(shade, ...ring);
    last = ring;
  }
  m.face(shade, ...last);
}

// Depth of a loft's front at a point, so prints and seams follow the cloth.
function front(sections, x, y, soft = 1) {
  let i = 1;
  while (i < sections.length - 1 && sections[i][0] < y) i++;
  const [a, b] = [sections[i - 1], sections[i]];
  const f = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  const [w, d, z] = [1, 2, 3].map((k) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * f);
  return z + d * Math.max(0, 1 - (abs(x) / w) ** (2 / soft)) ** (soft / 2);
}

// A flat strip along [x, y, z, half width]. Its outer side is side × direction.
function band(m, color, path, width, thick, side = [1, 0, 0]) {
  let last;
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], p = path[i];
    const n = unit(cross(side, [b[0] - a[0], b[1] - a[1], b[2] - a[2]])), w = p[3] ?? width;
    const edge = (u, v) => [p[0] + side[0] * w * u + n[0] * v, p[1] + side[1] * w * u + n[1] * v, p[2] + side[2] * w * u + n[2] * v];
    const ring = [edge(-1, 0), edge(-0.8, thick), edge(0.8, thick), edge(1, 0)];
    if (last) for (let j = 1; j < 4; j++) m.face(color, last[j - 1], last[j], ring[j], ring[j - 1]);
    last = ring;
  }
  m.face(color, ...last);
}

// A tapering lock of hair lying on the skull, ridged along the middle.
function lock(m, color, path, thick = 0.016) {
  let last;
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], p = path[i];
    const out = unit([p[0], p[1] - 0.14, p[2]]);
    const side = unit(cross(out, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
    const ring = [-1, 0, 1].map((u) => p.slice(0, 3).map((v, k) => v + side[k] * u * p[3] + (u ? 0 : out[k] * thick * (i && i < path.length - 1 ? 1 : 0.3))));
    if (last) for (let j = 1; j < 3; j++) m.face(color, last[j - 1], last[j], ring[j], ring[j - 1]);
    last = ring;
  }
}

const skull = [
  [0.006, 0.024, 0.022, 0.052],
  [0.022, 0.048, 0.046, 0.041],
  [0.052, 0.077, 0.077, 0.021],
  [0.092, 0.101, 0.101, 0.002],
  [0.172, 0.106, 0.105, 0],
  [0.216, 0.087, 0.088, -0.002]
];
const columns = 14;
// A shell around the skull. The hem lists how low each column hangs from forehead to nape,
// which gives one mesh its hairline, sideburns and neckline.
function shell(m, color, hem, puff, top, rows, stripe) {
  let last;
  for (let k = -1; k < rows.length; k++) {
    const ring = [];
    for (let i = 0; i < columns; i++) {
      const a = ((i + 0.5) * 2 * PI) / columns, low = hem[Math.min(i, columns - 1 - i)];
      const y = low + (top - low) * (rows[k] ?? 0);
      const rise = clamp((y - 0.14) / (top - 0.14), 0, 1);
      const r = k < 0 ? 0.1 - Math.max(0, 0.1 - y) * 0.45 : (0.107 + puff) * Math.sqrt(1 - rise ** 3) - Math.max(0, 0.11 - y) * 0.3;
      ring.push([r * sin(a), y, r * cos(a) - 0.002]);
    }
    if (last) for (let i = 0, j = columns - 1; i < columns; j = i++)
      m.face(k === stripe ? brass : k ? color : tone(color, 0.8), last[j], last[i], ring[i], ring[j]);
    last = ring;
  }
  m.face(color, ...last);
}
const around = (a, y, r, w) => [r * sin(a), y, r * cos(a), w];

function eyes(m, skin, hair, iris, closed) {
  const oval = (color, x, y, z, w, h, n) =>
    m.face(color, ...Array.from({ length: n }, (_, i) => [x + w * sin(((i + 0.5) * 2 * PI) / n), y + h * cos(((i + 0.5) * 2 * PI) / n), z]));
  for (const d of [-1, 1])
    m.at(pose(d * 0.0445, 0.126, 0.0925, d * 0.449), () => {
      if (closed) oval(tone(skin, 0.9), 0, -0.001, 0.002, 0.0205, 0.019, 8);
      else {
        oval(0xfffaf2, 0, -0.001, 0.002, 0.0205, 0.0205, 8);
        oval(iris, -d * 0.003, -0.001, 0.0032, 0.0135, 0.0175, 8);
        oval(0x1b1420, -d * 0.003, -0.001, 0.0044, 0.0085, 0.0118, 6);
        m.face(0xffffff, [0.0035, 0.0045, 0.0056], [0.0095, 0.0045, 0.0056], [0.0095, 0.0115, 0.0056], [0.0035, 0.0115, 0.0056]);
      }
      const lid = closed ? -0.012 : 0.0165, bow = closed ? -0.003 : 0.0055;
      band(m, 0x24171f, [[-0.0215, lid - bow, 0.002, 0.0025], [-0.009, lid + bow * 0.4, 0.002, 0.0032], [0.009, lid + bow * 0.4, 0.002, 0.0032], [0.0215, lid - bow, 0.002, 0.0025]], 0.003, 0.004, [0, -1, 0]);
      band(m, tone(hair, 0.85), [[-d * 0.02, 0.0335, 0.0015, 0.0055], [d * 0.004, 0.0385, 0.0015, 0.005], [d * 0.023, 0.0335, 0, 0.0022]], 0.005, 0.005, [0, -d, 0]);
    });
}

function face(m, id, style, skin, hair, tint, fine, closed) {
  const ponytail = style === 1 || style === 7 || style === 10;
  const curls = style === 2 || style === 4;
  const cap = style === 6 || style === 9;
  const long = style === 5 || style === 8;
  const light = tone(hair, 1.32);
  loft(m, skin, fine ? skull : skull.filter((_, i) => i !== 1), columns);
  const lip = (x, y) => [x, y, front(skull, x, y) + 0.0012];
  if (fine) {
    eyes(m, skin, hair, [0x6b3d22, 0x3f6b4c, 0x54301d, 0x4a2c1c, 0x4d2b1a, 0x2f6d8c, 0x553321, 0x5e3820][id % 8], closed);
    // Bridge, wings and underside of the nose.
    const tip = [0, 0.092, 0.123], bridge = [0, 0.134, 0.101], base = [0, 0.083, 0.099];
    for (const d of [-1, 1]) {
      const wing = [d * 0.0155, 0.088, 0.097];
      m.face(tone(skin, 1.04), bridge, wing, tip);
      m.face(tone(skin, 0.86), wing, base, tip);
      loft(m, skin, [[0.083, 0.008, 0.011, 0.004], [0.104, 0.016, 0.018, 0], [0.13, 0.017, 0.021, -0.004], [0.147, 0.007, 0.011, -0.005]], 6, d * 0.108);
      m.face(tone(skin, 0.76), [d * 0.121, 0.099, 0.0125], [d * 0.1255, 0.105, -0.004], [d * 0.127, 0.13, -0.007], [d * 0.121, 0.135, 0.009]);
      m.face(tone(skin, 0.94), ...[[0.062, 0.098], [0.075, 0.09], [0.071, 0.078], [0.056, 0.077], [0.049, 0.088]].map(([x, y]) => lip(x * d, y)));
    }
    const smile = [[-0.029, 0.067, 0.0015], [-0.0145, 0.0605, 0.004], [0.0145, 0.0605, 0.004], [0.029, 0.067, 0.0015]];
    for (let i = 1; i < 4; i++) {
      const [a, b] = [smile[i - 1], smile[i]];
      m.face(0x853731, lip(a[0], a[1] - a[2]), lip(b[0], b[1] - b[2]), lip(b[0], b[1] + b[2] * 0.5), lip(a[0], a[1] + a[2] * 0.5));
    }
    m.face(tone(skin, 0.87), lip(-0.011, 0.0525), lip(0.011, 0.0525), lip(0.008, 0.0485), lip(-0.008, 0.0485));
  } else
    for (const d of [-1, 1]) {
      m.at(pose(d * 0.0445, 0.126, 0.0925, d * 0.449), () => {
        m.face(0xfffaf2, [-0.019, -0.019, 0.004], [0.019, -0.019, 0.004], [0.019, 0.016, 0.004], [-0.019, 0.016, 0.004]);
        m.face(0x291c2b, [-0.012 - d * 0.003, -0.018, 0.009], [0.012 - d * 0.003, -0.018, 0.009], [0.014 - d * 0.003, 0.019, 0.009], [-0.014 - d * 0.003, 0.019, 0.009]);
        m.face(hair, [-0.021, 0.029, 0.006], [0.021, 0.029, 0.006], [0.021, 0.038, 0.006], [-0.021, 0.038, 0.006]);
      });
      m.box(skin, d * 0.109, 0.115, -0.002, 0.03, 0.055, 0.034);
    }

  const rows = fine ? [0, 0.4, 0.72, 0.93] : [0, 0.55, 0.93];
  if (cap) {
    shell(m, hair, [0.19, 0.19, 0.118, 0.15, 0.083, 0.05, 0.045], 0.011, 0.26, [0, 0.7]);
    shell(m, tint, [0.184, 0.18, 0.174, 0.17, 0.168, 0.166, 0.166], 0.021, 0.298, rows);
    const brim = (y, color) => {
      const arc = [-1.12, -0.6, 0, 0.6, 1.12].map((a) => [
        [0.125 * sin(a), 0.186 + y - 0.005 * a * a, 0.125 * cos(a)],
        [0.137 * sin(a), 0.182 + y - 0.03 * a * a, 0.11 + 0.112 * cos(a) ** 0.6]
      ]);
      for (let i = 1; i < arc.length; i++) m.face(color, arc[i - 1][0], arc[i - 1][1], arc[i][1], arc[i][0]);
    };
    brim(0, tint);
    if (fine) {
      brim(-0.005, tone(tint, 0.7));
      loft(m, tone(tint, 0.75), [[0.288, 0.013, 0.013], [0.3, 0.008, 0.008]], 6);
      for (const a of [-0.9, 0, 0.9, 2.24, 3.14, 4.04])
        lock(m, tone(tint, 0.84), [around(a, 0.184, 0.13, 0.003), around(a, 0.235, 0.116, 0.003), around(a, 0.29, 0.03, 0.003)], 0.002);
    }
    m.at(pose(0, 0.222, 0.125, 0, -0.32), () => m.box(canvas, 0, 0, 0, 0.056, 0.036, 0.008));
  } else if (curls) {
    shell(m, hair, [0.2, 0.193, 0.128, 0.15, 0.08, 0.05, 0.045], 0.018, 0.268, [0, 0.5, 0.9]);
    const count = fine ? 15 : 9;
    for (let i = 0; i < count; i++) {
      // A golden-angle spiral spreads the curls evenly over the crown.
      const a = 2.4 * i, f = (i + 0.5) / count, r = 0.118 * Math.sqrt(f);
      const y = 0.272 - 0.078 * f * f + 0.008 * sin(5 * i), size = 0.037 + 0.007 * sin(3 * i);
      m.ball(i % 3 ? hair : light, r * sin(a), y, r * cos(a) - 0.004, size * (fine ? 1 : 1.35), size * 0.95, size * (fine ? 1 : 1.35), fine ? 6 : 5);
    }
  } else {
    const nape = long || ponytail ? 0.02 : 0.05;
    shell(m, hair, [0.2, 0.196, ponytail ? 0.14 : 0.112, 0.152, 0.085, nape, nape], style === 12 ? 0.012 : 0.02, style === 12 ? 0.258 : 0.272, rows);
    // The fringe sweeps from a parting on the wearer's right, widest over the brow.
    const sweep = style === 3 || style === 8 || style === 5 ? 1 : style === 13 ? 0.35 : 0.7;
    const strands = fine ? 5 : 2;
    if (style !== 12)
      for (let i = 0; i < strands; i++) {
        const f = i / (strands - 1), start = -0.75 + 0.5 * f, end = start + sweep * (0.75 + 0.75 * f);
        const fall = 0.176 - 0.004 * f + (style === 13 ? 0.028 : 0) + (i % 2) * 0.008;
        lock(m, i % 2 ? light : hair, [
          around(start, 0.268, 0.05, 0.022),
          around(start + (end - start) * 0.35, 0.246 + (style === 13 ? 0.018 : 0), 0.112, fine ? 0.031 : 0.05),
          around(start + (end - start) * 0.75, 0.212 + (style === 13 ? 0.02 : 0), 0.132, fine ? 0.026 : 0.045),
          around(end, fall, 0.119, 0.004)
        ], 0.013);
      }
    if (fine && style !== 12)
      for (const [a, y] of [[2.1, 0.12], [2.65, 0.085], [3.2, 0.095], [3.75, 0.08], [4.3, 0.125]])
        lock(m, a > 3 && a < 3.5 ? light : hair, [around(a + 0.12, 0.262, 0.06, 0.022), around(a + 0.06, 0.215, 0.119, 0.032), around(a, 0.15, 0.13, 0.026), around(a - 0.05, y, 0.12, 0.004)], 0.01);
    if (ponytail) {
      loft(m, tint, [[0.178, 0.024, 0.024, -0.134], [0.2, 0.029, 0.029, -0.14], [0.216, 0.022, 0.022, -0.137]], 7);
      loft(m, hair, [[-0.02, 0.007, 0.007, -0.168], [0.03, 0.03, 0.025, -0.178, light], [0.1, 0.043, 0.036, -0.18, hair], [0.165, 0.038, 0.034, -0.168], [0.205, 0.022, 0.024, -0.15]], fine ? 7 : 5);
    } else if (long) {
      loft(m, hair, [[-0.05, 0.098, 0.036, -0.082], [-0.01, 0.121, 0.052, -0.07], [0.07, 0.128, 0.078, -0.046], [0.16, 0.127, 0.104, -0.021], [0.21, 0.112, 0.1, -0.018]], fine ? 10 : 8);
      for (const d of [-1, 1]) {
        lock(m, hair, [[d * 0.06, 0.245, 0.07, 0.02], [d * 0.114, 0.18, 0.062, 0.028], [d * 0.125, 0.08, 0.048, 0.027], [d * 0.115, -0.045, 0.052, 0.008]], 0.018);
        if (fine) lock(m, light, [[d * 0.09, 0.24, 0.03, 0.018], [d * 0.128, 0.17, 0.02, 0.026], [d * 0.138, 0.06, 0.012, 0.026], [d * 0.122, -0.06, 0.02, 0.006]], 0.014);
      }
    }
  }
  if (id === 3 || id === 8 || id === 11) {
    for (const d of [-1, 1]) {
      m.at(pose(d * 0.0455, 0.124, 0.108, d * 0.3), () => {
        const rim = (s, i) => [0.033 * s * Math.sign(cos(i)) * abs(cos(i)) ** 0.6, 0.027 * s * Math.sign(sin(i)) * abs(sin(i)) ** 0.6, s > 1 ? 0 : 0.003];
        const corners = fine ? 8 : 4;
        for (let i = 0; i < corners; i++) {
          const a = ((i + 0.5) * 2 * PI) / corners, b = a + (2 * PI) / corners;
          m.face(ink, rim(1.12, a), rim(1.12, b), rim(0.9, b), rim(0.9, a));
        }
      });
      if (fine) band(m, ink, [[d * 0.079, 0.134, 0.096], [d * 0.118, 0.136, 0.005]], 0.004, 0.003, [0, -d, 0]);
    }
    m.box(ink, 0, 0.128, 0.1185, 0.022, 0.006, 0.006);
  }
}

// Shoulder straps lie on the chest, cross the shoulder and return under the arm.
function straps(m, color, buckle, wide, fine) {
  for (const d of [-1, 1]) {
    band(m, color, [
      [d * 0.158, 0.11, -0.1, 0.01], [d * 0.18, 0.165, 0.01, 0.009], [d * 0.158, 0.23, 0.083, wide * 0.8], [d * 0.14, 0.33, 0.112], [d * 0.13, 0.43, 0.111],
      [d * 0.124, 0.5, 0.074], [d * 0.12, 0.532, 0.01], [d * 0.12, 0.525, -0.06], [d * 0.12, 0.47, -0.125]
    ].filter((_, i) => fine || i % 2 === 0 || i === 3), wide, 0.013);
    m.at(pose(d * 0.146, 0.302, 0.12, d * 0.35, -0.2), () => m.box(buckle, 0, 0, 0, 0.047, 0.026, 0.012));
  }
}

function laptopBag(m, fine) {
  const black = 0x171a25, seam = 0x393e50, lime = 0xbdda40;
  straps(m, black, seam, 0.027, fine);
  loft(m, black, [[0.021, 0.16, 0.075, -0.2], [0.058, 0.186, 0.1, -0.206], [0.43, 0.186, 0.1, -0.206], [0.495, 0.16, 0.082, -0.2], [0.522, 0.1, 0.05, -0.19]], fine ? 12 : 8, 0, 0.5);
  loft(m, 0x292d3b, [[0.04, 0.15, 0.03, -0.3], [0.06, 0.164, 0.044, -0.302], [0.42, 0.164, 0.042, -0.302], [0.45, 0.145, 0.026, -0.298]], 8, 0, 0.45);
  loft(m, black, [[0.055, 0.146, 0.022, -0.338], [0.075, 0.156, 0.032, -0.34], [0.22, 0.156, 0.03, -0.34], [0.243, 0.144, 0.016, -0.336]], 8, 0, 0.45);
  m.at(pose(0, 0, 0, PI), () => sign(m, "MONSTER", 0.39, 0.3455, 0.253, 0.035, 0xeff3fb));
  m.box(0x285db2, 0.193, 0.379, -0.201, 0.048, 0.03, 0.046);
  loft(m, 0x8db9d7, [[0.104, 0.047, 0.047, -0.201], [0.25, 0.05, 0.05, -0.201, 0x375693], [0.31, 0.05, 0.05, -0.201, 0x8db9d7], [0.335, 0.049, 0.049, -0.201], [0.368, 0.025, 0.025, -0.201]], fine ? 8 : 6, 0.193);
  loft(m, black, [[0.06, 0.06, 0.062, -0.201], [0.235, 0.064, 0.066, -0.201]], fine ? 8 : 6, 0.185, 0.6);
  if (!fine) return;
  for (const y of [0.249, 0.326]) {
    m.box(seam, 0, y, -0.344, 0.294, 0.008, 0.012);
    m.box(0x969eaa, 0.119, y - 0.014, -0.352, 0.009, 0.031, 0.009);
  }
  for (const d of [-1, 1]) m.beam(lime, [d * 0.068, 0.508, -0.19], [d * 0.043, 0.564, -0.19], 0.01, 0.01, 4);
  m.box(lime, 0, 0.563, -0.19, 0.094, 0.018, 0.022);
}

function backpack(m, tint, fabric, fine) {
  straps(m, ink, brass, 0.021, fine);
  loft(m, ink, [
    [0.08, 0.138, 0.07, -0.168], [0.108, 0.16, 0.092, -0.173], [0.15, 0.164, 0.095, -0.174, fabric],
    [0.36, 0.164, 0.092, -0.173], [0.42, 0.158, 0.088, -0.17, tone(fabric, 1.18)], [0.485, 0.128, 0.07, -0.164], [0.514, 0.075, 0.045, -0.158]
  ], fine ? 12 : 8, 0, 0.55);
  loft(m, tint, [[0.13, 0.112, 0.02, -0.268], [0.148, 0.124, 0.036, -0.27], [0.262, 0.124, 0.034, -0.27, tone(tint, 0.78)], [0.298, 0.112, 0.016, -0.266]], 8, 0, 0.45);
  loft(m, 0x50c7cd, [[0.15, 0.032, 0.032, -0.165], [0.3, 0.033, 0.033, -0.165], [0.318, 0.02, 0.02, -0.165, canvas], [0.342, 0.021, 0.021, -0.165]], fine ? 7 : 5, 0.176);
  m.box(0xc78048, 0, 0.388, -0.262, 0.081, 0.055, 0.009);
  if (!fine) return;
  loft(m, tone(fabric, 0.8), [[0.125, 0.04, 0.05, -0.165], [0.225, 0.043, 0.053, -0.165]], 7, 0.172, 0.7);
  m.box(canvas, 0, 0.266, -0.304, 0.21, 0.008, 0.006);
  m.box(brass, -0.083, 0.252, -0.308, 0.012, 0.034, 0.007);
  for (const d of [-1, 1]) {
    m.box(ink, d * 0.014, 0.389, -0.268, 0.009, 0.03, 0.005);
    // Compression straps pull the lid over the main pocket.
    band(m, ink, [[d * 0.1, 0.16, -0.262], [d * 0.102, 0.36, -0.254], [d * 0.096, 0.44, -0.24], [d * 0.08, 0.494, -0.205]], 0.009, 0.006, [-1, 0, 0]);
    m.box(brass, d * 0.101, 0.33, -0.263, 0.026, 0.018, 0.008);
  }
  band(m, ink, [[-0.04, 0.5, -0.15], [-0.032, 0.548, -0.15], [0.032, 0.548, -0.15], [0.04, 0.5, -0.15]], 0.011, 0.012, [0, 0, 1]);
}

function top(m, id, tint, skin, trousers, tee, varsity, commuter, fine) {
  const accent = trim(tint), hem = tee ? tint : varsity ? tint : accent;
  const cloth = [
    [commuter ? -0.093 : -0.014, commuter ? 0.196 : 0.18, commuter ? 0.132 : 0.122, 0, commuter ? accent : hem],
    [commuter ? -0.078 : 0.026, commuter ? 0.198 : 0.178, commuter ? 0.133 : 0.121, 0, tint],
    // The cloth blouses above the hem and draws in at the waist.
    [commuter ? 0.02 : 0.052, 0.192, 0.133, 0.002],
    [0.17, 0.177, 0.121, 0.001],
    [0.33, 0.196, 0.131, 0.003],
    [0.425, 0.203, 0.126, 0],
    [0.482, 0.19, 0.104, -0.004],
    [0.527, 0.116, 0.078, -0.006],
    [0.54, 0.07, 0.058, -0.002]
  ];
  const soft = 0.82;
  const on = (x, y, gap = 0.004) => [x, y, front(cloth, x, y, soft) + gap];
  loft(m, trousers, [[-0.1, 0.12, 0.09, -0.004], [-0.05, 0.172, 0.114, -0.002], [0.03, 0.166, 0.109]], fine ? 14 : 8, 0, soft);
  loft(m, tint, fine ? cloth : cloth.filter((_, i) => i !== 1 && i !== 6), fine ? 14 : 8, 0, soft);
  loft(m, skin, [[0.5, 0.056, 0.055, -0.004], [0.575, 0.05, 0.05, 0.004], [0.64, 0.052, 0.052, 0.014]], fine ? 9 : 6);
  // The collar stays open at the throat.
  loft(m, canvas, [[0.522, 0.104, 0.084, -0.003], [0.55, 0.084, 0.074, 0], [0.562, 0.073, 0.065, 0, tone(skin, 0.7)], [0.5605, 0.062, 0.055, 0.001]], fine ? 12 : 8);
  const patch = (color, x, y, w, h, gap) =>
    m.face(color, on(x - w / 2, y - h / 2, gap), on(x + w / 2, y - h / 2, gap), on(x + w / 2, y + h / 2, gap), on(x - w / 2, y + h / 2, gap));
  if (tee) {
    if (!commuter) {
      for (const d of [-1, 0, 1]) {
        patch(canvas, d * 0.0465, 0.386, 0.0465, 0.05, 0.005);
        patch(tint, d * 0.04, 0.386, 0.022, 0.023, 0.008);
      }
      if (fine) {
        // An untucked undershirt shows below the hem and the belt below that.
        loft(m, canvas, [[-0.034, 0.183, 0.128], [-0.008, 0.183, 0.127]], 14, 0, soft);
        patch(accent, 0.115, 0.075, 0.034, 0.022, 0.006);
      } else m.box(canvas, 0, -0.018, 0, 0.3, 0.024, 0.236);
    } else if (id === 12)
      for (const y of [0.37, 0.399, 0.428]) for (const d of [-1, 0, 1]) patch(0xb63d35, d * 0.052, y, 0.052, 0.018, 0.006);
  } else if (varsity) {
    band(m, canvas, [0.0, 0.052, 0.17, 0.33, 0.425, 0.482, 0.53].map((y) => on(0, y, 0)), 0.011, 0.006);
    m.at(pose(-0.082, 0, on(-0.082, 0.39)[2] + 0.008, -0.24), () => {
      if (fine) sign(m, "A", 0.392, 0, 0.075, 0.062, canvas);
      else m.box(canvas, 0, 0.392, 0, 0.036, 0.05, 0.005);
    });
    if (fine) {
      for (const y of [0.09, 0.19, 0.29, 0.38]) patch(accent, 0, y, 0.012, 0.012, 0.0085);
      loft(m, canvas, [[-0.002, 0.182, 0.125], [0.012, 0.181, 0.124]], 14, 0, soft);
      loft(m, accent, [[0.52, 0.112, 0.09, -0.003], [0.539, 0.097, 0.082, -0.001]], 12);
      for (const d of [-1, 1]) m.face(canvas, on(d * 0.075, 0.165), on(d * 0.115, 0.085), on(d * 0.126, 0.09), on(d * 0.086, 0.17));
    }
  } else {
    // A lined hood rests on the shoulders behind the neck.
    loft(m, tint, [[0.44, 0.075, 0.03, -0.112], [0.485, 0.128, 0.066, -0.085], [0.535, 0.137, 0.087, -0.056], [0.568, 0.113, 0.074, -0.044, accent], [0.558, 0.09, 0.055, -0.04]], fine ? 12 : 8);
    if (fine) {
      for (const d of [-1, 1]) {
        band(m, canvas, [on(d * 0.05, 0.525), on(d * 0.049, 0.482), on(d * 0.05, 0.425), on(d * 0.052, d > 0 ? 0.345 : 0.325)], 0.0045, 0.006);
        m.box(tone(canvas, 0.8), d * 0.052, d > 0 ? 0.338 : 0.318, on(d * 0.052, 0.33)[2] + 0.004, 0.012, 0.022, 0.01);
      }
      const pocket = [[-0.118, 0.066], [0.118, 0.066], [0.118, 0.1], [0.082, 0.172], [-0.082, 0.172], [-0.118, 0.1]];
      for (const [a, b] of [[-0.118, -0.041], [-0.041, 0.041], [0.041, 0.118]]) {
        const upper = (x) => (abs(x) > 0.1 ? 0.1 : 0.172), inner = (x) => clamp(x, -0.082, 0.082);
        m.face(tone(tint, 1.07), on(a, 0.064, 0.011), on(b, 0.064, 0.011), on(b, upper(b), 0.011), on(inner(b), 0.172, 0.011), on(inner(a), 0.172, 0.011), on(a, upper(a), 0.011));
      }
      for (const d of [-1, 1]) m.face(accent, on(d * 0.12, 0.1, 0.012), on(d * 0.083, 0.174, 0.012), on(d * 0.075, 0.172, 0.0125), on(d * 0.112, 0.096, 0.0125));
    } else patch(tone(tint, 0.98), 0, 0.12, 0.2, 0.1, 0.01);
  }
}

// Left and right limbs mirror one mesh. The thumb points forward and the palm faces the body.
function hand(m, skin, fine) {
  loft(m, skin, [[-0.32, 0.016, 0.037, 0.002], [-0.298, 0.0205, 0.041, 0.002], [-0.262, 0.0205, 0.034], [-0.236, 0.026, 0.029]], 6, 0, 0.8);
  const across = [0, 0, 1];
  if (!fine) {
    band(m, skin, [[0.006, -0.312, 0.002], [0, -0.348, 0.002], [-0.018, -0.374, 0.002]], 0.036, 0.014, across);
    band(m, skin, [[-0.006, -0.268, 0.036], [-0.018, -0.325, 0.052]], 0.01, 0.018, across);
    return;
  }
  for (let i = 0; i < 4; i++) {
    const z = -0.028 + i * 0.0195, reach = [0.047, 0.059, 0.063, 0.056][i];
    band(m, i % 2 ? skin : tone(skin, 0.95), [[-0.008, -0.312, z], [-0.012, -0.314 - reach * 0.5, z], [-0.027, -0.314 - reach, z, 0.007]], 0.0092, 0.016, across);
  }
  band(m, skin, [[-0.012, -0.262, 0.026, 0.012], [-0.019, -0.29, 0.046, 0.011], [-0.026, -0.325, 0.052, 0.008]], 0.011, 0.018, across);
}

function shoe(m, shorts, tint, fine) {
  const upper = shorts ? 0x23252f : canvas, sides = fine ? 10 : 8;
  loft(m, shorts ? 0x4a4c58 : 0xf2e4c8, [[-0.098, 0.065, 0.139, 0.056], [-0.076, 0.07, 0.146, 0.056, tint], [-0.069, 0.07, 0.145, 0.056, tone(upper, 0.93)], [-0.062, 0.066, 0.14, 0.056]], sides, 0, 0.8);
  loft(m, upper, [
    [-0.066, 0.066, 0.138, 0.055], [-0.042, 0.066, 0.132, 0.05], [-0.018, 0.06, 0.108, 0.03],
    [0.008, 0.052, 0.075, 0.002, shorts ? ink : tint], [0.036, 0.05, 0.06, -0.012], [0.044, 0.044, 0.053, -0.012]
  ], sides, 0, 0.88);
  if (!fine) return;
  // Tongue, laces, heel tab and the stripe on the outer side.
  band(m, shorts ? ink : tint, [[0, -0.026, 0.146], [0, -0.004, 0.106], [0, 0.026, 0.066], [0, 0.066, 0.046]], 0.024, 0.008, [-1, 0, 0]);
  for (let j = 0; j < 3; j++) {
    const y = 0.02 - j * 0.0145, z = 0.09 + j * 0.0215, w = 0.032 - j * 0.002;
    m.face(shorts ? 0x808498 : ink, [-w, y - 0.006, z + 0.006], [w, y - 0.006, z + 0.006], [w, y + 0.003, z - 0.006], [-w, y + 0.003, z - 0.006]);
  }
  band(m, shorts ? 0x808498 : ink, [[0, 0.034, -0.071], [0, -0.012, -0.078]], 0.015, 0.006);
  for (let j = 0; j < 2; j++) {
    const z = 0.025 + j * 0.028;
    m.face(shorts ? 0x808498 : tint, [0.069, -0.06, z + 0.024], [0.069, -0.06, z + 0.036], [0.063, -0.014, z + 0.004], [0.063, -0.014, z - 0.008]);
  }
}

// Near and distant wearers share proportions and colours, so the simpler mesh takes over unnoticed.
function outfit(r, slot, look, fine) {
  const { hairStyle, hairColor, clothes, clothesColor, bag } = wearing(look);
  const [id, ownTint] = npcOutfits[slot - colors.length] ?? [slot % skinTones.length, colors[slot]];
  const tint = clothesColor.color ?? ownTint, style = hairStyle.style ?? id;
  const scale = heights[id] / 1.778;
  const commuter = id >= 11;
  const shorts = id === 11;
  const skin = skinTones[id % 8],
    hair = hairColor.color ?? hairTones[id % 8],
    trousers = commuter ? (id === 12 ? 0xbca482 : 0x1b2030) : [0x354c70, 0x27324b, 0x426895, 0x292a41][id % 4];
  const varsity = clothes.kind ? clothes.kind === "varsity" : !commuter && id % 3 === 0;
  const tee = clothes.kind ? clothes.kind === "tee" : commuter ? id !== 13 : id % 3 === 1;
  const sleeve = varsity ? canvas : tint, accent = varsity ? tint : trim(tint), seam = trim(trousers);
  const sides = fine ? 8 : 6;
  const torso = r.mesh((m) => {
    top(m, id, tint, skin, trousers, tee, varsity, commuter, fine);
    if (commuter || bag.laptop) laptopBag(m, fine);
    else if (!bag.none) backpack(m, tint, bag.fabric ?? (id % 2 ? 0x7c4837 : 0x233960), fine);
  });
  const head = r.mesh((m) => face(m, id, style, skin, hair, tint, fine));
  const upperArm = r.mesh((m) => {
    const cuff = commuter ? -0.235 : -0.17;
    if (tee) {
      loft(m, skin, [[-0.32, 0.036, 0.038], [-0.293, 0.047, 0.05], [-0.2, 0.052, 0.054], [cuff + 0.03, 0.05, 0.052]], sides);
      loft(m, accent, [[cuff, commuter ? 0.079 : 0.068, commuter ? 0.085 : 0.074], [cuff + 0.018, commuter ? 0.079 : 0.069, commuter ? 0.085 : 0.075, 0, tint], [-0.08, 0.071, 0.079], [-0.01, 0.068, 0.078], [0.026, 0.053, 0.064], [0.047, 0.026, 0.036]], sides);
    } else
      loft(m, sleeve, [
        [-0.32, 0.036, 0.038], [-0.293, 0.053, 0.056], [-0.24, 0.058, 0.061], [-0.155, 0.06, 0.065, 0, varsity ? tint : sleeve],
        [-0.128, 0.063, 0.068, 0, sleeve], [-0.06, 0.068, 0.076], [-0.01, 0.067, 0.077], [0.026, 0.053, 0.064], [0.047, 0.026, 0.036]
      ].filter((_, i) => fine || i !== 2 && i !== 5), sides);
  });
  const forearm = r.mesh((m) => {
    if (tee) {
      loft(m, skin, [[-0.25, 0.028, 0.031], [-0.16, 0.038, 0.041], [-0.07, 0.049, 0.051], [0, 0.047, 0.05], [0.036, 0.03, 0.032]], sides);
      loft(m, ink, [[-0.236, 0.035, 0.038], [-0.212, 0.036, 0.039]], sides);
      if (fine) m.box(brass, 0.036, -0.224, 0, 0.008, 0.022, 0.026);
    } else
      // Cloth gathers above a ribbed cuff.
      loft(m, accent, [
        [-0.258, 0.034, 0.037], [-0.216, 0.036, 0.039, 0, sleeve], [-0.2, 0.05, 0.053], [-0.165, 0.045, 0.049],
        [-0.07, 0.054, 0.057], [0, 0.053, 0.056], [0.04, 0.032, 0.034]
      ].filter((_, i) => fine || i !== 3), sides);
    hand(m, skin, fine);
  });
  const thigh = r.mesh((m) => {
    if (shorts) {
      loft(m, skin, [[-0.45, 0.044, 0.046], [-0.41, 0.06, 0.063], [-0.33, 0.07, 0.074]], sides);
      loft(m, seam, [[-0.385, 0.099, 0.104], [-0.365, 0.099, 0.104, 0, trousers], [-0.18, 0.096, 0.104], [-0.03, 0.09, 0.102], [0.06, 0.06, 0.072]], sides);
    } else
      loft(m, trousers, [[-0.452, 0.045, 0.05], [-0.418, 0.066, 0.071], [-0.35, 0.07, 0.077], [-0.18, 0.085, 0.095], [-0.03, 0.089, 0.1], [0.06, 0.06, 0.072]].filter((_, i) => fine || i !== 2), sides);
    if (fine) {
      band(m, seam, shorts ? [[0.0915, -0.36, 0], [0.0885, -0.18, 0], [0.083, -0.03, 0]] : [[0.0635, -0.4, 0], [0.0785, -0.18, 0], [0.082, -0.03, 0]], 0.005, 0.003, [0, 0, -1]);
    }
  });
  const shin = r.mesh((m) => {
    if (shorts)
      loft(m, 0x363944, [[-0.42, 0.045, 0.048], [-0.32, 0.05, 0.054, -0.006], [-0.21, 0.063, 0.068, -0.012, ink], [-0.18, 0.064, 0.069, -0.012, skin], [-0.12, 0.06, 0.067, -0.012], [-0.03, 0.055, 0.06], [0.01, 0.058, 0.062, 0.003], [0.04, 0.042, 0.045]], sides);
    else {
      loft(m, seam, [
        [-0.378, 0.066, 0.073], [-0.345, 0.066, 0.073, 0, trousers], [-0.325, 0.06, 0.067], [-0.29, 0.064, 0.071],
        [-0.14, 0.066, 0.075, -0.007], [-0.03, 0.064, 0.069], [0.01, 0.066, 0.071, 0.003], [0.045, 0.046, 0.05]
      ].filter((_, i) => fine || i !== 2 && i !== 5), sides);
      loft(m, canvas, [[-0.43, 0.044, 0.05, -0.01], [-0.36, 0.045, 0.05, -0.004]], fine ? 8 : 5);
    }
  });
  const foot = r.mesh((m) => shoe(m, shorts, tint, fine));
  let asleep;
  const blink = () => (asleep ??= r.mesh((m) => face(m, id, style, skin, hair, tint, fine, true)));
  const dispose = () => {
    for (const part of [torso, head, asleep, upperArm, forearm, thigh, shin, foot]) part?.dispose();
  };
  return { torso, head, blink, upperArm, forearm, thigh, shin, shoe: foot, scale, commuter, dispose };
}

function fishingGear(r) {
  const length = 1.83;
  const rod = r.mesh((m) => {
    m.beam(0x945232, [0, 0, -0.25], [0, 0, 0.18], 0.034, 0.03);
    m.beam(ink, [0, 0, 0.18], [0, 0, length], 0.024, 0.009);
    for (const z of [-0.25, 0.15, 0.73, 1.32, 1.79]) m.beam(brass, [0, 0, z], [0, 0, z + 0.04], 0.034 - z * 0.011);
    m.beam(ink, [-0.055, -0.086, -0.04], [0.055, -0.086, -0.04], 0.073);
    m.beam(brass, [-0.059, -0.086, -0.04], [0.059, -0.086, -0.04], 0.05);
  });
  const line = r.mesh((m) => m.beam(canvas, [0, 0, 0], [0, 0, 1], 0.0024, 0.0024, 4));
  const float = r.mesh((m) => {
    m.ball(0xf23822, 0, 0, 0, 0.094, 0.147, 0.094);
    m.beam(canvas, [0, -0.017, 0], [0, 0.041, 0], 0.096);
    m.beam(brass, [0, 0.129, 0], [0, 0.22, 0], 0.017);
  });
  const splash = r.mesh((m) => m.ball(0xc6faff, 0, 0, 0, 0.032, 0.062, 0.032, 5));
  const fish = r.mesh((m) => {
    m.ball(0x1ebca6, 0, -0.29, 0, 0.137, 0.29, 0.089, 9);
    m.face(0xff9e36, [0, -0.484, 0], [-0.147, -0.72, 0], [0.147, -0.72, 0]);
    for (const d of [-1, 1]) {
      m.ball(ink, 0, -0.149, d * 0.072, 0.025);
      m.face(brass, [0.06, -0.21, d * 0.063], [0.139, -0.39, d * 0.156], [0, -0.33, d * 0.074]);
    }
  });
  return function cast(p, t, hand, rise) {
    const bite = p.rod === 2;
    const pitch = -0.33 - 0.61 * rise + (bite ? 0.057 * sin(27 * t) : 0.013 * sin(2.1 * t));
    const grip = pose(hand[12], hand[13], hand[14], p.yaw - 0.49 * rise, pitch);
    rod(grip);
    const tip = multiply(grip, pose(0, 0, length));
    const distance = 5.7 - 4.69 * rise;
    const x = p.x + sin(p.yaw) * distance - cos(p.yaw) * rise * 0.68,
      z = p.z + cos(p.yaw) * distance + sin(p.yaw) * rise * 0.68;
    const y =
      0.985 + (p.y + 0.76) * rise + 2.79 * rise * (1 - rise) + (bite ? 0.084 * sin(24 * t) : 0.031 * sin(3 * t));
    const dx = x - tip[12],
      dy = y - tip[13],
      dz = z - tip[14];
    line(pose(tip[12], tip[13], tip[14], atan2(dx, dz), -atan2(dy, hypot(dx, dz)), 0, hypot(dx, dy, dz)));
    if (p.rod === 3) fish(pose(x, y, z, p.yaw + 0.47 * sin(t * 8), 0, 0.39 * sin(t * 17)));
    else float(pose(x, y, z));
    if (bite)
      for (let i = 0; i < 7; i++) {
        const a = (t * 2.3 + i / 7) % 1;
        splash(pose(x + 0.48 * a * cos(i * 4), 0.985 + 1.35 * a * (1 - a), z + 0.48 * a * sin(i * 4)));
      }
  };
}

function rider(r) {
  const helmet = r.mesh((m) => {
    shell(m, ink, [0.2, 0.196, 0.1, 0.055, 0.045, 0.04, 0.04], 0.05, 0.335, [0, 0.3, 0.42, 0.72, 0.93], 2);
    // The peak covers the brim of a cap worn underneath.
    const peak = [-1.05, -0.5, 0, 0.5, 1.05].map((a) => [
      [0.155 * sin(a), 0.215, 0.155 * cos(a)],
      [0.16 * sin(a), 0.196 - 0.012 * a * a, 0.12 + 0.125 * cos(a) ** 0.6]
    ]);
    for (let i = 1; i < peak.length; i++) m.face(0x304257, peak[i - 1][0], peak[i - 1][1], peak[i][1], peak[i][0]);
    for (const d of [-1, 1]) band(m, ink, [[d * 0.118, 0.09, 0.03], [d * 0.082, 0.02, 0.045], [d * 0.03, 0, 0.068]], 0.008, 0.005, [0, 0, 1]);
  });
  function chain(base, start, end, len, side, arm, upper, lower) {
    const dx = end[0] - start[0],
      dy = end[1] - start[1],
      dz = end[2] - start[2];
    const distance = hypot(dx, dy, dz),
      angle = (arm ? -1 : 1) * acos(clamp(distance / (2 * len), 0, 1));
    // Bend in the rider's forward plane even with feet spread across the pegs.
    const aim = multiply(base, pose(...start, 0, -atan2(dz, -dy), atan2(dx, hypot(dy, dz))));
    const hip = multiply(aim, pose(0, 0, 0, 0, -angle));
    const joint = multiply(hip, pose(0, -len, 0, 0, 2 * angle));
    upper(arm ? hip : turned(hip, side));
    lower(arm ? turned(joint, side, -PI / 2) : joint);
  }
  return function drive(p, wearer, head, t) {
    const { torso, upperArm, forearm, thigh, shin, shoe } = wearer;
    const i = p.vehicle, rig = rigs[i];
    const passenger = rig.passengers?.[p.passenger - 1];
    const [x, y, z] = passenger || rig.hip;
    const lean = passenger && i === 2 ? 0.14 : rig.lean;
    const base = chassis(p);
    const chest = multiply(base, pose(x, y, z, 0, lean));
    torso(chest);
    const face = multiply(chest, pose(0, 0.552, 0.021, (p.steer || 0) * 0.206, -lean));
    head(face);
    if (i !== 3) helmet(face);
    const bar = !passenger && controls(p);
    for (const d of [-1, 1]) {
      if (p.wave && d === (x < 0 ? -1 : 1)) {
        const shoulder = multiply(chest, pose(d * 0.202, 0.466, 0, 0, -0.22, d * (2.04 + 0.22 * sin(11 * t))));
        forearm(turned(multiply(shoulder, pose(0, -0.293, 0, 0, -0.14, d * (0.78 + 0.28 * sin(11 * t)))), d, PI / 2));
        upperArm(shoulder);
      } else {
        const hand = bar
          ? multiply(bar, pose(d * rig.grip)).slice(12, 15)
          : i === 2 ? [d * 0.19, 1.058, -0.102] : [x + d * 0.124, y + 0.214, z + 0.293];
        chain(base, [x + d * 0.202, y + 0.466 * cos(lean), z + 0.466 * sin(lean)],
          hand, 0.296, d, true, upperArm, forearm);
      }
      const ankle =
        i === 1
          ? [d * 0.069, 0.264, z + d * 0.144]
          : i === 2
            ? passenger ? [d * 0.289, 0.509, z] : [d * 0.264, 0.416, -0.14]
            : [x + d * 0.109, 0.516, z + 0.679];
      chain(base, [x + d * 0.094, y, z], ankle, 0.418, d, false, thigh, shin);
      shoe(turned(multiply(base, pose(...ankle, i === 1 ? d * 0.16 : 0, i === 3 ? -0.29 : 0)), d));
    }
    return face;
  };
}

// Turn a limb about its own length, mirroring the right-hand mesh for the other side.
function turned(m, d, angle = 0) {
  if (!angle) {
    if (d < 0) for (let i = 0; i < 3; i++) m[i] = -m[i];
    return m;
  }
  const c = cos(angle), s = sin(angle);
  for (let i = 0; i < 3; i++) {
    const x = m[i] * d, z = m[i + 8];
    m[i] = c * x - s * z;
    m[i + 8] = s * x + c * z;
  }
  return m;
}

export function students(r) {
  const near = new Map(), far = new Map();
  let cast, drive;
  const book = r.mesh((m) => {
    for (const d of [-1, 1])
      m.at(pose(0, 0, 0, 0, 0, d * 0.19), () => {
        m.box(0x166c78, d * 0.089, 0, 0, 0.179, 0.026, 0.231);
        m.box(canvas, d * 0.089, 0.017, 0, 0.166, 0.016, 0.219);
        for (let i = -3; i <= 3; i++) m.box(0x596881, d * 0.088, 0.026, i * 0.025, 0.121, 0.003, 0.005);
      });
    m.box(0xdd513a, 0, 0.021, -0.083, 0.012, 0.004, 0.126);
  });
  return function actor(p, t) {
    const { id, x, y, z, yaw, step, jump, seat, study, wave } = p;
    const fishing = p.rod && !seat && !study;
    const rise = p.rod === 3 ? clamp((t - p.caught) / 0.86, 0, 1) : 0;
    const slot = p.outfit ?? id;
    // Beyond this range a finger is thinner than a pixel. Lightweight mode draws fewer pixels.
    const eye = r.eye(), dx = x - eye[0], dy = y + jump - eye[1], dz = z - eye[2];
    const fine = dx * dx + dy * dy + dz * dz < (r.lightweight() ? 49 : 169);
    const outfits = fine ? near : far;
    const key = wearerKey(slot, p.look);
    let wearer = outfits.get(key);
    if (wearer) outfits.delete(key);
    else {
      // One frame draws at most a full lobby and every NPC outfit, so the least recent wearer is never on screen.
      if (outfits.size > colors.length + npcOutfits.length) {
        const [oldest, unused] = outfits.entries().next().value;
        unused.dispose();
        outfits.delete(oldest);
      }
      wearer = outfit(r, slot, p.look ?? plainLook, fine);
    }
    outfits.set(key, wearer);
    // A blink every few seconds, offset per student.
    const visage = fine && (t + id * 1.7) % 4.3 < 0.13 ? wearer.blink() : wearer.head;
    if (p.vehicle) {
      drive ??= rider(r);
      return drive(p, wearer, visage, t);
    }
    const { torso, upperArm, forearm, thigh, shin, shoe, scale, commuter } = wearer;
    const fly = p.flyBlend || 0, lean = fly && p.lean;
    const air = clamp(jump * 3, 0, 1), lift = air * (1 - fly);
    const run = seat ? 0 : p.run * (1 - air) * (1 - fly),
      sprint = run * p.sprint,
      landing = seat ? 0 : p.landing * (1 - fly);
    const stride = sin(step) * run;
    const bank = p.bank || 0;
    const hipHeight = seat ? 0.65 : 0.934 - 0.023 * run - (0.064 + sprint * 0.04) * stride * stride - 0.155 * landing;
    const hip = pose(x, y + jump + hipHeight * scale, z, yaw, lean, -bank * 0.7 * fly, scale);
    const chest = multiply(
      hip,
      pose(
        0,
        0.004 * sin(t * 2.51 + id),
        seat ? 0.074 : 0,
        (0.105 + 0.055 * sprint) * stride,
        (commuter ? 0.13 : 0) * (1 - fly) - 0.06 * fly + run * 0.09 + sprint * 0.14 + 0.23 * landing - 0.1 * lift + (study ? 0.08 : 0),
        0.04 * cos(step) * run - bank * 0.16 * (1 - fly)
      )
    );
    torso(chest);
    const face = multiply(
      chest,
      pose(
        0,
        0.552,
        0.021,
        study ? 0 : bank * 0.29 + 0.135 * sin(t * 1.12 + id) * (1 - run),
        study ? 0.42 : -run * 0.075 - sprint * 0.095 - 0.62 * lean,
        0.022 * cos(t * 1.67 + id)
      )
    );
    visage(face);
    if (study) book(multiply(chest, pose(0, seat?.table ? 0.413 : 0.331, 0.423, 0, -0.49)));
    for (const d of [-1, 1]) {
      const waving = wave && d === 1;
      const rodHand = fishing && d === -1;
      const holding = study || seat?.table || rodHand;
      let swing, spread, toe = 0, bend, fold = 0, turn;
      if (commuter && !waving) {
        swing = -0.12;
        spread = d * 0.08;
        bend = -2.62;
        fold = -d * 0.28;
        turn = PI / 2;
      } else {
        swing = waving
          ? -0.22
          : seat?.table && !study
            ? -0.69
            : holding
              ? -0.42
              : seat
                ? -0.21
                : (0.48 + 0.32 * sprint) * stride * d + 0.2 * run + lift * (0.26 + d * 0.44);
        spread = waving ? 2.04 + 0.22 * sin(11 * t) : d * (0.105 + 0.48 * lift);
        toe = holding ? -d * 0.286 : 0;
        bend = waving
          ? -0.14
          : seat?.table && !study
            ? p.room >= 2
              ? -1.0
              : -1.48
            : holding
              ? seat?.table
                ? -1.86
                : -1.54 - 0.38 * rise
              : seat
                ? -0.79
                : -0.19 - 0.46 * run - 0.65 * sprint - (0.58 + 0.23 * d) * lift;
        if (waving) fold = 0.78 + 0.28 * sin(11 * t);
        // Palms face the viewer in a wave, hold a book from below and rest on a table.
        turn = rodHand ? 0 : waving || study ? PI / 2 : seat ? -PI / 2 : -0.35;
      }
      if (fly) {
        // The right arm points along the course and the left hand rests on the cap.
        const reach = d < 0;
        swing = mix(swing, reach ? -PI / 2 - lean - 0.06 : -0.38 * lean, fly);
        spread = mix(spread, reach ? -0.06 : 2.08, fly);
        toe = mix(toe, 0, fly);
        bend = mix(bend, reach ? -0.08 : 0, fly);
        fold = mix(fold, reach ? 0 : 2.22, fly);
        turn = mix(turn, reach ? -PI / 2 : -PI, fly);
      }
      const shoulder = multiply(chest, pose(d * (commuter && !waving ? 0.211 : 0.202), 0.466, 0, 0, swing, spread));
      const elbow = multiply(shoulder, pose(0, -0.293, 0, toe, bend, fold));
      if (rodHand && !commuter) {
        cast ??= fishingGear(r);
        cast(p, t, multiply(elbow, pose(0, -0.301, 0.007)), rise);
      }
      // The gown's sleeves follow the same joints, also in the wardrobe preview.
      (p.arms ??= [])[(d + 1) / 2] = [shoulder, elbow];
      forearm(turned(elbow, d, turn));
      upperArm(shoulder);

      // The planted foot travels back linearly. The free foot lifts and eases forward.
      const phase = (step / (2 * PI) + (d === 1 ? 0.75 : 0.25)) % 1;
      const stance = 0.45 - 0.16 * sprint;
      const swingPhase = Math.max(0, (phase - stance) / (1 - stance));
      const swingFoot = run * sin(PI * swingPhase);
      const ankle = 0.098 + swingFoot * (0.14 + 0.18 * sprint) * (1.4 - swingPhase);
      const reach = (1.03 + 0.69 * sprint) * stance * run / scale;
      const dz = reach * (phase < stance ? 1 - 2 * phase / stance : -cos(PI * swingPhase)),
        dy = hipHeight - ankle;
      let knee = seat ? 1.22 : 2 * acos(clamp(hypot(dy, dz) / 0.836, 0, 1)) + 0.68 * lift;
      let pitch = seat ? -1.252 : atan2(-dz, dy) - knee / 2 - 0.43 * d * lift;
      let toes = 0.29 * swingFoot + 0.17 * lift - pitch - knee;
      if (fly) {
        const flutter = d * sin(3.1 * t + id);
        knee = mix(knee, 0.13 + 0.06 * flutter, fly);
        pitch = mix(pitch, 0.05 * flutter, fly);
        toes = mix(toes, 1.05, fly);
      }
      const upper = multiply(hip, pose(0.094 * d, 0, seat ? 0.074 : 0, 0, pitch, -0.025 * d * fly));
      const lower = multiply(upper, pose(0, -0.418, 0, 0, knee));
      thigh(turned(upper, d));
      shoe(turned(multiply(lower, pose(0, -0.418, 0, 0, toes)), d));
      shin(lower);
    }
    return face;
  };
}
