import { sign } from "./campus-models.js";
import { chassis, controls, rigs } from "./vehicles.js";
import { clamp, multiply, pose } from "./world.js";
export const colors = [0xe93736, 0x008d94, 0xffb017, 0x6055d4, 0x49a64a, 0xc94b95, 0x2674e5, 0xf86b2f,
  0x0fbaa2, 0xad65e3, 0x8bab1d, 0xcb335d, 0x328fcb, 0xbc6d30, 0x354991, 0xe385ac,
  0x45795e, 0x9764a4, 0xd39a46, 0x61778e];

const { PI, cos, sin, acos, atan2, hypot } = Math;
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

function face(m, id, skin, hair, tint) {
  const ponytail = id === 1 || id === 7 || id === 10;
  const curls = id === 2 || id === 4;
  const cap = id === 6 || id === 9;
  m.lathe(
    skin,
    0,
    0,
    0,
    [
      [0.048, 0.021],
      [0.087, 0.061],
      [0.105, 0.126],
      [0.107, 0.19],
      [0.076, 0.238]
    ],
    12,
    1,
    1.03
  );
  for (const d of [-1, 1]) {
    m.ball(skin, d * 0.102, 0.112, 0, 0.021, 0.032, 0.019, 7);
    m.ball(0x291c2b, d * 0.041, 0.12, 0.096, 0.012, 0.018, 0.009, 8);
    m.ball(canvas, d * 0.038, 0.126, 0.104, 0.0035, 0.004, 0.003, 5);
    m.beam(hair, [d * 0.023, 0.149, 0.105], [d * 0.062, 0.153, 0.082], 0.005, 0.004, 5);
    m.beam(0x853731, [0, 0.071, 0.094], [d * 0.026, 0.078, 0.089], 0.004, 0.002, 5);
  }
  m.ball(skin, 0, 0.097, 0.1, 0.012, 0.014, 0.012, 6);
  m.ball(hair, 0, 0.159, -0.047, 0.119, 0.123, 0.104, 10);
  m.ball(hair, 0, 0.216, -0.002, 0.12, 0.072, 0.124, 10);
  for (const d of [-1, 1]) m.ball(hair, d * 0.092, 0.162, 0.021, 0.024, 0.058, 0.046, 7);
  if (cap) {
    m.lathe(
      tint,
      0,
      0,
      0,
      [
        [0.126, 0.177],
        [0.126, 0.218],
        [0.094, 0.276],
        [0.031, 0.301]
      ],
      12,
      1,
      1.14
    );
    m.ball(tint, 0, 0.177, 0.143, 0.123, 0.012, 0.083, 9);
    m.box(canvas, 0, 0.219, 0.142, 0.054, 0.032, 0.008);
  } else if (curls) {
    for (let i = 0; i < 10; i++)
      m.ball(
        hair,
        0.088 * cos(0.628 * i),
        0.211 + 0.016 * sin(2 * i),
        0.092 * sin(0.628 * i),
        0.052,
        0.059,
        0.055,
        7
      );
    m.ball(hair, 0, 0.254, 0, 0.094, 0.067, 0.094, 8);
  } else {
    m.at(pose(-0.028, 0.209, 0.067, 0, 0.06, -0.28), () => m.ball(hair, 0, 0, 0, 0.099, 0.044, 0.066, 8));
    m.at(pose(0.074, 0.19, 0.048, 0, 0, -0.83), () => m.ball(hair, 0, 0, 0, 0.066, 0.034, 0.049, 7));
    if (ponytail) {
      m.ball(tint, 0, 0.196, -0.149, 0.042, 0.043, 0.028, 7);
      m.beam(hair, [0, 0.196, -0.155], [0.019, 0.004, -0.19], 0.055, 0.031);
      m.ball(hair, 0, 0.173, -0.175, 0.054, 0.064, 0.046, 7);
    } else if (id === 5 || id === 8) {
      m.lathe(
        hair,
        0,
        0,
        -0.068,
        [
          [0.132, -0.028],
          [0.124, 0.142],
          [0.077, 0.209]
        ],
        10,
        1,
        0.72
      );
      for (const d of [-1, 1]) m.beam(hair, [d * 0.089, 0.167, 0.02], [d * 0.121, -0.015, 0.036], 0.037, 0.031);
    }
  }
  if (id === 3 || id === 8 || id === 11) {
    for (const d of [-1, 1]) {
      m.at(pose(d * 0.046, 0.121, 0.109, d * 0.27), () => {
        for (const side of [-1, 1]) {
          m.box(ink, 0, side * 0.026, 0, 0.074, 0.006, 0.008);
          m.box(ink, side * 0.035, 0, 0, 0.006, 0.053, 0.008);
        }
      });
      m.beam(ink, [d * 0.079, 0.134, 0.099], [d * 0.105, 0.135, 0], 0.004);
    }
    m.box(ink, 0, 0.128, 0.118, 0.027, 0.006, 0.006);
  }
}

function laptopBag(m) {
  const black = 0x171a25, seam = 0x393e50, lime = 0xbdda40;
  for (const d of [-1, 1]) {
    m.beam(black, [d * 0.145, 0.075, 0.074], [d * 0.13, 0.47, 0.124], 0.032);
    m.beam(black, [d * 0.13, 0.47, 0.124], [d * 0.12, 0.55, 0.046], 0.033);
    m.beam(black, [d * 0.12, 0.55, 0.046], [d * 0.12, 0.486, -0.157], 0.03);
    m.box(seam, d * 0.14, 0.285, 0.136, 0.057, 0.035, 0.012);
    m.beam(lime, [d * 0.068, 0.508, -0.19], [d * 0.043, 0.564, -0.19], 0.012);
  }
  m.box(lime, 0, 0.563, -0.19, 0.094, 0.024, 0.022);
  m.lathe(black, 0, 0, -0.205, [[0.16,0.021],[0.189,0.061],[0.189,0.437],[0.154,0.499],[0.092,0.52]], 10, 1, 0.57);
  m.box(0x292d3b, 0, 0.241, -0.307, 0.32, 0.398, 0.068);
  m.box(black, 0, 0.148, -0.345, 0.31, 0.191, 0.042);
  for (const y of [0.249,0.326]) {
    m.box(seam, 0, y, -0.351, 0.294, 0.008, 0.018);
    m.box(0x969eaa, 0.119, y - 0.014, -0.365, 0.009, 0.031, 0.009);
  }
  m.at(pose(0,0,0,PI), () => sign(m, "MONSTER", 0.384, 0.343, 0.253, 0.035, 0xeff3fb));
  m.lathe(0x8db9d7, 0.193, 0.104, -0.201, [[0.047,0],[0.05,0.225],[0.025,0.264]], 8);
  m.box(0x285db2, 0.193, 0.379, -0.201, 0.048, 0.03, 0.046);
  m.box(0x375693, 0.193, 0.28, -0.201, 0.094, 0.065, 0.093);
  m.box(black, 0.18, 0.15, -0.201, 0.136, 0.183, 0.134);
}

function backpack(m, tint, fabric) {
  for (const d of [-1, 1]) {
    m.beam(ink, [d * 0.143, 0.076, 0.062], [d * 0.132, 0.42, 0.108], 0.022);
    m.beam(ink, [d * 0.132, 0.42, 0.108], [d * 0.124, 0.53, 0.058], 0.022);
    m.beam(ink, [d * 0.124, 0.53, 0.058], [d * 0.128, 0.504, -0.125], 0.022);
    m.box(brass, d * 0.135, 0.31, 0.119, 0.037, 0.024, 0.012);
    m.box(ink, d * 0.039, 0.514, -0.183, 0.017, 0.081, 0.016);
  }
  m.box(ink, 0, 0.551, -0.183, 0.089, 0.018, 0.018);
  m.lathe(
    fabric,
    0,
    0,
    -0.171,
    [
      [0.145, 0.093],
      [0.165, 0.13],
      [0.165, 0.415],
      [0.124, 0.494],
      [0.065, 0.513]
    ],
    10,
    1,
    0.57
  );
  m.lathe(
    ink,
    0,
    0,
    -0.172,
    [
      [0.147, 0.081],
      [0.166, 0.114],
      [0.167, 0.148]
    ],
    10,
    1,
    0.59
  );
  m.box(ink, 0, 0.225, -0.268, 0.254, 0.142, 0.053);
  m.box(tint, 0, 0.218, -0.276, 0.249, 0.122, 0.05);
  m.box(canvas, 0, 0.285, -0.298, 0.227, 0.01, 0.008);
  m.box(brass, -0.083, 0.269, -0.304, 0.014, 0.039, 0.008);
  m.box(0xc78048, 0, 0.388, -0.267, 0.081, 0.063, 0.009);
  for (const d of [-1, 1]) m.box(ink, d * 0.014, 0.389, -0.274, 0.009, 0.03, 0.005);
  m.lathe(
    0x50c7cd,
    0.166,
    0.154,
    -0.155,
    [
      [0.033, 0],
      [0.033, 0.152],
      [0.02, 0.169]
    ],
    7
  );
  m.box(canvas, 0.166, 0.326, -0.155, 0.043, 0.016, 0.044);
}

function outfit(r, slot) {
  const [id, tint] = npcOutfits[slot - colors.length] ?? [slot % skinTones.length, colors[slot]];
  const scale = heights[id] / 1.778;
  const commuter = id >= 11;
  const shorts = id === 11;
  const skin = skinTones[id % 8],
    hair = hairTones[id % 8],
    trousers = commuter ? (id === 12 ? 0xbca482 : 0x1b2030) : [0x354c70, 0x27324b, 0x426895, 0x292a41][id % 4];
  const varsity = !commuter && id % 3 === 0;
  const tee = commuter ? id !== 13 : id % 3 === 1;
  const torso = r.mesh((m) => {
    m.ball(trousers, 0, 0.003, 0, 0.184, 0.109, 0.119, 9);
    m.lathe(
      tint,
      0,
      0,
      0,
      [
        [0.188, 0.009],
        [0.195, 0.081],
        [0.174, 0.24],
        [0.207, 0.424],
        [0.194, 0.491],
        [0.089, 0.548]
      ],
      12,
      1,
      0.65
    );
    m.lathe(
      commuter ? tint : tee ? canvas : ink,
      0,
      0,
      0,
      [
        commuter ? [0.211, -0.093] : [0.191, -0.007],
        [0.192, 0.026]
      ],
      12,
      1,
      0.66
    );
    m.beam(skin, [0, 0.513, 0], [0, 0.621, 0.019], 0.072, 0.067, 9);
    m.lathe(
      canvas,
      0,
      0,
      0,
      [
        [0.105, 0.535],
        [0.087, 0.555]
      ],
      10,
      1,
      0.8
    );
    if (tee) {
      if (!commuter) {
        m.box(canvas, 0, 0.386, 0.134, 0.139, 0.047, 0.007);
        for (const d of [-1, 0, 1]) m.box(tint, d * 0.037, 0.386, 0.139, 0.022, 0.023, 0.005);
      } else if (id === 12) {
        for (const y of [0.37,0.399,0.428]) m.box(0xb63d35, 0, y, 0.135, 0.151, 0.018, 0.007);
      }
    } else if (varsity) {
      m.beam(canvas, [0, 0.023, 0.126], [0, 0.231, 0.117], 0.008);
      m.beam(canvas, [0, 0.231, 0.117], [0, 0.427, 0.134], 0.008);
      m.beam(canvas, [0, 0.427, 0.134], [0, 0.54, 0.064], 0.008);
      m.ball(canvas, -0.077, 0.41, 0.118, 0.035, 0.035, 0.009, 7);
    } else {
      m.ball(tint, 0, 0.518, -0.078, 0.157, 0.065, 0.102, 9);
      for (const d of [-1, 1]) {
        m.beam(canvas, [d * 0.041, 0.541, 0.074], [d * 0.047, 0.419, 0.138], 0.005);
        m.beam(canvas, [d * 0.047, 0.419, 0.138], [d * 0.05, 0.335, 0.131], 0.005);
      }
      m.box(tint, 0, 0.147, 0.112, 0.222, 0.103, 0.026);
    }
    if (commuter) laptopBag(m);
    else backpack(m, tint, id % 2 ? 0x7c4837 : 0x233960);
  });
  const head = r.mesh((m) => face(m, id, skin, hair, tint));
  const sleeve = varsity ? canvas : tint;
  const upperArm = r.mesh((m) => {
    m.ball(sleeve, 0, 0, 0, 0.085, 0.077, 0.09, 7);
    m.beam(sleeve, [0, 0, 0], [0, tee ? (commuter ? -0.235 : -0.17) : -0.297, 0], 0.083, commuter ? 0.094 : tee ? 0.079 : 0.065, 8);
    if (tee) m.beam(skin, [0, -0.156, 0], [0, -0.306, 0], 0.055, 0.048, 7);
    else m.beam(tint, [0, -0.126, 0], [0, -0.151, 0], 0.08, 0.078, 8);
  });
  const forearm = r.mesh((m) => {
    const color = tee ? skin : sleeve;
    m.ball(color, 0, 0, 0, 0.063, 0.062, 0.064, 7);
    m.beam(color, [0, 0, 0], [0, -0.25, 0], 0.063, 0.041, 8);
    m.beam(tee ? ink : tint, [0, -0.219, 0], [0, -0.256, 0], 0.048, 0.044, 8);
    m.ball(skin, 0, -0.301, 0.007, 0.043, 0.073, 0.05, 7);
  });
  const thigh = r.mesh((m) => {
    m.beam(trousers, [0, 0.03, 0], [0, -0.424, 0], 0.098, shorts ? 0.101 : 0.073, 9);
  });
  const shin = r.mesh((m) => {
    if (shorts) {
      m.ball(skin, 0, 0, 0, 0.073, 0.07, 0.072, 7);
      m.beam(skin, [0,0,0], [0,-0.21,0], 0.069, 0.059, 8);
      m.beam(0x363944, [0,-0.179,0], [0,-0.42,0], 0.068, 0.051, 8);
      m.beam(ink, [0,-0.178,0], [0,-0.209,0], 0.07, 0.068, 8);
      return;
    }
    m.ball(trousers, 0, 0, 0, 0.074, 0.074, 0.074, 7);
    m.lathe(
      trousers,
      0,
      0,
      0,
      [
        [0.062, -0.373],
        [0.079, -0.16],
        [0.073, 0]
      ],
      8
    );
    m.beam(canvas, [0, -0.364, 0], [0, -0.43, 0], 0.053, 0.055);
  });
  const shoe = r.mesh((m) => {
    if (shorts) m.ball(ink, 0, 0.024, 0, 0.074, 0.092, 0.089, 8);
    m.lathe(
      shorts ? 0x30303a : canvas,
      0,
      0,
      0.056,
      [
        [0.064, -0.098],
        [0.071, -0.085],
        [0.071, -0.053]
      ],
      10,
      1,
      2.02
    );
    m.ball(shorts ? 0x151722 : canvas, 0, -0.044, 0.056, 0.073, 0.055, 0.138, 9);
    m.ball(tint, 0, -0.016, -0.014, 0.07, 0.061, 0.081, 8);
    m.box(ink, 0, -0.054, -0.073, 0.11, 0.028, 0.022);
    for (let j = 0; j < 3; j++) m.box(shorts ? 0x808498 : ink, 0, 0.013 - j * 0.005, 0.045 + j * 0.019, 0.077, 0.009, 0.009);
  });
  return { torso, head, upperArm, forearm, thigh, shin, shoe, scale, commuter };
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
    m.lathe(
      ink,
      0,
      0,
      -0.009,
      [
        [0.157, 0.164],
        [0.156, 0.223],
        [0.122, 0.301],
        [0.06, 0.338]
      ],
      12,
      1,
      1.15
    );
    m.lathe(
      brass,
      0,
      0,
      -0.009,
      [
        [0.16, 0.198],
        [0.16, 0.222]
      ],
      12,
      1,
      1.15
    );
    m.ball(0x304257, 0, 0.155, 0.132, 0.153, 0.052, 0.102, 10);
    for (const d of [-1, 1]) m.ball(ink, d * 0.129, 0.116, -0.031, 0.032, 0.084, 0.082);
  });
  function chain(base, start, end, len, arm, upper, lower) {
    const dx = end[0] - start[0],
      dy = end[1] - start[1],
      dz = end[2] - start[2];
    const distance = hypot(dx, dy, dz),
      angle = (arm ? -1 : 1) * acos(clamp(distance / (2 * len), 0, 1));
    // Bend in the rider's forward plane even with feet spread across the pegs.
    const aim = multiply(base, pose(...start, 0, -atan2(dz, -dy), atan2(dx, hypot(dy, dz))));
    const hip = multiply(aim, pose(0, 0, 0, 0, -angle));
    upper(hip);
    lower(multiply(hip, pose(0, -len, 0, 0, 2 * angle)));
  }
  return function drive(p, outfit, t) {
    const { torso, head, upperArm, forearm, thigh, shin, shoe } = outfit;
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
        upperArm(shoulder);
        forearm(multiply(shoulder, pose(0, -0.293, 0, 0, -0.14, d * (0.78 + 0.28 * sin(11 * t)))));
      } else {
        const hand = bar
          ? multiply(bar, pose(d * rig.grip)).slice(12, 15)
          : i === 2 ? [d * 0.19, 1.058, -0.102] : [x + d * 0.124, y + 0.214, z + 0.293];
        chain(base, [x + d * 0.202, y + 0.466 * cos(lean), z + 0.466 * sin(lean)],
          hand, 0.296, true, upperArm, forearm);
      }
      const ankle =
        i === 1
          ? [d * 0.069, 0.264, z + d * 0.144]
          : i === 2
            ? passenger ? [d * 0.289, 0.509, z] : [d * 0.264, 0.416, -0.14]
            : [x + d * 0.109, 0.516, z + 0.679];
      chain(base, [x + d * 0.094, y, z], ankle, 0.418, false, thigh, shin);
      shoe(multiply(base, pose(...ankle, i === 1 ? d * 0.16 : 0, i === 3 ? -0.29 : 0)));
    }
    return face;
  };
}

export function students(r) {
  const outfits = new Map();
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
    if (!outfits.has(slot)) outfits.set(slot, outfit(r, slot));
    if (p.vehicle) {
      drive ??= rider(r);
      return drive(p, outfits.get(slot), t);
    }
    const { torso, head, upperArm, forearm, thigh, shin, shoe, scale, commuter } = outfits.get(slot);
    const lift = clamp(jump * 3, 0, 1);
    const run = seat ? 0 : p.run * (1 - lift),
      sprint = run * p.sprint,
      landing = seat ? 0 : p.landing;
    const stride = sin(step) * run;
    const bank = p.bank || 0;
    const hipHeight = seat ? 0.65 : 0.934 - 0.023 * run - (0.064 + sprint * 0.04) * stride * stride - 0.155 * landing;
    const hip = pose(x, y + jump + hipHeight * scale, z, yaw, 0, 0, scale);
    const chest = multiply(
      hip,
      pose(
        0,
        0.004 * sin(t * 2.51 + id),
        seat ? 0.074 : 0,
        (0.105 + 0.055 * sprint) * stride,
        (commuter ? 0.13 : 0) + run * 0.09 + sprint * 0.14 + 0.23 * landing - 0.1 * lift + (study ? 0.08 : 0),
        0.04 * cos(step) * run - bank * 0.16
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
        study ? 0.42 : -run * 0.075 - sprint * 0.095,
        0.022 * cos(t * 1.67 + id)
      )
    );
    head(face);
    if (study) book(multiply(chest, pose(0, seat?.table ? 0.413 : 0.331, 0.423, 0, -0.49)));
    for (const d of [-1, 1]) {
      const waving = wave && d === 1;
      const rodHand = fishing && d === -1;
      const holding = study || seat?.table || rodHand;
      if (commuter && !waving) {
        const shoulder = multiply(chest, pose(d * 0.211, 0.466, 0, 0, -0.22, d * 0.08));
        upperArm(shoulder);
        forearm(multiply(shoulder, pose(0, -0.293, 0, 0, -2.54, -d * 0.28)));
      } else {
        const swing = waving
          ? -0.22
          : seat?.table && !study
            ? -0.69
            : holding
              ? -0.42
              : seat
                ? -0.21
                : (0.48 + 0.32 * sprint) * stride * d + 0.2 * run + lift * (0.26 + d * 0.44);
        const shoulder = multiply(
          chest,
          pose(d * 0.202, 0.466, 0, 0, swing, waving ? 2.04 + 0.22 * sin(11 * t) : d * (0.105 + 0.48 * lift))
        );
        upperArm(shoulder);
        const bend = waving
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
        const elbow = multiply(
          shoulder,
          pose(0, -0.293, 0, holding ? -d * 0.286 : 0, bend, waving ? 0.78 + 0.28 * sin(11 * t) : 0)
        );
        forearm(elbow);
        if (rodHand) {
          cast ??= fishingGear(r);
          cast(p, t, multiply(elbow, pose(0, -0.301, 0.007)), rise);
        }
      }

      // The planted foot travels back linearly. The free foot lifts and eases forward.
      const phase = (step / (2 * PI) + (d === 1 ? 0.75 : 0.25)) % 1;
      const stance = 0.45 - 0.16 * sprint;
      const swingPhase = Math.max(0, (phase - stance) / (1 - stance));
      const swingFoot = run * sin(PI * swingPhase);
      const ankle = 0.098 + swingFoot * (0.14 + 0.18 * sprint) * (1.4 - swingPhase);
      const reach = (1.03 + 0.69 * sprint) * stance * run / scale;
      const dz = reach * (phase < stance ? 1 - 2 * phase / stance : -cos(PI * swingPhase)),
        dy = hipHeight - ankle;
      const knee = seat ? 1.22 : 2 * acos(clamp(hypot(dy, dz) / 0.836, 0, 1)) + 0.68 * lift;
      const pitch = seat ? -1.252 : atan2(-dz, dy) - knee / 2 - 0.43 * d * lift;
      const upper = multiply(hip, pose(0.094 * d, 0, seat ? 0.074 : 0, 0, pitch));
      thigh(upper);
      const lower = multiply(upper, pose(0, -0.418, 0, 0, knee));
      shin(lower);
      shoe(multiply(lower, pose(0, -0.418, 0, 0, -pitch - knee + 0.29 * swingFoot + 0.17 * lift)));
    }
    return face;
  };
}
