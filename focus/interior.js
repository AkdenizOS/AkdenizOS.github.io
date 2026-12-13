import { pose } from "./world.js";

const { sin, cos, PI } = Math;
const cream = 0xfff3d8,
  white = 0xfffbec,
  slate = 0x264458,
  teal = 0x157f84;
const oak = 0xe3ae70,
  walnut = 0x9e6041,
  brass = 0xe8a84e,
  coral = 0xcf6246;
const colors = [teal, 0xa25644, 0x4268a4, 0x5b7646, 0x834e70, 0x2e7f65, 0xb3732f, 0x425175];
export const desks = [-2, 1, 4].flatMap((z) => [-5.1, -3.1, 3.1, 5.1].map((x) => ({ x, z })));

// The wall helpers face local +Z. Each wall can be hidden independently for the orbit camera.
function floor(m, width, length, z) {
  m.box(0xbfb8a9, 0, -0.08, z, width, 0.14, length);
  const tiles = [0xe1d9ca, 0xe6e0d5, 0xe3ddcd, 0xe7dfd1];
  for (let i = 0; i < width; i++)
    for (let j = 0; j < length; j++) {
      const x = i - width / 2,
        a = z + j - length / 2;
      m.face(
        tiles[(i + 3 * j + i * j) % 4],
        [x, 0, a],
        [x, 0, a + 0.989],
        [x + 0.989, 0, a + 0.989],
        [x + 0.989, 0, a]
      );
    }
  for (const d of [-1, 1]) {
    m.box(slate, d * (width / 2 - 0.28), 0.001, z, 0.19, 0.006, length);
    m.box(oak, d * (width / 2 - 0.44), 0.002, z, 0.055, 0.006, length);
  }
}

function hallFloor(m) {
  floor(m, 8, 33, -12.5);
  for (const d of [-1, 1]) {
    m.box(teal, d * 1.35, 0.003, -12.5, 0.081, 0.008, 33);
    m.box(slate, d * 1.48, 0.003, -12.5, 0.027, 0.008, 33);
  }
  for (let i = 0; i < 4; i++) {
    const z = -4 - i * 6;
    m.at(pose(0, 0.011, z, PI / 4), () => {
      m.box(slate, 0, 0, 0, 1.24, 0.008, 1.24);
      m.box(cream, 0, 0.004, 0, 1.12, 0.008, 1.12);
      for (const d of [-1, 1])
        for (const s of [-1, 1]) {
          m.box(colors[2 * i + (s > 0 ? 1 : 0)], s * 0.262, 0.008, d * 0.262, 0.488, 0.008, 0.488);
        }
      m.at(pose(0, 0.013, 0, PI / 4), () => m.box(brass, 0, 0, 0, 0.42, 0.008, 0.42));
    });
  }
}

function plaster(m, w) {
  m.box(0xefe8d7, 0, 2.36, -0.09, w, 4.74, 0.18);
  m.box(0xb6d5c7, 0, 0.604, 0.014, w, 1.208, 0.04);
  m.box(slate, 0, 0.071, 0.04, w, 0.142, 0.052);
  m.box(walnut, 0, 1.21, 0.055, w, 0.072, 0.068);
  m.box(oak, 0, 1.259, 0.049, w, 0.028, 0.08);
  m.box(0xd5c9ae, 0, 4.21, 0.045, w, 0.52, 0.1);
  m.box(oak, 0, 3.958, 0.079, w, 0.085, 0.16);
  m.box(cream, 0, 4.615, 0.03, w, 0.27, 0.32);
}

function digit(m, n) {
  const mask = [63, 6, 91, 79, 102, 109, 125, 7, 127][n];
  for (let i = 0; i < 7; i++) {
    if (!(mask & (1 << i))) continue;
    const side = i < 3 ? 1 : -1;
    if (i % 3 === 0) m.box(white, 0, [0.127, -0.127, 0][i / 3], 0, 0.157, 0.032, 0.014);
    else m.box(white, side * 0.07, i === 1 || i === 5 ? 0.064 : -0.064, 0, 0.031, 0.132, 0.014);
  }
}

function entrance(m, number) {
  const exit = !number,
    tint = exit ? 0x20855c : colors[number - 1];
  const w = exit ? 2.65 : 1.75;
  m.box(slate, 0, 1.365, 0.096, w + 0.2, 2.73, 0.144);
  for (const d of [-1, 1]) {
    const x = (d * w) / 4;
    m.box(exit ? slate : walnut, x, 1.292, 0.167, w / 2 - 0.031, 2.57, 0.08);
    m.box(exit ? 0x628fa1 : oak, x, 1.33, 0.212, w / 2 - 0.123, 2.41, 0.02);
    m.box(slate, x, 1.817, 0.227, w / 2 - 0.25, 1.065, 0.023);
    m.box(0x93c9d4, x, 1.817, 0.241, w / 2 - 0.302, 1.006, 0.011);
    m.box(0xb7e2e2, x, 2.126, 0.25, w / 2 - 0.302, 0.362, 0.009);
    m.box(tint, x, 0.238, 0.232, w / 2 - 0.142, 0.176, 0.025);
    m.box(slate, d * 0.139, 1.034, 0.262, 0.075, 0.42, 0.095);
    m.box(brass, d * 0.139, 1.034, 0.326, 0.05, 0.326, 0.048);
  }
  m.box(tint, 0, 3.112, 0.083, exit ? 1.17 : 0.88, 0.552, 0.14);
  if (exit) {
    m.box(white, 0, 3.156, 0.169, 0.044, 0.257, 0.022);
    for (const d of [-1, 1]) m.beam(white, [0, 2.98, 0.17], [d * 0.164, 3.135, 0.17], 0.024);
  } else {
    m.at(pose(0, 3.112, 0.16), () => digit(m, number));
    for (const d of [-1, 1]) m.box(tint, d * (w / 2 + 0.25), 1.355, 0.073, 0.093, 2.705, 0.096);
  }
}

function windows(m, w) {
  m.box(slate, 0, 2.56, 0.044, w, 2.45, 0.096);
  m.box(0x8fd0ec, 0, 2.56, 0.1, w - 0.13, 2.31, 0.035);
  m.box(0xb5e7f1, 0, 2.206, 0.121, w - 0.13, 1.58, 0.013);
  m.box(0x76aca9, 0, 1.721, 0.132, w - 0.13, 0.617, 0.012);
  for (let j = -2; j <= 2; j++) {
    const x = j * w * 0.163,
      h = 0.36 + 0.28 * cos(j * 3);
    m.ball(0x679f88, x, 2, 0.142, w * 0.139, h, 0.049, 7);
  }
  m.box(cream, 0, 3.19, 0.194, w, 0.072, 0.085);
  for (const d of [-1, 1]) m.box(cream, (w * d) / 6, 2.557, 0.194, 0.073, 2.38, 0.091);
  m.box(white, 0, 1.314, 0.144, w + 0.178, 0.105, 0.332);
  m.box(white, 0, 3.803, 0.144, w + 0.178, 0.129, 0.332);
  for (let i = 0; i < 3; i++) m.box(oak, 0, 3.692 - i * 0.094, 0.224, w, 0.054, 0.09);
}

function bulletin(m, tint) {
  m.box(walnut, 0, 2.265, 0.071, 2.42, 1.52, 0.11);
  m.box(tint, 0, 2.265, 0.13, 2.32, 1.42, 0.026);
  for (let j = -1; j <= 1; j++)
    m.at(pose(j * 0.694, 2.264, 0.152, 0, 0, 0.044 * j), () => {
      m.box(white, 0, 0, 0, 0.582, 0.89, 0.018);
      m.box(j ? coral : teal, 0, 0.257, 0.014, 0.495, 0.206, 0.009);
      for (let k = 0; k < 4; k++) m.box(slate, 0, 0.045 - k * 0.101, 0.014, k === 2 ? 0.32 : 0.457, 0.032, 0.007);
      m.ball(brass, 0, 0.4, 0.024, 0.032, 0.034, 0.021, 6);
    });
}

function corridorSide(m, d) {
  plaster(m, 33);
  for (let j = 0; j < 4; j++) {
    const x = d * (8.5 - j * 6),
      number = 1 + 2 * j + (d > 0 ? 1 : 0);
    m.at(pose(x, 0, 0), () => entrance(m, number));
    m.at(pose(x + 3 * d, 0, 0), () => {
      if (j % 2 === (d > 0 ? 1 : 0)) bulletin(m, colors[number - 1]);
      else windows(m, 3.45);
    });
  }
  for (const x of [-14, -12, 14]) m.box(cream, x, 2.29, 0.079, 0.311, 4.58, 0.28);
  m.at(pose(-d * 13.22, 0, 0), () => windows(m, 5.16));
}

function desk(m, i) {
  for (const d of [-1, 1]) {
    m.box(slate, d * 0.715, 0.419, 0, 0.064, 0.828, 0.074);
    m.box(0x536878, d * 0.715, 0.04, 0, 0.082, 0.075, 0.748);
    m.box(slate, d * 0.715, 0.764, 0, 0.075, 0.063, 0.65);
    m.box(slate, d * 0.291, 0.252, 0.72, 0.063, 0.499, 0.067);
    m.box(slate, d * 0.291, 0.036, 0.72, 0.074, 0.071, 0.432);
  }
  m.box(i % 4 < 2 ? 0x65a8a8 : 0x6293b6, 0, 0.635, -0.276, 1.496, 0.317, 0.047);
  m.box(walnut, 0, 0.805, 0, 1.73, 0.072, 0.693);
  m.box(oak, 0, 0.852, 0, 1.744, 0.038, 0.718);
  m.box(walnut, 0, 0.482, 0.72, 0.767, 0.065, 0.446);
  m.box(oak, 0, 0.522, 0.72, 0.772, 0.031, 0.446);
}

function board(m) {
  m.box(slate, 0, 2.27, 0.112, 8.17, 2.69, 0.144);
  m.box(0x1e514c, 0, 2.27, 0.195, 7.99, 2.52, 0.04);
  m.box(oak, 0, 0.922, 0.198, 8.29, 0.075, 0.342);
  for (const d of [-1, 1]) m.box(cream, d * 1.5, 2.27, 0.227, 0.028, 2.61, 0.028);
  for (let j = 0; j < 4; j++) m.box(j % 2 ? white : brass, -1.34 + j * 0.24, 0.987, 0.265, 0.161, 0.042, 0.041);
  // Chalk diagrams: a unit circle, a sine wave and an isometric cube.
  const line = (x, y, u, v, color = cream) => m.beam(color, [x, y, 0.228], [u, v, 0.228], 0.012, 0.012, 5);
  for (const x of [-2.76, 0]) {
    line(x - 0.974, 2.27, x + 0.974, 2.27);
    line(x, 1.46, x, 3.08);
  }
  for (let j = 0; j < 36; j++) {
    const a = (j * PI) / 18,
      b = a + PI / 18;
    line(-2.76 + 0.685 * cos(a), 2.27 + 0.685 * sin(a), -2.76 + 0.685 * cos(b), 2.27 + 0.685 * sin(b), white);
    line((a - PI) * 0.382, 2.27 + 0.613 * sin(a), (b - PI) * 0.382, 2.27 + 0.613 * sin(b), brass);
  }
  line(-2.76, 2.27, -2.32, 2.796, brass);
  line(-2.32, 2.796, -2.32, 2.27, brass);
  for (const d of [-1, 1]) {
    line(2.759, 3.102, 2.759 + d * 0.69, 2.724);
    line(2.759, 2.34, 2.759 + d * 0.69, 2.724, brass);
    line(2.759, 1.423, 2.759 + d * 0.69, 1.807);
    line(2.759 + d * 0.69, 2.724, 2.759 + d * 0.69, 1.807);
  }
  line(2.759, 2.34, 2.759, 1.423, brass);
}

function clock(m) {
  m.at(pose(0, 0, 0, 0, PI / 2), () => {
    m.lathe(
      slate,
      0,
      0,
      0,
      [
        [0.387, 0],
        [0.387, 0.11]
      ],
      24
    );
    m.lathe(
      white,
      0,
      0.111,
      0,
      [
        [0.346, 0],
        [0.346, 0.018]
      ],
      24
    );
    for (let i = 0; i < 12; i++)
      m.box(slate, 0.288 * sin((i * PI) / 6), 0.136, 0.288 * cos((i * PI) / 6), 0.032, 0.018, 0.032);
    m.beam(slate, [0, 0.14, 0], [-0.143, 0.14, -0.077], 0.018);
    m.beam(slate, [0, 0.14, 0], [0.204, 0.14, -0.16], 0.012);
  });
}

function plant(m, x, y, z) {
  m.lathe(
    coral,
    x,
    y,
    z,
    [
      [0.125, 0],
      [0.163, 0.223],
      [0.177, 0.229],
      [0.177, 0.274]
    ],
    9
  );
  for (let j = 0; j < 11; j++) {
    const a = j * 2.4,
      w = 0.177 + 0.089 * cos(j * 3.5);
    m.beam(
      j % 2 ? 0x34926d : 0x72af56,
      [x, y + 0.245, z],
      [x + w * cos(a), y + 0.563 + 0.178 * sin(j * 1.71), z + w * sin(a)],
      0.044,
      0.003,
      5
    );
  }
}

function shelves(m, level) {
  m.box(0xb4764c, 0, 2.18, 0.063, 2.411, 2.73, 0.111);
  for (const d of [-1, 1]) m.box(walnut, d * 1.178, 2.18, 0.193, 0.112, 2.76, 0.351);
  for (let j = 0; j <= 4; j++) m.box(oak, 0, 0.85 + 0.659 * j, 0.186, 2.423, 0.061, 0.381);
  for (let row = 0; row < 3; row++) {
    for (let j = 0; j < 4 + level * 2; j++) {
      const h = 0.278 + 0.17 * Math.abs(sin(row * 2 + j * 3.5));
      const x = (0.99 - 0.122 * j) * (row % 2 ? 1 : -1),
        y = 0.882 + row * 0.659 + h / 2;
      m.box(colors[(j + row * 3) % 8], x, y, 0.226, 0.109, h, 0.234);
      m.box(cream, x, y + 0.053, 0.347, 0.106, 0.016, 0.012);
    }
  }
  if (level >= 2) plant(m, 0.756, 0.884, 0.226);
  if (level >= 3)
    m.at(pose(0, 2.864, 0.243), () => {
      m.box(slate, 0, 0.041, 0, 0.39, 0.082, 0.262);
      m.lathe(
        brass,
        0,
        0.082,
        0,
        [
          [0.148, 0],
          [0.05, 0.068],
          [0.05, 0.182],
          [0.156, 0.264],
          [0.189, 0.413],
          [0.16, 0.422]
        ],
        12
      );
      for (const d of [-1, 1]) m.beam(brass, [d * 0.11, 0.318, 0], [d * 0.253, 0.465, 0], 0.025);
    });
}

function front(m, level) {
  plaster(m, 16);
  board(m);
  m.at(pose(5.71, 2.883, 0.093), () => clock(m));
  m.at(pose(-5.967, 0, 0), () => shelves(m, level));
  if (level >= 4) {
    for (const d of [-1, 1]) {
      m.at(pose(4.878 + d * 0.593, 2.562, 0.123), () => m.box(brass, 0, 0, 0, 0.061, 1.58, 0.077));
      m.at(pose(6.572 + d * 0.593, 2.562, 0.123), () => m.box(brass, 0, 0, 0, 0.061, 1.58, 0.077));
    }
    m.box(teal, 5.718, 1.652, 0.115, 2.92, 0.32, 0.079);
    for (let j = -2; j <= 2; j++)
      m.at(pose(5.718 + j * 0.414, 1.652, 0.162, 0, 0, PI / 4), () => m.box(brass, 0, 0, 0, 0.151, 0.151, 0.043));
  }
}

function classroomSide(m, d, level) {
  plaster(m, 16);
  for (let i = -1; i <= 1; i++) {
    m.at(pose(i * 5, 0, 0), () => {
      if (d < 0 || !i) windows(m, 4.43);
      else bulletin(m, i < 0 ? teal : slate);
      if (level >= 2 && d < 0) plant(m, -1.72, 1.367, 0.178);
    });
  }
  for (const side of [-1, 1]) m.box(cream, side * 2.5, 2.365, 0.057, 0.214, 4.73, 0.258);
}

function classroomFloor(m, level) {
  floor(m, 16, 16, 0);
  for (let i = 0; i < desks.length; i++) {
    const { x, z } = desks[i];
    m.at(pose(x, 0, z), () => {
      desk(m, i);
      if (level >= 1) {
        m.at(pose(0.614, 0.883, 0.009, 0.166), () => {
          m.box(colors[i % 8], 0, 0, 0, 0.314, 0.024, 0.397);
          m.box(white, 0, 0.028, 0, 0.288, 0.036, 0.38);
          m.box(colors[i % 8], 0, 0.053, 0, 0.303, 0.015, 0.395);
          m.box(brass, 0, 0.064, 0, 0.14, 0.012, 0.073);
          m.box(slate, -0.212, 0.008, 0, 0.024, 0.024, 0.319);
        });
      }
    });
  }
}

export function interior(r) {
  const hall = [],
    room = [];
  function part(list, x, z, yaw, build) {
    const draw = r.mesh((m) => m.at(pose(x, 1.02, z, yaw), () => build(m)));
    list.push({ draw, x, z, nx: sin(yaw), nz: cos(yaw) });
  }
  function corridor() {
    part(hall, 0, 0, 0, hallFloor);
    for (const d of [-1, 1]) part(hall, d * 4, -12.5, (-d * PI) / 2, (m) => corridorSide(m, d));
    part(hall, 0, -29, 0, (m) => {
      plaster(m, 8);
      windows(m, 6.7);
    });
    part(hall, 0, 4, PI, (m) => {
      plaster(m, 8);
      entrance(m, 0);
    });
  }
  function classroom(level) {
    for (const { draw } of room) draw.dispose();
    room.length = 0;
    part(room, 0, 0, 0, (m) => classroomFloor(m, level));
    for (const d of [-1, 1]) part(room, d * 8, 0, (-d * PI) / 2, (m) => classroomSide(m, d, level));
    part(room, 0, -8, 0, (m) => front(m, level));
    part(room, 0, 8, PI, (m) => {
      plaster(m, 16);
      entrance(m, 0);
      for (const d of [-1, 1]) m.at(pose(d * 4.8, 0, 0), () => windows(m, 4));
    });
  }
  let activeLevel;
  return function draw(roomNumber, level = 0) {
    if (roomNumber === 1 && !hall.length) corridor();
    if (roomNumber >= 2 && activeLevel !== level) {
      classroom(level);
      activeLevel = level;
    }
    const [cx, , cz] = r.eye(),
      parts = roomNumber === 1 ? hall : room;
    for (const part of parts) {
      if (part !== parts[0] && (cx - part.x) * part.nx + (cz - part.z) * part.nz < 0.45) continue;
      part.draw();
    }
  };
}
