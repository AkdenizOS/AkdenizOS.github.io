import { pose, multiply, clamp } from "./world.js";

const { PI, sin, cos } = Math;
const tyre = 0x161e2b,
  graphite = 0x304257,
  chrome = 0xadc4d0,
  leather = 0x813f31,
  teal = 0x10bda1,
  gold = 0xf4a21e,
  red = 0xe93336,
  ivory = 0xfff4cd,
  blue = 0x1181bd;
const sides = [-1, 1];
export const rigs = [
  null,
  {
    radius: 0.123,
    axle: 0.476,
    track: 0,
    hip: [0, 1.026, -0.054],
    lean: 0.103,
    bar: [0, 1.244, 0.358],
    grip: 0.228
  },
  {
    radius: 0.298,
    axle: 0.69,
    track: 0,
    hip: [0, 0.876, -0.133],
    lean: 0.307,
    bar: [0, 1.076, 0.414],
    grip: 0.301
  },
  {
    radius: 0.296,
    axle: 1.149,
    track: 0.734,
    hip: [0.338, 0.618, -0.14],
    lean: -0.062,
    bar: [0.338, 0.977, 0.334],
    grip: 0.169
  }
];
export function chassis(p) {
  const roll = (p.vehicle === 3 ? 0.027 : -0.213) * clamp(Math.abs(p.speed || 0) * 0.11, 0, 1) * (p.steer || 0);
  return pose(p.x, p.y, p.z, p.yaw, 0, roll);
}
export function controls(p) {
  const [x, y, z] = rigs[p.vehicle].bar,
    turn = p.steer || 0;
  return p.vehicle === 3 ? pose(x, y, z, 0, 0.285, -turn * 0.56) : pose(x, y, z, turn * 0.257);
}

function wheel(m, i) {
  const w = i === 1 ? 0.037 : i === 2 ? 0.08 : 0.107,
    r = rigs[i].radius;
  m.at(pose(0, 0, 0, 0, 0, -PI / 2), () => {
    m.lathe(
      tyre,
      0,
      0,
      0,
      [
        [r * 0.82, -w],
        [r, -w * 0.62],
        [r, w * 0.62],
        [r * 0.82, w]
      ],
      16
    );
    for (const d of sides) {
      const y = d * (w + 0.002);
      m.beam(chrome, [0, 0, 0], [0, y, 0], r * 0.69, r * 0.69, 14);
      m.beam(graphite, [0, y, 0], [0, y + d * 0.003, 0], r * 0.61, r * 0.61, 14);
      for (let k = 0; k < 5; k++)
        m.at(pose(0, y + d * 0.004, 0, k * PI * 0.4), () =>
          m.box(i === 2 ? gold : chrome, 0, 0, r * 0.319, r * 0.103, 0.009, r * 0.582)
        );
      m.beam(tyre, [0, y, 0], [0, y + d * 0.014, 0], r * 0.213);
    }
  });
}

function scooter(m) {
  m.box(graphite, 0, 0.114, 0, 0.238, 0.077, 0.71);
  m.box(tyre, 0, 0.159, 0, 0.215, 0.014, 0.65);
  for (const d of sides) {
    m.box(teal, d * 0.116, 0.126, 0, 0.011, 0.031, 0.667);
    m.beam(graphite, [d * 0.057, 0.126, -0.478], [d * 0.057, 0.126, -0.313], 0.024);
    m.beam(teal, [d * 0.055, 0.125, 0.478], [d * 0.055, 0.326, 0.45], 0.024);
  }
  m.beam(tyre, [0, 0.146, 0.295], [0, 0.327, 0.451], 0.052);
  m.beam(teal, [0, 0.271, 0.46], [0, 1.247, 0.358], 0.039, 0.026);
  m.beam(tyre, [0, 0.506, 0.435], [0, 0.74, 0.409], 0.042);
  m.box(graphite, 0, 0.249, -0.47, 0.113, 0.043, 0.217);
  m.box(red, 0, 0.247, -0.582, 0.094, 0.029, 0.018);
  m.beam(ivory, [0, 1.16, 0.374], [0, 1.16, 0.416], 0.048);
}
function motor(m) {
  m.ball(graphite, 0, 0.537, 0, 0.201, 0.215, 0.542);
  m.box(tyre, 0, 0.433, 0.088, 0.344, 0.304, 0.412);
  m.ball(gold, 0, 0.777, 0.227, 0.196, 0.182, 0.304, 11);
  m.ball(leather, 0, 0.752, -0.348, 0.147, 0.082, 0.409);
  m.box(graphite, 0, 0.675, -0.54, 0.284, 0.092, 0.524);
  m.box(red, 0, 0.68, -0.816, 0.213, 0.062, 0.038);
  m.box(ivory, 0, 0.57, -0.791, 0.148, 0.109, 0.017);
  m.beam(tyre, [0, 0.776, 0.357], [0, 1.073, 0.417], 0.077, 0.048);
  m.beam(graphite, [0, 0.928, 0.459], [0, 0.928, 0.636], 0.136, 0.129, 12);
  m.beam(ivory, [0, 0.928, 0.632], [0, 0.928, 0.658], 0.116, 0.116, 12);
  for (const d of sides) {
    const x = d * 0.128;
    m.beam(graphite, [x, 0.299, -0.695], [x, 0.382, 0.01], 0.042);
    m.beam(chrome, [x, 0.299, 0.692], [x, 1.044, 0.421], 0.032);
    m.beam(gold, [x, 0.314, 0.683], [x, 0.593, 0.589], 0.045);
    m.beam(chrome, [x, 0.337, -0.645], [x, 0.685, -0.367], 0.034);
    m.beam(chrome, [x, 0.292, -0.14], [d * 0.336, 0.292, -0.14], 0.027);
    m.beam(graphite, [d * 0.179, 0.381, -0.167], [d * 0.179, 0.381, -0.86], 0.072, 0.081);
    m.beam(chrome, [d * 0.179, 0.381, -0.862], [d * 0.179, 0.381, -0.884], 0.063);
    for (let j = 0; j < 5; j++) m.box(chrome, d * 0.176, 0.435 + 0.032 * j, 0.097, 0.065, 0.012, 0.24);
    m.beam(tyre, [x, 0.929, 0.52], [d * 0.235, 0.929, 0.52], 0.017);
    m.ball(gold, d * 0.235, 0.929, 0.52, 0.042);
  }
}
function car(m) {
  // Shaped nose and tail leave the cabin open to the road.
  m.box(tyre, 0, 0.299, 0, 1.406, 0.21, 3.42);
  m.box(graphite, 0, 0.407, 0, 1.367, 0.028, 3.491);
  for (const d of sides) {
    m.box(blue, d * 0.768, 0.541, 0, 0.152, 0.452, 1.664);
    m.box(tyre, d * 0.749, 0.782, 0, 0.145, 0.046, 1.684);
    m.box(chrome, d * 0.85, 0.683, -0.311, 0.022, 0.033, 0.166);
    m.box(blue, d * 0.726, 0.723, 0, 0.242, 0.175, 3.06);
    m.box(blue, d * 0.737, 0.693, 0.496, 0.221, 0.103, 0.147);
    m.ball(blue, d * 0.825, 0.894, 0.472, 0.072, 0.069, 0.107);
    m.box(chrome, d * 0.823, 0.899, 0.383, 0.121, 0.078, 0.018);
    m.box(leather, d * 0.338, 0.485, -0.129, 0.528, 0.117, 0.525);
    m.at(pose(d * 0.338, 0.764, -0.473, 0, -0.104), () => {
      m.box(leather, 0, 0, 0, 0.522, 0.58, 0.136);
      m.box(tyre, 0, 0.277, 0, 0.268, 0.236, 0.137);
      m.beam(chrome, [-0.183, 0.127, 0], [-0.183, 0.436, 0], 0.028);
      m.beam(chrome, [0.183, 0.127, 0], [0.183, 0.436, 0], 0.028);
      m.beam(chrome, [-0.183, 0.436, 0], [0.183, 0.436, 0], 0.028);
    });
    const band = (z, w, h) => [
      [-w, 0.262, d * z],
      [w, 0.262, d * z],
      [w, h - 0.1, d * z],
      [w - 0.108, h, d * z],
      [-w + 0.108, h, d * z],
      [-w, h - 0.1, d * z]
    ];
    let last = band(0.66, 0.698, 0.795);
    for (const b of [band(1.449, 0.697, 0.798), band(1.51, 0.831, 0.765), band(1.782, 0.757, 0.681)]) {
      for (let k = 0; k < 6; k++) {
        const j = (k + 1) % 6;
        m.face(blue, last[k], last[j], b[j], b[k]);
      }
      last = b;
    }
    m.face(blue, ...last);
    m.box(graphite, 0, 0.301, d * 1.789, 1.455, 0.103, 0.082);
    m.box(tyre, 0, 0.492, d * 1.787, d === 1 ? 0.736 : 1.365, 0.168, 0.039);
    m.box(ivory, 0, 0.47, d * 1.812, 0.34, 0.104, 0.013);
    m.beam(graphite, [d * 0.67, 0.791, 0.66], [d * 0.596, 1.256, 0.434], 0.033);
    m.box(red, d * 0.514, 0.508, -1.824, 0.293, 0.095, 0.033);
    m.beam(chrome, [d * 0.525, 0.208, -1.603], [d * 0.525, 0.208, -1.814], 0.062);
    m.beam(tyre, [d * 0.525, 0.208, -1.813], [d * 0.525, 0.208, -1.821], 0.05);
    m.beam(ivory, [d * 0.553, 0.53, 1.778], [d * 0.553, 0.53, 1.822], 0.113, 0.102, 12);
    m.box(ivory, d * 0.158, 0.799, 1.057, 0.139, 0.006, 0.77);
    m.box(ivory, d * 0.158, 0.799, -1.057, 0.139, 0.006, 0.77);
  }
  m.beam(graphite, [-0.61, 1.256, 0.434], [0.61, 1.256, 0.434], 0.033);
  m.box(tyre, 0, 0.758, 0.612, 1.289, 0.115, 0.153);
  m.beam(tyre, [0.338, 0.749, 0.604], [0.338, 0.976, 0.341], 0.033);
  m.box(tyre, 0, 0.764, -0.641, 1.311, 0.152, 0.21);
}

function handlebar(m, i) {
  const g = rigs[i].grip;
  if (i === 3) {
    const edge = (a) => [g * cos(a), g * sin(a), 0];
    for (let j = 0; j < 12; j++) m.beam(tyre, edge((j * PI) / 6), edge(((j + 1) * PI) / 6), 0.016);
    m.box(graphite, 0, 0, 0, 0.322, 0.05, 0.027);
    m.box(graphite, 0, -0.077, 0, 0.039, 0.163, 0.026);
    m.ball(chrome, 0, 0, 0, 0.052, 0.052, 0.025);
  } else {
    m.beam(graphite, [-g, 0, 0], [g, 0, 0], 0.021);
    for (const d of sides) m.beam(tyre, [d * (g - 0.065), 0, 0], [d * (g + 0.067), 0, 0], 0.028);
    m.box(tyre, 0, 0.024, 0, 0.119, 0.054, 0.081);
    m.box(teal, 0, 0.055, 0, 0.073, 0.005, 0.046);
  }
}

export function vehicles(r) {
  const models = [];
  return function draw(p) {
    const i = p.vehicle;
    if (!i) return;
    const { radius, axle, track } = rigs[i];
    const { body, tire, bar } = (models[i] ??= {
      body: r.mesh([null, scooter, motor, car][i]),
      tire: r.mesh((m) => wheel(m, i)),
      bar: r.mesh((m) => handlebar(m, i))
    });
    const base = chassis(p);
    body(base);
    bar(multiply(base, controls(p)));
    for (const d of sides)
      for (const x of track ? sides : [0])
        tire(
          multiply(
            i === 3 ? pose(p.x, p.y, p.z, p.yaw) : base,
            pose(x * track, radius, d * axle, d > 0 ? (p.steer || 0) * 0.257 : 0, (p.travel || 0) / radius)
          )
        );
  };
}
