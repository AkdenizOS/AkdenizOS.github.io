import { inside } from "./campus-geometry.js";
const { cos, sin, PI, SQRT1_2 } = Math;

// Sevgi Yolu runs from the engineering turning circle to the boulevard. Paving, lamps and trees follow the
// satellite view and the videos listed in docs/campus-references.md.
const middle = -5.4, half = 7.75, west = 40, east = 367;
const square = [3, 198, 6, 213, 6, 220, 2.3, 237, -13.2, 237, -18, 222, -18, 214, -13.2, 198];
const slab = 3.2, band = 0.34;

export const onSquare = (x, z) => inside(square, x, z);
export const walks = [-1, 1].map((side) =>
  Array.from({ length: 7 }, (_, i) => [middle + side * 4.4, west + 6 + i * 52]).flat());
export const plantedTrees = [54.7, 93, 112, 131.5, 150.7, 169.9, 189].map((z) => ({ x: -4, z, h: 6, w: z === 131.5 ? 2.6 : 3.4, style: 0.6 }));
export const streetlights = [
  ...Array.from({ length: 9 }, (_, i) => [middle, 45 + 19.2 * i]),
  ...Array.from({ length: 6 }, (_, i) => [middle, 248 + 19.4 * i])
];

export function promenadePaving(m) {
  const stone = 0xbdb6aa, cream = 0xe9dec8, y = 1;
  const quad = (c, a, b, u, v, h) => m.face(c, [a, h, u], [b, h, u], [b, h, v], [a, h, v]);
  const edges = [middle - half, middle + half];
  for (const [from, to] of [[west, 198], [237, east]]) {
    quad(stone, ...edges, from, to, y);
    for (let z = from; z < to; z += slab) quad(cream, ...edges, z, z + band, y + 0.003);
    for (let k = -2; k <= 2; k++) {
      const x = middle + k * slab, w = k ? band / 2 : band;
      quad(cream, x - w, x + w, from, to, y + 0.003);
    }
  }
  // Halfway along, the grid turns by 45 degrees.
  const corner = (i) => [square[2 * (i % 8)], square[2 * (i % 8) + 1]];
  for (let i = 1; i < 7; i++) {
    const [a, b, c] = [corner(0), corner(i), corner(i + 1)];
    m.face(stone, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]]);
  }
  for (const side of [-1, 1])
    for (let k = -8; k <= 8; k++) {
      // Points on this line satisfy (x - middle) * nx + (z - 217.5) * nz = offset.
      const nx = SQRT1_2, nz = side * SQRT1_2, offset = k * slab, hits = [];
      for (let i = 0; i < 8; i++) {
        const [a, b] = [corner(i), corner(i + 1)];
        const d = ([x, z]) => (x - middle) * nx + (z - 217.5) * nz - offset;
        const [p, q] = [d(a), d(b)];
        if (p < 0 !== q < 0) hits.push([a[0] + ((b[0] - a[0]) * p) / (p - q), a[1] + ((b[1] - a[1]) * p) / (p - q)]);
      }
      if (hits.length !== 2) continue;
      const [[a, b], [c, d]] = hits, u = (nx * band) / 2, v = (nz * band) / 2;
      m.face(cream, [a - u, y + 0.003, b - v], [a + u, y + 0.003, b + v], [c + u, y + 0.003, d + v], [c - u, y + 0.003, d - v]);
    }
  // Bollards keep cars from the turning circle out.
  for (let i = 0; i < 9; i++)
    m.lathe(0x24282a, middle + (i - 4) * 1.75, y, west - 0.4, [[0.14, 0], [0.13, 0.16], [0.07, 0.3], [0.08, 0.62], [0.11, 0.68], [0, 0.82]], 6);
}

// Tall galvanised pole whose two arms bend out over the path.
export function twinLamp(glow) {
  return (m, x, z) => {
    const steel = 0x9aa3a6;
    m.lathe(steel, x, 1, z, [[0.17, 0], [0.13, 0.4], [0.075, 7.1]], 7);
    for (const side of [-1, 1]) {
      const at = (i) => [x + side * 1.5 * (1 - cos((i * PI) / 6)), 8 + 1.05 * sin((i * PI) / 6), z];
      for (let i = 0; i < 3; i++) m.beam(steel, at(i), at(i + 1), 0.05, 0.045, 5);
      m.box(steel, x + side * 1.85, 9.06, z, 0.85, 0.1, 0.26);
      m.box(glow, x + side * 1.85, 8.99, z, 0.66, 0.05, 0.2);
    }
  };
}
