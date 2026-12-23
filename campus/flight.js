import { canDrive, deck, ground, offCampus, skyline } from "./campus.js";
import { clamp, multiply, pose, TAU } from "./world.js";
const { sin, cos, hypot, atan2 } = Math;
const toward = (x, y, f) => x + (y - x) * f;

export const flightSpeed = { glide: 14, cruise: 48, fast: 85 };
export const ceiling = 52;
// An ordinary jump peaks at 1.2 m, so height alone tells other browsers that someone is flying.
export const airborne = (jump) => jump > 1.5;
// Height above the ground, whether standing on a roof or in the air.
export const altitude = (p) => (p.room ? 0 : p.y + p.jump - ground(p.x, p.z));

export function flightPose(p, flying, speed, dt) {
  const blend = flying ? clamp((p.jump - 0.6) / 1.6, 0, 1) : 0;
  p.flyBlend = toward(p.flyBlend, blend, 1 - Math.exp(-dt * 7));
  if (!flying && p.flyBlend < 0.01) p.flyBlend = 0;
  p.lean = p.flyBlend * toward(p.lean / (p.flyBlend || 1), 0.3 + 0.95 * Math.min(1, speed / 38), 1 - Math.exp(-dt * 4));
}

export function takeOff(p) {
  p.flying = true;
  p.rod = 0;
}

// Height is measured from the walkway level and p.jump from the surface underneath, which may be a roof.
// Rooftops ahead raise the path before they are reached.
export function flightStep(p, dt, dx, dz, angle, rise, fast) {
  const strength = Math.min(1, hypot(dx, dz));
  const brake = dz > 0.3;
  const steering = !brake && strength > 0.06;
  let height = p.y + p.jump - 1.02;
  let speed = hypot(p.vx, p.vz);

  let heading = p.yaw;
  if (offCampus(p.x + p.vx * 0.5, p.z + p.vz * 0.5)) heading = atan2(-p.x, -p.z);
  else if (steering) heading = atan2(dx * cos(angle) + dz * sin(angle), dz * cos(angle) - dx * sin(angle));
  else if (rise && !brake) heading = atan2(-sin(angle), -cos(angle));
  const rate = clamp(atan2(sin(heading - p.yaw), cos(heading - p.yaw)) * 4, -1.9, 1.9);
  p.yaw = (p.yaw + rate * dt) % TAU;
  p.bank = toward(p.bank || 0, rate / 1.9, 1 - Math.exp(-dt * 5));

  const { glide, cruise } = flightSpeed;
  let pace = brake ? 9 : rise || steering ? (fast ? flightSpeed.fast : cruise) : glide;
  // Shed speed on the way down so the landing ends in a run.
  if (!rise) pace = Math.min(pace, 9 + p.jump * 3);
  speed = toward(speed, pace, 1 - Math.exp(-dt * 1.7));
  const ux = sin(p.yaw), uz = cos(p.yaw);

  // Once above a walkable roof, coming down on it is allowed.
  const under = deck(p.x, p.z, height + 1.02);
  const feet = under && under < Infinity ? height + 1.02 : 0;
  let floor = 0;
  for (let i = 0; i <= 6; i++) {
    const d = speed * i * 0.25;
    const top = skyline(p.x + ux * d, p.z + uz * d, 4, feet);
    if (top) floor = Math.max(floor, top + 3.5 - d * 1.1);
  }
  if (!rise && height < 3 && !canDrive(p.x, p.z, p.yaw, 1)) floor = Math.max(floor, 2.4);

  let climb = rise ? Math.min(20, (ceiling - height) * 3) : brake ? -15 : steering ? -2.2 : -10;
  if (!rise) climb = Math.max(climb, -1.6 - p.jump * 1.2);
  if (floor) climb = Math.max(climb, Math.min(38, (floor - height) * 5));
  p.vy = toward(p.vy, climb, 1 - Math.exp(-dt * 6));
  height += p.vy * dt;

  const x = p.x + ux * speed * dt, z = p.z + uz * speed * dt;
  // Finish climbing in front of a wall instead of passing through it.
  if (skyline(x, z, 1.5, height + 1.02) > height) speed = 0;
  else {
    p.x = x;
    p.z = z;
  }
  p.vx = ux * speed;
  p.vz = uz * speed;
  const roof = deck(p.x, p.z, height + 1.02);
  const onRoof = roof > 0 && roof < Infinity;
  p.y = onRoof ? roof : ground(p.x, p.z);
  p.jump = Math.max(0, height + 1.02 - p.y);
  p.run = toward(p.run, 0, 1 - Math.exp(-dt * 10));
  p.sprint = toward(p.sprint, 0, 1 - Math.exp(-dt * 10));
  p.landing = 0;
  if (p.jump > 0.03 || p.vy > 0 || !(onRoof || canDrive(p.x, p.z, p.yaw, 1))) return;
  p.impact = hypot(speed, p.vy);
  const run = Math.min(1, 7 / (speed || 1));
  Object.assign(p, { flying: false, jump: 0, vy: 0, landing: 1, vx: p.vx * run, vz: p.vz * run });
}

// Every gown has wide gold satin bands along the open front.
const satin = 0xd0a548;
const pieces = 5, length = 0.33;

// The gown only exists while someone is flying, so walking around costs nothing.
export function flightGear(r, { cloth, fold }) {
  const robe = r.mesh((m) => {
    m.lathe(cloth, 0, 0, 0, [[0.29, -0.6], [0.25, -0.2], [0.215, 0.12], [0.245, 0.4], [0.17, 0.52], [0.08, 0.56]], 12, 1, 0.8);
    for (const d of [-1, 1]) m.beam(satin, [d * 0.085, 0.53, 0.09], [d * 0.07, -0.58, 0.215], 0.036, 0.042, 5);
  });
  const width = (i) => 0.2 + 0.4 * (i / pieces) ** 0.8;
  const cape = Array.from({ length: pieces }, (_, i) => r.mesh((m) => {
    const n = 8;
    const at = (row, k, y) => {
      const u = (2 * k) / n - 1;
      return [u * width(row), y, 0.1 * u * u + 0.022 * cos(u * 9)];
    };
    // Pieces overlap slightly so the joints stay closed while the cloth ripples.
    for (let k = 0; k < n; k++) {
      const shade = !k || k === n - 1 ? satin : k % 2 ? cloth : fold;
      m.face(shade, at(i, k, 0), at(i + 1, k, -length - 0.025), at(i + 1, k + 1, -length - 0.025), at(i, k + 1, 0));
    }
  }));
  const cap = r.mesh((m) => {
    m.lathe(cloth, 0, 0, -0.012, [[0.152, 0.17], [0.155, 0.31]], 12, 1, 1.1);
    m.at(pose(0, 0.318, -0.012, 0.785), () => m.box(cloth, 0, 0, 0, 0.36, 0.022, 0.36));
    m.ball(fold, 0, 0.333, -0.012, 0.018);
    m.beam(fold, [0, 0.335, -0.012], [0.2, 0.335, -0.1], 0.007);
    m.beam(fold, [0.2, 0.335, -0.1], [0.215, 0.2, -0.13], 0.008, 0.02, 5);
  });
  // Wide sleeves end in a gold band. They grow out of the coat sleeve as the gown opens.
  const upperSleeve = r.mesh((m) => m.lathe(cloth, 0, 0, 0, [[0.108, -0.33], [0.1, -0.2], [0.094, -0.04], [0.06, 0.05]], 10));
  const lowerSleeve = r.mesh((m) => {
    m.lathe(fold, 0, 0, 0, [[0.135, -0.217], [0.135, -0.2]], 10, 1, 1.12);
    m.lathe(satin, 0, 0, 0, [[0.15, -0.215], [0.146, -0.18]], 10, 1, 1.12);
    m.lathe(cloth, 0, 0, 0, [[0.146, -0.18], [0.122, -0.07], [0.104, 0.02], [0.06, 0.07]], 10, 1, 1.12);
  });
  return {
    cap,
    // A null hat leaves the head bare.
    gown(p, head, t, hat = cap) {
      const f = p.flyBlend;
      if (!f) return;
      const size = 0.35 + 0.65 * f;
      const hip = pose(p.x, p.y + p.jump + 0.934, p.z, p.yaw, p.lean, -(p.bank || 0) * 0.7 * f);
      robe(multiply(hip, pose(0, 0, 0, 0, 0, 0, size)));
      for (const [shoulder, elbow] of p.arms) {
        upperSleeve(multiply(shoulder, pose(0, 0, 0, 0, 0, 0, f)));
        lowerSleeve(multiply(elbow, pose(0, 0, 0, 0, 0, 0, f)));
      }
      hat?.(multiply(head, pose(0, 0, 0, 0, 0, 0, Math.min(1, f * 3))));
      let joint = multiply(hip, pose(0, 0.5, -0.19, 0, 0.2, 0, size));
      for (let i = 0; i < pieces; i++) {
        cape[i](joint);
        const ripple = (0.09 + 0.05 * i) * sin(t * 10 - i * 1.15 + p.id);
        joint = multiply(joint, pose(0, -length, 0, 0, ripple, 0.03 * sin(t * 6.3 - i)));
      }
    },
  };
}

// Landing dust and air streaks look the same for every gown.
export function flightEffects(r) {
  const grain = r.mesh((m) => m.ball(0xd3cbc0, 0, 0, 0, 1, 0.75, 1, 8));
  let puff;
  // Air streaks repeat every 30 m along the direction of travel.
  const streaks = r.mesh((m) => {
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, d = 5.5 + ((i * 37) % 11) * 0.6, z = (i * 17) % 30;
      for (const shift of [-30, 0]) m.box(0xffffff, d * sin(a), d * cos(a), z + shift, 0.014, 0.014, 2.2 + (i % 4) * 0.7);
    }
  });
  return {
    touchdown(p, t) {
      puff = { x: p.x, y: p.y, z: p.z, t, force: clamp((p.impact - 4) / 16, 0.15, 1) };
    },
    dust(t) {
      if (!puff) return;
      const { x, y, z, force } = puff, age = (t - puff.t) / (0.45 + 0.35 * force);
      if (age >= 1) return (puff = null);
      const count = 14 + Math.round(10 * force), spread = (0.35 + 1.1 * force) * (1 - (1 - age) ** 3);
      for (let i = 0; i < count; i++) {
        const a = (i * TAU) / count + i * i, reach = 0.2 + spread * (0.65 + 0.35 * sin(i * 5));
        const size = (0.08 + 0.09 * force) * (0.8 + age + 0.4 * sin(i * 7)) * (1 - age * age);
        // Unlit, so overlapping grains read as one cloud.
        grain(pose(x + reach * sin(a), y + 0.03 + (0.25 + 0.2 * sin(i * 3)) * (0.4 + force) * age, z + reach * cos(a), a, 0, 0, size), 3, false);
      }
    },
    wind(p, distance) {
      const pace = hypot(p.vx, p.vz);
      if (p.flyBlend < 0.5 || pace < 36) return;
      const course = pose(p.x, p.y + p.jump + 1, p.z, p.yaw, -Math.atan2(p.vy, pace));
      streaks(multiply(course, pose(0, 0, 30 - (distance % 30))), 0, false);
    }
  };
}
